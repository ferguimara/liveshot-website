#!/usr/bin/env python3
"""A stub of the backend share API, for testing the share landing locally.

Answers `GET /share/matches/{id}/` and `GET /share/reels/{id}/` with the
contract shape, plus CORS for any origin (local testing only). The id picks
the scenario:

    ...-000000000001  match: success          (names + event)
    ...-000000000002  match: 404              ({"error": {...}})
    ...-000000000003  match: slow             (answers after 6 s, past the 4 s timeout)
    ...-000000000004  match: hostile payload  (HTML in names; must render as text)
    ...-000000000005  match: spoiler payload  (a score in the title/names; must stay generic)
    ...-000000000006  match: wrong id echoed  (must stay generic)
    ...-000000000011  reel:  success
    ...-000000000012  reel:  500

Usage: python3 -I tools/stub_api.py --port 8001
"""

from __future__ import annotations

import argparse
import json
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PREFIX = "00000000-0000-4000-8000-"


def sid(n: int) -> str:
    return f"{PREFIX}{n:012d}"


def player(short: str, last: str) -> dict[str, str]:
    return {"short_name": short, "last_name": last}


EVENT = {"name": "Australian Open", "round": "R1", "round_label": "Round 1", "year": 2027}

MATCHES: dict[str, tuple[int, object, float]] = {
    sid(1): (200, {"kind": "match", "id": sid(1), "title": "Zverev v Fritz",
                   "players": [player("A. Zverev", "Zverev"), player("T. Fritz", "Fritz")],
                   "event": EVENT}, 0.0),
    sid(2): (404, {"error": {"code": "not_found", "message": "No such match."}}, 0.0),
    sid(3): (200, {"kind": "match", "id": sid(3), "title": "Slow v Answer",
                   "players": [player("S. Slow", "Slow"), player("A. Answer", "Answer")],
                   "event": EVENT}, 6.0),
    sid(4): (200, {"kind": "match", "id": sid(4), "title": "x",
                   "players": [player('<img src=x onerror="document.title=\'pwned\'">', "Evil"),
                               player("<b>Bold</b> Name", "Bold")],
                   "event": {"name": "<script>alert(1)</script> Open", "round": "R2",
                             "round_label": "Round 2", "year": 2027}}, 0.0),
    sid(5): (200, {"kind": "match", "id": sid(5), "title": "Zverev d. Fritz 6-4 6-3",
                   "players": [player("A. Zverev 6-4", "Zverev"), player("T. Fritz", "Fritz")],
                   "event": EVENT}, 0.0),
    sid(6): (200, {"kind": "match", "id": sid(1), "title": "Zverev v Fritz",
                   "players": [player("A. Zverev", "Zverev"), player("T. Fritz", "Fritz")],
                   "event": EVENT}, 0.0),
}

REELS: dict[str, tuple[int, object, float]] = {
    sid(11): (200, {"kind": "reel", "id": sid(11), "title": "Gauff v Osaka · AO R128",
                    "players": [player("C. Gauff", "Gauff"), player("N. Osaka", "Osaka")],
                    "event": EVENT}, 0.0),
    sid(12): (500, {"error": {"code": "server_error", "message": "boom"}}, 0.0),
}

ROUTE = re.compile(r"^/share/(matches|reels)/([0-9a-f-]{36})/$")


class StubHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        pass

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin") or "*")
        self.send_header("Vary", "Origin")

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Accept")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        m = ROUTE.match(self.path)
        table = MATCHES if m and m.group(1) == "matches" else REELS
        status, body, delay = (table.get(m.group(2)) if m else None) or (
            404, {"error": {"code": "not_found", "message": "No such item."}}, 0.0)
        if delay:
            time.sleep(delay)
        raw = json.dumps(body).encode()
        try:
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass  # the page gave up (timeout scenario)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), StubHandler)
    print(f"stub share API on http://127.0.0.1:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
