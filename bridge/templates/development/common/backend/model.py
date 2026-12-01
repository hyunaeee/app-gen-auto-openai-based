"""Use only the generated project's own server-side API credentials."""
import json
import os
import re
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # A different endpoint must not receive the API bearer credential.


def respond(instructions, content):
    key, model = os.getenv("OPENAI_API_KEY"), os.getenv("OPENAI_MODEL")
    if not key or not model:
        raise ValueError("이 프로젝트 전용 OPENAI_API_KEY와 OPENAI_MODEL이 필요합니다.")
    payload = json.dumps(content, ensure_ascii=False)
    if re.search(r"-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-|svcacct-)?[\w-]{25,}|gh[pousr]_\w{24,}|github_pat_\w{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b", payload):
        raise ValueError("전송할 내용에서 자격증명이나 개인키를 지우세요.")
    req = urllib.request.Request("https://api.openai.com/v1/responses", method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
        data=json.dumps({"model": model, "store": False, "max_output_tokens": 1500,
                         "instructions": instructions, "input": payload}).encode())
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with client.open(req, timeout=25) as result:
        doc = json.loads(result.read(120000))
    if doc.get("status") != "completed":
        raise ValueError("모델이 응답을 마치지 못했습니다.")
    out = "".join(part["text"] for item in doc.get("output", []) for part in item.get("content", [])
                  if part.get("type") == "output_text" and isinstance(part.get("text"), str))
    if not out.strip():
        raise ValueError("모델이 빈 응답을 보냈습니다.")
    return out
