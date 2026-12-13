import type { Chapter } from '../types';

export const webChapter: Chapter = {
  id: 'web',
  title: '第 3 章 · 做网页',
  summary: 'HTML 搭骨架，CSS 做美化，JavaScript 让它动起来。',
  language: 'html',
  lessons: [
    {
      id: 'web-html',
      title: 'HTML：页面的骨架',
      body: [
        '网页由 HTML 构成，它用“标签”描述内容。标签通常是成对的：`<p>文字</p>`。',
        '## 常见标签',
        '- `<h1>` ~ `<h6>`：标题',
        '- `<p>`：段落',
        '- `<a href="...">`：链接',
        '- `<img src="..." alt="...">`：图片',
        '- `<ul><li>`：列表',
        '## 结构',
        '每个页面都有 `<head>`（配置信息）和 `<body>`（可见内容）。',
      ],
      language: 'html',
      code: '<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="utf-8" />\n  <title>我的主页</title>\n</head>\n<body>\n  <h1>我的第一个网页</h1>\n  <p>这是一个段落，我可以放任何想说的话。</p>\n  <ul>\n    <li>学 HTML</li>\n    <li>学 CSS</li>\n    <li>学 JavaScript</li>\n  </ul>\n</body>\n</html>\n',
      exercise: '加一张图片和一个链接。图片可以用 https://via.placeholder.com/200 作为占位图。',
      hint: '<img src="https://via.placeholder.com/200" alt="示例图" />',
      quiz: [
        {
          question: '<body> 里放的是什么？',
          choices: ['页面配置', '页面上看得到的内容', '样式表', '脚本'],
          answer: 1,
          explain: 'head 放配置，body 放可见内容。',
        },
      ],
    },
    {
      id: 'web-css',
      title: 'CSS：让页面好看',
      body: [
        'CSS 负责外观。写法是“选择器 + 规则”：`h1 { color: red; }`。',
        '## 三种引入方式',
        '1. 内联：`<p style="color:red">`',
        '2. 内部样式表：放在 `<style>` 标签里（推荐练习用）',
        '3. 外部文件：`<link rel="stylesheet" href="style.css">`',
        '## 常用属性',
        '- `color` 文字颜色，`background-color` 背景色',
        '- `font-size` 字号，`margin` 外边距，`padding` 内边距',
        '- `border-radius` 圆角',
      ],
      language: 'html',
      code: '<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="utf-8" />\n  <title>样式练习</title>\n  <style>\n    body { font-family: system-ui, sans-serif; background: #0d1117; color: #e6edf3; padding: 2rem; }\n    .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 1.5rem; max-width: 320px; }\n    h1 { color: #4cc2ff; margin-top: 0; }\n    .btn { display: inline-block; background: #1f6feb; color: #fff; padding: .5rem 1rem; border-radius: 8px; text-decoration: none; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <h1>你好，CSS</h1>\n    <p>这是一个卡片。改改颜色和圆角试试看。</p>\n    <a class="btn" href="#">点我</a>\n  </div>\n</body>\n</html>\n',
      exercise: '把卡片改成浅色主题（白底深字），并把按钮改成绿色。',
      hint: '改 body 的 background 为 #ffffff、color 为 #24292f；.btn 的 background 为 #2da44e。',
      quiz: [
        {
          question: 'CSS 中设置文字颜色用哪个属性？',
          choices: ['text-color', 'font-color', 'color', 'foreground'],
          answer: 2,
          explain: 'color 就是文字颜色；背景色才是 background-color。',
        },
      ],
    },
    {
      id: 'web-js',
      title: 'JavaScript：让页面动起来',
      body: [
        'JavaScript（JS）是网页的“大脑”，可以响应点击、修改内容、发请求。',
        '## 操作页面元素',
        '```\n document.querySelector("h1").textContent = "我改掉了标题";\n ```',
        '## 响应点击',
        '```\n document.querySelector(".btn").addEventListener("click", function () {\n  alert("你点了我");\n});\n```',
        '## 试试',
        '把下面的示例载入并运行，然后点按钮。打开浏览器控制台（Console）能看到 console.log 的内容。',
      ],
      language: 'javascript',
      code: 'console.log("页面加载完成");\nlet count = 0;\ncount = count + 1;\nconsole.log("计数：", count);\n',
      exercise: '新建一个 HTML 页面，放一个按钮，点击后用 JS 弹出一个对话框。',
      hint: '用 onclick="alert(\'你好\')" 最简单；进阶用 addEventListener。',
      quiz: [
        {
          question: 'JS 里向页面输出一段文字到控制台用？',
          choices: ['print()', 'console.log()', 'echo()', 'System.out()'],
          answer: 1,
          explain: 'console.log 是 JavaScript 的标准调试输出方法。',
        },
      ],
    },
  ],
};
