# 码盒 CodeBox 沙箱执行镜像：装齐常用编译/解释工具链。
# 每次运行都用 --rm 起一个一次性容器，断网 + 只读根文件系统 + 资源上限。
FROM debian:12-slim

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    PYTHONDONTWRITEBYTECODE=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 \
      gcc \
      g++ \
      make \
      nodejs \
      npm \
      openjdk-17-jdk-headless \
      ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -u 65534 -M -s /usr/sbin/nologin codebox || true

WORKDIR /build
