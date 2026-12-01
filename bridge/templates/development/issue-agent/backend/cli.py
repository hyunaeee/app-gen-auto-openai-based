"""Read a user-selected snapshot, propose a change, optionally test two copies."""
import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path
from .agent import analyze

# Fixed test command, throwaway tmpfs, no mounts or host credentials in the guest.
HARNESS = """import json, pathlib, sys, unittest
files = json.load(sys.stdin)
for name, content in files.items():
    path = pathlib.Path(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)
suite = unittest.defaultTestLoader.discover('tests')
if not suite.countTestCases():
    sys.exit('No tests discovered')
sys.exit(0 if unittest.TextTestRunner().run(suite).wasSuccessful() else 1)
"""


def local_docker():
    binary = shutil.which("docker")
    if not binary:
        return None
    endpoint = os.getenv("DOCKER_HOST")
    if not endpoint:
        try:
            result = subprocess.run([binary, "context", "inspect", "--format", '{{(index .Endpoints "docker").Host}}'],
                                    capture_output=True, text=True, check=True, timeout=5)
            endpoint = result.stdout.strip()
        except (OSError, subprocess.SubprocessError):
            return None
    if not (endpoint.startswith("npipe:////./pipe/") if os.name == "nt" else endpoint.startswith("unix:///")):
        return None
    return [binary, "--host", endpoint]


def test_snapshot(files, docker):
    import uuid
    if not docker:
        return {"executed": False, "exitCode": 125, "log": "테스트에 사용할 로컬 Docker 엔진을 찾을 수 없습니다."}
    name = "mo-issue-" + uuid.uuid4().hex
    command = [*docker, "run", "--name", name, "--pull=never", "--rm", "-i", "--network=none", "--log-driver=none",
               "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=65534:65534",
               "--memory=192m", "--memory-swap=192m", "--cpus=0.5", "--pids-limit=32", "--ulimit=nofile=128:128",
               "--tmpfs=/work:rw,noexec,nosuid,nodev,size=16m,mode=1777", "-w", "/work"]
    for variable in ("HTTP_PROXY", "HTTPS_PROXY", "FTP_PROXY", "ALL_PROXY", "NO_PROXY"):
        command.extend(["-e", variable + "=", "-e", variable.lower() + "="])
    command.extend(["python:3.12-slim-bookworm", "python", "-B", "-c", HARNESS])
    # Bound diagnostics inside the guest via a fixed wrapper, before they reach the host.
    wrapper = """import subprocess,sys
print('MO_TEST_STARTED',flush=True)
p=subprocess.Popen([sys.executable,'-B','-c',sys.argv[1]],stdin=sys.stdin.buffer,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
out=p.stdout.read(8193)
if len(out)>8192:
    p.kill()
    print('Test output exceeds 8192 bytes')
    sys.exit(1)
sys.stdout.buffer.write(out)
sys.exit(p.wait())
"""
    command[-1:] = [wrapper, HARNESS]
    try:
        result = subprocess.run(command, input=json.dumps(files).encode(), capture_output=True, timeout=20)
        started = result.stdout.startswith(b"MO_TEST_STARTED\n")
        logs = result.stdout.partition(b"\n")[2] if started else b"Container unavailable. Check Docker and the local Python image."
        return {"executed": started, "exitCode": result.returncode, "log": logs[:8192].decode(errors="replace")}
    except subprocess.TimeoutExpired:
        return {"executed": False, "exitCode": 124, "log": "테스트가 20초를 넘겼습니다."}
    finally:
        try:
            subprocess.run([*docker, "rm", "-f", name], capture_output=True, timeout=10)
        except (OSError, subprocess.TimeoutExpired):
            pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--test", action="store_true", help="Run the supplied Python unit tests on both versions in Docker.")
    parser.add_argument("--allow-model", action="store_true", help="Send the issue and supplied files to your OpenAI API account.")
    args = parser.parse_args()
    if args.snapshot.stat().st_size > 2 * 1024 * 1024:
        parser.error("Snapshot exceeds 2 MiB")
    data = json.loads(args.snapshot.read_text(encoding="utf-8"))
    result = analyze(data, use_model=args.allow_model)
    if args.test:
        docker = local_docker()
        before = test_snapshot(data["files"], docker)
        after = test_snapshot({**data["files"], result["path"]: result["after"]}, docker)
        status = "PASSED" if after["exitCode"] == 0 else "FAILED"
        if not before["executed"] or not after["executed"]:
            status = "UNAVAILABLE"
        result.update(testStatus=status, tests={"before": before, "after": after})
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if args.test and result["testStatus"] != "PASSED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
