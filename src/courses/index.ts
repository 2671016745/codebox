/**
 * 课程注册表与进度管理。
 */

import { loadJSON, saveJSON } from '../core/storage';
import { pythonChapter } from './data/python';
import { cChapter } from './data/c';
import { webChapter } from './data/web';
import { startChapter } from './data/start';
import { COURSE_STORAGE_KEY, type Chapter, type CourseProgress, type Lesson } from './types';

export const CHAPTERS: Chapter[] = [startChapter, pythonChapter, cChapter, webChapter];

export function findLesson(lessonId: string): { chapter: Chapter; lesson: Lesson } | null {
  for (const chapter of CHAPTERS) {
    const lesson = chapter.lessons.find((l) => l.id === lessonId);
    if (lesson) return { chapter, lesson };
  }
  return null;
}

export function loadProgress(): CourseProgress {
  const progress = loadJSON<CourseProgress>(COURSE_STORAGE_KEY, { completed: {} });
  return { completed: progress.completed && typeof progress.completed === 'object' ? progress.completed : {} };
}

export function markCompleted(lessonId: string): void {
  const progress = loadProgress();
  progress.completed[lessonId] = true;
  saveJSON(COURSE_STORAGE_KEY, progress);
}

export function isCompleted(lessonId: string): boolean {
  return Boolean(loadProgress().completed[lessonId]);
}

export function resetProgress(): void {
  saveJSON(COURSE_STORAGE_KEY, { completed: {} });
}

/** 某章完成度（百分比）。 */
export function chapterPercent(chapter: Chapter): number {
  if (chapter.lessons.length === 0) return 0;
  const done = chapter.lessons.filter((l) => isCompleted(l.id)).length;
  return Math.round((done / chapter.lessons.length) * 100);
}
