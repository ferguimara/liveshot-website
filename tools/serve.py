#!/usr/bin/env python3
"""Serve the site locally the way GitHub Pages does.

`python3 -m http.server` returns its own 404 for unknown paths, so it can't
exercise the share landing. This server mimics Pages:

- `/dir/` serves `/dir/index.html`; `/dir` redirects to `/dir/`.
- Any unknown path serves `/404.html` with status 404 (that's how
  `/match/{uuid}` and `/h/{uuid}` reach the share router).
- `--api URL` fills `<meta name="liveshot-api" content="">` in 404.html, so
  the share page talks to a local stub instead of https://api.liveshotapp.com.

Usage (from the repo root):
    python3 -I tools/serve.py --port 8000
    python3 -I tools/serve.py --port 8000 --api http://127.0.0.1:8001
"""

from __future__ import annotations

import argparse
import html
import mimetypes
import posixpath
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
API_META = '<meta name="liveshot-api" content="">'


class PagesHandler(BaseHTTPRequestHandler):
    api: str = ""

    def log_message(self, fmt: str, *args: object) -> None:  # quiet by default
        pass

    def _resolve(self, url_path: str) -> Path | None:
        clean = posixpath.normpath(unquote(url_path))
        if clean.startswith("/.."):
            return None
        target = (ROOT / clean.lstrip("/")).resolve()
        if ROOT not in target.parents and target != ROOT:
            return None
        if target.is_dir():
            target = target / "index.html"
        return target if target.is_file() else None

    def _send(self, status: int, body: bytes, ctype: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802
        parts = urlsplit(self.path)
        path = parts.path
        if path == "/__frame__":
            # Test-only: desktop Chrome won't make a window narrower than
            # ~500 px, so phone-width screenshots load the page in a
            # same-origin iframe of the requested width.
            q = parse_qs(parts.query)
            width = int((q.get("w") or ["390"])[0])
            src = (q.get("path") or ["/"])[0]
            if not src.startswith("/") or src.startswith("//"):
                src = "/"
            frame = (
                '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#888}'
                f'iframe{{border:0;width:{width}px;height:100vh;display:block}}</style>'
                f'<iframe src="{html.escape(src, quote=True)}"></iframe>'
            )
            self._send(200, frame.encode(), "text/html; charset=utf-8")
            return
        disk = ROOT / path.lstrip("/")
        if path != "/" and not path.endswith("/") and disk.is_dir():
            self.send_response(301)
            self.send_header("Location", path + "/")
            self.end_headers()
            return
        target = self._resolve(path)
        if target is None:
            body = (ROOT / "404.html").read_bytes()
            if self.api:
                meta = f'<meta name="liveshot-api" content="{html.escape(self.api, quote=True)}">'
                body = body.replace(API_META.encode(), meta.encode())
            self._send(404, body, "text/html; charset=utf-8")
            return
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self._send(200, target.read_bytes(), ctype)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--api", default="", help="share API base for 404.html")
    args = parser.parse_args()
    PagesHandler.api = args.api
    server = ThreadingHTTPServer(("127.0.0.1", args.port), PagesHandler)
    print(f"serving {ROOT} on http://127.0.0.1:{args.port} (api={args.api or 'default'})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
