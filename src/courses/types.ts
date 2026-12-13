import type { LanguageId } from '../editor/languages';

export interface Quiz {
  question: string;
  choices: string[];
  answer: number;
  explain: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** 讲解内容：每段一条；以 "## " 开头为子标题，"- " 开头为列表项，正文支持 `行内代码`。 */
  body: string[];
  /** 可在编辑器里直接运行的示例代码。 */
  code?: string;
  language?: LanguageId;
  /** 动手练习要求。 */
  exercise?: string;
  /** 练习提示（点击后显示）。 */
  hint?: string;
  quiz?: Quiz[];
}

export interface Chapter {
  id: string;
  title: string;
  summary: string;
  language: LanguageId;
  lessons: Lesson[];
}

export interface CourseProgress {
  /** lessonId -> 是否完成（跑过示例或答对测验即算）。 */
  completed: Record<string, boolean>;
}

export const COURSE_STORAGE_KEY = 'courseProgress';
