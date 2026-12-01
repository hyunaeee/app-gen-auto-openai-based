"""Exercise a new maintenance issue, reproduce the failure, then test the exact edit."""
import json
import secrets
import subprocess
import sys
import urllib.error
import urllib.request


def analyze(body):
    req = urllib.request.Request("http://127.0.0.1:8000/api/analyze", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=8) as result:
            return result.status, json.load(result)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


mark = secrets.token_hex(5)
before = "def label():\n    return 'cat-" + mark + "'\n"
after = before.replace("cat-", "cats-")
expected = "assert label() == 'cats-" + mark + "'"
body = {"issue": {"title": "Pluralize the inventory label", "body": "Replace `cat-" + mark + "` with `cats-" + mark + "`."},
        "files": {"src/labels.py": before, "src/other.py": "def unrelated():\n    return 12\n"}}
status, result = analyze(body)
assert status == 200 and result["requirement"] == body["issue"]["title"] and result["path"] == "src/labels.py"
assert result["before"] == before and result["after"] == after, "exact edit"
assert "--- a/src/labels.py" in result["patch"] and ("+    return 'cats-" + mark) in result["patch"], "unified patch"
# Only the exact independently constructed benign fixture is ever executed.
def check(source):
    return subprocess.run([sys.executable, "-I", "-c", source + expected], capture_output=True, timeout=3).returncode


assert check(before) != 0 and check(result["after"]) == 0, "regression check"
assert result["remoteWrites"] is False and result["testStatus"] == "NOT_RUN", "proposal must not claim final application"
again, repeated = analyze(body)
assert again == 200 and repeated["before"] == before and repeated["patch"] == result["patch"]
status, invalid = analyze({**body, "files": {"../labels.py": before}})
assert status == 400 and "patch" not in invalid
print(json.dumps({"passed": ["issue-input", "issue-patch", "issue-regression", "issue-readonly"]}))
