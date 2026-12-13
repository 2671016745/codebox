/// <reference lib="webworker" />
/**
 * C / C++ 运行器：YoWASP 的 Clang（真正的 LLVM）编译为 WebAssembly，在 Worker 内运行。
 * 编译产物是 wasm32-wasi，由内置的最小 WASI 宿主执行（无文件系统、无网络，安全）。
 * 首次使用下载工具链（约 23 MB 压缩），之后浏览器缓存复用。
 *
 * 支持两种模式：
 *  - run  ：编译 + 立即运行
 *  - build：仅编译，把 main.wasm 回传给页面供下载
 */

import { createWasi } from '../wasi-host';
import type { OutputChunk } from '../types';

const CLANG_BASE = 'https://cdn.jsdelivr.net/npm/@yowasp/clang@21.1.4-3/';
const MAX_OUTPUT_CHARS = 200_000;

interface Toolchain {
  commands: Record<string, (
    args: string[],
    files: Record<string, string>,
    options: Record<string, unknown>,
  ) => Promise<Record<string, Uint8Array>>>;
}

const LANGS: Record<'c' | 'cpp', { driver: string; file: string; flags: string[]; libs: string[] }> = {
  c: { driver: 'clang', file: 'main.c', flags: ['-std=c17', '-O2', '-Wall'], libs: ['-lm'] },
  cpp: { driver: 'clang++', file: 'main.cpp', flags: ['-std=c++20', '-O2', '-Wall'], libs: [] },
};

const ctx = self as unknown as Worker;
let toolchain: Toolchain | null = null;
let written = 0;
let reported = 0;

function emit(stream: OutputChunk['stream'], text: string): void {
  if (!text || written > MAX_OUTPUT_CHARS) return;
  written += text.length;
  if (written > MAX_OUTPUT_CHARS) text = `\n[输出超过 ${MAX_OUTPUT_CHARS} 字符，已截断]\n`;
  ctx.postMessage({ type: 'output', stream, text });
}

function lineBuffered(stream: OutputChunk['stream']) {
  const decoder = new TextDecoder();
  let pending = '';
  const write = (bytes: Uint8Array | null): void => {
    if (!bytes) return;
    pending += decoder.decode(bytes, { stream: true });
    const end = pending.lastIndexOf('\n') + 1;
    if (end > 0) {
      emit(stream, pending.slice(0, end));
      pending = pending.slice(end);
    }
  };
  write.end = (): void => emit(stream, pending + decoder.decode());
  return write;
}

async function ensure(): Promise<Toolchain> {
  if (toolchain) return toolchain;
  const base = CLANG_BASE;
  const mod = (await import(/* @vite-ignore */ `${base}gen/bundle.js`)) as unknown as Toolchain & {
    default?: Toolchain;
  };
  toolchain = mod.default ?? mod;
  return toolchain;
}

function progress({ totalLength, doneLength }: { totalLength: number; doneLength: number }): void {
  if (!totalLength) return;
  const quarter = Math.floor((4 * doneLength) / totalLength);
  if (quarter > reported && quarter < 4) emit('system', `工具链下载中 ${quarter * 25}%…\n`);
  reported = Math.max(reported, quarter);
}

async function clang(driver: string, args: string[], files: Record<string, string>): Promise<Record<string, Uint8Array> | null> {
  const tc = await ensure();
  const stdout = lineBuffered('system');
  const stderr = lineBuffered('stderr');
  try {
    return await tc.commands[driver](args, files, {
      stdout,
      stderr,
      decodeASCII: false,
      fetchProgress: progress,
    });
  } catch (error) {
    // YoWASP 在编译失败时抛出自己的 Exit 类型；这里按构造器名字识别，避免依赖其内部类。
    const name = (error as { constructor?: { name?: string } } | null)?.constructor?.name;
    if (name === 'Exit') return null;
    throw error;
  } finally {
    stdout.end();
    stderr.end();
  }
}

async function compile(language: 'c' | 'cpp', code: string): Promise<Uint8Array | null> {
  const spec = LANGS[language];
  const files: Record<string, string> = { [spec.file]: code };
  const args = [...spec.flags, '-fno-color-diagnostics', spec.file, ...spec.libs, '-o', 'main.wasm'];
  const output = await clang(spec.driver, args, files);
  return output?.['main.wasm'] ?? null;
}

ctx.onmessage = async (event: MessageEvent): Promise<void> => {
  const data = event.data || {};
  if (data.type !== 'run' && data.type !== 'build') return;
  const language: 'c' | 'cpp' = data.language === 'c' ? 'c' : 'cpp';
  const code = String(data.code);
  written = 0;
  reported = 0;

  try {
    emit('system', `正在用 Clang 编译 ${LANGS[language].file}（${LANGS[language].flags.join(' ')}）…\n`);
    const binary = await compile(language, code);
    if (!binary) {
      emit('system', '编译失败，请根据上面的提示修改代码。\n');
      ctx.postMessage({ type: 'done', ok: false, exitCode: 1 });
      return;
    }

    if (data.type === 'build') {
      ctx.postMessage({ type: 'artifact', name: 'main.wasm', mime: 'application/wasm', bytes: binary }, [binary.buffer]);
      emit('system', `编译成功：main.wasm（${(binary.byteLength / 1024).toFixed(1)} KB）已准备好下载。\n`);
      ctx.postMessage({ type: 'done', ok: true, exitCode: 0 });
      return;
    }

    emit('system', '编译完成，开始运行…\n');
    const module = await WebAssembly.compile(binary.slice().buffer as ArrayBuffer);
    const wasi = createWasi({
      args: [LANGS[language].file],
      stdin: new TextEncoder().encode(String(data.stdin ?? '')),
      write: (fd, text) => emit(fd === 2 ? 'stderr' : 'stdout', text),
    });
    const instance = await WebAssembly.instantiate(module, wasi.imports);
    const exitCode = wasi.start(instance);
    ctx.postMessage({ type: 'done', ok: true, exitCode });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof WebAssembly.RuntimeError) {
      const aborted = message.includes('unreachable');
      emit('stderr', aborted ? '程序异常终止（abort）。\n' : `运行时报错：${message}\n`);
      ctx.postMessage({ type: 'done', ok: false, exitCode: aborted ? 134 : 139 });
      return;
    }
    emit('stderr', `${message}\n`);
    ctx.postMessage({ type: 'done', ok: false, exitCode: 1 });
  }
};
