/**
 * 主线程侧的运行器封装：为每种语言创建并复用 Web Worker / iframe，
 * 把 worker 消息翻译成 Runner API（增量输出 + 退出码），并处理“仅编译”产物下载。
 */

import { languageById, type LanguageId } from '../editor/languages';
import { getRunMode } from '../config';
import { createRemoteRunner } from './remote';
import { system, type Artifact, type BuildOutcome, type OutputChunk, type Runner } from './types';

const cache = new Map<string, Runner>();
let mode = getRunMode();

/** 切换“服务器编译 / 本机浏览器编译”，并丢弃旧的运行器（worker 会被终止）。 */
export function setRemoteMode(enabled: boolean): void {
  const next = enabled ? 'server' : 'local';
  if (next === mode) return;
  mode = next;
  for (const runner of cache.values()) runner.dispose();
  cache.clear();
}

export function isRemoteMode(): boolean {
  return mode === 'server';
}

export function runnerFor(language: LanguageId): Runner {
  const def = languageById(language);
  const useRemote = mode === 'server' && def.remote;
  const key = `${mode}:${language}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const runner = useRemote ? createRemoteRunner(def.id, createLocalRunner(def)) : createLocalRunner(def);
  cache.set(key, runner);
  return runner;
}

export function disposeRunners(): void {
  for (const runner of cache.values()) runner.dispose();
  cache.clear();
}

/** 浏览器内运行器（服务器不可用时的回退方案）。 */
function createLocalRunner(def: ReturnType<typeof languageById>): Runner {
  switch (def.runner === 'remote' ? fallbackKind(def.id) : def.runner) {
    case 'python-wasm':
      return createPythonRunner(def.id);
    case 'clang-wasm':
      return createClangRunner(def.id);
    case 'inline-js':
      return createJavaScriptRunner(def.id);
    case 'iframe-web':
      return createWebRunner(def.id);
    default:
      return createJavaScriptRunner(def.id);
  }
}

/** 远程运行器对应的本地回退类型。 */
function fallbackKind(id: LanguageId): 'python-wasm' | 'clang-wasm' | 'inline-js' | 'iframe-web' {
  if (id === 'python') return 'python-wasm';
  if (id === 'c' || id === 'cpp') return 'clang-wasm';
  return 'inline-js';
}

/** 下载二进制产物到用户设备。 */
export function downloadArtifact(artifact: Artifact): void {
  const blob = new Blob([artifact.bytes.slice().buffer as ArrayBuffer], { type: artifact.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = artifact.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface WorkerMessage {
  type: 'output' | 'done' | 'artifact' | 'error';
  stream?: OutputChunk['stream'];
  text?: string;
  exitCode?: number;
  ok?: boolean;
  name?: string;
  mime?: string;
  bytes?: Uint8Array;
}

function createPythonRunner(language: LanguageId): Runner {
  let worker: Worker | null = null;
  const spawn = (): Worker => {
    worker ??= new Worker(new URL('./workers/python.worker.ts', import.meta.url), { type: 'module' });
    return worker;
  };
  return {
    language,
    run(req, onOutput) {
      const w = spawn();
      return new Promise<number>((resolve) => {
        w.onmessage = (event: MessageEvent<WorkerMessage>) => {
          const msg = event.data;
          if (msg.type === 'output') onOutput({ stream: msg.stream ?? 'stdout', text: msg.text ?? '' });
          else if (msg.type === 'error') {
            onOutput(system(`${msg.text ?? '运行失败'}\n`));
            resolve(1);
          } else if (msg.type === 'done') resolve(msg.exitCode ?? 0);
        };
        w.postMessage({ type: 'run', code: req.code, stdin: req.stdin });
      });
    },
    stop() {
      worker?.terminate();
      worker = null;
    },
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}

function createClangRunner(language: LanguageId): Runner {
  let worker: Worker | null = null;
  const spawn = (): Worker => {
    worker ??= new Worker(new URL('./workers/clang.worker.ts', import.meta.url), { type: 'module' });
    return worker;
  };
  const build = (req: RunRequestLike, onOutput: (c: OutputChunk) => void): Promise<BuildOutcome> => {
    const w = spawn();
    return new Promise<BuildOutcome>((resolve) => {
      let log = '';
      let artifact: Artifact | undefined;
      w.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const msg = event.data;
        if (msg.type === 'output') {
          const chunk = { stream: msg.stream ?? 'stdout', text: msg.text ?? '' };
          log += chunk.text;
          onOutput(chunk);
        } else if (msg.type === 'artifact') {
          artifact = { name: msg.name ?? 'main.wasm', bytes: msg.bytes ?? new Uint8Array(), mime: msg.mime ?? 'application/wasm' };
        } else if (msg.type === 'done') {
          resolve({ ok: Boolean(msg.ok), log, artifact });
        }
      };
      w.postMessage({ type: 'build', language, code: req.code, stdin: req.stdin });
    });
  };
  return {
    language,
    run(req, onOutput) {
      const w = spawn();
      return new Promise<number>((resolve) => {
        w.onmessage = (event: MessageEvent<WorkerMessage>) => {
          const msg = event.data;
          if (msg.type === 'output') onOutput({ stream: msg.stream ?? 'stdout', text: msg.text ?? '' });
          else if (msg.type === 'done') resolve(msg.exitCode ?? 0);
        };
        w.postMessage({ type: 'run', language, code: req.code, stdin: req.stdin });
      });
    },
    build(req, onOutput) {
      return build(req, onOutput);
    },
    stop() {
      worker?.terminate();
      worker = null;
    },
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}

type RunRequestLike = Parameters<Runner['run']>[0];

function createJavaScriptRunner(language: LanguageId): Runner {
  let worker: Worker | null = null;
  const spawn = (): Worker => {
    worker ??= new Worker(new URL('./workers/javascript.worker.ts', import.meta.url), { type: 'module' });
    return worker;
  };
  return {
    language,
    run(req, onOutput) {
      const w = spawn();
      return new Promise<number>((resolve) => {
        w.onmessage = (event: MessageEvent<WorkerMessage>) => {
          const msg = event.data;
          if (msg.type === 'output') onOutput({ stream: msg.stream ?? 'stdout', text: msg.text ?? '' });
          else if (msg.type === 'done') resolve(msg.exitCode ?? 0);
        };
        w.postMessage({ type: 'run', code: req.code, stdin: req.stdin });
      });
    },
    stop() {
      worker?.terminate();
      worker = null;
    },
    dispose() {
      worker?.terminate();
      worker = null;
    },
  };
}

const WEB_BRIDGE = [
  '<script>',
  '(function(){',
  ' var send=function(kind,stream,text){try{parent.postMessage({__codebox:true,kind:kind,stream:stream||"stdout",text:String(text)},"*")}catch(e){}};',
  ' var fmt=function(a){return Array.prototype.map.call(a,function(v){if(typeof v==="string")return v;try{return JSON.stringify(v)}catch(e){return String(v)}}).join(" ")};',
  ' ["log","info"].forEach(function(m){console[m]=function(){send("console","stdout",fmt(arguments))}});',
  ' ["warn","error","debug"].forEach(function(m){console[m]=function(){send("console","stderr",fmt(arguments))}});',
  ' addEventListener("error",function(e){send("error","stderr",(e.error&&e.error.stack)||e.message)});',
  ' addEventListener("unhandledrejection",function(e){send("error","stderr","未处理的 Promise 拒绝: "+((e.reason&&e.reason.message)||e.reason))});',
  ' addEventListener("load",function(){send("ready")});',
  '})();',
  '<\/script>',
].join('\n');

function createWebRunner(language: LanguageId): Runner {
  let frame: HTMLIFrameElement | null = null;
  let listener: ((event: MessageEvent) => void) | null = null;

  const cleanup = (): void => {
    if (listener) window.removeEventListener('message', listener);
    listener = null;
    frame?.remove();
    frame = null;
  };

  return {
    language,
    run(req, onOutput) {
      cleanup();
      return new Promise<number>((resolve) => {
        const host = req.mount;
        if (!host) {
          onOutput(system('当前布局没有可用的预览区，请切换到带预览的布局再运行网页。\n'));
          resolve(1);
          return;
        }
        frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.className = 'cb-preview-frame';
        frame.title = '网页运行预览';
        frame.srcdoc = WEB_BRIDGE + String(req.code);
        listener = (event: MessageEvent) => {
          if (!frame || event.source !== frame.contentWindow) return;
          const data = event.data as { __codebox?: boolean; kind?: string; stream?: string; text?: string };
          if (!data || data.__codebox !== true) return;
          if (data.kind === 'ready') resolve(0);
          else if (data.kind === 'console') {
            onOutput({ stream: data.stream === 'stderr' ? 'stderr' : 'stdout', text: `${data.text ?? ''}\n` });
          } else if (data.kind === 'error') {
            onOutput({ stream: 'stderr', text: `${data.text ?? ''}\n` });
          }
        };
        window.addEventListener('message', listener);
        host.appendChild(frame);
        window.setTimeout(() => resolve(0), 10_000);
      });
    },
    stop() {
      cleanup();
    },
    dispose() {
      cleanup();
    },
  };
}
