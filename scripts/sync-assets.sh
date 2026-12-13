#!/usr/bin/env bash
# 把前端构建产物同步到 Android 客户端资源目录（内嵌进 APK）。
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
DEST="$ROOT/clients/android/app/src/main/assets/www"

if [ ! -f "$ROOT/dist/index.html" ]; then
  echo "先运行 npm run build 生成 dist/" >&2
  exit 1
fi

rm -rf "$DEST"
mkdir -p "$DEST"
cp -r "$ROOT/dist/." "$DEST/"
echo "已同步 dist → $DEST（$(find "$DEST" -type f | wc -l) 个文件）"
