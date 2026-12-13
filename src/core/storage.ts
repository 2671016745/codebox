/**
 * 本地持久化：小数据走 localStorage，损坏/不可用时静默回退到默认值，应用始终可用。
 * 密钥、代码等全部只存在用户自己的浏览器里，不上传任何服务器。
 */

const PREFIX = 'codebox:v1:';

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* 存储已满或被禁用：不影响本次使用 */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

/** 供“清空所有数据”使用。 */
export function clearAll(): void {
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) doomed.push(k);
    }
    doomed.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

/** 主题等简单设置的读写。 */
export const prefs = {
  get theme(): 'dark' | 'light' {
    const t = loadJSON<string>('theme', 'dark');
    return t === 'light' ? 'light' : 'dark';
  },
  set theme(t: 'dark' | 'light') {
    saveJSON('theme', t);
  },
};
