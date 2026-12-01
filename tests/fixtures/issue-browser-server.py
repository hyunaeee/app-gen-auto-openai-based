"""Serve the generated app on loopback with deterministic GitHub and OpenAI transports."""
import base64
import hashlib
import io
import json
from http.server import HTTPServer
from pathlib import Path
import sys
from unittest.mock import patch

sys.path.insert(0, str(Path.cwd()))
from backend import github_source
from backend.server import Handler

REPOSITORY = "example/bookshelf"
TITLE = "빈 책장에서 남은 책이 음수로 표시됩니다"
BODY = "책을 모두 꺼내면 shelf.py가 남은 책을 -1권으로 표시합니다. 0권으로 표시해 주세요.\n\n브라우저 검증용 예제입니다. GitHub와 OpenAI 응답은 모의 데이터입니다."
FILE = b"def remaining_books(books):\n    return len(books) if books else -1\n"
SHA = hashlib.sha1(b"blob %d\0" % len(FILE) + FILE).hexdigest()
TREE = "a" * 40
HEAD = "7d803b61f584926c32c266a46aaf6177fca3ad53"


def github_get(client, suffix, **_):
    assert client.base == "https://api.github.com/repos/" + REPOSITORY
    assert client.headers.get("Authorization") == "Bearer github-fixture"
    endpoints = {
        "/issues/12": {"title": TITLE, "body": BODY},
        "": {"default_branch": "main"},
        "/branches/main": {"commit": {"sha": HEAD, "commit": {"tree": {"sha": TREE}}}},
        "/git/trees/" + TREE: {"sha": TREE, "tree": [
            {"path": "shelf.py", "type": "blob", "mode": "100644", "sha": SHA, "size": len(FILE)}]},
        "/git/blobs/" + SHA: {"sha": SHA, "encoding": "base64", "content": base64.b64encode(FILE).decode()},
    }
    return endpoints[suffix]


class ModelFixture:
    def open(self, request, timeout):
        assert request.full_url == "https://api.openai.com/v1/responses"
        assert request.get_header("Authorization") == "Bearer sk-browser-fixture"
        data = json.loads(request.data)
        assert data["model"] == "browser-test-model" and data["store"] is False
        content = json.loads(data["input"])
        assert content["title"] == TITLE and content["body"] == BODY
        assert content["files"] == {"shelf.py": FILE.decode()}
        proposal = {"path": "shelf.py", "old": "len(books) if books else -1", "new": "len(books)"}
        reply = {"status": "completed", "output": [
            {"type": "message", "content": [{"type": "output_text", "text": json.dumps(proposal)}]}]}
        return io.BytesIO(json.dumps(reply).encode())


with patch.object(github_source._GitHub, "get", github_get), \
        patch("backend.model.urllib.request.build_opener", return_value=ModelFixture()), \
        HTTPServer(("127.0.0.1", 0), Handler) as server:
    print(server.server_port, flush=True)
    server.serve_forever()
