"""Independent HTTP acceptance probe. The container only shares loopback with the app."""
import json
import secrets
import urllib.error
import urllib.request


def pdf(texts):
    # Generate a valid PDF with distinct page objects, font, streams and xref.
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
               ("<< /Type /Pages /Count %d /Kids [%s] >>" % (len(texts), " ".join("%d 0 R" % (4 + i * 2) for i in range(len(texts))))).encode(),
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    for i, text in enumerate(texts):
        contents = ("BT /F1 12 Tf 24 90 Td (" + text + ") Tj ET").encode()
        objects.extend([("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>" % (5 + i * 2)).encode(),
                        ("<< /Length %d >>\nstream\n" % len(contents)).encode() + contents + b"\nendstream"])
    content = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, obj in enumerate(objects, 1):
        offsets.append(len(content))
        content.extend(f"{number} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(content)
    content.extend(f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        content.extend(f"{offset:010d} 00000 n \n".encode())
    content.extend(f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode())
    return bytes(content)


def request(path, body, kind, key=None):
    headers = {"Content-Type": kind}
    if key:
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request("http://127.0.0.1:8000" + path, data=body, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=10) as result:
            return result.status, json.load(result)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


suffix = secrets.token_hex(5)
source = f"The orchard access phrase is marigold-{suffix}."
status, doc = request("/api/documents", pdf(["The gallery closes on Sunday.", source]), "application/pdf")
assert status == 201 and doc["pages"] == 2 and len(doc["accessToken"]) >= 24, "PDF upload"
bad, _ = request("/api/documents", b"unrelated file", "application/pdf")
assert bad in {400, 415, 422}, "unsupported upload rejected"
body = {"documentId": doc["documentId"], "question": "What is the orchard access phrase?"}
ask = lambda b, key: request("/api/questions", json.dumps(b).encode(), "application/json", key)
status, found = ask(body, doc["accessToken"])
assert status == 200 and found["found"] and suffix in found["answer"], "answer must use this uploaded PDF"
assert any(c["page"] == 2 and suffix in c["text"] for c in found["citations"]), "citation must point to page two"
status, missing = ask({**body, "question": "quasar velocity?"}, doc["accessToken"])
assert status == 200 and missing["found"] is False and not missing["citations"], "unsupported answer"
other_status, other = request("/api/documents", pdf(["Another document."]), "application/pdf")
assert other_status == 201
for token in [None, other["accessToken"]]:
    denied, response = ask(body, token)
    assert denied in {401, 403, 404} and suffix not in str(response), "document isolation"
print(json.dumps({"passed": ["pdf-upload", "pdf-citation", "pdf-missing", "pdf-access"]}))
