import io
import json
import unittest
from pathlib import Path
from backend.agent import analyze
from backend.mcp import serve
from backend.mcp_client import analyze_with_mcp


def example():
    return json.loads((Path(__file__).resolve().parents[1] / "examples/issue.json").read_text())


class Agent(unittest.TestCase):
    def test_example_client_connects_to_bundled_server(self):
        data = example()
        result = analyze_with_mcp(data)
        self.assertEqual(result["path"], "greeting.py")
        self.assertEqual(result["before"], data["files"]["greeting.py"])
        self.assertIn("+    return 'Hello'", result["patch"])
        self.assertEqual(result["testStatus"], "NOT_RUN")
        self.assertFalse(result["remoteWrites"])

    def test_patch(self):
        data = example()
        result = analyze(data)
        self.assertEqual(result["path"], "greeting.py")
        self.assertIn("+    return 'Hello'", result["patch"])
        self.assertIn("'Helo'", data["files"]["greeting.py"])

    def test_mcp(self):
        calls = [("initialize", {}), ("tools/list", {}), ("tools/call", {"name": "analyze_issue", "arguments": example()})]
        stream = io.BytesIO(b"".join((json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params}) + "\n").encode() for i, (method, params) in enumerate(calls, 1)))
        out = io.StringIO()
        serve(stream, out)
        init, tools, call = [json.loads(line)["result"] for line in out.getvalue().splitlines()]
        self.assertEqual(init["protocolVersion"], "2025-06-18")
        self.assertEqual(tools["tools"][0]["name"], "analyze_issue")
        self.assertEqual(json.loads(call["content"][0]["text"])["path"], "greeting.py")
