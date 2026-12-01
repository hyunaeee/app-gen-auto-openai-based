import json
import os
from pathlib import Path
from urllib.parse import quote


def publish(session, manifest, bundle, version):
    package = quote(manifest["packageName"], safe="")
    track = manifest["track"]
    if track not in ("internal", "production"):
        raise ValueError("Unknown Google Play track")
    root = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{package}/edits"

    def call(method, url, **kwargs):
        result = session.request(method, url, timeout=180, **kwargs)
        if not result.ok:
            raise RuntimeError(f"Google Play returned HTTP {result.status_code}: {result.text[:1600]}")
        return result.json() if result.content else {}

    edit = call("POST", root, json={})["id"]
    url = f"{root}/{quote(edit, safe='')}"
    try:
        current = call("GET", f"{url}/tracks/{track}")
        for release in current.get("releases", []):
            if release.get("status") in ("inProgress", "halted", "draft"):
                raise ValueError("Finish the open release in this Play track before submitting")
            if any(int(code) >= version for code in release.get("versionCodes", [])):
                raise ValueError("Set PLAY_VERSION_BASE above the highest previous version code")
        upload = url.replace(".com/androidpublisher/", ".com/upload/androidpublisher/") + "/bundles"
        with bundle.open("rb") as data:
            received = call("POST", upload, params={"uploadType": "media"}, data=data,
                            headers={"Content-Type": "application/octet-stream"})
        if int(received["versionCode"]) != version:
            raise ValueError("The returned version code differs from the signed bundle")
        call("PUT", f"{url}/tracks/{track}", json={"track": track, "releases": [
            {"status": "completed", "versionCodes": [str(version)]}
        ]})
        call("POST", f"{url}:commit")
    except Exception:
        # Never undo an already committed release. An unused edit may safely expire.
        try:
            session.request("DELETE", url, timeout=30)
        except Exception:
            pass
        raise


if __name__ == "__main__":
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2.service_account import Credentials
    info = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
    credentials = Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    publish(AuthorizedSession(credentials), json.loads(Path(".naoner/release.json").read_text()),
            Path("app/build/outputs/bundle/release/app-release.aab"), int(os.environ["ANDROID_VERSION_CODE"]))
