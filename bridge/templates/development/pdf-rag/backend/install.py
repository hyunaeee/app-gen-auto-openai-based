"""Install the pinned wheel offline. pip also verifies the lock's SHA-256."""
import base64
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        wheel = Path(folder) / "pypdf-7.2.0-py3-none-any.whl"
        wheel.write_bytes(base64.b64decode((ROOT / "vendor" / (wheel.name + ".b64")).read_bytes(), validate=True))
        subprocess.run([sys.executable, "-m", "pip", "--disable-pip-version-check", "install",
                        "--no-index", "--no-deps", "--no-cache-dir", "--require-hashes",
                        "--find-links", folder, "--target", str(ROOT / "vendor/site"),
                        "--upgrade", "-r", str(ROOT / "requirements.lock")], check=True)
