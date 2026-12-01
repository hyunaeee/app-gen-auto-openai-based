"""MCP stdio tool server (protocol revision 2025-06-18)."""
import json
import sys
from .agent import analyze

TOOL = {"name": "analyze_issue", "description": "Propose a local source patch from an issue and explicit source snapshot.",
        "inputSchema": {"type": "object", "properties": {"issue": {"type": "object"},
                        "files": {"type": "object", "additionalProperties": {"type": "string"}}}, "required": ["issue", "files"]},
        "annotations": {"readOnlyHint": True, "openWorldHint": False}}


def serve(input_stream, output_stream):
    initialized = False
    while True:
        line = input_stream.readline(2 * 1024 * 1024 + 1)
        if not line or len(line) > 2 * 1024 * 1024:
            break
        identifier = None
        response: dict[str, object]
        try:
            msg = json.loads(line)
            if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
                raise ValueError("Invalid Request")
            identifier, method = msg.get("id"), msg.get("method")
            if identifier is None:
                continue
            result: dict[str, object] = {}
            error: dict[str, object] | None = None
            if method == "initialize":
                initialized = True
                result = {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}},
                          "serverInfo": {"name": "issue-agent", "version": "1.0.0"}}
            elif not initialized:
                error = {"code": -32002, "message": "Initialize first"}
            elif method == "tools/list":
                result = {"tools": [TOOL]}
            elif method == "tools/call" and msg.get("params", {}).get("name") == TOOL["name"]:
                try:
                    value = analyze(msg["params"].get("arguments"))
                    result = {"content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}]}
                except ValueError as exc:
                    result = {"isError": True, "content": [{"type": "text", "text": str(exc)}]}
            elif method != "ping":
                error = {"code": -32601, "message": "Method or tool unavailable"}
            response = {"jsonrpc": "2.0", "id": identifier}
            if error is not None:
                response["error"] = error
            else:
                response["result"] = result
        except (AttributeError, TypeError, ValueError):
            response = {"jsonrpc": "2.0", "id": identifier, "error": {"code": -32600, "message": "Invalid request"}}
        print(json.dumps(response, ensure_ascii=True), file=output_stream, flush=True)


if __name__ == "__main__":
    serve(sys.stdin.buffer, sys.stdout)
