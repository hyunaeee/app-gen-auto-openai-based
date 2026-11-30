"""Build the two public launcher archives using Python 3's standard library."""
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
SHARED = (
    "bridge/member.mjs", "bridge/run.mjs", "bridge/owner.mjs", "bridge/recovery.mjs",
    "bridge/vault.mjs", "bridge/workspace-key.mjs", "bridge/jobs.mjs", "bridge/research.mjs", "bridge/places.mjs", "bridge/capture.mjs", "bridge/look.mjs","bridge/codex.mjs",
    "bridge/compositions.mjs", "bridge/supervisor.mjs", "bridge/design-image.mjs", "bridge/higgsfield-image.mjs",
    "bridge/figma-draft.mjs", "bridge/figma-layout.mjs",
    "bridge/stage-skills.mjs", "bridge/feature-spec.mjs", "bridge/art-direction.mjs", "bridge/site-templates.mjs", "bridge/site-templates.json", "bridge/recipes.mjs","dist/artifact-security.js", "dist/stage-skills.js", "dist/ui-mock-reference.js",
    "dist/map-runtime.js", "dist/team.js", "dist/ui-kit-data.js", "dist/ui-kits.js", "dist/web-references.js", "dist/gallery-references.js", "dist/screen-components.js", "dist/visual-assets.js", "dist/sample-data.js",
)


def build(platform, launcher, guide):
    target = ROOT / "dist" / "assets" / f"naoner-{platform}.zip"
    sources = [(name, name) for name in SHARED]
    for document in sorted((ROOT / "bridge/skills").glob("*/*")):
        if document.name in {"upstream.md", "LICENSE.txt"}:
            name = document.relative_to(ROOT).as_posix()
            sources.append((name, name))
    sources.extend([(f"launcher/{launcher}", launcher), (f"launcher/{guide}", "SETUP.txt")])
    with NamedTemporaryFile(dir=target.parent, delete=False) as temp:
        temporary = Path(temp.name)
    try:
        with ZipFile(temporary, "w") as archive:
            for source, name in sources:
                entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = (0o100755 if name.endswith(".command") else 0o100644) << 16
                contents = (ROOT / source).read_bytes()
                if name.endswith(".command"):
                    contents = contents.replace(b"\r\n", b"\n")
                archive.writestr(entry, contents, compress_type=ZIP_DEFLATED)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    build("windows", "start-naoner.cmd", "SETUP.txt")
    build("macos", "start-naoner.command", "SETUP-macos.txt")
