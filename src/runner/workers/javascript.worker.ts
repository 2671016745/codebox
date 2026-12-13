/// <reference lib="webworker" />
/**
 * JavaScript 运行器：在 Web Worker 里执行用户代码，避免死循环卡死页面。
 * 把 console.* 转发为终端输出；支持 top-level await（包进 async 函数体）。
 */

const ctx = self as unknown as Worker;

function emit(stream: 'stdout' | 'stderr', text: string): void {
  if (!text) return;
  ctx.postMessage({ type: 'output', stream, text });
}

function format(values: unknown[]): string {
  return (
    values
      .map((value) => {
        if (typeof value === 'string') return value;
        try {
          return JSON.stringify(value) ?? String(value);
        } catch {
          return String(value);
        }
      })
      .join(' ') + '\n'
  );
}

ctx.onmessage = async (event: MessageEvent): Promise<void> => {
  const data = event.data || {};
  if (data.type !== 'run') return;
  const code = String(data.code);

  const consoleShim = {
    log: (...args: unknown[]) => emit('stdout', format(args)),
    info: (...args: unknown[]) => emit('stdout', format(args)),
    warn: (...args: unknown[]) => emit('stderr', format(args)),
    error: (...args: unknown[]) => emit('stderr', format(args)),
    debug: (...args: unknown[]) => emit('stdout', format(args)),
    table: (value: unknown) => emit('stdout', format([value])),
  };

  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {
      /* empty */
    }).constructor as new (...args: string[]) => (...fnArgs: unknown[]) => Promise<unknown>;
    const body = `return (async () => {\n${code}\n})()`;
    const fn = new AsyncFunction('console', 'codeboxStdin', body);
    await fn(consoleShim, String(data.stdin ?? '').split('\n'));
    ctx.postMessage({ type: 'done', exitCode: 0 });
  } catch (error) {
    const text = error instanceof Error ? error.stack ?? error.message : String(error);
    emit('stderr', `${text}\n`);
    ctx.postMessage({ type: 'done', exitCode: 1 });
  }
};
