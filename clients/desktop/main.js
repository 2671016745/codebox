const { app, BrowserWindow, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DEV = process.env.CODEBOX_DEV === '1';
const REMOTE = process.env.CODEBOX_URL || '';
const FALLBACK_URL = 'http://103.149.93.202:8003/';

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: '码盒 CodeBox',
    backgroundColor: '#0d1117',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: true,
    },
  });

  win.setMenu(null);
  win.once('ready-to-show', () => win.show());

  // 外部链接交给系统浏览器，不在应用内弹窗
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  const localIndex = path.join(__dirname, 'www', 'index.html');
  if (REMOTE) {
    win.loadURL(REMOTE);
  } else if (fs.existsSync(localIndex)) {
    // 打包时内嵌的前端产物：离线也能写代码，编译请求走服务器
    win.loadFile(localIndex);
  } else {
    win.loadURL(FALLBACK_URL);
  }

  if (DEV) win.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
