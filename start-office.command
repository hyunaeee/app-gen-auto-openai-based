#!/bin/sh
set -eu
umask 077
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
studio_dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd -P)
exec node "$studio_dir/bridge/run.mjs" "$@"
