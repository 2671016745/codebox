#!/usr/bin/env bash
# 在 Docker 里用官方 Android SDK 构建码盒 Android 客户端。
# 用法：bash scripts/build-android.sh [输出目录]
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$HERE/../clients/android"
OUT="${1:-$HERE/../dist-artifacts}"
mkdir -p "$OUT"

# 把当前前端产物打包进 APK 资源里（config.js 含编译服务器 token）
"$HERE/sync-assets.sh"

echo "→ 构建 APK（首次会下载 Android SDK 与依赖，请耐心等待）"
docker run --rm \
  -v "$PROJECT":/src \
  -v "$OUT":/out \
  -v codebox-android-sdk:/android-sdk \
  -w /src \
  -e ANDROID_HOME=/android-sdk \
  -e GRADLE_OPTS=-Dorg.gradle.jvmargs=-Xmx2g \
  eclipse-temurin:17-jdk bash -lc '
    set -e
    if [ ! -x /android-sdk/cmdline-tools/latest/bin/sdkmanager ]; then
      apt-get update -qq && apt-get install -y -qq unzip wget >/dev/null
      wget -q https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -O /tmp/cmdtools.zip
      mkdir -p /android-sdk/cmdline-tools
      unzip -q /tmp/cmdtools.zip -d /android-sdk/cmdline-tools
      mv /android-sdk/cmdline-tools/cmdline-tools /android-sdk/cmdline-tools/latest
      yes | /android-sdk/cmdline-tools/latest/bin/sdkmanager --licenses >/dev/null
    fi
    /android-sdk/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0" >/dev/null
    ./gradlew --no-daemon assembleRelease
    cp app/build/outputs/apk/release/app-release.apk /out/codebox-android.apk
  '

echo "✓ APK 已生成：$OUT/codebox-android.apk"
ls -lh "$OUT/codebox-android.apk"
