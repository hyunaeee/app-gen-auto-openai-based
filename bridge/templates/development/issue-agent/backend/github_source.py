"""Read a GitHub issue and selected text blobs from one immutable repository revision."""
import base64
import binascii
import hashlib
import json
import re
import time
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


class GitHubSourceError(ValueError):
    pass


ISSUE_PATH = re.compile(r"/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})/([a-zA-Z0-9_.-]{1,100})/issues/([1-9][0-9]{0,12})/?")
_EXTENSIONS = "py|js|mjs|cjs|ts|jsx|tsx|css|html|vue|svelte|go|rs|java|kt|swift|rb|c|h|cpp|hpp|cs|txt|md"
# Windows treats device names as reserved even when an extension follows the name.
_NON_DEVICE = r"(?!(?i:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:[./]|$))"
_COMPONENT = _NON_DEVICE + r"[A-Za-z0-9_][\w-]*(?:\.[\w-]+)*"
SOURCE_PATH = re.compile(rf"(?:{_COMPONENT}/)*{_COMPONENT}\.(?i:{_EXTENSIONS})")
EXCLUDED_DIRS = {"node_modules", "vendor", "dist", "build", "coverage", "venv", "site-packages", "__pycache__"}
SENSITIVE_NAME = re.compile(r"(?:^|[/_.-])(?:credentials?|secrets?|passwords?|passwd|tokens?|private[_-]?keys?|api[_-]?keys?|service[_-]?accounts?|id_(?:rsa|ed25519|dsa|ecdsa)|pem|pfx|keystore|kubeconfig|env)(?:$|[/_.-])", re.I)
SENSITIVE_TEXT = re.compile(r"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})")
MAX_FILES = 8
MAX_FILE_BYTES = 40000
MAX_TOTAL_BYTES = 180000


def _parse_issue(url):
    if not isinstance(url, str) or len(url) > 2048 or re.search(r"[\s\\\x00-\x1f\x7f]", url):
        raise GitHubSourceError("GitHub Issue URL을 확인하세요.")
    try:
        parts = urlsplit(url)
    except ValueError:
        raise GitHubSourceError("GitHub Issue URL을 확인하세요.") from None
    match = ISSUE_PATH.fullmatch(parts.path)
    if parts.scheme != "https" or parts.netloc.lower() != "github.com" or not match or match[2] in {".", ".."}:
        raise GitHubSourceError("https://github.com/소유자/저장소/issues/번호 형식의 URL을 입력하세요.")
    return match[1] + "/" + match[2], match[3]


def _safe_path(path):
    return (isinstance(path, str) and len(path) <= 160 and SOURCE_PATH.fullmatch(path) is not None
            and not EXCLUDED_DIRS.intersection(path.lower().split("/")[:-1]) and not SENSITIVE_NAME.search(path))


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class _GitHub:
    def __init__(self, repository, token):
        self.base = "https://api.github.com/repos/" + repository
        self.headers = {"Accept": "application/vnd.github+json", "User-Agent": "MO-Issue-Agent", "X-GitHub-Api-Version": "2022-11-28"}
        if token:
            if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,512}", token):
                raise GitHubSourceError("GitHub 토큰 형식을 확인하세요.")
            self.headers["Authorization"] = "Bearer " + token
        self.opener = build_opener(ProxyHandler({}), _NoRedirect())
        self.deadline = time.monotonic() + 25
        self.remaining = 40

    def get(self, suffix, limit=512000):
        remaining_time = self.deadline - time.monotonic()
        if self.remaining <= 0 or remaining_time <= 0:
            raise GitHubSourceError("GitHub 조회 한도를 넘었습니다. 가져올 파일 경로를 줄여 주세요.")
        self.remaining -= 1
        request = Request(self.base + suffix, headers=self.headers, method="GET")
        try:
            with self.opener.open(request, timeout=min(5, remaining_time)) as response:
                raw = bytearray()
                while len(raw) <= limit:
                    if time.monotonic() >= self.deadline:
                        raise GitHubSourceError("GitHub 응답 시간이 초과됐습니다. 잠시 후 다시 시도하세요.")
                    chunk = response.read1(min(65536, limit + 1 - len(raw)))
                    if not chunk:
                        break
                    raw.extend(chunk)
                if len(raw) > limit:
                    raise GitHubSourceError("GitHub 응답이 너무 큽니다. 가져올 파일 경로를 직접 지정하세요.")
            data = json.loads(raw)
        except HTTPError as exc:
            code = exc.code
            limited = code == 429 or (code == 403 and (exc.headers.get("X-RateLimit-Remaining") == "0" or exc.headers.get("Retry-After")))
            exc.close()
            if limited:
                raise GitHubSourceError("GitHub 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.") from None
            if code in (401, 403, 404):
                raise GitHubSourceError(f"GitHub 조회에 실패했습니다 (HTTP {code}). Issue URL과 저장소 읽기 권한을 확인하세요.") from None
            raise GitHubSourceError(f"GitHub 요청에 실패했습니다 (HTTP {code}).") from None
        except (URLError, OSError, HTTPException):
            raise GitHubSourceError("GitHub에 연결하지 못했습니다. 잠시 후 다시 시도하세요.") from None
        except (UnicodeError, json.JSONDecodeError, RecursionError):
            raise GitHubSourceError("GitHub 응답을 읽지 못했습니다.") from None
        if not isinstance(data, dict):
            raise GitHubSourceError("GitHub 응답 형식을 확인하지 못했습니다.")
        return data


