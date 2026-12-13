/**
 * 服务端编译服务的连接信息。
 * 服务器地址与 token 存在浏览器本地，用户可以在界面里改。
 */

import { loadJSON, saveJSON } from './core/storage';

export interface ApiConfig {
  base: string;
  token: string;
}

const DEFAULT_BASE = 'http://103.149.93.202:8003';
/** 仓库里不放真实 token；部署时由 dist/config.js 注入（window.__CODEBOX_CONFIG__）。 */
const DEFAULT_TOKEN = '';
const KEY = 'apiConfig';
const MODE_KEY = 'runMode';

declare global {
  interface Window {
    __CODEBOX_CONFIG__?: Partial<ApiConfig>;
  }
}

function injected(): Partial<ApiConfig> {
  return typeof window === 'undefined' ? {} : window.__CODEBOX_CONFIG__ ?? {};
}

function normalizeBase(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  return trimmed === '' ? DEFAULT_BASE : trimmed;
}

export function getApiConfig(): ApiConfig {
  const saved = loadJSON<Partial<ApiConfig>>(KEY, {});
  const inj = injected();
  return {
    base: normalizeBase(saved.base ?? inj.base ?? DEFAULT_BASE),
    token: saved.token || inj.token || DEFAULT_TOKEN,
  };
}

export function setApiConfig(config: ApiConfig): void {
  saveJSON(KEY, { base: normalizeBase(config.base), token: config.token.trim() });
}

/** 运行位置：server = 用服务器编译执行；local = 只用浏览器里的 WebAssembly。 */
export type RunMode = 'server' | 'local';

export function getRunMode(): RunMode {
  return loadJSON<RunMode>(MODE_KEY, 'server') === 'local' ? 'local' : 'server';
}

export function setRunMode(mode: RunMode): void {
  saveJSON(MODE_KEY, mode);
}

export async function checkHealth(base: string): Promise<boolean> {
  try {
    const response = await fetch(`${normalizeBase(base)}/api/health`, { cache: 'no-store' });
    if (!response.ok) return false;
    const data = (await response.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}
