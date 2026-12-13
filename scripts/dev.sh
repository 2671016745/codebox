#!/usr/bin/env bash
# 一键启动开发服务器：没装依赖就装，然后起 Vite。
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  echo "→ 安装依赖…"
  npm install --no-audit --no-fund
fi

exec npm run dev
