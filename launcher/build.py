"""Build the two public launcher archives using Python 3's standard library."""
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
SHARED = (
    "bridge/member.mjs", "bridge/run.mjs", "bridge/owner.mjs", "bridge/recovery.mjs",
    "bridge/vault.mjs", "bridge/workspace-key.mjs", "bridge/jobs.mjs", "bridge/research.mjs", "bridge/places.mjs", "bridge/capture.mjs", "bridge/look.mjs","bridge/codex.mjs",
    "bridge/android-emulator.mjs", "bridge/deploy.mjs", "bridge/deploy-store.mjs", "bridge/play-deploy.mjs",
    "launcher/google-play/.github/workflows/naoner-google-play.yml",
    "launcher/google-play/scripts/submit_play.py", "launcher/google-play/scripts/prepare_release.py",
    "bridge/compositions.mjs", "bridge/supervisor.mjs", "bridge/design-image.mjs", "bridge/higgsfield-image.mjs",
    "bridge/figma-draft.mjs", "bridge/figma-layout.mjs",
    "bridge/stage-skills.mjs", "bridge/feature-spec.mjs", "bridge/art-direction.mjs", "bridge/site-templates.mjs", "bridge/site-templates.json", "bridge/recipes.mjs","dist/artifact-security.js", "dist/stage-skills.js", "dist/ui-mock-reference.js",
    "dist/map-runtime.js", "dist/team.js", "dist/ui-kit-data.js", "dist/ui-kits.js", "dist/web-references.js", "dist/gallery-references.js", "dist/screen-components.js", "dist/visual-assets.js", "dist/sample-data.js",
)


def write_archive(target, sources):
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


def build(platform, launcher, guide):
    sources = [(name, name) for name in SHARED]
    templates = "bridge/templates/development"
    checks = "bridge/development-checks"
    manifest = json.loads((ROOT / templates / "manifest.json").read_text(encoding="utf-8"))
    wheels = json.loads((ROOT / checks / "tools.json").read_text(encoding="utf-8"))
    engine = ["dist/project-types.js", templates + "/manifest.json", "bridge/development.mjs"]
    engine.extend("bridge/development-" + name + ".mjs" for name in
                  ("adapters", "coder", "planner", "runner", "workspace"))
    engine.extend(f"{templates}/{adapter}/{name}" for adapter, names in manifest.items() for name in names)
    engine.extend(f"{checks}/{name}" for name in ("tools.json", "NOTICE.md", "static-check.py",
                                                   "pdf-rag.py", "issue-agent.py", *wheels))
    sources.extend((name, name) for name in engine)
    for document in sorted((ROOT / "bridge/skills").glob("*/*")):
        if document.name in {"upstream.md", "LICENSE.txt"}:
            name = document.relative_to(ROOT).as_posix()
            sources.append((name, name))
    sources.extend([(f"launcher/{launcher}", launcher), (f"launcher/{guide}", "SETUP.txt")])
    write_archive(ROOT / "dist" / "assets" / f"naoner-{platform}.zip", sources)


def build_play_template():
    template = "launcher/google-play/"
    names = (".github/workflows/naoner-google-play.yml", "README.md", "settings.gradle",
             "app/build.gradle", "app/src/main/AndroidManifest.xml",
             "app/src/main/java/app/naoner/shell/MainActivity.java",
             "scripts/prepare_release.py", "scripts/submit_play.py")
    write_archive(ROOT / "dist/assets/naoner-google-play.zip", [(template + name, name) for name in names])


if __name__ == "__main__":
    build("windows", "start-naoner.cmd", "SETUP.txt")
    build("macos", "start-naoner.command", "SETUP-macos.txt")
    build_play_template()
