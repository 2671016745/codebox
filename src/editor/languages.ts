/**
 * 语言注册表：每种语言的身份、入口文件名、起始模板、编辑器高亮包与运行方式。
 *
 * 运行方式（runner）：
 *  - remote      ：交给服务端沙箱编译执行（Python / C / C++ / Java / JavaScript）
 *  - python-wasm ：浏览器内 Pyodide（服务器不可用时的回退）
 *  - clang-wasm  ：浏览器内 YoWASP Clang（回退）
 *  - inline-js   ：浏览器内 Worker 执行（回退）
 *  - iframe-web  ：沙箱 iframe 预览（HTML，只能本地）
 *
 * `remote` 标记该语言能否走服务器；走不了就固定用本地运行器。
 */

import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import type { Extension } from '@codemirror/state';

export type LanguageId = 'python' | 'c' | 'cpp' | 'javascript' | 'java' | 'html';

export type RunnerKind = 'remote' | 'python-wasm' | 'clang-wasm' | 'inline-js' | 'iframe-web';

export interface LanguageDef {
  id: LanguageId;
  label: string;
  /** 单文件场景下显示给用户的名字。 */
  entry: string;
  extension: string;
  runner: RunnerKind;
  /** 是否支持交由服务器编译执行。 */
  remote: boolean;
  /** 是否支持“仅编译”（产出可下载的二进制/目标文件）。 */
  compilable: boolean;
  /** 编译产物说明，用于 UI 提示。 */
  artifactHint?: string;
  commentToken: string;
  highlight: () => Extension;
  template: string;
  /** 该语言在课程中的入门顺序，未列入者不出现在学习路径里。 */
  coursePath?: string;
}

export const LANGUAGES: LanguageDef[] = [
  {
    id: 'python',
    label: 'Python',
    entry: 'main.py',
    extension: '.py',
    runner: 'remote',
    remote: true,
    compilable: false,
    commentToken: '#',
    highlight: () => python(),
    template: `# 欢迎来到码盒！点右上角「运行」看看结果。
# 下面这行代码会让电脑打印一句话。
print("你好，世界！")

# 试试把引号里的内容改成你自己的名字。
`,
    coursePath: 'python',
  },
  {
    id: 'c',
    label: 'C',
    entry: 'main.c',
    extension: '.c',
    runner: 'remote',
    remote: true,
    compilable: true,
    artifactHint: 'main（Linux 可执行文件）',
    commentToken: '//',
    highlight: () => cpp(),
    template: `// C 语言：第一行先告诉电脑我们要用输入输出工具。
#include <stdio.h>

int main(void) {
    printf("你好，世界！\\n");
    return 0;
}
`,
    coursePath: 'c',
  },
  {
    id: 'cpp',
    label: 'C++',
    entry: 'main.cpp',
    extension: '.cpp',
    runner: 'remote',
    remote: true,
    compilable: true,
    artifactHint: 'main（Linux 可执行文件）',
    commentToken: '//',
    highlight: () => cpp(),
    template: `// C++：cout 是输出工具。
#include <iostream>

int main() {
    std::cout << "你好，世界！" << std::endl;
    return 0;
}
`,
    coursePath: 'cpp',
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    entry: 'main.js',
    extension: '.js',
    runner: 'remote',
    remote: true,
    compilable: false,
    commentToken: '//',
    highlight: () => javascript(),
    template: `// JavaScript：console.log 会把内容打印到下方终端。
console.log("你好，世界！");

// 也可以做计算：
console.log(6 * 7);
`,
    coursePath: 'javascript',
  },
  {
    id: 'java',
    label: 'Java',
    entry: 'Main.java',
    extension: '.java',
    runner: 'remote',
    remote: true,
    compilable: true,
    artifactHint: 'classes.zip（字节码）',
    commentToken: '//',
    highlight: () => javascript(),
    template: `// Java：公开类的名字必须和文件名一致（Main）。
public class Main {
    public static void main(String[] args) {
        System.out.println("你好，世界！");
    }
}
`,
    coursePath: 'java',
  },
  {
    id: 'html',
    label: '网页 (HTML/CSS)',
    entry: 'index.html',
    extension: '.html',
    runner: 'iframe-web',
    remote: false,
    compilable: false,
    commentToken: '<!-- -->',
    highlight: () => html(),
    template: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>我的第一个网页</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 2rem; background: #0d1117; color: #e6edf3; }
    h1 { color: #4cc2ff; }
  </style>
</head>
<body>
  <h1>你好，世界！</h1>
  <p>这是一个可以直接运行的网页。改改文字，再点「运行」。</p>
</body>
</html>
`,
    coursePath: 'web',
  },
];

export function languageById(id: string): LanguageDef {
  return LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
}

export function languageByFilename(name: string): LanguageDef | null {
  return LANGUAGES.find((l) => l.entry === name) ?? null;
}

export const RUNNABLE_LANGUAGES = LANGUAGES.filter((l) => l.runner !== 'iframe-web');
