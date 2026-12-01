import json
from .agent import analyze


def post(route, kind, body, headers, reject):
    if route != "/api/analyze":
        raise reject(404, "경로를 찾을 수 없습니다.")
    if kind != "application/json":
        raise reject(415, "JSON 본문이 필요합니다.")
    try:
        return 200, analyze(json.loads(body))
    except ValueError as error:
        raise reject(400, str(error))
