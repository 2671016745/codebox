#!/usr/bin/env bash
# 把前端产物同步到桌面客户端目录（打包时内嵌进 asar）
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
DEST="$ROOT/clients/desktop/www"

if [ ! -f "$ROOT/dist/index.html" ]; then
  echo "先运行 npm run build 生成 dist/" >&2
  exit 1
fi
rm -rf "$DEST"
mkdir -p "$DEST"
cp -r "$ROOT/dist/." "$DEST/"
echo "已同步 dist → $DEST"
