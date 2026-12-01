"""Read a text PDF in a short-lived process without executing embedded actions."""
import io
import json
import sys
from pathlib import Path


def pages(data):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "vendor/site"))
    from pypdf import PdfReader

    if not data.startswith(b"%PDF-"):
        raise ValueError("PDF 파일을 올려 주세요.")
    reader = PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted or len(reader.pages) > 100:
        raise ValueError("암호가 없는 PDF를 100쪽 이내로 올려 주세요.")
    result = []
    total = 0
    for page in reader.pages:
        text = " ".join((page.extract_text() or "").split())
        total += len(text)
        if total > 160000:
            raise ValueError("추출한 글이 16만 자를 넘었습니다.")
        result.append(text)
    if not any(result):
        raise ValueError("글자를 읽을 수 없습니다. 스캔 문서는 OCR을 먼저 실행하세요.")
    return result


if __name__ == "__main__":
    try:
        if sys.platform.startswith("linux"):
            import resource
            resource.setrlimit(resource.RLIMIT_AS, (192 << 20, 192 << 20))
            resource.setrlimit(resource.RLIMIT_CPU, (6, 6))
        data = sys.stdin.buffer.read(2 * 1024 * 1024 + 1)
        print(json.dumps(pages(data)))
    except Exception:
        raise SystemExit(1)
