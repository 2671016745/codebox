/** 运行器通用类型：主线程与各语言运行器之间的约定。 */

import type { LanguageId } from '../editor/languages';

export type Stream = 'stdout' | 'stderr' | 'system';

export interface OutputChunk {
  stream: Stream;
  text: string;
}

/** “仅编译”的产物。 */
export interface Artifact {
  name: string;
  bytes: Uint8Array;
  mime: string;
}

export interface BuildOutcome {
  ok: boolean;
  /** 诊断信息（编译器 warnings / errors 原文）。 */
  log: string;
  artifact?: Artifact;
}

export type StopHandle = { stopped: boolean };

export interface RunRequest {
  language: LanguageId;
  code: string;
  stdin: string;
  /** 追加到源码前的引导代码（例如重定向 stdin）。 */
  prologue?: string;
  /** iframe 类运行器的挂载点（HTML 预览面板）。 */
  mount?: HTMLElement | null;
}

export interface Runner {
  readonly language: LanguageId;
  /**
   * 运行代码；输出通过 onOutput 增量回调；返回进程退出码。
   * 抛出的错误由调用方统一转成系统消息。
   */
  run(req: RunRequest, onOutput: (chunk: OutputChunk) => void): Promise<number>;
  /** 仅编译，不运行。不支持时返回 ok:false。 */
  build?(req: RunRequest, onOutput: (chunk: OutputChunk) => void): Promise<BuildOutcome>;
  /** 强制停止（终止 worker / 销毁 iframe）。 */
  stop(): void;
  dispose(): void;
}

/** 系统消息：用于向用户解释当前状态，不算程序输出。 */
export function system(text: string): OutputChunk {
  return { stream: 'system', text };
}