def _sha(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{40}", value):
        raise GitHubSourceError("GitHub에서 보낸 커밋 또는 파일 식별자를 확인하지 못했습니다.")
    return value


def _tree(api, tree_sha, recursive=False):
    suffix = "?recursive=1" if recursive else ""
    tree = api.get("/git/trees/" + _sha(tree_sha) + suffix, limit=8000000)
    if tree.get("sha") != tree_sha or not isinstance(tree.get("tree"), list):
        raise GitHubSourceError("GitHub 파일 목록을 확인하지 못했습니다.")
    return tree


def _regular(entry):
    return (entry.get("type") == "blob" and entry.get("mode") in ("100644", "100755")
            and isinstance(entry.get("size"), int) and 0 <= entry["size"] <= MAX_FILE_BYTES)


def _requested_entries(api, tree_sha, paths):
    # Walk ordinary Git trees to avoid following a symlink in any path component.
    cache: dict = {}
    selected = []
    for path in paths:
        current = tree_sha
        parts = path.split("/")
        for index, part in enumerate(parts):
            if current not in cache:
                tree = _tree(api, current)
                cache[current] = {item.get("path"): item for item in tree["tree"] if isinstance(item, dict)}
            entry = cache[current].get(part, {})
            if index + 1 == len(parts) and _regular(entry):
                selected.append((path, entry))
            elif index + 1 < len(parts) and entry.get("type") == "tree" and entry.get("mode") == "040000":
                current = _sha(entry.get("sha"))
            else:
                raise GitHubSourceError(f"이 경로에서 읽을 수 있는 소스 파일을 찾지 못했습니다 ({path}).")
    return selected


def _rank(entries, issue_text):
    words = set(re.findall(r"[a-z0-9]{2,}", issue_text.lower()))
    mentions = {word.strip("./") for word in re.findall(r"[\w./-]+", issue_text)}

    def relevance(item):
        path = item[0]
        bare = path.rsplit("/", 1)[-1]
        terms = set(re.findall(r"[a-z0-9]{2,}", path.lower().rsplit(".", 1)[0]))
        return (path not in mentions, bare not in mentions, -len(terms & words),
                bare.lower() != "readme.md", path.count("/"), path)

    return sorted(entries, key=relevance)


def _read_blob(api, entry):
    sha = _sha(entry.get("sha"))
    data = api.get("/git/blobs/" + sha, limit=64000)
    content = data.get("content")
    if data.get("sha") != sha or data.get("encoding") != "base64" or not isinstance(content, str):
        raise GitHubSourceError("GitHub 파일 응답을 확인하지 못했습니다.")
    try:
        raw = base64.b64decode("".join(content.split()), validate=True)
    except (ValueError, binascii.Error):
        raise GitHubSourceError("GitHub 파일 내용을 해독하지 못했습니다.") from None
    if len(raw) != entry["size"] or hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest() != sha:
        raise GitHubSourceError("받은 파일이 GitHub 커밋의 내용과 일치하지 않습니다.")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return None
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", text) or SENSITIVE_TEXT.search(text):
        return None
    return text


def fetch_issue_snapshot(issue_url, paths=None, *, token=None):
    """Import the issue and up to eight source files. No other URL or credential is used."""
    repo, number = _parse_issue(issue_url)
    if paths is not None and (not isinstance(paths, list) or len(paths) > MAX_FILES or not all(_safe_path(path) for path in paths)):
        raise GitHubSourceError("지원하는 소스 파일의 상대 경로를 최대 8개까지 입력하세요.")
    api = _GitHub(repo, token)
    remote = api.get("/issues/" + number)
    if "pull_request" in remote:
        raise GitHubSourceError("Pull Request 링크입니다. 분석할 Issue의 URL을 입력하세요.")
    title, body = remote.get("title"), remote.get("body")
    body = "" if body is None else body
    if not isinstance(title, str) or not title.strip() or not isinstance(body, str):
        raise GitHubSourceError("GitHub Issue의 제목과 본문을 읽지 못했습니다.")
    warnings = []
    if len(title) > 250 or len(body) > 8000:
        warnings.append("Issue 제목은 250자, 본문은 8,000자까지 가져왔습니다.")
    issue = {"title": title[:250], "body": body[:8000]}
    branch = api.get("").get("default_branch")
    if not isinstance(branch, str) or not branch or len(branch) > 255 or any(p in {"", ".", ".."} for p in branch.split("/")):
        raise GitHubSourceError("저장소의 기본 브랜치를 확인하지 못했습니다.")
    branch_data = api.get("/branches/" + quote(branch, safe=""))
    try:
        head = branch_data["commit"]
        commit = _sha(head["sha"])
        tree_sha = _sha(head["commit"]["tree"]["sha"])
    except (KeyError, TypeError):
        raise GitHubSourceError("기본 브랜치의 커밋을 읽지 못했습니다.") from None
    if paths:
        entries = _requested_entries(api, tree_sha, dict.fromkeys(paths))
    else:
        tree = _tree(api, tree_sha, recursive=True)
        if tree.get("truncated"):
            warnings.append("GitHub가 파일 목록의 일부만 반환했습니다. 빠진 파일은 경로를 직접 지정하세요.")
        eligible = [(item["path"], item) for item in tree["tree"] if isinstance(item, dict) and _safe_path(item.get("path")) and _regular(item)]
        entries = _rank(eligible, issue["title"] + "\n" + issue["body"])
    files: dict[str, str] = {}
    total = 0
    # A few high-ranked blobs may be binary or contain keys despite their filenames.
    attempts = 0
    for path, entry in entries:
        if len(files) >= MAX_FILES or attempts >= MAX_FILES * 2:
            break
        if total + entry["size"] > MAX_TOTAL_BYTES:
            if paths:
                raise GitHubSourceError("선택한 파일이 180,000바이트를 넘었습니다. 경로를 줄여 주세요.")
            continue
        attempts += 1
        content = _read_blob(api, entry)
        if content is None:
            if paths:
                raise GitHubSourceError(f"일반 텍스트로 가져올 수 없는 파일입니다 ({path}).")
            continue
        files[path] = content
        total += entry["size"]
    if not files:
        raise GitHubSourceError("가져올 수 있는 텍스트 파일이 없습니다. 40,000바이트 이하의 지원 파일 경로를 확인하세요.")
    omitted = len(entries) - len(files)
    if omitted:
        warnings.append(f"후보 파일 중 {omitted}개를 제외했습니다. 필요한 파일은 경로를 직접 지정하세요.")
    return {"issue": issue, "files": files, "source": {
        "issueUrl": f"https://github.com/{repo}/issues/{number}", "repository": repo, "branch": branch,
        "commit": commit, "paths": list(files), "truncated": bool(warnings), "omittedCount": omitted, "warnings": warnings,
    }}
