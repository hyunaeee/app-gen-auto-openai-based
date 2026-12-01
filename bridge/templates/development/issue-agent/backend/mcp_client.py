"""Call this project's bundled Issue tool over a local MCP stdio connection."""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from threading import Timer
from .agent import validate

LIMIT = 2 * 1024 * 1024
ROOT = Path(__file__).resolve().parents[1]
REVISION = "2025-06-18"
START_SERVER = "import sys; sys.path.insert(0, sys.argv[1]); from backend.mcp import serve; serve(sys.stdin.buffer, sys.stdout)"


def analyze_with_mcp(data):
    files, title, body = validate(data)
    payload = {"files": files, "issue": {"title": title, "body": body}}
    env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR") if key in os.environ}
    # Fixed local entry point. The server receives neither the client's API
    # keys nor an executable, command arguments or endpoint from the snapshot.
    with subprocess.Popen([sys.executable, "-I", "-S", "-B", "-c", START_SERVER, str(ROOT)], cwd=ROOT, env=env,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as server:
        incoming, outgoing = server.stdout, server.stdin
        assert incoming is not None and outgoing is not None
        watchdog = Timer(10, server.kill)
        watchdog.daemon = True
        watchdog.start()

        def exchange(method, params, identifier=None):
            msg = {"jsonrpc": "2.0", "method": method, "params": params}
            if identifier is not None:
                msg["id"] = identifier
            line = json.dumps(msg, ensure_ascii=False).encode() + b"\n"
            if len(line) > LIMIT:
                raise ValueError("MCP 요청이 2 MiB를 넘었습니다.")
            outgoing.write(line)
            outgoing.flush()
            if identifier is None:
                return {}
            raw = incoming.readline(LIMIT + 1)
            if not raw.endswith(b"\n") or len(raw) > LIMIT:
                raise ValueError("MCP 응답이 끊겼거나 2 MiB를 넘었습니다.")
            response = json.loads(raw)
            if not isinstance(response, dict) or response.get("jsonrpc") != "2.0" or response.get("id") != identifier:
                raise ValueError("MCP 응답의 요청 번호나 형식이 맞지 않습니다.")
            result = response.get("result")
            if "error" in response or not isinstance(result, dict):
                raise ValueError("MCP 서버가 요청을 거절했습니다.")
            return result

        try:
            init = exchange("initialize", {"protocolVersion": REVISION, "capabilities": {},
                            "clientInfo": {"name": "issue-example-client", "version": "1.0.0"}}, 1)
            if init.get("protocolVersion") != REVISION or "tools" not in init.get("capabilities", {}):
                raise ValueError("MCP 서버의 버전이나 도구 목록을 확인하세요.")
            exchange("notifications/initialized", {})
            listing = exchange("tools/list", {}, 2)
            if not any(tool.get("name") == "analyze_issue" for tool in listing.get("tools", [])):
                raise ValueError("analyze_issue 도구를 찾지 못했습니다.")
            reply = exchange("tools/call", {"name": "analyze_issue", "arguments": payload}, 3)
            content = reply.get("content", [])
            if reply.get("isError") or len(content) != 1 or content[0].get("type") != "text":
                raise ValueError("Issue에서 수정안을 생성하지 못했습니다.")
            result = json.loads(content[0]["text"])
            if not isinstance(result, dict) or not isinstance(result.get("patch"), str):
                raise ValueError("MCP 도구가 수정안을 반환하지 않았습니다.")
            outgoing.close()
            if server.wait(timeout=2) != 0:
                raise ValueError("MCP 서버가 처리 중 종료되었습니다.")
            return result
        finally:
            if server.poll() is None:
                server.kill()
            watchdog.cancel()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Local Issue and source snapshot JSON.")
    args = parser.parse_args()
    try:
        if not args.snapshot.is_file():
            raise ValueError("Issue와 소스가 담긴 JSON 파일을 선택하세요.")
        with args.snapshot.open("rb") as source:
            raw = source.read(LIMIT + 1)
        if len(raw) > LIMIT:
            raise ValueError("스냅샷은 2 MiB까지 받습니다.")
        print(json.dumps(analyze_with_mcp(json.loads(raw)), indent=2, ensure_ascii=True))
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        parser.exit(1, str(exc) + "\n")
