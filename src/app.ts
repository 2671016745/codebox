/**
 * 应用外壳：把编辑器、终端、文件列表、课程面板和运行控制装配起来。
 */

import './style.css';
import { ensureStarterProject, listProjects, saveProject, deleteProject, defaultProject, type Project } from './core/project';
import { prefs } from './core/storage';
import { LANGUAGES, languageById, type LanguageDef } from './editor/languages';
import { CodeEditor } from './editor/editor';
import { runnerFor, downloadArtifact, disposeRunners, setRemoteMode, isRemoteMode } from './runner/runners';
import { checkHealth, getApiConfig, getRunMode, setApiConfig } from './config';
import type { OutputChunk } from './runner/types';
import { createTerminal, type Terminal } from './ui/terminal';
import { createCoursePanel, type CoursePanel } from './courses/coursePanel';
import type { Lesson } from './courses/types';

const MAX_OUTPUT_CHARS = 200_000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

class ToastHost {
  private host: HTMLElement;
  constructor(host: HTMLElement) {
    this.host = host;
  }
  show(message: string, kind: 'info' | 'error' = 'info'): void {
    const toast = el('div', `cb-toast cb-toast-${kind}`, message);
    this.host.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('cb-toast-in'));
    setTimeout(() => {
      toast.classList.remove('cb-toast-in');
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }
}

export class App {
  private root: HTMLElement;
  private toast: ToastHost;
  private project!: Project;
  private editor!: CodeEditor;
  private terminal!: Terminal;
  private coursePanel!: CoursePanel;
  private running = false;
  private timer: number | null = null;

  private langSelect!: HTMLSelectElement;
  private modeSelect!: HTMLSelectElement;
  private runBtn!: HTMLButtonElement;
  private buildBtn!: HTMLButtonElement;
  private stopBtn!: HTMLButtonElement;
  private sidebar!: HTMLElement;
  private fileList!: HTMLElement;
  private fileTabs!: HTMLElement;
  private editorHost!: HTMLElement;
  private termHost!: HTMLElement;
  private previewHost!: HTMLElement;
  private bottomTabs!: HTMLElement;
  private learnBtn!: HTMLButtonElement;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = '';
    const toastHost = el('div', 'cb-toast-host');
    this.toast = new ToastHost(toastHost);
    this.buildShell();
    root.append(toastHost);
    this.project = ensureStarterProject();
    this.setupEditor();
    this.setupFiles();
    this.setupCourses();
    this.applyTheme(prefs.theme);
    this.bindGlobalKeys();
    this.refreshTopbar();
    void this.probeServer();
  }

  /** 切换“服务器编译 / 本机浏览器编译”。 */
  private applyRunMode(server: boolean): void {
    setRemoteMode(server);
    this.modeSelect.value = server ? 'server' : 'local';
    this.refreshTopbar();
    this.toast.show(server ? '代码将在服务器上编译执行。' : '代码将在这台设备的浏览器里编译执行（首次会下载工具链）。');
    if (server) void this.probeServer();
  }

  /** 启动时探活：服务器连不上就自动切回本机运行，避免点了运行没反应。 */
  private async probeServer(): Promise<void> {
    const { base, token } = getApiConfig();
    if (!token) {
      if (isRemoteMode()) {
        setRemoteMode(false);
        this.modeSelect.value = 'local';
        this.refreshTopbar();
        this.toast.show('还没配置编译服务器 token，已用本机浏览器运行。点「⚙ 服务器」填写。', 'error');
      }
      return;
    }
    const ok = await checkHealth(base);
    if (ok) {
      if (isRemoteMode()) this.toast.show(`已连接编译服务器：${base}`);
      return;
    }
    if (isRemoteMode()) {
      setRemoteMode(false);
      this.modeSelect.value = 'local';
      this.refreshTopbar();
      this.toast.show(`连不上编译服务器（${base}），已切换为本机浏览器运行。点「⚙ 服务器」可修改地址。`, 'error');
    }
  }

  private editServerConfig(): void {
    const cfg = getApiConfig();
    const base = window.prompt('编译服务器地址（例如 http://103.149.93.202:8003）', cfg.base);
    if (base === null) return;
    const token = window.prompt('服务器 token（服务器上 /etc/systemd/system/codebox.service 里的 CODEBOX_TOKEN）', cfg.token);
    if (token === null) return;
    setApiConfig({ base, token });
    this.toast.show('已保存，正在检查连接…');
    void this.probeServer();
  }

