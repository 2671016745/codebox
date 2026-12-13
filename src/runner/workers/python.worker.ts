/// <reference lib="webworker" />
/**
 * Python 运行器：在 Web Worker 里用 Pyodide（CPython 编译为 WebAssembly）执行。
 * 首次使用从 jsDelivr 下载运行时（约 10 MB），之后由浏览器 HTTP 缓存复用。
 * 支持 stdin（重定向到 io.StringIO）、标准输出/错误增量回调、traceback 打印。
 */

import type { OutputChunk } from '../types';

const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/';
const MAX_OUTPUT_CHARS = 200_000;

interface PyodideLike {
  runPythonAsync(code: string): Promise<unknown>;
  setStdout(options: { batched: (text: string) => void }): void;
  setStderr(options: { batched: (text: string) => void }): void;
  globals: { get(name: string): unknown };
}
type LoadPyodide = (options: { indexURL: string }) => Promise<PyodideLike>;

const ctx = self as unknown as Worker;
let written = 0;
let pyodide: PyodideLike | null = null;
let loading: Promise<PyodideLike> | null = null;

function emit(stream: OutputChunk['stream'], text: string): void {
  if (!text || written > MAX_OUTPUT_CHARS) return;
  written += text.length;
  if (written > MAX_OUTPUT_CHARS) text = `\n[输出超过 ${MAX_OUTPUT_CHARS} 字符，已截断]\n`;
  ctx.postMessage({ type: 'output', stream, text });
}

async function ensure(): Promise<PyodideLike> {
  if (pyodide) return pyodide;
  loading ??= (async () => {
    const module = (await import(/* @vite-ignore */ `${PYODIDE_BASE}pyodide.mjs`)) as {
      loadPyodide: LoadPyodide;
    };
    const instance = await module.loadPyodide({ indexURL: PYODIDE_BASE });
    instance.setStdout({ batched: (t) => emit('stdout', t) });
    instance.setStderr({ batched: (t) => emit('stderr', t) });
    return instance;
  })();
  pyodide = await loading;
  return pyodide;
}

/** 把用户代码包进一段引导/收尾代码：准备好 stdin、捕获异常并打印 traceback。 */
function wrap(code: string, stdin: string): string {
  return [
    'import sys, io, traceback',
    `_codebox_stdin = ${JSON.stringify(stdin)}`,
    'sys.stdin = io.StringIO(_codebox_stdin)',
    '_codebox_exit = 0',
    '_codebox_source = ' + JSON.stringify(code),
    'try:',
    '    exec(compile(_codebox_source, "main.py", "exec"), {"__name__": "__main__"})',
    'except SystemExit as _e:',
    '    _codebox_exit = _e.code if isinstance(_e.code, int) else (0 if _e.code is None else 1)',
    'except BaseException:',
    '    traceback.print_exc()',
    '    _codebox_exit = 1',
  ].join('\n');
}

ctx.onmessage = async (event: MessageEvent): Promise<void> => {
  const data = event.data || {};
  if (data.type !== 'run') return;
  written = 0;
  try {
    const instance = await ensure();
    await instance.runPythonAsync(wrap(String(data.code), String(data.stdin ?? '')));
    const code = Number(instance.globals.get('_codebox_exit') ?? 0);
    ctx.postMessage({ type: 'done', exitCode: Number.isFinite(code) ? code : 0 });
  } catch (error) {
    emit('stderr', error instanceof Error ? `${error.message}\n` : `${String(error)}\n`);
    ctx.postMessage({ type: 'done', exitCode: 1 });
  }
};
