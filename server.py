"""
Draft Deputy — local server, used by BOTH ways of running it:

  * the Mac app (mac/main.swift starts this file with its own bundled Python)
  * the browser version:

      python3 server.py          # localhost only (default)
      python3 server.py --lan    # also reachable from another device (phone over
                                 # Tailscale, or another machine on the same
                                 # WiFi) — see README's "Access from your phone".
                                 # There's no login/auth, so only use --lan on
                                 # a network you trust — never on public WiFi.

There is deliberately only one server: change it (or anything in lib/ or
frontend/) and the browser version has it on next start, the app after the next
./build_app.sh.
"""

import argparse
import socket
import sys
import threading
import webbrowser
from http.server import ThreadingHTTPServer

from lib import storage
from lib.http_handler import DraftAidHandler

# The 2026 Draft Aid uses 8420-8429. Starting above that range means the old and
# new versions can run side by side without ever talking to each other's server.
DEFAULT_PORT = 8430
MAX_PORT_ATTEMPTS = 10


def _port_in_use(port: int) -> bool:
    """True if something already answers on this port locally. Needed on top of
    bind() failing: macOS lets 0.0.0.0:N bind while another program holds
    127.0.0.1:N, and our own page would then load the *other* program."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _make_server(start_port: int, host: str):
    for port in range(start_port, start_port + MAX_PORT_ATTEMPTS):
        if _port_in_use(port):
            continue
        try:
            return ThreadingHTTPServer((host, port), DraftAidHandler)
        except OSError:
            continue
    raise RuntimeError(f"No free port found in {start_port}-{start_port + MAX_PORT_ATTEMPTS - 1}")


def _stop_when_stdin_closes(server) -> None:
    """The app holds our stdin open for as long as it's alive, so this fires on a
    normal quit and also if the app crashes — no orphaned server either way."""
    def wait():
        sys.stdin.buffer.read()
        server.shutdown()
    threading.Thread(target=wait, daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--lan", action="store_true",
        help="Bind 0.0.0.0 so another device (e.g. your phone over Tailscale) can connect. "
             "No auth exists — only use this on a trusted network.",
    )
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="First port to try.")
    parser.add_argument(
        "--app", action="store_true",
        help="Used by the Mac app: don't open a browser, and stop when the app does.",
    )
    args = parser.parse_args()
    host = "0.0.0.0" if args.lan else "127.0.0.1"

    storage.init_data_files()
    server = _make_server(args.port, host)
    local_url = f"http://127.0.0.1:{server.server_port}"

    if args.app:
        print(f"READY {server.server_port}", flush=True)  # parsed by mac/main.swift
        _stop_when_stdin_closes(server)
    else:
        print(f"Draft Deputy running at {local_url}  (Ctrl+C to stop)")
        print(f"Data folder: {storage.DATA_DIR}")
        if args.lan:
            print(f"Reachable from other devices at http://<this-machine's-IP>:{server.server_port}")
            print("(Tailscale IP if using Tailscale, LAN IP if on the same WiFi — see README.)")
        webbrowser.open(local_url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
