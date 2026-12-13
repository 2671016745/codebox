import type { Chapter } from '../types';

export const cChapter: Chapter = {
  id: 'c',
  title: '第 2 章 · C 语言入门',
  summary: '更接近硬件的语言：搞懂编译、类型、指针的第一步。',
  language: 'c',
  lessons: [
    {
      id: 'c-hello',
      title: 'Hello World 与编译',
      body: [
        'C 是编译型语言：先由编译器把整份代码翻译成机器码，再运行。',
        '每个 C 程序都有 `main` 函数，它是程序的入口。`return 0;` 表示正常结束。',
        '`#include <stdio.h>` 是“引入输入输出工具”，没有它 `printf` 不可用。',
        '## 试试仅编译',
        '切到「仅编译」，你会得到一个 main.wasm 文件——那就是编译产物（WebAssembly 二进制），可以下载保存。',
      ],
      language: 'c',
      code: '#include <stdio.h>\n\nint main(void) {\n    printf("你好，世界！\\n");\n    return 0;\n}\n',
      exercise: '让程序打印三行：一句问候、你的年龄、以及 2 的 10 次方。',
      hint: 'printf("%d\\n", 1024); 用 %d 表示整数占位符。',
      quiz: [
        {
          question: 'C 程序从哪里开始执行？',
          choices: ['第一行', 'main 函数', '最后一行', '随机位置'],
          answer: 1,
          explain: '操作系统/运行环境总是先调用 main。',
        },
      ],
    },
    {
      id: 'c-types',
      title: '变量与类型',
      body: [
        'C 里每个变量都要先声明类型，因为计算机需要知道给它多少内存。',
        '- `int`：整数，如 `int age = 18;`',
        '- `double`：小数，如 `double pi = 3.14;`',
        '- `char`：单个字符，用单引号，如 `char c = \'A\';`',
        '## 修改',
        '直接赋值即可：`age = 19;`（不需要重复写 int）。',
        '## 注意',
        'C 不会帮你检查数组越界、类型也必须在写代码时确定，所以出错往往更“硬核”。',
      ],
      language: 'c',
      code: '#include <stdio.h>\n\nint main(void) {\n    int age = 18;\n    double pi = 3.14159;\n    char grade = \'A\';\n    printf("年龄 %d\\n", age);\n    printf("圆周率 %.2f\\n", pi);\n    printf("等级 %c\\n", grade);\n    return 0;\n}\n',
      exercise: '声明两个 int 变量 a=7、b=3，打印它们的和、差、积、商（整数除法）。',
      hint: '整数除法用 / ：printf("%d\\n", a / b); 结果是 2（不是 2.33）。',
      quiz: [
        {
          question: '7 / 2 在 C 的整数运算中等于？',
          choices: ['3.5', '3', '4', '报错'],
          answer: 1,
          explain: '两个 int 相除仍是 int，小数部分被截断。',
        },
      ],
    },
    {
      id: 'c-io',
      title: '输入：scanf',
      body: [
        '`scanf()` 用来读入用户输入，和 `printf` 是一对。',
        '格式：`scanf("%d", &age);` —— 注意变量名前的 `&`，它表示“把这个变量的地址交给 scanf”。',
        '## 常见错误',
        '忘记写 `&` 是最常见的 bug：scanf 会往一个错误的位置写数据。',
        '## 连续读入',
        '`scanf("%d %d", &a, &b);` 可以一次读两个数，用空格分隔。',
      ],
      language: 'c',
      code: '#include <stdio.h>\n\nint main(void) {\n    int a, b;\n    printf("请输入两个整数（空格分隔）：");\n    scanf("%d %d", &a, &b);\n    printf("和是 %d\\n", a + b);\n    return 0;\n}\n',
      exercise: '在输入框填 "3 5" 运行。再改成读一个身高（double）并打印。',
      hint: 'double 用 %lf：scanf("%lf", &height); printf 用 %f。',
      quiz: [
        {
          question: 'scanf 读整数时变量前要加什么符号？',
          choices: ['*', '&', '#', '%'],
          answer: 1,
          explain: '& 表示取地址，scanf 需要知道把值存到哪里。',
        },
      ],
    },
    {
      id: 'c-loop',
      title: '循环与数组',
      body: [
        'C 的 for 循环写成 `for (int i = 0; i < 5; i++)`，三部分分别是：初始值；继续条件；每轮之后做的事。',
        '数组是一块连续内存：`int nums[5] = {1,2,3,4,5};`，下标从 0 开始。',
        '## 越界警告',
        'C 不检查下标范围，`nums[10]` 可能读到别的内存，导致奇怪的结果或崩溃。',
      ],
      language: 'c',
      code: '#include <stdio.h>\n\nint main(void) {\n    int nums[5] = {1, 2, 3, 4, 5};\n    int total = 0;\n    for (int i = 0; i < 5; i++) {\n        total += nums[i];\n    }\n    printf("总和 %d，平均 %.1f\\n", total, total / 5.0);\n    return 0;\n}\n',
      exercise: '不用循环，改用 while 循环求 1~100 的总和。',
      hint: 'int i = 1, sum = 0; while (i <= 100) { sum += i; i++; }',
      quiz: [
        {
          question: 'int nums[5] 的合法下标范围是？',
          choices: ['1~5', '0~4', '0~5', '1~4'],
          answer: 1,
          explain: '长度为 5 的数组下标是 0 到 4。',
        },
      ],
    },
    {
      id: 'c-func',
      title: '函数',
      body: [
        'C 的函数要写明返回类型：`int add(int a, int b) { return a + b; }`',
        '如果函数不返回值，返回类型写 `void`。',
        '函数必须在使用之前声明或定义，否则编译器不认识它。',
        '## 值传递',
        'C 默认把参数“复制一份”给函数，函数里改参数不会影响外面的变量。',
      ],
      language: 'c',
      code: '#include <stdio.h>\n\nint max(int a, int b) {\n    return a > b ? a : b;\n}\n\nint main(void) {\n    printf("较大的是 %d\\n", max(12, 9));\n    return 0;\n}\n',
      exercise: '写一个函数 circle_area(double r) 返回圆面积，并在 main 里打印半径 3 的面积。',
      hint: 'return 3.14159 * r * r;',
      quiz: [
        {
          question: '不返回任何值的函数，返回类型应该写？',
          choices: ['int', 'void', 'null', '空着不写'],
          answer: 1,
          explain: 'void 表示“没有返回值”。',
        },
      ],
    },
  ],
};
