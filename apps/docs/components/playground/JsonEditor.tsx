'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, StateEffect } from '@codemirror/state';
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { linter, lintGutter, lintKeymap } from '@codemirror/lint';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { specCompletions } from '../../lib/playground/complete';
import { specHover } from '../../lib/playground/hover';
import { collectProblems, type Problem, type RuntimeIssue } from '../../lib/playground/lint';
import { colorSwatches, numberScrub } from '../../lib/playground/widgets';
import { focusPath } from '../../lib/playground/jsonTree';
import { clearFlashLater, flashField, flashRange } from '../../lib/playground/flash';
import type { Path } from '../../lib/playground/schema';

/** Colours are the docs' syntax roles, so the editor follows light and dark mode. */
const highlight = HighlightStyle.define([
  { tag: t.propertyName, color: 'var(--syntax-function)' },
  { tag: t.string, color: 'var(--syntax-string)' },
  { tag: t.number, color: 'var(--syntax-number)' },
  { tag: [t.bool, t.null], color: 'var(--syntax-keyword)' },
  { tag: [t.separator, t.brace, t.squareBracket, t.punctuation], color: 'var(--syntax-punctuation)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--code)', color: 'var(--code-foreground)' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '1.6' },
  '.cm-content': { padding: '10px 0', caretColor: 'var(--primary)' },
  '.cm-gutters': { backgroundColor: 'var(--code)', color: 'var(--code-muted)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in oklab, var(--primary) 6%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--code-foreground)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in oklab, var(--primary) 22%, transparent) !important',
  },
  '.cm-matchingBracket': { backgroundColor: 'color-mix(in oklab, var(--primary) 18%, transparent)', outline: 'none' },
  '.cm-tooltip': { border: '1px solid var(--border)', backgroundColor: 'var(--popover, var(--card))', color: 'var(--foreground)', borderRadius: '8px', boxShadow: '0 8px 24px rgb(0 0 0 / 0.14)' },
  '.cm-tooltip-autocomplete > ul': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', maxHeight: '18em' },
  '.cm-tooltip-autocomplete > ul > li': { padding: '2px 8px !important' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--accent-foreground)' },
  '.cm-completionDetail': { color: 'var(--muted-foreground)', fontStyle: 'normal', marginLeft: '0.8em', fontSize: '11px' },
  '.cm-completionInfo': { padding: '0 !important', maxWidth: '340px' },
  '.cm-foldGutter span': { color: 'var(--code-muted)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--destructive)', textUnderlineOffset: '3px' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--amber-600)', textUnderlineOffset: '3px' },
  '.cm-diagnostic': { padding: '6px 10px', borderLeftWidth: '3px' },
  '.cm-diagnosticAction': { backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)', borderRadius: '4px', padding: '1px 6px', marginLeft: '6px' },
});

/** Dispatched when the chart reports new issues, so the linter runs again. */
const runtimeChanged = StateEffect.define<null>();

export type JsonEditorHandle = {
  view: () => EditorView | null;
  /** Replace the whole text as a new starting point: no undo back past it. */
  load: (text: string) => void;
  /** Re-run the linter, after the chart reports new issues. */
  relint: () => void;
};

type Props = {
  initial: string;
  onChange: (text: string) => void;
  onCaret: (path: Path) => void;
  onProblems: (problems: Problem[]) => void;
  /** The chart's latest issues; read by the linter. */
  runtime: { current: RuntimeIssue[] };
  onCommand?: (command: 'format') => void;
};

export const JsonEditor = forwardRef<JsonEditorHandle, Props>(function JsonEditor(
  { initial, onChange, onCaret, onProblems, runtime, onCommand },
  ref
) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Callbacks change every render; the editor reads the latest through refs.
  const cb = useRef({ onChange, onCaret, onProblems, onCommand });
  cb.current = { onChange, onCaret, onProblems, onCommand };

  const makeState = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        syntaxHighlighting(highlight),
        bracketMatching(),
        closeBrackets(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        json(),
        autocompletion({ override: [specCompletions], icons: false, activateOnTypingDelay: 60 }),
        linter(
          (view) => {
            const problems = collectProblems(view.state, runtime.current);
            cb.current.onProblems(problems);
            return problems;
          },
          {
            delay: 250,
            needsRefresh: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(runtimeChanged))),
          }
        ),
        lintGutter(),
        specHover,
        colorSwatches,
        numberScrub,
        keymap.of([
          { key: 'Shift-Alt-f', preventDefault: true, run: () => (cb.current.onCommand?.('format'), true) },
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          ...lintKeymap,
          indentWithTab,
        ]),
        flashField,
        EditorView.updateListener.of((u) => {
          if (u.transactions.some((tr) => tr.effects.some((e) => e.is(flashRange) && e.value))) clearFlashLater(u.view);
          if (u.docChanged) cb.current.onChange(u.state.doc.toString());
          if (u.docChanged || u.selectionSet) cb.current.onCaret(focusPath(u.state, u.state.selection.main.head));
        }),
        theme,
        EditorView.lineWrapping,
      ],
    });

  useEffect(() => {
    const view = new EditorView({ state: makeState(initial), parent: host.current! });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is made once; `load` replaces its text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    view: () => viewRef.current,
    load: (text: string) => {
      const view = viewRef.current;
      if (!view) return;
      view.setState(makeState(text));
      cb.current.onChange(text);
      cb.current.onCaret([]);
    },
    relint: () => {
      viewRef.current?.dispatch({ effects: runtimeChanged.of(null) });
    },
  }));

  return <div ref={host} className="sp-editor" />;
});
