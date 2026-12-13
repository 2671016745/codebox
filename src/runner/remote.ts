/**
 * 远程运行器：把代码发到服务端沙箱编译执行。
 * 服务器不可达时自动回退到浏览器内的 WebAssembly 运行器，并在终端说明。
 */

import { system, type Artifact, type BuildOutcome, type OutputChunk, type RunRequest, type Runner } from './types';
import { getApiConfig } from '../config';

interface ApiResponse {
  ok?: boolean;
  error?: string;
  exitCode?: number;
  stdout?: string;
  stderr?: string;
  compileStdout?: string;
  compileStderr?: string;
  timedOut?: boolean;
  stage?: string;
  artifactBase64?: string;
  artifactName?: string;
  artifactMime?: string;
}

async function callApi(path: string, body: Record<string, unknown>): Promise<ApiResponse> {
  const { base, token } = getApiConfig();
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  let data: ApiResponse;
  try {
    data = (await response.json()) as ApiResponse;
  } catch {
    throw new Error(`服务器返回了无法解析的内容（HTTP ${response.status}）`);
  }
  if (!response.ok && data.error) throw new Error(data.error);
  if (!response.ok) throw new Error(`服务器错误 HTTP ${response.status}`);
  return data;
}

/** fetch 层面的失败（断网、跨域、服务器宕机），用于触发回退。 */
function isTransportError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && /fetch|network|Failed/i.test(error.message));
}

export function createRemoteRunner(language: string, fallback: Runner | null): Runner {
  return {
    language: fallback?.language ?? (language as Runner['language']),

    async run(req: RunRequest, onOutput: (chunk: OutputChunk) => void): Promise<number> {
      try {
        const data = await callApi('/api/run', { language, code: req.code, stdin: req.stdin, mode: 'run' });
        if (data.compileStderr) onOutput({ stream: 'stderr', text: data.compileStderr });
        if (data.compileStdout) onOutput({ stream: 'system', text: data.compileStdout });
        if (data.stdout) onOutput({ stream: 'stdout', text: data.stdout });
        if (data.stderr) onOutput({ stream: 'stderr', text: data.stderr });
        if (data.timedOut) onOutput(system('（服务器已强制停止超时程序）\n'));
        return data.exitCode ?? 0;
      } catch (error) {
        if (isTransportError(error) && fallback) {
          onOutput(system(`⚠ 连不上编译服务器（${error instanceof Error ? error.message : '网络错误'}），改用浏览器内运行。\n`));
          return fallback.run(req, onOutput);
        }
        throw error;
      }
    },

    async build(req: RunRequest, onOutput: (chunk: OutputChunk) => void): Promise<BuildOutcome> {
      try {
        const data = await callApi('/api/build', { language, code: req.code, mode: 'build' });
        const log = `${data.compileStdout ?? ''}${data.compileStderr ?? ''}${data.stderr ?? ''}`;
        if (log) onOutput({ stream: 'stderr', text: log });
        if (!data.ok) return { ok: false, log };
        if (!data.artifactBase64) return { ok: true, log };
        const bytes = Uint8Array.from(atob(data.artifactBase64), (c) => c.charCodeAt(0));
        const artifact: Artifact = {
          name: data.artifactName ?? 'artifact',
          bytes,
          mime: data.artifactMime ?? 'application/octet-stream',
        };
        return { ok: true, log, artifact };
      } catch (error) {
        if (isTransportError(error) && fallback) {
          onOutput(system(`⚠ 连不上编译服务器，改用浏览器内编译。\n`));
          return fallback.build ? fallback.build(req, onOutput) : { ok: false, log: '浏览器内不支持该语言的仅编译。' };
        }
        throw error;
      }
    },

    stop(): void {
      fallback?.stop();
    },
    dispose(): void {
      fallback?.dispose();
    },
  };
}
