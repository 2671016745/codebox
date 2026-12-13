/*
 * tiny-wasi-host: 最小 WASI preview1 宿主，单文件、无依赖。
 * 用于在浏览器 Web Worker 里运行 wasm32-wasi 程序（C / C++ / Rust）。
 * 提供 argv、stdin、stdout、stderr、时钟、随机数；没有文件系统和网络。
 *
 * 来源：https://github.com/devtoolry/tiny-wasi-host （MIT）
 * 复制到这里是为了跟随项目一起构建，并便于按需裁剪。
 */

const ESUCCESS = 0;
const EBADF = 8;
const EINVAL = 28;
const ENOSYS = 52;
const ESPIPE = 70;

export class WasiExit extends Error {
  code: number;
  constructor(code: number) {
    super(`exit(${code})`);
    this.code = code;
  }
}

/**
 * @param options.args 命令行参数
 * @param options.stdin 预置的标准输入字节
 * @param options.write 输出回调，fd 1 = stdout，2 = stderr
 */
export function createWasi({ args, stdin, write }: {
  args: string[];
  stdin: Uint8Array;
  write: (fd: number, text: string) => void;
}): { imports: WebAssembly.Imports; start: (instance: WebAssembly.Instance) => number } {
  let memory: WebAssembly.Memory | null = null;
  let stdinOffset = 0;
  const encoder = new TextEncoder();
  const decoders: Record<number, TextDecoder> = { 1: new TextDecoder(), 2: new TextDecoder() };
  const argBytes = args.map((arg) => encoder.encode(`${arg}\0`));

  const view = () => new DataView(memory!.buffer);
  const bytes = () => new Uint8Array(memory!.buffer);

  function iovecs(ptr: number, count: number): Array<[number, number]> {
    const dv = view();
    const list: Array<[number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      list.push([dv.getUint32(ptr + i * 8, true), dv.getUint32(ptr + i * 8 + 4, true)]);
    }
    return list;
  }

  function writeStrings(list: Uint8Array[], ptrs: number, buf: number): number {
    const dv = view();
    let offset = buf;
    list.forEach((item, i) => {
      dv.setUint32(ptrs + i * 4, offset, true);
      bytes().set(item, offset);
      offset += item.length;
    });
    return ESUCCESS;
  }

  const wasi = {
    args_sizes_get(countPtr: number, sizePtr: number): number {
      view().setUint32(countPtr, argBytes.length, true);
      view().setUint32(sizePtr, argBytes.reduce((sum, item) => sum + item.length, 0), true);
      return ESUCCESS;
    },
    args_get: (ptrs: number, buf: number) => writeStrings(argBytes, ptrs, buf),
    environ_sizes_get(countPtr: number, sizePtr: number): number {
      view().setUint32(countPtr, 0, true);
      view().setUint32(sizePtr, 0, true);
      return ESUCCESS;
    },
    environ_get: () => ESUCCESS,
    fd_write(fd: number, iovs: number, count: number, writtenPtr: number): number {
      if (fd !== 1 && fd !== 2) return EBADF;
      let written = 0;
      for (const [ptr, len] of iovecs(iovs, count)) {
        write(fd, decoders[fd].decode(bytes().subarray(ptr, ptr + len), { stream: true }));
        written += len;
      }
      view().setUint32(writtenPtr, written, true);
      return ESUCCESS;
    },
    fd_read(fd: number, iovs: number, count: number, readPtr: number): number {
      if (fd !== 0) return EBADF;
      let read = 0;
      for (const [ptr, len] of iovecs(iovs, count)) {
        const chunk = stdin.subarray(stdinOffset, stdinOffset + len);
        bytes().set(chunk, ptr);
        stdinOffset += chunk.length;
        read += chunk.length;
        if (chunk.length < len) break;
      }
      view().setUint32(readPtr, read, true);
      return ESUCCESS;
    },
    fd_fdstat_get(fd: number, ptr: number): number {
      if (fd > 2) return EBADF;
      const dv = view();
      dv.setUint8(ptr, 2); // character device
      dv.setUint16(ptr + 2, 0, true);
      dv.setBigUint64(ptr + 8, 0n, true);
      dv.setBigUint64(ptr + 16, 0n, true);
      return ESUCCESS;
    },
    fd_close: (fd: number) => (fd <= 2 ? ESUCCESS : EBADF),
    fd_seek: (fd: number) => (fd <= 2 ? ESPIPE : EBADF),
    fd_prestat_get: () => EBADF,
    fd_prestat_dir_name: () => EBADF,
    clock_res_get(_id: number, ptr: number): number {
      view().setBigUint64(ptr, 1000n, true);
      return ESUCCESS;
    },
    clock_time_get(id: number, _precision: number, ptr: number): number {
      const ns = id === 0 ? BigInt(Date.now()) * 1_000_000n : BigInt(Math.round(performance.now() * 1e6));
      if (id > 3) return EINVAL;
      view().setBigUint64(ptr, ns, true);
      return ESUCCESS;
    },
    random_get(ptr: number, len: number): number {
      for (let offset = 0; offset < len; offset += 65536) {
        crypto.getRandomValues(bytes().subarray(ptr + offset, ptr + Math.min(len, offset + 65536)));
      }
      return ESUCCESS;
    },
    sched_yield: () => ESUCCESS,
    proc_exit(code: number): never {
      throw new WasiExit(code);
    },
  };

  const imports = {
    wasi_snapshot_preview1: new Proxy(wasi, { get: (target, name) => (target as Record<string, unknown>)[name as string] ?? (() => ENOSYS) }),
  };

  function start(instance: WebAssembly.Instance): number {
    memory = instance.exports.memory as WebAssembly.Memory;
    try {
      (instance.exports._start as () => void)();
      return 0;
    } catch (error) {
      if (error instanceof WasiExit) return error.code;
      throw error;
    } finally {
      for (const fd of [1, 2]) {
        const rest = decoders[fd].decode();
        if (rest) write(fd, rest);
      }
    }
  }

  return { imports, start };
}
