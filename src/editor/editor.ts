/**
 * CodeMirror 6 编辑器封装：语法高亮、行号、括号匹配、自动补全、
 * 搜索、代码折叠、移动端友好的触摸滚动与暗/亮主题。
 */

import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, rectangularSelection, crosshairCursor, dropCursor } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, indentOnInput, bracketMatching, foldGutter, foldKeymap, HighlightStyle } from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { lintKeymap } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import type { Extension } from '@codemirror/state';
import type { LanguageDef } from './languages';

const darkHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#ff7b72' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a5d6ff' },
  { tag: [tags.number, tags.bool, tags.null], color: '#79c0ff' },
  { tag: tags.comment, color: '#8b949e', fontStyle: 'italic' },
  { tag: tags.function(tags.variableName), color: '#d2a8ff' },
  { tag: [tags.typeName, tags.className], color: '#ffa657' },
  { tag: tags.propertyName, color: '#7ee787' },
  { tag: tags.operator, color: '#ff7b72' },
  { tag: tags.definition(tags.variableName), color: '#e6edf3' },
  { tag: tags.heading, color: '#4cc2ff', fontWeight: '700' },
  { tag: tags.tagName, color: '#7ee787' },
  { tag: tags.attributeName, color: '#ffa657' },
]);

const lightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#cf222e' },
  { tag: [tags.string, tags.special(tags.string)], color: '#0a3069' },
  { tag: [tags.number, tags.bool, tags.null], color: '#0550ae' },
  { tag: tags.comment, color: '#6e7781', fontStyle: 'italic' },
  { tag: tags.function(tags.variableName), color: '#8250df' },
  { tag: [tags.typeName, tags.className], color: '#953800' },
  { tag: tags.propertyName, color: '#116329' },
  { tag: tags.operator, color: '#cf222e' },
  { tag: tags.definition(tags.variableName), color: '#24292f' },
  { tag: tags.heading, color: '#0550ae', fontWeight: '700' },
  { tag: tags.tagName, color: '#116329' },
  { tag: tags.attributeName, color: '#953800' },
]);

export interface EditorOptions {
  value: string;
  language: LanguageDef;
  onChange?: (value: string) => void;
  theme?: 'dark' | 'light';
  readOnly?: boolean;
}

export class CodeEditor {
  private view: EditorView;
  private languageCompartment = new Compartment();
  private themeCompartment = new Compartment();
  private readonly readOnly: boolean;

  constructor(host: HTMLElement, options: EditorOptions) {
    this.readOnly = options.readOnly ?? false;
    const theme = options.theme ?? 'dark';
    this.view = new EditorView({
      state: EditorState.create({
        doc: options.value,
        extensions: this.extensions(options.language, theme),
      }),
      parent: host,
    });
  }

  private baseExtensions(theme: string): Extension[] {
    return [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      rectangularSelection(),
      crosshairCursor(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      highlightSelectionMatches(),
      history(),
      syntaxHighlighting(theme === 'light' ? lightHighlight : darkHighlight),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        ...lintKeymap,
        indentWithTab,
      ]),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (update.docChanged && this.onChange) this.onChange(update.state.doc.toString());
      }),
    ];
  }

  private onChange?: (value: string) => void;

  private extensions(language: LanguageDef, theme: string): Extension[] {
    const themeExtension = EditorView.theme(
      {
        '&': { fontSize: '14px', height: '100%', backgroundColor: 'transparent', color: theme === 'light' ? '#24292f' : '#e6edf3' },
        '.cm-content': { fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace", padding: '8px 0', caretColor: theme === 'light' ? '#0550ae' : '#4cc2ff', touchAction: 'pan-y' },
        '.cm-gutters': { backgroundColor: 'transparent', color: theme === 'light' ? '#8c959f' : '#6e7681', border: 'none', paddingLeft: '4px' },
        '.cm-activeLine': { backgroundColor: theme === 'light' ? 'rgba(5,80,174,0.08)' : 'rgba(76,194,255,0.08)' },
        '.cm-activeLineGutter': { backgroundColor: theme === 'light' ? 'rgba(5,80,174,0.12)' : 'rgba(76,194,255,0.12)' },
        '&.cm-focused': { outline: 'none' },
        '.cm-cursor': { borderLeftColor: theme === 'light' ? '#0550ae' : '#4cc2ff' },
        '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: theme === 'light' ? 'rgba(5,80,174,0.18)' : 'rgba(76,194,255,0.22)' },
        '.cm-tooltip': { backgroundColor: theme === 'light' ? '#ffffff' : '#161b22', color: theme === 'light' ? '#24292f' : '#e6edf3', border: `1px solid ${theme === 'light' ? '#d0d7de' : '#30363d'}` },
        '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: theme === 'light' ? '#0550ae' : '#1f6feb', color: '#fff' },
        '.cm-panels': { backgroundColor: theme === 'light' ? '#ffffff' : '#161b22', color: theme === 'light' ? '#24292f' : '#e6edf3' },
        '.cm-searchMatch': { backgroundColor: theme === 'light' ? '#fff3cd' : 'rgba(255,215,0,0.2)' },
      },
      { dark: theme === 'dark' },
    );
    return [
      ...this.baseExtensions(theme),
      this.languageCompartment.of(language.highlight()),
      this.themeCompartment.of(themeExtension),
      EditorView.editable.of(!this.readOnly),
      EditorState.readOnly.of(this.readOnly),
    ];
  }

  setOnChange(handler: (value: string) => void): void {
    this.onChange = handler;
  }

  setLanguage(language: LanguageDef): void {
    this.view.dispatch({ effects: this.languageCompartment.reconfigure(language.highlight()) });
  }

  setValue(value: string): void {
    const current = this.view.state.doc.toString();
    if (current === value) return;
    this.view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }

  getValue(): string {
    return this.view.state.doc.toString();
  }

  setTheme(_theme: 'dark' | 'light'): void {
    /* 主题随应用级样式切换即可；这里保留接口以便后续按需重建。 */
  }

  focus(): void {
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }
}
