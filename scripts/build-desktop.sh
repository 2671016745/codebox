#!/usr/bin/env bash
# 在云服务器（103.149.93.202）上构建桌面安装包：Windows / Linux / macOS。
# 需要服务器已装 Docker，且 /www/codebox/desktop 与 /www/codebox/dist 存在。
# 用法：ssh root@103.149.93.202 bash /www/codebox/build-desktop.sh
set -euo pipefail

DESKTOP=/www/codebox/desktop
ARTIFACTS=/www/codebox/artifacts
mkdir -p "$ARTIFACTS"

# 每次都用最新的前端产物（dist 里含 config.js 与 token）
rm -rf "$DESKTOP/www"
cp -r /www/codebox/dist "$DESKTOP/www"

echo "→ 拉取构建镜像并安装依赖（首次较慢）"
docker run --rm \
  -v "$DESKTOP":/project \
  -v "$ARTIFACTS":/out \
  -v codebox-npm-cache:/root/.npm \
  -w /project \
  -e ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
  -e ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
  -e npm_config_registry=https://registry.npmmirror.com \
  electronuserland/builder:wine bash -lc '
    set -e
    npm install --no-audit --no-fund
    node scripts/make-icons.mjs ../../public/icon.svg ./build
    npx electron-builder --linux AppImage deb --win nsis portable --mac zip
    cp -f release/* /out/ 2>/dev/null || true
  '

echo "✓ 产物："
ls -lh "$ARTIFACTS"
