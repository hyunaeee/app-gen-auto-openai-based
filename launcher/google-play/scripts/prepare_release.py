import hashlib
import json
import os
import re
from pathlib import Path
from xml.etree import ElementTree as ET


def prepare(root, env):
    manifest = json.loads((root / ".naoner/release.json").read_text(encoding="utf-8"))
    app_id = manifest["packageName"]
    if not re.fullmatch(r"[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+", app_id):
        raise ValueError("Invalid Android application ID")
    if manifest["track"] not in ("internal", "production"):
        raise ValueError("Invalid Google Play track")
    content = manifest["html"].encode("utf-8")
    if hashlib.sha256(content).hexdigest() != manifest["sourceHash"]:
        raise ValueError("The app does not match its reviewed source hash")
    # A rerun needs a fresh code if the earlier upload reached Play before CI lost its response.
    attempt = int(env["GITHUB_RUN_ATTEMPT"])
    run_number = int(env["GITHUB_RUN_NUMBER"])
    base = int(env.get("PLAY_VERSION_BASE") or "0")
    if not (0 < attempt < 100 and run_number > 0 and base >= 0):
        raise ValueError("Invalid version sequence")
    version = base + 100 * run_number + attempt
    if version > 2_100_000_000:
        raise ValueError("versionCode exceeds the Android limit")
    main = root / "app/src/main"
    (main / "assets").mkdir(parents=True, exist_ok=True)
    (main / "assets/index.html").write_bytes(content)
    (main / "res/values").mkdir(parents=True, exist_ok=True)
    strings = ET.Element("resources")
    label = str(manifest.get("appName") or app_id).strip()[:80]
    # Android resource strings interpret quotes, backslashes and references after XML parsing.
    label = label.replace("\\", "\\\\").replace('"', '\\"').replace("'", "\\'").replace("\n", " ")
    ET.SubElement(strings, "string", name="app_name", formatted="false").text = '"' + label + '"'
    ET.ElementTree(strings).write(main / "res/values/strings.xml", encoding="utf-8", xml_declaration=True)
    return version


if __name__ == "__main__":
    version = prepare(Path.cwd(), os.environ)
    with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as output:
        print(f"ANDROID_VERSION_CODE={version}", file=output)
