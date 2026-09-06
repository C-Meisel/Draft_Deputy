"""
Fantasy Football Draft Aid — local server.

Usage:
  python3 server.py          # localhost only (default)
  python3 server.py --lan    # also reachable from another device (phone over
                              # Tailscale, or another machine on the same
                              # WiFi) — see README's "Access from your phone"
                              # section. There's no login/auth on this app,
                              # so only use --lan on a network you trust
                              # (your own WiFi, or a private Tailscale
                              # network) — never on public WiFi.
"""

import argparse
import webbrowser
from http.server import ThreadingHTTPServer

from lib import storage
from lib.http_handler import DraftAidHandler

DEFAULT_PORT = 8420
MAX_PORT_ATTEMPTS = 10


def _make_server(start_port: int, host: str):
    port = start_port
    for _ in range(MAX_PORT_ATTEMPTS):
        try:
            return ThreadingHTTPServer((host, port), DraftAidHandler)
        except OSError:
            port += 1
    raise RuntimeError(f"No free port found in {start_port}-{start_port + MAX_PORT_ATTEMPTS - 1}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--lan", action="store_true",
        help="Bind 0.0.0.0 so another device (e.g. your phone over Tailscale) can connect. "
             "No auth exists — only use this on a trusted network.",
    )
    args = parser.parse_args()
    host = "0.0.0.0" if args.lan else "127.0.0.1"

    storage.init_data_files()
    server = _make_server(DEFAULT_PORT, host)
    local_url = f"http://127.0.0.1:{server.server_port}"
    print(f"FF Draft Aid running at {local_url}  (Ctrl+C to stop)")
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
