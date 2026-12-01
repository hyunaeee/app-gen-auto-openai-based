"""Invoked with python -I - before any project code has run."""
from pathlib import Path
import sys

sys.path.insert(0, "/tmp/mo-checkers")
sources = sorted(str(p) for p in Path("/project").rglob("*.py") if p.is_file())
if not sources:
    sys.exit("No Python source files")
if sys.argv[1] == "lint":
    from pyflakes.api import checkPath

    sys.exit(int(sum(checkPath(path) for path in sources) > 0))
elif sys.argv[1] == "typecheck":
    from mypy import api

    # Never load a project's mypy.ini, plugins, Python executable or .pth files.
    # Annotations and inferred types in unannotated functions are both checked.
    # External packages unavailable to this isolated checker remain untyped.
    config = Path("/tmp/mo-checkers/mypy.ini")
    config.write_text("[mypy]\n", encoding="utf-8")
    out, err, status = api.run([
        "--config-file", str(config), "--no-incremental", "--cache-dir=/dev/null",
        "--no-site-packages", "--ignore-missing-imports", "--explicit-package-bases",
        "--check-untyped-defs", *sources,
    ])
    sys.stdout.write(out)
    sys.stderr.write(err)
    sys.exit(status)
else:
    sys.exit("Unknown static check")
