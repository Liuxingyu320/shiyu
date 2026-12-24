#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || [ ! -x studio/desktop/node_modules/.bin/electron ]; then
  printf '%s\n' "请安装 Node.js 22.12+ 并在项目根目录执行 npm ci --prefix studio/desktop。"
  exit 1
fi
exec studio/desktop/node_modules/.bin/electron studio/desktop "$@"
