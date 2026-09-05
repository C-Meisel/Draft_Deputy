"""
Fantasy Football Draft Aid — local server.

Usage:
  python3 server.py
"""

import webbrowser
from http.server import ThreadingHTTPServer

from lib import storage
from lib.http_handler import DraftAidHandler

DEFAULT_PORT = 8420
MAX_PORT_ATTEMPTS = 10


def _make_server(start_port: int):
    port = start_port
    for _ in range(MAX_PORT_ATTEMPTS):
        try:
            return ThreadingHTTPServer(("127.0.0.1", port), DraftAidHandler)
        except OSError:
            port += 1
    raise RuntimeError(f"No free port found in {start_port}-{start_port + MAX_PORT_ATTEMPTS - 1}")


def main() -> None:
    storage.init_data_files()
    server = _make_server(DEFAULT_PORT)
    url = f"http://127.0.0.1:{server.server_port}"
    print(f"FF Draft Aid running at {url}  (Ctrl+C to stop)")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
