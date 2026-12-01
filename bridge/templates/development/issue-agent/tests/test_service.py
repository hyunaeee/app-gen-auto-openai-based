import json
import os
import unittest
from unittest.mock import patch

from backend.github_source import GitHubSourceError
from backend.model import ModelError
from backend.server import Rejected
from backend.service import post


ISSUE = {"issue": {"title": "Greeting typo", "body": "Replace `Helo` with `Hello`."},
         "files": {"src/main.py": "print('Helo')\n"}}
URL = "https://github.com/example/repo/issues/42"


def request(route, data, headers=None):
    return post(route, "application/json", json.dumps(data).encode(), headers or {}, Rejected)


class IssueService(unittest.TestCase):
    def test_issue_read_is_independent_of_analysis_and_environment(self):
        source = {"issueUrl": URL, "repository": "example/repo", "commit": "a" * 40}
        snapshot = {**ISSUE, "source": source}
        with patch.dict(os.environ, {"GITHUB_TOKEN": "shared-token"}), \
                patch("backend.service.fetch_issue_snapshot", return_value=snapshot) as fetch, \
                patch("backend.service.analyze") as analyze:
            self.assertEqual(request("/api/github-issue", {"issueUrl": URL}), (200, snapshot))
            fetch.assert_called_once_with(URL, None, token=None)
            data = {"issueUrl": URL, "paths": ["src/main.py"]}
            result = request("/api/github-issue", data, {"X-GitHub-Token": "request-token"})
            fetch.assert_called_with(URL, data["paths"], token="request-token")
            self.assertNotIn("request-token", json.dumps(result))
            analyze.assert_not_called()

    def test_json_snapshot_still_runs_local_rule(self):
        status, result = request("/api/analyze", ISSUE)
        self.assertEqual(status, 200)
        self.assertEqual(result["mode"], "local-rule")
        self.assertIn("+print('Hello')", result["patch"])
        self.assertFalse(result["remoteWrites"])
        self.assertEqual(result["testStatus"], "NOT_RUN")

    def test_model_needs_explicit_opt_in_key_and_model(self):
        data = {**ISSUE, "allowModel": True, "model": "chosen-model"}
        with patch.dict(os.environ, {"OPENAI_API_KEY": "shared-key", "OPENAI_MODEL": "shared-model"}), \
                patch("backend.service.analyze", return_value={"patch": "diff"}) as analyze:
            for body, headers in [(data, {}), ({**data, "model": ""}, {"X-OpenAI-Key": "request-key"}),
                                  ({**data, "allowModel": "true"}, {"X-OpenAI-Key": "request-key"})]:
                with self.subTest(body=body, headers=headers), self.assertRaises(Rejected):
                    request("/api/analyze", body, headers)
            analyze.assert_not_called()
            result = request("/api/analyze", data, {"X-OpenAI-Key": "request-key"})
            analyze.assert_called_once_with(data, use_model=True, api_key="request-key", model="chosen-model")
            self.assertEqual(result, (200, {"patch": "diff"}))

    def test_model_key_is_never_forwarded_in_content(self):
        data = {**ISSUE, "allowModel": True, "model": "chosen-model"}
        proposal = {"path": "src/main.py", "old": "Helo", "new": "Hello"}
        with patch("backend.agent.respond", return_value=json.dumps(proposal)) as respond:
            _, result = request("/api/analyze", data, {"X-OpenAI-Key": "request-key"})
        self.assertEqual(respond.call_args.kwargs["api_key"], "request-key")
        self.assertEqual(respond.call_args.kwargs["model"], "chosen-model")
        self.assertNotIn("request-key", json.dumps(respond.call_args.args))
        self.assertNotIn("request-key", json.dumps(result))

    def test_only_public_errors_reach_the_client(self):
        with patch("backend.service.fetch_issue_snapshot", side_effect=GitHubSourceError("조회 한도")):
            with self.assertRaisesRegex(Rejected, "조회 한도"):
                request("/api/github-issue", {"issueUrl": URL})
        data = {**ISSUE, "allowModel": True, "model": "chosen-model"}
        for error in [ModelError("OpenAI 사용 한도"), ValueError("private upstream error")]:
            with self.subTest(error=error), patch("backend.service.analyze", side_effect=error), \
                    self.assertRaises(Rejected) as rejected:
                request("/api/analyze", data, {"X-OpenAI-Key": "request-key"})
            self.assertNotIn("private upstream error", str(rejected.exception))
            if isinstance(error, ModelError):
                self.assertIn("OpenAI 사용 한도", str(rejected.exception))

    def test_invalid_inputs_do_not_call_providers(self):
        with patch("backend.service.fetch_issue_snapshot") as fetch, patch("backend.service.analyze") as analyze:
            for route, body, headers in [("/api/unknown", {}, {}), ("/api/github-issue", [], {}),
                                          ("/api/github-issue", {"issueUrl": URL}, {"X-GitHub-Token": "two words"}),
                                          ("/api/analyze", {"allowModel": True, "model": "m"}, {"X-OpenAI-Key": "a"})]:
                with self.subTest(route=route), self.assertRaises(Rejected):
                    request(route, body, headers)
            for raw_body, kind in [(b"{broken", "application/json"), (b"{}", "text/plain")]:
                with self.subTest(kind=kind), self.assertRaises(Rejected):
                    post("/api/analyze", kind, raw_body, {}, Rejected)
            analyze.assert_not_called()
            fetch.assert_not_called()
