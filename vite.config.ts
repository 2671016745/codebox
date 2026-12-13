import { defineConfig } from 'vite';

// 码盒 CodeBox — 纯静态构建，工具链（Pyodide / YoWASP Clang）在运行时按版本从 jsDelivr 拉取，
// 由浏览器 Cache Storage 缓存，因此构建产物很小、部署只需一个静态目录。
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
  },
});
