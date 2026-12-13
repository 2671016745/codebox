#!/usr/bin/env python3
"""
码盒 CodeBox —— 服务端编译执行服务（纯 Python 标准库，无需 pip）。

提供：
  GET  /                     静态前端（/www/codebox/dist）
  GET  /api/health           语言清单与服务状态（免 token，供前端判断可用性）
  POST /api/run              运行代码（JSON，需 Bearer token）
  POST /api/build            仅编译并回传产物（base64）

安全模型：
  - 每次执行开一个一次性 Docker 容器：--network none、--read-only、--cap-drop ALL、
    --user 65534、内存/CPU/进程数上限、执行超时，源码与产物目录挂载进出。
  - API 用共享 token 保护（个人/教学用途；不是真正的账号体系）。
  - 简单的单 IP 频率限制。
"""

from __future__ import annotations

import base64
import hmac
import io
import json
import os
import shlex
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# ------------------------------------------------------------------ 配置

TOKEN = os.environ.get("CODEBOX_TOKEN", "change-me-token")
DIST_DIR = Path(os.environ.get("CODEBOX_DIST", "/www/codebox/dist"))
WORK_ROOT = Path(os.environ.get("CODEBOX_WORK", "/www/codebox/work"))
RUNNER_IMAGE = os.environ.get("CODEBOX_IMAGE", "codebox-runner:local")
BIND_HOST = os.environ.get("CODEBOX_HOST", "0.0.0.0")
BIND_PORT = int(os.environ.get("CODEBOX_PORT", "8003"))

RUN_TIMEOUT = int(os.environ.get("CODEBOX_TIMEOUT", "15"))
MAX_OUTPUT = 200_000
MAX_BODY = 1_000_000  # 1 MB
RATE_PER_MINUTE = 30

UID = 65534
CONTAINER_TIMEOUT_PAD = 8

# ------------------------------------------------------------------ 语言定义

LANGUAGES: dict[str, dict] = {
    "python": {
        "label": "Python",
        "file": "main.py",
        "run": ["python3", "/src/main.py"],
        "compilable": False,
    },
    "c": {
        "label": "C",
        "file": "main.c",
        "compile": ["gcc", "-O2", "-Wall", "-o", "/build/main", "/src/main.c", "-lm"],
        "run": ["/build/main"],
        "artifact": "main",
        "compilable": True,
        "artifactName": "main",
    },
    "cpp": {
        "label": "C++",
        "file": "main.cpp",
        "compile": ["g++", "-std=c++20", "-O2", "-Wall", "-o", "/build/main", "/src/main.cpp"],
        "run": ["/build/main"],
        "artifact": "main",
        "compilable": True,
        "artifactName": "main",
    },
    "javascript": {
        "label": "JavaScript (Node.js)",
        "file": "main.js",
        "run": ["node", "/src/main.js"],
        "compilable": False,
    },
    "java": {
        "label": "Java",
        "file": "Main.java",
        "compile": ["javac", "-d", "/build", "/src/Main.java"],
        "run": ["java", "-cp", "/build", "Main"],
        "compilable": True,
        "artifact": "classes.zip",
        "artifactName": "classes.zip",
    },
}

# ------------------------------------------------------------------ 沙箱执行


class SandboxError(RuntimeError):
    pass


def _docker_base(name: str) -> list[str]:
    return [
        "docker", "run", "--rm",
        # 每次执行一个可识别、可强制删除的容器名，超时后一定能清掉
        "--name", name,
        "--stop-timeout", "5",
        "--network", "none",
        "--read-only",
        "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges",
        "--user", f"{UID}:{UID}",
        "--memory", "256m",
        "--memory-swap", "256m",
        "--cpus", "0.5",
        "--pids-limit", "64",
        "--tmpfs", f"/tmp:rw,noexec,nosuid,size=64m,uid={UID},gid={UID}",
    ]


