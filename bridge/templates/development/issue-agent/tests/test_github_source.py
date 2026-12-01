import base64
from email.message import Message
import hashlib
import io
import json
from typing import Any
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from backend import github_source as source


URL = "https://github.com/example/project/issues/17"
BASE = "https://api.github.com/repos/example/project"
COMMIT, TREE, CHILD = "a" * 40, "b" * 40, "c" * 40


class GitHubSource(unittest.TestCase):
    def setUp(self):
        self.routes: dict[str, dict[str, Any]] = {
            "/issues/17": {"title": "Review src/hello.py", "body": None},
            "": {"default_branch": "release/main"},
            "/branches/release%2Fmain": {"commit": {"sha": COMMIT, "commit": {"tree": {"sha": TREE}}}},
        }
        self.requests = []
        self.opener = self.enterContext(patch.object(source, "build_opener")).return_value
        self.opener.open.side_effect = self.response

    def response(self, request, timeout):
        self.assertGreater(timeout, 0)
        self.assertLessEqual(timeout, 5)
        self.assertEqual(request.get_method(), "GET")
        self.assertTrue(request.full_url.startswith(BASE))
        suffix = request.full_url[len(BASE):]
        self.requests.append((suffix, dict(request.header_items())))
        return io.BytesIO(json.dumps(self.routes[suffix]).encode())

    def blob(self, path, raw):
        sha = hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest()
        self.routes["/git/blobs/" + sha] = {
            "encoding": "base64", "sha": sha, "content": base64.encodebytes(raw).decode(),
            "url": "https://example.invalid/untrusted",
        }
        return {"type": "blob", "mode": "100644", "path": path, "size": len(raw), "sha": sha}

    def tree(self, entries, sha=TREE, recursive=True, truncated=False):
        self.routes["/git/trees/" + sha + ("?recursive=1" if recursive else "")] = {
            "sha": sha, "truncated": truncated, "tree": entries,
        }

    def test_returns_issue_and_pinned_blobs_ranked_by_issue_text(self):
        entries = [self.blob(f"file{i}.md", f"Note {i}".encode()) for i in range(10)]
        entries.extend([self.blob("src/hello.py", b"hello"), self.blob("docs/review.md", b"review")])
        self.tree(entries)
        snapshot = source.fetch_issue_snapshot(URL + "?tracking=a#issuecomment-8", token="test-token")
        self.assertEqual(snapshot["issue"], {"title": "Review src/hello.py", "body": ""})
        self.assertEqual(list(snapshot["files"])[:2], ["src/hello.py", "docs/review.md"])
        self.assertEqual(snapshot["files"]["src/hello.py"], "hello")
        metadata = snapshot["source"]
        self.assertEqual((metadata["issueUrl"], metadata["branch"], metadata["repository"], metadata["commit"]),
                         (URL, "release/main", "example/project", COMMIT))
        self.assertEqual(metadata["paths"], list(snapshot["files"]))
        self.assertEqual((len(metadata["paths"]), metadata["omittedCount"], metadata["truncated"]), (8, 4, True))
        self.assertTrue(all(headers.get("Authorization") == "Bearer test-token" for _, headers in self.requests))
        self.assertNotIn("test-token", json.dumps(snapshot))

    def test_explicit_paths_use_nonrecursive_tree_cache(self):
        self.tree([{"type": "tree", "mode": "040000", "path": "src", "sha": CHILD}], recursive=False)
        self.tree([self.blob("a.py", b"A"), self.blob("b.md", b"B")], sha=CHILD, recursive=False)
        snapshot = source.fetch_issue_snapshot(URL, ["src/b.md", "src/a.py", "src/b.md"])
        self.assertEqual(snapshot["files"], {"src/b.md": "B", "src/a.py": "A"})
        self.assertFalse(snapshot["source"]["truncated"])
        self.assertEqual([suffix for suffix, _ in self.requests].count("/git/trees/" + CHILD), 1)
        self.assertTrue(all("Authorization" not in headers for _, headers in self.requests))

    def test_excludes_sensitive_paths_links_binary_and_credentials(self):
        root = self.blob("readme.md", b"Safe text")
        entries = [root, self.blob("config/credentials.txt", b"private"), self.blob("data.txt", b"\x00data"),
                   self.blob("sample.txt", b"sk-proj-" + b"x" * 30), self.blob(".env", b"private"),
                   dict(root, path="link.py", mode="120000"), dict(root, path="module.py", mode="160000", type="commit"),
                   dict(root, path="large.py", size=40001), dict(root, path="../escape.py")]
        self.tree(entries, truncated=True)
        self.routes["/issues/17"]["body"] = "z" * 8100
        snapshot = source.fetch_issue_snapshot(URL)
        self.assertEqual(snapshot["files"], {"readme.md": "Safe text"})
        self.assertEqual(len(snapshot["issue"]["body"]), 8000)
        self.assertEqual(snapshot["source"]["omittedCount"], 2)
        self.assertEqual(len(snapshot["source"]["warnings"]), 3)
        secret_blob = "/git/blobs/" + entries[1]["sha"]
        self.assertNotIn(secret_blob, [suffix for suffix, _ in self.requests])

    def test_invalid_issue_urls_paths_and_token_fail_before_network(self):
        for url in ["http://github.com/example/project/issues/17", URL.replace("github.com", "github.com.evil.test"),
                    URL.replace("github.com", "user@github.com"), URL.replace("github.com", "github.com:443"),
                    URL.replace("project", ".."), URL.replace("project", "project%2Fother"),
                    URL.replace("/issues/", "/pull/"), URL + "/other", "file:///tmp/issues/17", None]:
            with self.subTest(url=url), self.assertRaises(source.GitHubSourceError):
                source.fetch_issue_snapshot(url)
        for paths in ["a.py", ["../src.py"], ["node_modules/test.py"], [".env"], ["password.txt"], ["a.py"] * 9]:
            with self.subTest(paths=paths), self.assertRaises(source.GitHubSourceError):
                source.fetch_issue_snapshot(URL, paths)
        with self.assertRaises(source.GitHubSourceError):
            source.fetch_issue_snapshot(URL, token="foo\r\nbar")
        self.opener.open.assert_not_called()

    def test_supported_source_names_and_extensions(self):
        for name in ["_pkg/__init__.py", "src.v2/views/app.test.ts", "src/_styles/base.module.css",
                     "client/App.TSX", "common/component.test.helpers.mjs"]:
            with self.subTest(name=name):
                self.assertTrue(source._safe_path(name))
        for extension in "py js mjs cjs ts jsx tsx css html vue svelte go rs java kt swift rb c h cpp hpp cs txt md".split():
            self.assertTrue(source._safe_path("main." + extension), extension)
        for name in [".hidden/test.tsx", "src/.hidden.css", "src/../hi.rs", "src//a.ts", "a./b.go",
                     "src/foo..bar.cs", "foo/aux.test.ts", "NUL/a.hpp", "build/app.js", "COM1.md",
                     "foo/secret.config.ts", "key.pem.txt", "id_rsa.txt", "a" * 160 + ".kt"]:
            with self.subTest(name=name):
                self.assertFalse(source._safe_path(name))

    def test_explicit_file_cannot_follow_a_link_or_return_modified_blob(self):
        regular = self.blob("hello.py", b"hello")
        self.tree([dict(regular, path="src", mode="120000")], recursive=False)
        with self.assertRaises(source.GitHubSourceError):
            source.fetch_issue_snapshot(URL, ["src/hello.py"])
        self.tree([regular], recursive=False)
        self.routes["/git/blobs/" + regular["sha"]]["content"] = base64.b64encode(b"other").decode()
        with self.assertRaises(source.GitHubSourceError):
            source.fetch_issue_snapshot(URL, ["hello.py"])

    def test_pull_requests_and_api_failures_have_safe_errors(self):
        self.routes["/issues/17"]["pull_request"] = {}
        with self.assertRaisesRegex(source.GitHubSourceError, "Pull Request"):
            source.fetch_issue_snapshot(URL)
        self.assertEqual(len(self.requests), 1)
        for status in (301, 401, 403, 404, 429, 503):
            headers = Message()
            headers["X-RateLimit-Remaining"] = "0"
            self.opener.open.side_effect = HTTPError(BASE, status, "sensitive text", headers, io.BytesIO(b"body"))
            with self.subTest(status=status), self.assertRaises(source.GitHubSourceError) as exc:
                source.fetch_issue_snapshot(URL, token="test-token")
            self.assertNotIn("test-token", str(exc.exception))
            self.assertNotIn("sensitive", str(exc.exception))
        self.assertIsNone(source._NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.invalid"))

    def test_byte_limits_and_retry_after_skipping_binary_candidates(self):
        self.tree([self.blob(f"a{i}.md", b"\x00") for i in range(8)] + [self.blob("z.md", b"safe")])
        self.assertEqual(source.fetch_issue_snapshot(URL)["files"], {"z.md": "safe"})
        large = [self.blob(f"f{i}.py", bytes([97 + i]) * 40000) for i in range(5)]
        self.tree(large)
        snapshot = source.fetch_issue_snapshot(URL)
        self.assertEqual(len(snapshot["files"]), 4)
        self.assertEqual(snapshot["source"]["omittedCount"], 1)
        self.tree(large, recursive=False)
        with self.assertRaisesRegex(source.GitHubSourceError, "180,000"):
            source.fetch_issue_snapshot(URL, [entry["path"] for entry in large])

    def test_transport_caps_json_response(self):
        api = source._GitHub("example/project", None)
        self.routes[""] = {"description": "x" * 100}
        with self.assertRaises(source.GitHubSourceError):
            api.get("", limit=20)
