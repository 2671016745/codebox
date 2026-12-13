#!/usr/bin/env bash
# 在服务器上用 Docker 构建码盒 Android 客户端（SDK 缓存命名卷，重复构建更快）
set -euo pipefail
mkdir -p /www/codebox/artifacts
cd /www/codebox/android

docker run --rm \
  -v /www/codebox/android:/src \
  -v /www/codebox/artifacts:/out \
  -v codebox-android-sdk:/android-sdk \
  -w /src \
  -e ANDROID_HOME=/android-sdk \
  -e GRADLE_OPTS=-Dorg.gradle.jvmargs=-Xmx3g \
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

ls -lh /www/codebox/artifacts/codebox-android.apk