def _run_container(cmd: list[str], src: Path, build: Path, timeout: int, name: str) -> dict:
    docker = _docker_base(name) + [
        "-v", f"{src}:/src:ro",
        "-v", f"{build}:/build",
        "-w", "/build",
        "-e", "HOME=/tmp",
        "-e", "PYTHONDONTWRITEBYTECODE=1",
        "-e", "TMPDIR=/tmp",
        RUNNER_IMAGE,
    ] + cmd
    try:
        proc = subprocess.run(
            docker,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout + CONTAINER_TIMEOUT_PAD,
        )
    except subprocess.TimeoutExpired as exc:
        out = (exc.stdout or b"")[:MAX_OUTPUT].decode("utf-8", "replace")
        err = (exc.stderr or b"")[:MAX_OUTPUT].decode("utf-8", "replace")
        # 关键：docker run 客户端被杀并不会自动停掉容器，必须显式删除，
        # 否则跑飞的程序会一直占用服务器。
        subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        return {
            "timedOut": True,
            "exitCode": 124,
            "stdout": out,
            "stderr": (err + f"\n[执行超过 {timeout} 秒，已强制停止]\n")[:MAX_OUTPUT],
        }
    except FileNotFoundError as exc:
        raise SandboxError(f"找不到 docker：{exc}") from exc

    return {
        "timedOut": False,
        "exitCode": proc.returncode,
        "stdout": proc.stdout[:MAX_OUTPUT].decode("utf-8", "replace"),
        "stderr": proc.stderr[:MAX_OUTPUT].decode("utf-8", "replace"),
    }


def _truncate(text: str) -> str:
    if len(text) <= MAX_OUTPUT:
        return text
    return text[:MAX_OUTPUT] + f"\n[输出超过 {MAX_OUTPUT} 字符，已截断]\n"


