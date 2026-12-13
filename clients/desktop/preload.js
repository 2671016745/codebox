// 预加载脚本：保持 contextIsolation，不向页面暴露 Node 能力。
// 后续要加原生能力（文件系统、自动更新）时在这里通过 contextBridge 暴露。
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('codeboxApp', {
  platform: process.platform,
  versions: process.versions,
});
