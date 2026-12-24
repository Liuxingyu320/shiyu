#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' "请先安装 Node.js 22 或更新版本。"
  exit 1
fi
exec node studio/start.mjs "$@"
