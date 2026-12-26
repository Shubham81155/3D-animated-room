"""Static server for the repo. Usage: python serve.py [--port N] [--isolate] [--lan]

Listens on this computer only. `adb reverse tcp:N tcp:N` reaches it from a USB phone.
"""
import argparse
import functools
import http.server
import os
import socket
import sys

ROOT = os.path.realpath(os.path.dirname(os.path.abspath(__file__)))
PRIVATE_PREFIXES = (".git", ".superpowers", ".claude")


def is_private(path):
    """True if a file system path must not be served."""
    # realpath first: Windows accepts short names, trailing dots and any letter case.
    try:
        rel = os.path.relpath(os.path.realpath(path), ROOT)
    except (ValueError, OSError):
        return True
    parts = rel.lower().split(os.sep)
    if parts[0] == "..":
        return True
    return any(p.startswith(PRIVATE_PREFIXES) or ":" in p
               or p.rstrip(". ").endswith(".mp4") for p in parts)


class Handler(http.server.SimpleHTTPRequestHandler):
    isolate = False
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".gz": "application/gzip",
    }

    def send_head(self):
        if is_private(self.translate_path(self.path)):
            self.send_error(404, "File not found")
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, "File not found")
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        if self.isolate:
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    # On Windows address reuse lets two servers share a port without any error.
    allow_reuse_address = False
    # The default queue of 5 makes Windows refuse connections when a page asks for many files at once.
    request_queue_size = 128

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--isolate", action="store_true",
                    help="send COOP/COEP headers (cross-origin isolation)")
    ap.add_argument("--lan", action="store_true",
                    help="also accept connections from other devices on the network")
    a = ap.parse_args()
    Handler.isolate = a.isolate
    handler = functools.partial(Handler, directory=ROOT)
    host = "0.0.0.0" if a.lan else "127.0.0.1"
    try:
        srv = Server((host, a.port), handler)
    except OSError as e:
        sys.exit(f"Cannot listen on port {a.port}: {e}\n"
                 "Another program may be using it. Try --port with a different number.")
    if a.lan:
        print("WARNING: --lan lets anyone on your network fetch the files in this folder.", flush=True)
    print(f"Serving {ROOT} on http://localhost:{a.port}/ isolate={a.isolate}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
