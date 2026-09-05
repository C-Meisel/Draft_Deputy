"""Static file server + a tiny uniform JSON read/write API.

The server never interprets app data — it just serves frontend/ and lets the
frontend GET/POST whole JSON blobs for each of the four resources in
lib.storage.FILES. All draft/CSV/notes logic lives in the frontend JS.
"""

import json
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse

from lib import storage

FRONTEND_DIR = (Path(__file__).resolve().parent.parent / "frontend").resolve()

# Explicit MIME map — relying on the OS's guessed mimetypes is a real
# footgun here: if .js ever resolves to a non-JS type, module/script
# loading can silently fail in the browser.
MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}


class DraftAidHandler(BaseHTTPRequestHandler):
    server_version = "FFDraftAid/1.0"

    def log_message(self, fmt, *args):
        pass  # quiet console; errors still surface via send_error responses

    def do_GET(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            self._api_get(path[len("/api/"):])
        else:
            self._serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        if path.startswith("/api/"):
            self._api_post(path[len("/api/"):])
        else:
            self.send_error(404)

    # ── API: uniform full-file GET/POST per resource ────────────────────
    def _api_get(self, resource: str):
        if resource not in storage.FILES:
            self.send_error(404, "Unknown resource")
            return
        self._send_json(200, storage.read_json(resource))

    def _api_post(self, resource: str):
        if resource not in storage.FILES:
            self.send_error(404, "Unknown resource")
            return
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length else b""
        try:
            data = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            self.send_error(400, "Invalid JSON body")
            return
        storage.write_json(resource, data)
        self._send_json(200, {"ok": True})

    # ── Static files ─────────────────────────────────────────────────────
    def _serve_static(self, path: str):
        rel = "index.html" if path == "/" else path.lstrip("/")
        file_path = (FRONTEND_DIR / rel).resolve()

        if FRONTEND_DIR != file_path and FRONTEND_DIR not in file_path.parents:
            self.send_error(403)  # path traversal guard
            return
        if not file_path.is_file():
            self.send_error(404)
            return

        body = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", MIME_TYPES.get(file_path.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, status: int, data) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
