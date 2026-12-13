/**
 * 项目模型：一个项目 = 一组文件 + 语言 + 当前激活文件。
 * 自动保存到 localStorage（每次改动由调用方触发 persist）。
 */

import { loadJSON, saveJSON } from './storage';
import { languageById, type LanguageId } from '../editor/languages';

export interface ProjectFile {
  name: string;
  language: LanguageId;
  content: string;
}

export interface Project {
  id: string;
  name: string;
  /** 主语言，决定默认运行方式。 */
  language: LanguageId;
  files: ProjectFile[];
  activeFile: number;
  updatedAt: number;
  /** 内置示例项目（课程/模板）不会被覆盖。 */
  builtin?: boolean;
}

const STORE_KEY = 'projects';
const ACTIVE_KEY = 'activeProject';

export function uid(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function defaultProject(language: LanguageId = 'python'): Project {
  const lang = languageById(language);
  return {
    id: uid(),
    name: lang.label,
    language,
    files: [{ name: lang.entry, language, content: lang.template }],
    activeFile: 0,
    updatedAt: Date.now(),
  };
}

export function listProjects(): Project[] {
  const list = loadJSON<Project[]>(STORE_KEY, []);
  return Array.isArray(list) ? list : [];
}

function persistList(projects: Project[]): void {
  // 只保留最近 50 个，避免把存储塞满。
  const trimmed = projects
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 50);
  saveJSON(STORE_KEY, trimmed);
}

export function saveProject(project: Project): void {
  project.updatedAt = Date.now();
  const projects = listProjects();
  const at = projects.findIndex((p) => p.id === project.id);
  if (at >= 0) projects[at] = project;
  else projects.unshift(project);
  persistList(projects);
  saveJSON(ACTIVE_KEY, project.id);
}

export function deleteProject(id: string): void {
  persistList(listProjects().filter((p) => p.id !== id));
  if (loadJSON<string | null>(ACTIVE_KEY, null) === id) saveJSON(ACTIVE_KEY, null);
}

export function getActiveProjectId(): string | null {
  return loadJSON<string | null>(ACTIVE_KEY, null);
}

export function getActiveProject(): Project | null {
  const id = getActiveProjectId();
  if (!id) return null;
  return listProjects().find((p) => p.id === id) ?? null;
}

/** 新建项目时若已有同名语言项目则直接复用。 */
export function ensureStarterProject(): Project {
  const existing = getActiveProject();
  if (existing) return existing;
  const projects = listProjects();
  if (projects.length > 0) {
    saveJSON(ACTIVE_KEY, projects[0].id);
    return projects[0];
  }
  const starter = defaultProject('python');
  saveProject(starter);
  return starter;
}
