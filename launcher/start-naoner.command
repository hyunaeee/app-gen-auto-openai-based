#!/bin/sh
set -eu
umask 077
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
launcher_dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd -P)
for tool in node codex; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf '%s 명령을 찾지 못했습니다. SETUP.txt의 설치 안내를 확인한 뒤 Terminal을 다시 여세요.\n' "$tool" >&2
    exit 1
  fi
done
exec node "$launcher_dir/bridge/member.mjs" "$@"
