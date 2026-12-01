"""Read an Issue snapshot or propose a patch without writing to the repository."""
import json

from .agent import analyze, validate
from .github_source import GitHubSourceError, fetch_issue_snapshot
from .model import ModelError


def credential(headers, name, reject):
    value = headers.get(name)
    if value is not None and (not 1 <= len(value) <= 1024 or
                              not value.isascii() or not value.isprintable() or " " in value):
        raise reject(400, "키나 토큰에 공백 또는 잘못된 문자가 있습니다.")
    return value


def post(route, kind, body, headers, reject):
    if route not in {"/api/analyze", "/api/github-issue"}:
        raise reject(404, "경로를 찾을 수 없습니다.")
    if kind != "application/json":
        raise reject(415, "JSON 본문이 필요합니다.")
    try:
        data = json.loads(body)
    except (ValueError, UnicodeError):
        raise reject(400, "요청 본문을 JSON으로 읽을 수 없습니다.")
    if not isinstance(data, dict):
        raise reject(400, "JSON 객체를 입력하세요.")

    if route == "/api/github-issue":
        token = credential(headers, "X-GitHub-Token", reject)
        try:
            return 200, fetch_issue_snapshot(data.get("issueUrl"), data.get("paths"), token=token)
        except GitHubSourceError as error:
            raise reject(400, str(error))

    allow_model = data.get("allowModel", False)
    if not isinstance(allow_model, bool):
        raise reject(400, "allowModel에는 true 또는 false를 입력하세요.")
    if not allow_model:
        try:
            return 200, analyze(data)
        except ValueError as error:
            raise reject(400, str(error))

    key = credential(headers, "X-OpenAI-Key", reject)
    model = data.get("model")
    if not key or not isinstance(model, str) or not model.strip():
        raise reject(400, "본인의 OpenAI API 키와 사용할 모델 ID를 입력하세요.")
    try:
        validate(data)
    except ValueError as error:
        raise reject(400, str(error))
    try:
        return 200, analyze(data, use_model=True, api_key=key, model=model.strip())
    except ModelError as error:
        raise reject(422, str(error))
    except (ValueError, KeyError, TypeError):
        raise reject(422, "수정안을 만들지 못했습니다. 모델 ID, 전송할 파일과 Issue 본문을 확인하세요.")