  // ---------------------------------------------------------------- 骨架

  private buildShell(): void {
    const app = el('div', 'cb-app');

    const top = el('header', 'cb-topbar');
    const brand = el('div', 'cb-brand');
    brand.innerHTML = '<span class="cb-logo">&lt;/&gt;</span>';
    brand.appendChild(el('span', 'cb-brand-name', '码盒 CodeBox'));
    brand.appendChild(el('span', 'cb-brand-sub', '浏览器里的编程课'));
    top.appendChild(brand);

    const actions = el('div', 'cb-top-actions');
    const menuBtn = el('button', 'cb-btn cb-menu-btn', '☰');
    menuBtn.type = 'button';
    menuBtn.setAttribute('aria-label', '打开文件列表');
    menuBtn.addEventListener('click', () => this.sidebar.classList.toggle('cb-open'));
    this.langSelect = document.createElement('select');
    this.langSelect.className = 'cb-select';
    this.langSelect.setAttribute('aria-label', '选择语言');
    this.runBtn = el('button', 'cb-btn cb-btn-primary', '▶ 运行');
    this.buildBtn = el('button', 'cb-btn', '仅编译');
    this.stopBtn = el('button', 'cb-btn cb-btn-danger', '■ 停止');
    this.stopBtn.disabled = true;
    this.learnBtn = el('button', 'cb-btn', '📚 学编程');
    const themeBtn = el('button', 'cb-btn', '🌙 主题');
    themeBtn.addEventListener('click', () => this.toggleTheme());
    this.modeSelect = document.createElement('select');
    this.modeSelect.className = 'cb-select cb-mode-select';
    this.modeSelect.setAttribute('aria-label', '运行位置');
    this.modeSelect.title = '代码在哪里编译执行';
    for (const [value, label] of [['server', '运行：服务器'], ['local', '运行：本机浏览器']] as const) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      this.modeSelect.appendChild(opt);
    }
    this.modeSelect.value = getRunMode();

    const settingsBtn = el('button', 'cb-btn', '⚙ 服务器');
    settingsBtn.type = 'button';
    settingsBtn.title = '配置编译服务器地址与 token';
    settingsBtn.addEventListener('click', () => this.editServerConfig());

    actions.append(this.modeSelect, settingsBtn, menuBtn, this.langSelect, this.runBtn, this.buildBtn, this.stopBtn, this.learnBtn, themeBtn);
    top.appendChild(actions);

    const body = el('div', 'cb-body');

    this.sidebar = el('aside', 'cb-sidebar');
    const sideHead = el('div', 'cb-side-head');
    sideHead.appendChild(el('span', undefined, '文件'));
    const addFile = el('button', 'cb-btn cb-btn-ghost cb-btn-sm', '＋ 新建');
    addFile.type = 'button';
    addFile.addEventListener('click', () => this.addFile());
    sideHead.appendChild(addFile);
    this.sidebar.appendChild(sideHead);
    this.fileList = el('ul', 'cb-filelist');
    this.sidebar.appendChild(this.fileList);
    const sideFoot = el('div', 'cb-side-foot');
    const delProject = el('button', 'cb-btn cb-btn-ghost cb-btn-sm', '删除当前项目');
    delProject.type = 'button';
    delProject.addEventListener('click', () => this.removeProject());
    sideFoot.appendChild(delProject);
    this.sidebar.appendChild(sideFoot);

    const main = el('main', 'cb-main');
    this.fileTabs = el('div', 'cb-file-tabs');
    this.editorHost = el('div', 'cb-editor-host');
    const bottom = el('section', 'cb-bottom');
    this.bottomTabs = el('div', 'cb-bottom-tabs');
    const termTab = el('button', 'cb-tab cb-tab-active', '终端');
    termTab.type = 'button';
    const previewTab = el('button', 'cb-tab', '网页预览');
    previewTab.type = 'button';
    this.bottomTabs.append(termTab, previewTab);
    this.termHost = el('div', 'cb-term-host');
    this.previewHost = el('div', 'cb-preview-host');
    this.previewHost.hidden = true;
    bottom.append(this.bottomTabs, this.termHost, this.previewHost);
    termTab.addEventListener('click', () => this.switchBottom('term'));
    previewTab.addEventListener('click', () => this.switchBottom('preview'));
    this.previewTab = previewTab;
    this.termTab = termTab;

