"""Local HTTP entry point shared by generated Python projects."""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from . import service


class Rejected(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def log_message(self, *args):
        pass  # Requests can contain document identifiers and private questions.

    def send_body(self, status, data, kind="application/json; charset=utf-8"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def handle_request(self, method):
        try:
            host = self.headers.get("Host", "")
            if urlsplit("//" + host).hostname not in {"localhost", "127.0.0.1", "::1"}:
                raise Rejected(403, "로컬 주소로 접속하세요.")
            if self.headers.get("Origin") not in {None, "http://" + host}:
                raise Rejected(403, "다른 출처에서 보낸 요청입니다.")
            route = urlsplit(self.path).path
            if method == "GET":
                if route == "/health":
                    return self.send_body(200, {"ok": True})
                assets = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"), "/style.css": ("style.css", "text/css")}
                if route in assets:
                    name, kind = assets[route]
                    path = Path(__file__).resolve().parent.parent / "frontend" / name
                    if path.is_file():
                        return self.send_body(200, path.read_bytes(), kind + "; charset=utf-8")
                raise Rejected(404, "경로를 찾을 수 없습니다.")
            size = self.headers.get("Content-Length", "")
            if not size.isascii() or not size.isdecimal() or len(size) > 9:
                raise Rejected(411, "본문 길이가 필요합니다.")
            if self.headers.get("Transfer-Encoding") or int(size) > 2 * 1024 * 1024:
                raise Rejected(413, "본문은 2 MiB까지 받습니다.")
            body = self.rfile.read(int(size))
            if len(body) != int(size):
                raise Rejected(400, "본문이 잘렸습니다.")
            kind = self.headers.get("Content-Type", "").partition(";")[0].strip().lower()
            status, result = service.post(route, kind, body, self.headers, Rejected)
            self.send_body(status, result)
        except Rejected as error:
            self.send_body(error.status, {"error": str(error)})
        except (UnicodeError, ValueError, TypeError):
            self.send_body(400, {"error": "입력 형식을 확인하세요."})
        except Exception:
            self.send_body(500, {"error": "요청을 처리하지 못했습니다."})

    def do_GET(self):
        self.handle_request("GET")

    def do_POST(self):
        self.handle_request("POST")


if __name__ == "__main__":
    HTTPServer((os.getenv("BIND_HOST", "127.0.0.1"), int(os.getenv("PORT", "8000"))), Handler).serve_forever()
