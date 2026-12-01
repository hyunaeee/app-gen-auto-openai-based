"""Use only the generated project's own server-side API credentials."""
import json
import os
import re
import urllib.error
import urllib.request


class ModelError(ValueError):
    """A diagnostic that can be shown without exposing request credentials or provider data."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # A different endpoint must not receive the API bearer credential.


def respond(instructions, content, *, api_key=None, model=None, output_format=None):
    key = os.getenv("OPENAI_API_KEY") if api_key is None else api_key
    model = os.getenv("OPENAI_MODEL") if model is None else model
    if not isinstance(key, str) or not re.fullmatch(r"[!-~]{1,1024}", key):
        raise ModelError("본인의 OpenAI API 키를 입력하세요.")
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,199}", model):
        raise ModelError("사용할 OpenAI 모델 ID를 확인하세요.")
    payload = json.dumps(content, ensure_ascii=False)
    if re.search(r"-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-(?:proj-|svcacct-)?[\w-]{25,}|gh[pousr]_\w{24,}|github_pat_\w{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b", payload):
        raise ModelError("전송할 내용에서 자격증명이나 개인키를 지우세요.")
    body = {"model": model, "store": False, "max_output_tokens": 1500, "instructions": instructions, "input": payload}
    if output_format:
        body["text"] = {"format": output_format}
    req = urllib.request.Request("https://api.openai.com/v1/responses", method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"}, data=json.dumps(body).encode())
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with client.open(req, timeout=25) as result:
            doc = json.loads(result.read(120000))
    except urllib.error.HTTPError as error:
        messages = {400: "모델이 요청 형식을 지원하는지, 입력이 모델 한도 안에 드는지 확인하세요.",
                    401: "OpenAI API 키를 확인하세요.", 403: "이 키로 모델을 사용할 수 있는지 확인하세요.",
                    404: "계정에서 사용할 수 있는 모델 ID를 확인하세요.", 429: "OpenAI 사용 한도와 잔액을 확인한 뒤 다시 시도하세요."}
        error.close()
        raise ModelError(messages.get(error.code, "OpenAI가 요청을 처리하지 못했습니다.")) from None
    except (OSError, ValueError):
        raise ModelError("OpenAI 응답을 읽지 못했습니다. 잠시 뒤 다시 시도하세요.") from None
    if not isinstance(doc, dict):
        raise ModelError("OpenAI 응답 형식을 읽지 못했습니다.")
    if doc.get("status") != "completed":
        raise ModelError("모델이 응답을 마치지 못했습니다.")
    items = doc.get("output")
    if not isinstance(items, list):
        raise ModelError("OpenAI 응답 형식을 읽지 못했습니다.")
    out = "".join(part["text"] for item in items if isinstance(item, dict) and isinstance(item.get("content"), list)
                  for part in item["content"] if isinstance(part, dict) and part.get("type") == "output_text"
                  and isinstance(part.get("text"), str))
    if not out.strip():
        raise ModelError("모델이 빈 응답을 보냈습니다.")
    return out
