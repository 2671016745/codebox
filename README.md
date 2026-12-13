# 码盒 CodeBox

浏览器里就能用的编程学习与在线 IDE。一套网页代码覆盖 **macOS / Windows / Linux / Android**：
打开即用、可添加到手机桌面（PWA）、无需安装任何环境。

编译执行默认交给一台远程服务器（沙箱容器），服务器不可用时自动回退到浏览器内的
WebAssembly 工具链，所以没有服务器也能用。

## 能力

- **编辑**：CodeMirror 6，语法高亮 / 自动补全 / 括号匹配 / 搜索 / 代码折叠，深色与浅色主题。
- **运行（服务器）**：Python / C / C++ / Java / JavaScript，真工具链在服务器的一次性
  Docker 容器里执行——断网、只读文件系统、限内存/CPU/进程数、超时强杀。
- **运行（本机回退）**：Python 用 Pyodide，C / C++ 用 YoWASP Clang（wasm32-wasi），
  JavaScript 在 Worker 里执行；HTML / CSS 用沙箱 iframe 实时预览。
- **仅编译**：C / C++ 产出 Linux 可执行文件，Java 产出 `classes.zip`，直接下载。
- **教学**：内置「从零学编程」课程（第 0 章概念、Python 入门、C 入门、做网页），
  每节都有可运行示例、动手练习、提示和自测题，进度存在本地。
- **本地保存**：项目/文件/课程进度全部存在浏览器本地；离线外壳用 Service Worker
  （只在 HTTPS 或 localhost 注册）。

## 目录

```
src/
  core/        本地存储与项目模型
  config.ts    服务器地址 / token / 运行位置
  editor/      CodeMirror 封装与语言注册表
  runner/      远程运行器 + 浏览器内运行器（Worker / 最小 WASI 宿主）
  courses/     课程内容、章节数据与学习面板
  ui/          终端面板
  app.ts       应用外壳
public/        manifest、图标、service worker、config.js（部署时生成）
server/        服务端编译执行服务（纯 Python 标准库 + Docker）
  server.py      HTTP 服务：静态前端 + /api/run /api/build
  Dockerfile     沙箱镜像（python3 / gcc / g++ / nodejs / JDK）
  codebox.service systemd 单元
  selftest.sh    端到端自测脚本
```

## 开发

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # 类型检查 + 产出 dist/
```

## 部署一台编译服务器

```sh
# 1) 上传 server/ 到目标机器（例如 /www/codebox/server）
# 2) 构建沙箱镜像
docker build -t codebox-runner:local /www/codebox/server
# 3) 生成 token 并写进 systemd 单元
sed -i "s|__TOKEN__|$(openssl rand -hex 24)|" /www/codebox/server/codebox.service
cp /www/codebox/server/codebox.service /etc/systemd/system/codebox.service
systemctl daemon-reload && systemctl enable --now codebox
# 4) 构建前端并部署，然后写入带 token 的 config.js
npm run build
# 把 dist/ 放到 /www/codebox/dist，并生成 /www/codebox/dist/config.js：
#   window.__CODEBOX_CONFIG__ = { base: "http://<服务器IP>:8003", token: "<token>" };
# 5) 自测
bash /www/codebox/selftest.sh
```

浏览器打开 `http://<服务器IP>:8003/` 即可，手机扫码/输地址也能用。
服务器地址与 token 可在界面「⚙ 服务器」里修改，设置存在本机浏览器。

## 发行版

推送形如 `v0.1.0` 的 tag 会触发 `.github/workflows/release.yml`：
自动构建前端并把 `codebox-web.zip` 作为附件挂到对应的 GitHub Release。

## 说明

- 本项目的浏览器内 C/C++ 运行参考了 [tiny-wasi-host](https://github.com/devtoolry/tiny-wasi-host)
  与 [clang-in-browser](https://github.com/devtoolry/clang-in-browser)（均为 MIT）。
- 服务端不引入任何 Python 第三方依赖，只依赖 Docker。
- 语言会持续增加，架构上每种语言只需在 `server/server.py` 与 `src/editor/languages.ts`
  各加一条配置。
