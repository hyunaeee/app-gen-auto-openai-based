import io
import json
import os
import sys
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from backend import cli
from backend.agent import analyze
from backend.model import ModelError, respond


class PersonalModel(unittest.TestCase):
    def test_freeform_uses_only_selected_key_model_and_reviewed_files(self):
        snapshot = {"issue": {"title": "Correct the spelling in the greeting"},
                    "files": {"greeting.py": "greeting = 'Helo'\n"},
                    "source": {"private_metadata": "keep-local"}}
        edit = {"path": "greeting.py", "old": "Helo", "new": "Hello"}
        remote = {"status": "completed", "output": [{"content": [{"type": "output_text", "text": json.dumps(edit)}]}]}
        with patch.dict(os.environ, {"OPENAI_API_KEY": "other-key", "OPENAI_MODEL": "other-model"}), \
                patch("backend.model.urllib.request.build_opener") as opener:
            opener.return_value.open.return_value = io.BytesIO(json.dumps(remote).encode())
            result = analyze(snapshot, use_model=True, api_key="selected-key", model="selected-model")
            request = opener.return_value.open.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.openai.com/v1/responses")
        self.assertEqual(request.get_header("Authorization"), "Bearer selected-key")
        body = json.loads(request.data)
        self.assertEqual(body["model"], "selected-model")
        self.assertFalse(body["store"])
        self.assertTrue(body["text"]["format"]["strict"])
        self.assertEqual(json.loads(body["input"]), {"title": snapshot["issue"]["title"], "body": "", "files": snapshot["files"]})
        self.assertNotIn("selected-key", json.dumps(result))
        self.assertEqual(result["after"], "greeting = 'Hello'\n")

    def test_empty_explicit_key_never_uses_environment_key(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": "other-key"}), \
                patch("backend.model.urllib.request.build_opener") as opener:
            with self.assertRaises(ModelError):
                respond("Review", {}, api_key="", model="my-model")
            opener.assert_not_called()

    def test_cli_url_fetches_preview_without_openai(self):
        url = "https://github.com/example/project/issues/123"
        snapshot = {"issue": {"title": "Greeting"}, "source": {"commit": "1" * 40}, "files": {"greeting.py": "hello"}}
        with patch.object(sys, "argv", ["cli", url, "--file", "greeting.py"]), \
                patch.dict(os.environ, {"GITHUB_TOKEN": "reader-token"}), \
                patch.object(cli, "fetch_issue_snapshot", return_value=snapshot) as fetch, \
                patch.object(cli, "analyze") as model, redirect_stdout(io.StringIO()) as out:
            cli.main()
        self.assertEqual(json.loads(out.getvalue()), snapshot)
        fetch.assert_called_once_with(url, ["greeting.py"], token="reader-token")
        model.assert_not_called()