    main.append(this.fileTabs, this.editorHost, bottom);
    body.append(this.sidebar, main);
    app.append(top, body);

    this.coursePanel = createCoursePanel(el('section', 'cb-learn'), {
      onLoadIntoEditor: (lesson) => this.loadLessonIntoEditor(lesson),
      onClose: () => this.showIde(),
    });
    this.coursePanel.hide();

    this.root.append(app, this.coursePanel.el);
    this.terminal = createTerminal(this.termHost);
    this.terminal.onRunShortcut = () => void this.run();
    this.terminal.onClear = () => this.terminal.clear();
  }

  private previewTab!: HTMLButtonElement;
  private termTab!: HTMLButtonElement;

  private switchBottom(which: 'term' | 'preview'): void {
    const isTerm = which === 'term';
    this.termTab.classList.toggle('cb-tab-active', isTerm);
    this.previewTab.classList.toggle('cb-tab-active', !isTerm);
    this.termHost.hidden = !isTerm;
    this.previewHost.hidden = isTerm;
  }

  // ---------------------------------------------------------------- 编辑器与文件

  private setupEditor(): void {
    const file = this.activeFile();
    this.editor = new CodeEditor(this.editorHost, {
      value: file.content,
      language: languageById(file.language),
      onChange: (value) => {
        const current = this.activeFile();
        current.content = value;
        this.persist();
      },
    });
  }

  private activeFile() {
    return this.project.files[Math.min(this.project.activeFile, this.project.files.length - 1)];
  }

  private setupFiles(): void {
    this.langSelect.replaceChildren();
    for (const lang of LANGUAGES) {
      const opt = document.createElement('option');
      opt.value = lang.id;
      opt.textContent = `${lang.label}${lang.compilable ? '（可编译）' : ''}`;
      this.langSelect.appendChild(opt);
    }
    this.langSelect.value = this.project.language;
    this.langSelect.addEventListener('change', () => this.switchLanguage(this.langSelect.value));
    this.modeSelect.addEventListener('change', () => this.applyRunMode(this.modeSelect.value === 'server'));
    this.renderFileList();
    this.renderTabs();
  }

  private renderFileList(): void {
    this.fileList.replaceChildren();
    this.project.files.forEach((file, index) => {
      const li = el('li');
      const btn = el('button', 'cb-file');
      btn.type = 'button';
      btn.classList.toggle('cb-file-active', index === this.project.activeFile);
      btn.appendChild(el('span', 'cb-file-name', file.name));
      const lang = languageById(file.language);
      btn.appendChild(el('span', 'cb-file-lang', lang.label));
      btn.addEventListener('click', () => this.selectFile(index));
      if (!this.project.builtin && this.project.files.length > 1) {
        const close = el('span', 'cb-file-close', '×');
        close.addEventListener('click', (event) => {
          event.stopPropagation();
          this.closeFile(index);
        });
        btn.appendChild(close);
      }
      li.appendChild(btn);
      this.fileList.appendChild(li);
    });
  }

  private renderTabs(): void {
    this.fileTabs.replaceChildren();
    this.project.files.forEach((file, index) => {
      const tab = el('button', 'cb-filetab');
      tab.type = 'button';
      tab.classList.toggle('cb-filetab-active', index === this.project.activeFile);
      tab.textContent = file.name;
      tab.addEventListener('click', () => this.selectFile(index));
      this.fileTabs.appendChild(tab);
    });
  }

  private selectFile(index: number): void {
    if (index < 0 || index >= this.project.files.length) return;
    this.project.activeFile = index;
    const file = this.activeFile();
    this.editor.setValue(file.content);
    this.editor.setLanguage(languageById(file.language));
    this.renderFileList();
    this.renderTabs();
    this.persist();
    this.editor.focus();
  }

  private addFile(): void {
    const lang = languageById(this.project.language);
    const used = new Set(this.project.files.map((f) => f.name));
    let name = `newfile${lang.extension}`;
    for (let i = 2; used.has(name); i += 1) name = `newfile${i}${lang.extension}`;
    this.project.files.push({ name, language: lang.id, content: lang.template });
    this.project.activeFile = this.project.files.length - 1;
    this.selectFile(this.project.activeFile);
  }

  private closeFile(index: number): void {
    if (this.project.files.length <= 1) {
      this.toast.show('至少保留一个文件', 'error');
      return;
    }
    this.project.files.splice(index, 1);
    this.project.activeFile = Math.max(0, Math.min(this.project.activeFile, this.project.files.length - 1));
    this.selectFile(this.project.activeFile);
  }

  private switchLanguage(id: string): void {
    const lang = languageById(id);
    if (this.project.language === lang.id) return;
    // 语言切换会重建一个该语言的默认项目，避免把 Python 代码送进 C 编译器。
    const projects = listProjects().filter((p) => p.language === lang.id);
    this.project = projects[0] ?? defaultProject(lang.id);
    saveProject(this.project);
    this.editor.setValue(this.activeFile().content);
    this.editor.setLanguage(lang);
    this.renderFileList();
    this.renderTabs();
    this.langSelect.value = lang.id;
    this.refreshTopbar();
  }

  private removeProject(): void {
    if (this.project.builtin) {
      this.toast.show('内置示例不能删除，可以直接改内容', 'error');
      return;
    }
    if (!window.confirm(`确定删除项目「${this.project.name}」吗？此操作不可恢复。`)) return;
    deleteProject(this.project.id);
    disposeRunners();
    this.project = ensureStarterProject();
    this.editor.setValue(this.activeFile().content);
    this.editor.setLanguage(languageById(this.project.language));
    this.setupFiles();
    this.refreshTopbar();
    this.toast.show('已删除项目');
  }

  private persist(): void {
    saveProject(this.project);
  }

  private refreshTopbar(): void {
    const lang = languageById(this.project.language);
    // 本机浏览器模式只有 C/C++ 有“仅编译”能力；Java 的仅编译只在服务器上可用。
    const localBuilds = this.project.language === 'c' || this.project.language === 'cpp';
    this.buildBtn.hidden = !lang.compilable || !(isRemoteMode() || localBuilds);
    this.buildBtn.title = lang.compilable
      ? `编译并下载 ${lang.artifactHint ?? '产物'}`
      : '该语言解释执行，没有独立编译步骤';
  }

  // ---------------------------------------------------------------- 课程

  private setupCourses(): void {
    this.learnBtn.addEventListener('click', () => this.showLearn());
  }

  private showLearn(): void {
    this.coursePanel.show();
    this.editorHost.closest('.cb-app')?.classList.add('cb-learn-mode');
  }

  private showIde(): void {
    this.coursePanel.hide();
    this.editorHost.closest('.cb-app')?.classList.remove('cb-learn-mode');
  }

  private loadLessonIntoEditor(lesson: Lesson): void {
    const langId = lesson.language ?? this.project.language;
    const lang: LanguageDef = languageById(langId);
    let target = listProjects().find((p) => p.language === langId && !p.builtin);
    if (!target) {
      target = defaultProject(langId);
      target.name = `${lang.label} 练习`;
    }
    if (lesson.code) {
      const file = target.files[target.activeFile];
      file.content = lesson.code;
    }
    this.project = target;
    saveProject(target);
    this.showIde();
    this.editor.setValue(this.activeFile().content);
    this.editor.setLanguage(lang);
    this.setupFiles();
    this.refreshTopbar();
    this.terminal.clear();
    this.toast.show(`已载入「${lesson.title}」的示例，点运行试试`);
    if (lesson.code) void this.run();
  }

  // ---------------------------------------------------------------- 运行

  private async run(): Promise<void> {
    if (this.running) {
      this.toast.show('程序正在运行中', 'error');
      return;
    }
    this.syncEditorToModel();
    const file = this.activeFile();
    const lang = languageById(file.language);
    this.running = true;
    this.setControlsRunning(true);
    this.terminal.setBusy(true);
    this.terminal.print(`—— 运行 ${file.name}（${lang.label}）——\n`);

    if (lang.runner === 'iframe-web') this.switchBottom('preview');
    else if (lang.id !== 'html') this.switchBottom('term');

    const runner = runnerFor(lang.id);
    const started = Date.now();
    try {
      const exitCode = await runner.run(
        { language: lang.id, code: file.content, stdin: this.terminal.getStdin(), mount: this.previewHost },
        (chunk: OutputChunk) => this.emit(chunk),
      );
      const ms = Date.now() - started;
      this.terminal.print(`\n进程结束，退出码 ${exitCode}（用时 ${(ms / 1000).toFixed(2)} 秒）`, 'system');
      if (exitCode !== 0) this.terminal.print('提示：非 0 退出码通常表示出错了，看上面的报错信息。', 'system');
    } catch (error) {
      this.terminal.print(`运行器错误：${error instanceof Error ? error.message : String(error)}\n`, 'stderr');
    } finally {
      this.finishRun();
    }
  }

  private async build(): Promise<void> {
    if (this.running) {
      this.toast.show('程序正在运行中', 'error');
      return;
    }
    this.syncEditorToModel();
    const file = this.activeFile();
    const lang = languageById(file.language);
    const runner = runnerFor(lang.id);
    if (!runner.build) {
      this.toast.show('该语言是解释型，没有独立编译步骤；可用「运行」直接执行。', 'error');
      return;
    }
    this.running = true;
    this.setControlsRunning(true);
    this.terminal.setBusy(true, '正在编译…');
    this.terminal.print(`—— 仅编译 ${file.name} ——\n`);
    try {
      const outcome = await runner.build(
        { language: lang.id, code: file.content, stdin: '', mount: null },
        (chunk: OutputChunk) => this.emit(chunk),
      );
      if (outcome.ok && outcome.artifact) {
        downloadArtifact(outcome.artifact);
        this.terminal.print('\n编译成功，产物已开始下载。', 'system');
      } else if (outcome.ok) {
        this.terminal.print('\n编译通过，没有警告。', 'system');
      } else {
        this.terminal.print('\n编译未通过，请根据上面的提示修改。', 'stderr');
      }
    } catch (error) {
      this.terminal.print(`编译出错：${error instanceof Error ? error.message : String(error)}\n`, 'stderr');
    } finally {
      this.finishRun();
    }
  }

  private finishRun(): void {
    this.running = false;
    this.setControlsRunning(false);
    this.terminal.setBusy(false);
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }

  private stop(): void {
    if (!this.running) return;
    const file = this.activeFile();
    runnerFor(file.language).stop();
    this.terminal.print('\n已手动停止。', 'system');
    this.finishRun();
  }

  private emit(chunk: OutputChunk): void {
    if (this.terminalElChars + chunk.text.length > MAX_OUTPUT_CHARS) {
      if (this.terminalElChars < MAX_OUTPUT_CHARS) {
        this.terminal.print(`\n[输出超过 ${MAX_OUTPUT_CHARS} 字符，已截断]\n`, 'system');
        this.terminalElChars = MAX_OUTPUT_CHARS;
      }
      return;
    }
    this.terminalElChars += chunk.text.length;
    this.terminal.append(chunk);
  }

  private terminalElChars = 0;

  private syncEditorToModel(): void {
    this.activeFile().content = this.editor.getValue();
    this.persist();
  }

  private setControlsRunning(running: boolean): void {
    this.runBtn.disabled = running;
    this.buildBtn.disabled = running;
    this.stopBtn.disabled = !running;
    this.langSelect.disabled = running;
    this.learnBtn.disabled = running;
    this.runBtn.textContent = running ? '运行中…' : '▶ 运行';
  }

  private bindGlobalKeys(): void {
    this.runBtn.addEventListener('click', () => void this.run());
    this.buildBtn.addEventListener('click', () => void this.build());
    this.stopBtn.addEventListener('click', () => this.stop());
    window.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void this.run();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '.') {
        event.preventDefault();
        this.stop();
      }
    });
  }

  private toggleTheme(): void {
    const next = prefs.theme === 'dark' ? 'light' : 'dark';
    prefs.theme = next;
    this.applyTheme(next);
  }

  private applyTheme(theme: 'dark' | 'light'): void {
    document.documentElement.dataset.theme = theme;
    const btn = this.root.querySelector('.cb-top-actions .cb-btn:last-child');
    if (btn) btn.textContent = theme === 'dark' ? '🌙 主题' : '☀️ 主题';
  }
}

export function bootstrap(root: HTMLElement): App {
  return new App(root);
}