def execute(language: str, code: str, stdin: str, mode: str) -> dict:
    spec = LANGUAGES.get(language)
    if not spec:
        raise SandboxError(f"不支持的语言：{language}")

    WORK_ROOT.mkdir(parents=True, exist_ok=True)
    token = hmac.new(b"codebox", f"{language}:{time.time()}".encode(), "sha256").hexdigest()[:16]
    work = Path(tempfile.mkdtemp(prefix=f"cb-{token}-", dir=str(WORK_ROOT)))
    src = work / "src"
    build = work / "build"
    src.mkdir()
    build.mkdir()
    # 容器内以 nobody(65534) 运行，宿主目录需要它对 /build 可写。
    os.chmod(build, 0o777)

    source_file = src / spec["file"]
    source_file.write_text(code, encoding="utf-8")

    result: dict = {"language": language, "mode": mode, "timedOut": False}
    try:
        if mode == "build":
            if not spec.get("compilable"):
                raise SandboxError(f"{spec['label']} 是解释型语言，没有独立编译步骤。")
            result.update(_run_container(spec["compile"], src, build, RUN_TIMEOUT, f"cb-build-{token}"))
            artifact_name = spec.get("artifactName", "artifact")
            artifact_path = build / artifact_name
            if artifact_path.exists():
                payload = artifact_path.read_bytes()
                result["artifactName"] = artifact_name
            elif language == "java":
                payload = _zip_dir(build, exclude={"src"})
                result["artifactName"] = artifact_name
            else:
                payload = b""
            if not payload:
                result.setdefault("stderr", "")
                result["stderr"] += "\n[编译没有产生可下载的产物]\n"
                result["ok"] = False
                return result
            result["artifactBase64"] = base64.b64encode(payload).decode("ascii")
            result["artifactMime"] = "application/java-archive" if artifact_name.endswith(".zip") else "application/octet-stream"
            result["ok"] = result["exitCode"] == 0
            return result

        # run 模式：编译型语言先编译再运行
        if "compile" in spec:
            compiled = _run_container(spec["compile"], src, build, RUN_TIMEOUT, f"cb-build-{token}")
            if compiled["exitCode"] != 0:
                result.update(compiled)
                result["stage"] = "compile"
                result["ok"] = False
                return result
            result["compileStdout"] = _truncate(compiled["stdout"])
            result["compileStderr"] = _truncate(compiled["stderr"])

        stdin_file = build / ".stdin"
        stdin_file.write_text(stdin, encoding="utf-8")
        os.chmod(stdin_file, 0o644)
        # 用 shell 重定向把预置 stdin 喂给程序（input() / scanf 才能读到东西）。
        shell_command = " ".join(shlex.quote(part) for part in spec["run"]) + " < /build/.stdin"
        run = _run_container(["sh", "-c", shell_command], src, build, RUN_TIMEOUT, f"cb-run-{token}")
        # 把 stdin 通过容器内文件喂给程序（重定向 stdin）。
        result.update({k: v for k, v in run.items() if k not in {"stdout", "stderr"}})
        result["stdout"] = _truncate(run["stdout"])
        result["stderr"] = _truncate(run["stderr"])
        result["ok"] = run["exitCode"] == 0
        result["stage"] = "run"
        return result
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _zip_dir(directory: Path, exclude: set[str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(directory.rglob("*")):
            if path.is_dir():
                continue
            rel = path.relative_to(directory).as_posix()
            if rel.split("/")[0] in exclude:
                continue
            zf.writestr(rel, path.read_bytes())
    return buf.getvalue()


# ------------------------------------------------------------------ 频率限制

_lock = threading.Lock()
_hits: dict[str, list[float]] = {}


def rate_limited(ip: str) -> bool:
    now = time.time()
    with _lock:
        recent = [t for t in _hits.get(ip, []) if now - t < 60]
        recent.append(now)
        _hits[ip] = recent
        return len(recent) > RATE_PER_MINUTE


# ------------------------------------------------------------------ HTTP

STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".wasm": "application/wasm",
    ".ico": "image/x-icon",
}


class Handler(BaseHTTPRequestHandler):
    server_version = "CodeBox/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:
        if os.environ.get("CODEBOX_QUIET"):
            return
        print(f"[{time.strftime('%H:%M:%S')}] {self.address_string()} {fmt % args}")

    # ---------------- 工具

    def _send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        # 允许 Android / 桌面客户端内嵌的本地页面跨域调用编译 API
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.end_headers()

    def _json(self, status: int, payload: dict) -> None:
        self._send(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _authorized(self) -> bool:
        header = self.headers.get("Authorization", "")
        if header.startswith("Bearer "):
            candidate = header[7:]
        else:
            candidate = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("token", [""])[0]
        return bool(candidate) and hmac.compare_digest(candidate, TOKEN)

    # ---------------- 路由

    def do_GET(self) -> None:  # noqa: N802
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/health":
            self._json(200, {
                "ok": True,
                "image": RUNNER_IMAGE,
                "timeout": RUN_TIMEOUT,
                "languages": [
                    {"id": key, "label": spec["label"], "file": spec["file"], "compilable": spec["compilable"]}
                    for key, spec in LANGUAGES.items()
                ],
            })
            return
        if path.startswith("/api/"):
            self._json(404, {"ok": False, "error": "not found"})
            return
        self._serve_static(path)

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_POST(self) -> None:  # noqa: N802
        path = urllib.parse.urlparse(self.path).path
        if path not in ("/api/run", "/api/build"):
            self._json(404, {"ok": False, "error": "not found"})
            return
        if not self._authorized():
            self._json(401, {"ok": False, "error": "未授权：缺少或错误的 token"})
            return
        ip = self.client_address[0]
        if rate_limited(ip):
            self._json(429, {"ok": False, "error": "请求太频繁，请稍后再试"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._json(400, {"ok": False, "error": "请求体大小不合法"})
            return
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._json(400, {"ok": False, "error": "请求不是合法 JSON"})
            return

        language = str(payload.get("language", ""))
        code = payload.get("code", "")
        if not isinstance(code, str):
            self._json(400, {"ok": False, "error": "code 必须是字符串"})
            return
        if len(code) > 200_000:
            self._json(400, {"ok": False, "error": "代码过长（上限 200000 字符）"})
            return
        stdin_text = payload.get("stdin", "")
        if not isinstance(stdin_text, str):
            stdin_text = ""
        mode = "build" if path == "/api/build" else "run"

        try:
            result = execute(language, code, stdin_text, mode)
            self._json(200, {"ok": True, **result})
        except SandboxError as exc:
            self._json(400, {"ok": False, "error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._json(500, {"ok": False, "error": f"服务内部错误：{exc}"})

    # ---------------- 静态文件

    def _serve_static(self, path: str) -> None:
        if not DIST_DIR.is_dir():
            text = f"<h1>码盒 CodeBox</h1><p>前端尚未部署：把构建产物放到 {DIST_DIR}</p>"
            self._send(200, text.encode("utf-8"), "text/html; charset=utf-8")
            return
        rel = urllib.parse.unquote(path).lstrip("/")
        if rel in ("", "."):
            rel = "index.html"
        target = (DIST_DIR / rel).resolve()
        try:
            target.relative_to(DIST_DIR.resolve())
        except ValueError:
            self._send(403, b"forbidden", "text/plain; charset=utf-8")
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            # SPA 回退到 index.html
            target = DIST_DIR / "index.html"
            if not target.is_file():
                self._send(404, b"not found", "text/plain; charset=utf-8")
                return
        body = target.read_bytes()
        content_type = STATIC_TYPES.get(target.suffix.lower(), "application/octet-stream")
        self._send(200, body, content_type, {"Accept-Ranges": "none"})


def main() -> None:
    WORK_ROOT.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((BIND_HOST, BIND_PORT), Handler)
    print(f"码盒 CodeBox 服务已启动：http://{BIND_HOST}:{BIND_PORT}/  镜像={RUNNER_IMAGE}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
