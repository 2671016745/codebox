/**
 * 终端面板：显示程序输出（stdout / stderr / 系统提示），并提供 stdin 输入框。
 * 纯展示组件，不做任何格式化假设，文本原样追加。
 */

import type { OutputChunk, Stream } from '../runner/types';

export interface Terminal {
  readonly el: HTMLElement;
  append(chunk: OutputChunk): void;
  print(text: string, stream?: Stream): void;
  clear(): void;
  getStdin(): string;
  setStdin(value: string): void;
  setBusy(busy: boolean, label?: string): void;
  onClear: (() => void) | null;
  onRunShortcut: (() => void) | null;
}

const STREAM_CLASS: Record<Stream, string> = {
  stdout: 'cb-term-stdout',
  stderr: 'cb-term-stderr',
  system: 'cb-term-system',
};

export function createTerminal(host: HTMLElement): Terminal {
  host.classList.add('cb-term');
  host.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'cb-term-head';
  const title = document.createElement('span');
  title.className = 'cb-term-title';
  title.textContent = '终端 · 输出';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'cb-btn cb-btn-ghost cb-btn-sm';
  clearBtn.textContent = '清空';
  const runHint = document.createElement('span');
  runHint.className = 'cb-term-hint';
  runHint.textContent = 'Ctrl/Cmd + Enter 运行';
  head.append(title, runHint, clearBtn);

  const out = document.createElement('div');
  out.className = 'cb-term-out';
  out.setAttribute('role', 'log');
  out.setAttribute('aria-live', 'polite');

  const inputWrap = document.createElement('label');
  inputWrap.className = 'cb-term-input';
  const inputLabel = document.createElement('span');
  inputLabel.className = 'cb-term-input-label';
  inputLabel.textContent = '输入（stdin，程序用 input() / scanf 时填写）';
  const input = document.createElement('textarea');
  input.className = 'cb-term-textarea';
  input.rows = 2;
  input.placeholder = '例如：张三';
  input.spellcheck = false;
  inputWrap.append(inputLabel, input);

  host.append(head, out, inputWrap);

  let busy = false; // 预留：用于后续按状态显示动画
  void busy;

  const scrollToEnd = (): void => {
    out.scrollTop = out.scrollHeight;
  };

  const api: Terminal = {
    el: host,
    onClear: null,
    onRunShortcut: null,
    append(chunk: OutputChunk) {
      if (!chunk.text) return;
      const lines = chunk.text.split('\n');
      // 末尾换行会产生一个空串，避免多出空行。
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
      for (const line of lines) {
        const row = document.createElement('div');
        row.className = `cb-term-line ${STREAM_CLASS[chunk.stream] ?? STREAM_CLASS.stdout}`;
        row.textContent = line;
        out.appendChild(row);
      }
      while (out.childElementCount > 5000) out.firstElementChild?.remove();
      scrollToEnd();
    },
    print(text: string, stream: Stream = 'system') {
      api.append({ stream, text });
    },
    clear() {
      out.replaceChildren();
    },
    getStdin() {
      return input.value;
    },
    setStdin(value: string) {
      input.value = value;
    },
    setBusy(next: boolean, label?: string) {
      busy = next;
      host.classList.toggle('cb-term-busy', next);
      title.textContent = next ? label ?? '正在运行…' : '终端 · 输出';
      if (next) {
        const row = document.createElement('div');
        row.className = 'cb-term-line cb-term-system';
        row.dataset.marker = 'busy';
        row.textContent = label ?? '正在运行…';
        out.appendChild(row);
        scrollToEnd();
      } else {
        out.querySelector('[data-marker="busy"]')?.remove();
      }
    },
  };

  clearBtn.addEventListener('click', () => api.onClear?.());
  input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      api.onRunShortcut?.();
    }
  });

  return api;
}
