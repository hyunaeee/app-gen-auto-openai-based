"""Exercise the template's Google Play transaction using a local HTTP double."""
import importlib.util
import tempfile
import unittest
from pathlib import Path

template = Path(__file__).resolve().parents[1] / "launcher/google-play/scripts/submit_play.py"
spec = importlib.util.spec_from_file_location("naoner_submit_play", template)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Reply:
    def __init__(self, data, status=200):
        self.data, self.status_code, self.ok = data, status, status < 400
        self.content = b"json" if data else b""
        self.text = "fixture"

    def json(self):
        return self.data


class Play:
    def __init__(self, releases=None, returned_version=203):
        self.releases, self.version = releases or [], returned_version
        self.calls = []

    def request(self, method, url, **kwargs):
        root = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example.app/edits"
        edit = root + "/temporary"
        self.calls.append((method, url))
        if (method, url) == ("POST", root):
            return Reply({"id": "temporary"})
        if (method, url) == ("GET", edit + "/tracks/internal"):
            return Reply({"releases": self.releases})
        if (method, url) == ("POST", edit.replace(".com/", ".com/upload/") + "/bundles"):
            assert kwargs["params"] == {"uploadType": "media"}
            assert kwargs["data"].read() == b"bundle fixture"
            return Reply({"versionCode": self.version})
        if (method, url) == ("PUT", edit + "/tracks/internal"):
            assert kwargs["json"] == {"track": "internal", "releases": [{"status": "completed", "versionCodes": ["203"]}]}
            return Reply({})
        if (method, url) in (("POST", edit + ":commit"), ("DELETE", edit)):
            return Reply({})
        raise AssertionError((method, url))


class SubmitTests(unittest.TestCase):
    def send(self, play):
        with tempfile.TemporaryDirectory() as root:
            bundle = Path(root) / "app.aab"
            bundle.write_bytes(b"bundle fixture")
            module.publish(play, {"packageName": "com.example.app", "track": "internal"}, bundle, 203)

    def test_commit_after_validated_upload_and_track(self):
        play = Play([{"status": "completed", "versionCodes": ["101"]}])
        self.send(play)
        self.assertEqual([m for m, _ in play.calls], ["POST", "GET", "POST", "PUT", "POST"])
        self.assertTrue(play.calls[-1][1].endswith(":commit"))

    def test_unexpected_bundle_and_active_rollout_are_never_committed(self):
        for play in (Play(returned_version=111), Play([{"status": "inProgress"}]), Play([{"status": "completed", "versionCodes": ["310"]}])):
            with self.assertRaises(ValueError):
                self.send(play)
            self.assertFalse(any(m == "PUT" or u.endswith(":commit") for m, u in play.calls))
            self.assertEqual(play.calls[-1][0], "DELETE")


if __name__ == "__main__":
    unittest.main()
