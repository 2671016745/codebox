import { bootstrap } from './app';

const root = document.getElementById('app');
if (!root) throw new Error('缺少 #app 挂载点');

bootstrap(root);

// Service Worker 只在安全上下文（HTTPS 或 localhost）注册；手机通过 IP 访问时跳过，
// 应用仍可正常使用，只是没有离线缓存。
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* 注册失败不影响使用 */
    });
  });
}
