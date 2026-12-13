/**
 * 学习面板：章节列表 + 课程正文渲染 + 示例代码载入 + 练习提示 + 自测题。
 * 由 app.ts 提供“把示例载入编辑器”的回调。
 */

import { CHAPTERS, chapterPercent, isCompleted, markCompleted } from './index';
import type { Chapter, Lesson, Quiz } from './types';
import { languageById } from '../editor/languages';

export interface CoursePanelOptions {
  /** 点击「载入并运行」时调用。 */
  onLoadIntoEditor: (lesson: Lesson) => void;
  /** 关闭学习面板，回到 IDE。 */
  onClose: () => void;
}

export interface CoursePanel {
  readonly el: HTMLElement;
  show(): void;
  hide(): void;
  readonly visible: boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 极简 markdown 渲染：## 标题、- 列表、``` 代码块、`行内代码`、**加粗**。 */
function renderRich(parent: HTMLElement, text: string): void {
  let fence = false;
  let codeBuffer: string[] = [];
  for (const raw of text.split('\n')) {
    if (raw.startsWith('```')) {
      if (fence) {
        const pre = el('pre', 'cb-lesson-codeblock');
        pre.textContent = codeBuffer.join('\n');
        parent.appendChild(pre);
        codeBuffer = [];
      }
      fence = !fence;
      continue;
    }
    if (fence) {
      codeBuffer.push(raw);
      continue;
    }
    if (raw.startsWith('## ')) {
      parent.appendChild(el('h3', 'cb-lesson-h3', raw.slice(3)));
      continue;
    }
    if (raw.startsWith('- ')) {
      const li = el('li', undefined, raw.slice(2));
      let list = parent.lastElementChild;
      if (!list || list.tagName !== 'UL') {
        list = el('ul', 'cb-lesson-list');
        parent.appendChild(list);
      }
      list.appendChild(li);
      continue;
    }
    if (raw.trim() === '') continue;
    const p = el('p');
    for (const part of raw.split(/(`[^`]+`|\*\*[^*]+\*\*)/g)) {
      if (part.startsWith('`') && part.endsWith('`')) p.appendChild(el('code', 'cb-inline-code', part.slice(1, -1)));
      else if (part.startsWith('**') && part.endsWith('**')) p.appendChild(el('strong', undefined, part.slice(2, -2)));
      else p.appendChild(document.createTextNode(part));
    }
    parent.appendChild(p);
  }
}

export function createCoursePanel(host: HTMLElement, options: CoursePanelOptions): CoursePanel {
  host.classList.add('cb-learn');
  host.innerHTML = '';

  const side = el('aside', 'cb-learn-side');
  const main = el('section', 'cb-learn-main');
  const topbar = el('div', 'cb-learn-top');
  const title = el('strong', 'cb-learn-title', '从零学编程');
  const closeBtn = el('button', 'cb-btn cb-btn-ghost cb-btn-sm', '返回写代码');
  topbar.append(title, closeBtn);
  host.append(topbar, side, main);

  closeBtn.addEventListener('click', () => options.onClose());

  const renderChapterList = (activeId?: string): void => {
    side.replaceChildren();
    for (const chapter of CHAPTERS) {
      const card = el('div', 'cb-chapter');
      if (activeId === chapter.id) card.classList.add('cb-chapter-active');
      const head = el('div', 'cb-chapter-head');
      head.appendChild(el('span', 'cb-chapter-title', chapter.title));
      const percent = chapterPercent(chapter);
      head.appendChild(el('span', 'cb-chapter-percent', `${percent}%`));
      card.appendChild(head);
      card.appendChild(el('div', 'cb-chapter-summary', chapter.summary));
      const bar = el('div', 'cb-progress');
      const fill = el('div', 'cb-progress-fill');
      fill.style.width = `${percent}%`;
      bar.appendChild(fill);
      card.appendChild(bar);
      const lessons = el('ul', 'cb-lesson-list-nav');
      for (const lesson of chapter.lessons) {
        const li = el('li');
        const btn = el('button', 'cb-lesson-link');
        btn.type = 'button';
        if (isCompleted(lesson.id)) btn.classList.add('cb-done');
        const dot = el('span', 'cb-dot');
        btn.append(dot, document.createTextNode(lesson.title));
        btn.addEventListener('click', () => renderLesson(chapter, lesson));
        li.appendChild(btn);
        lessons.appendChild(li);
      }
      card.appendChild(lessons);
      card.addEventListener('click', (event) => {
        if (event.target === card || event.target === head) {
          card.classList.toggle('cb-chapter-open');
        }
      });
      side.appendChild(card);
    }
  };

  const renderLesson = (chapter: Chapter, lesson: Lesson): void => {
    main.replaceChildren();
    const header = el('div', 'cb-lesson-head');
    header.appendChild(el('div', 'cb-lesson-crumb', `${chapter.title} · ${lesson.title}`));
    header.appendChild(el('h2', 'cb-lesson-title', lesson.title));
    main.appendChild(header);

    const body = el('div', 'cb-lesson-body');
    for (const para of lesson.body) renderRich(body, para);
    main.appendChild(body);

    if (lesson.code) {
      const box = el('div', 'cb-lesson-example');
      const label = el('div', 'cb-lesson-example-label', '示例代码（可运行）');
      const pre = el('pre', 'cb-lesson-example-code');
      pre.textContent = lesson.code;
      const actions = el('div', 'cb-lesson-actions');
      const load = el('button', 'cb-btn cb-btn-primary', '载入并运行');
      load.type = 'button';
      load.addEventListener('click', () => options.onLoadIntoEditor(lesson));
      const copy = el('button', 'cb-btn', '复制代码');
      copy.type = 'button';
      copy.addEventListener('click', () => {
        void navigator.clipboard?.writeText(lesson.code ?? '').then(() => {
          copy.textContent = '已复制';
          setTimeout(() => (copy.textContent = '复制代码'), 1500);
        });
      });
      actions.append(load, copy);
      box.append(label, pre, actions);
      main.appendChild(box);
    }

    if (lesson.exercise) {
      const ex = el('div', 'cb-lesson-exercise');
      ex.appendChild(el('div', 'cb-lesson-sub', '动手练习'));
      renderRich(ex, lesson.exercise);
      if (lesson.hint) {
        const toggle = el('button', 'cb-btn cb-btn-sm', '显示提示');
        toggle.type = 'button';
        const hint = el('div', 'cb-lesson-hint');
        renderRich(hint, lesson.hint);
        hint.hidden = true;
        toggle.addEventListener('click', () => {
          hint.hidden = !hint.hidden;
          toggle.textContent = hint.hidden ? '显示提示' : '隐藏提示';
        });
        ex.append(toggle, hint);
      }
      main.appendChild(ex);
    }

    if (lesson.quiz && lesson.quiz.length > 0) {
      const quizBox = el('div', 'cb-lesson-quiz');
      quizBox.appendChild(el('div', 'cb-lesson-sub', '自测一下'));
      lesson.quiz.forEach((quiz, index) => quizBox.appendChild(renderQuiz(lesson, quiz, index)));
      main.appendChild(quizBox);
    }

    const footer = el('div', 'cb-lesson-foot');
    const doneBtn = el('button', 'cb-btn', isCompleted(lesson.id) ? '已完成 ✓' : '标记为完成');
    doneBtn.type = 'button';
    doneBtn.disabled = isCompleted(lesson.id);
    doneBtn.addEventListener('click', () => {
      markCompleted(lesson.id);
      doneBtn.textContent = '已完成 ✓';
      doneBtn.disabled = true;
      renderChapterList(chapter.id);
    });
    footer.appendChild(doneBtn);
    main.appendChild(footer);
    main.scrollTop = 0;
  };

  const renderQuiz = (lesson: Lesson, quiz: Quiz, index: number): HTMLElement => {
    const box = el('div', 'cb-quiz');
    box.appendChild(el('div', 'cb-quiz-q', `${index + 1}. ${quiz.question}`));
    const choices = el('div', 'cb-quiz-choices');
    let answered = false;
    quiz.choices.forEach((choice, i) => {
      const btn = el('button', 'cb-quiz-choice', choice);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const correct = i === quiz.answer;
        btn.classList.add(correct ? 'cb-correct' : 'cb-wrong');
        if (!correct) choices.children[quiz.answer]?.classList.add('cb-correct');
        const explain = el('div', 'cb-quiz-explain', quiz.explain);
        box.appendChild(explain);
        if (correct) {
          markCompleted(lesson.id);
          renderChapterList();
        }
      });
      choices.appendChild(btn);
    });
    box.appendChild(choices);
    return box;
  };

  renderChapterList();
  const first = CHAPTERS[0]?.lessons[0];
  if (first) renderLesson(CHAPTERS[0], first);

  return {
    el: host,
    visible: !host.hasAttribute('hidden'),
    show() {
      host.removeAttribute('hidden');
      renderChapterList();
    },
    hide() {
      host.setAttribute('hidden', '');
    },
  };
}

export function lessonLanguageLabel(lesson: Lesson): string {
  if (!lesson.language) return '';
  return languageById(lesson.language).label;
}
