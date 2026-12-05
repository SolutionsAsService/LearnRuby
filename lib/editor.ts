'use client';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { StreamLanguage, syntaxHighlighting, HighlightStyle, indentOnInput } from '@codemirror/language';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { tags as t } from '@lezer/highlight';

const style = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword], color: '#FF6B86' },
  { tag: [t.string, t.special(t.string)], color: '#F2C14E' },
  { tag: [t.number, t.atom, t.bool], color: '#7FB0FF' },
  { tag: [t.comment], color: '#A8A8A8', fontStyle: 'italic' },
  { tag: [t.className, t.typeName, t.definition(t.typeName)], color: '#FF8A3D' },
  { tag: [t.variableName, t.propertyName], color: '#F1EBDD' },
  { tag: [t.function(t.variableName), t.definition(t.variableName)], color: '#4CC38A' },
  { tag: [t.operator, t.punctuation], color: '#D9D3C4' },
]);
export function makeEditor(parent: HTMLElement, doc: string, onChange: (v: string) => void, onRun?: () => void) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(), highlightActiveLine(), history(), indentOnInput(), StreamLanguage.define(ruby), syntaxHighlighting(style),
        keymap.of([{ key: 'Mod-Enter', run: () => { onRun?.(); return true; } }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChange(u.state.doc.toString()); }),
        EditorView.contentAttributes.of({ 'aria-label': 'Ruby code editor. Press Control+Enter to run. Press Escape then Tab to leave the editor.' }),
      ],
    }),
  });
  return { view, set(v: string) { view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } }); }, get: () => view.state.doc.toString(), destroy: () => view.destroy() };
}
