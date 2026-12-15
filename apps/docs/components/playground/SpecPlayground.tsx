'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { startCompletion } from '@codemirror/autocomplete';
import { EditorSelection } from '@codemirror/state';
import { AlertTriangle, ArrowLeft, Check, ChevronDown, CircleX, Command, Copy, Lightbulb, Link2, Redo2, Sparkles, Undo2, Wand2, X } from 'lucide-react';
import { redo, undo } from '@codemirror/commands';
import { ElicitWordmark } from '@/components/site/brand';
import { ThemeToggle } from '@/components/site/theme';
import { DocShell } from '../DocShell';
import { formatJson } from '../../lib/jsonSpec';
import { BLANK, EXAMPLES } from '../../lib/playground/examples';
import { loadDocsExamples, type DocsExample } from '../../lib/playground/docsExamples';
import { helpersAt, suggestionsFor, type Choice, type Suggestion } from '../../lib/playground/assist';
import { setAt, toTransaction, type Change } from '../../lib/playground/edits';
import { docAt, keywordAt, keywordNear } from '../../lib/playground/hints';
import { locate } from '../../lib/playground/jsonTree';
import { walk, type Path } from '../../lib/playground/schema';
import { formatPath, type Spec } from '../../lib/playground/spec';
import type { Problem, RuntimeIssue } from '../../lib/playground/lint';
import { JsonEditor, type JsonEditorHandle } from './JsonEditor';
import { ChartPane, type BuildError } from './ChartPane';
import { AssistBar } from './AssistBar';
import { Picker, Rich, type PickerItem } from './Picker';

const STORE = 'elicit-playground-v1';
const DEBOUNCE_MS = 300;

const toText = (spec: unknown) => `${formatJson(spec)}\n`;

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

function parse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** Where the spec in the editor came from: a starter, a docs example, or nowhere. */
type Source = { id: string; title: string; try?: string; route?: string };

const starterSource = (id: string): Source | null => {
  const ex = EXAMPLES.find((e) => e.id === id);
  return ex ? { id: ex.id, title: ex.title, try: ex.try } : null;
};

/** Where the playground starts: a shared link, the last session, or the first example. */
function initialState(): { source: Source | null; text: string } {
  const first = { source: starterSource(EXAMPLES[0].id), text: toText(EXAMPLES[0].spec) };
  if (typeof window === 'undefined') return first;
  const hash = new URLSearchParams(window.location.hash.slice(1)).get('spec');
  if (hash) {
    const text = decode(hash);
    if (text) return { source: null, text };
  }
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE) ?? 'null');
    if (saved && typeof saved.text === 'string') {
      const source = saved.source && typeof saved.source.title === 'string' ? (saved.source as Source) : starterSource(saved.exampleId ?? '');
      return { source, text: saved.text };
    }
  } catch {
    // A bad entry starts over.
  }
  return first;
}

function crumbsFor(spec: unknown, path: Path) {
  const steps = walk(spec, path);
  const crumbs = [{ label: 'spec', path: [] as Path }];
  path.forEach((seg, i) => {
    const kw = keywordAt(steps[i + 1]);
    crumbs.push({ label: typeof seg === 'number' ? (kw ? `${seg} · ${kw.type}` : `[${seg}]`) : kw ? `${seg} · ${kw.type}` : seg, path: path.slice(0, i + 1) });
  });
  return crumbs;
}

export function SpecPlayground() {
  const editor = useRef<JsonEditorHandle>(null);
  const [boot] = useState(initialState);
  const [source, setSource] = useState<Source | null>(boot.source);
  const [docsExamples, setDocsExamples] = useState<DocsExample[] | null>(null);
  const [examplesQuery, setExamplesQuery] = useState('');
  const [text, setText] = useState(boot.text);
  const [chartSpec, setChartSpec] = useState<unknown>(() => {
    const p = parse(boot.text);
    return p.ok ? p.value : null;
  });
  const [rerun, setRerun] = useState(0);
  const [path, setPath] = useState<Path>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [buildError, setBuildError] = useState<BuildError | null>(null);
  const runtime = useRef<RuntimeIssue[]>([]);
  const issues = useRef<RuntimeIssue[]>([]);
  const [panel, setPanel] = useState<'try' | 'problems'>('try');
  const [palette, setPalette] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [flash, setFlash] = useState<string | null>(null);

  const parsed = useMemo(() => parse(text), [text]);
  // The spec as the helpers read it: the last one that parsed.
  const lastGood = useRef<Spec>((parsed.ok ? parsed.value : {}) as Spec);
  if (parsed.ok && parsed.value && typeof parsed.value === 'object') lastGood.current = parsed.value as Spec;
  const spec = lastGood.current;

  // Redraw shortly after typing stops, when the JSON parses and means something new.
  useEffect(() => {
    if (!parsed.ok) return;
    const id = window.setTimeout(() => {
      setChartSpec((cur: unknown) => (JSON.stringify(cur) === JSON.stringify(parsed.value) ? cur : parsed.value));
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [parsed]);

  // Keep the session, so a reload picks up where it left off.
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORE, JSON.stringify({ source, text }));
      } catch {
        // Storage is a convenience.
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [source, text]);

  const pushRuntime = useCallback(() => {
    runtime.current = [
      ...(buildErrorRef.current ? [{ severity: 'error' as const, code: 'build', message: buildErrorRef.current.message, path: buildErrorRef.current.path }] : []),
      ...issues.current,
    ];
    editor.current?.relint();
  }, []);
  const buildErrorRef = useRef<BuildError | null>(null);

  const onIssues = useCallback(
    (list: RuntimeIssue[]) => {
      issues.current = list;
      pushRuntime();
    },
    [pushRuntime]
  );
  const onError = useCallback(
    (err: BuildError | null) => {
      buildErrorRef.current = err;
      setBuildError(err);
      pushRuntime();
    },
    [pushRuntime]
  );

  const view = () => editor.current?.view() ?? null;

  const apply = useCallback((change: Change | null, complete = false) => {
    const v = editor.current?.view();
    if (!v || !change) return;
    v.dispatch(toTransaction(change));
    v.focus();
    if (complete) window.setTimeout(() => startCompletion(v), 30);
  }, []);

  const runChoice = useCallback(
    (choice: Choice) => {
      const v = editor.current?.view();
      if (!v) return;
      apply(choice.run(v.state), choice.complete);
    },
    [apply]
  );

  const runSuggestion = useCallback(
    (s: Suggestion) => {
      const v = editor.current?.view();
      if (!v) return;
      apply(s.run(v.state));
      setFlash(s.id);
      window.setTimeout(() => setFlash(null), 900);
    },
    [apply]
  );

  const goTo = useCallback((target: Path) => {
    const v = editor.current?.view();
    if (!v) return;
    const found = locate(v.state, target);
    const node = found.property?.getChild('PropertyName') ?? found.value ?? found.nearest;
    if (!node) return;
    v.dispatch({ selection: EditorSelection.cursor(node.from + (node.name === 'PropertyName' ? 1 : 0)), scrollIntoView: true });
    v.focus();
  }, []);

  /** Replace the spec with another, as a fresh start. */
  const loadSpec = useCallback((spec: unknown, from: Source | null) => {
    const next = toText(spec);
    setSource(from);
    setDismissed(new Set());
    editor.current?.load(next);
    setChartSpec(JSON.parse(next));
    setRerun((n) => n + 1);
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
  }, []);
  const load = useCallback(
    (id: string) => {
      const ex = EXAMPLES.find((e) => e.id === id);
      loadSpec(ex ? ex.spec : BLANK, starterSource(id));
    },
    [loadSpec]
  );

  // The docs' examples load once the page has settled, for the search and the
  // "examples that use this" link.
  useEffect(() => {
    const id = window.setTimeout(() => loadDocsExamples().then(setDocsExamples, () => setDocsExamples([])), 1200);
    return () => window.clearTimeout(id);
  }, []);
  const openExamples = useCallback((query = '') => {
    setExamplesQuery(query);
    setExamplesOpen(true);
    loadDocsExamples().then(setDocsExamples, () => setDocsExamples([]));
  }, []);

  const format = useCallback(() => {
    const v = editor.current?.view();
    if (!v) return;
    const p = parse(v.state.doc.toString());
    if (!p.ok) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: toText(p.value) }, userEvent: 'input.format' });
  }, []);

  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (what: 'json' | 'js' | 'link') => {
    const body = text.trim();
    const out =
      what === 'json'
        ? body
        : what === 'js'
          ? `import { Elicit, compile } from "elicitjs";\n\nconst chart = Elicit(compile(${body}));\ndocument.body.append(chart.dom());\n`
          : `${window.location.origin}${window.location.pathname}#spec=${encode(body)}`;
    try {
      await navigator.clipboard.writeText(out);
      if (what === 'link') history.replaceState(null, '', `#spec=${encode(body)}`);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      // No clipboard: nothing to say.
    }
  };

  const helpers = useMemo(() => helpersAt(spec, path), [spec, path]);
  const doc = useMemo(() => docAt(spec, path), [spec, path]);
  const crumbs = useMemo(() => crumbsFor(spec, path), [spec, path]);
  const suggestions = useMemo(() => suggestionsFor(spec).filter((s) => !dismissed.has(s.id)).slice(0, 4), [spec, dismissed]);
  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.length - errors;
  const stale = !parsed.ok || !!buildError;

  const exampleItems: PickerItem[] = useMemo(
    () => [
      ...EXAMPLES.map((e) => ({ key: e.id, group: 'Start', label: e.title, summary: e.blurb, note: `Try: ${e.try}`, run: () => load(e.id) })),
      { key: 'blank', group: 'Start', label: 'Blank chart', summary: 'An empty spec: no data, no marks. Build it up with the buttons, or type.', run: () => load('blank') },
      ...(docsExamples ?? []).map((e) => ({
        key: e.id,
        group: e.page,
        label: e.title,
        summary: e.blurb,
        note: e.try ? `Try: ${e.try}` : undefined,
        route: e.route,
        keywords: e.keywords,
        run: () => loadSpec(e.json, { id: e.id, title: e.title, try: e.try || undefined, route: e.route }),
      })),
    ],
    [docsExamples, load, loadSpec]
  );
  /** The docs examples that use the keyword the caret is in. */
  const usingHere = useMemo(() => {
    const keyword = docsExamples ? keywordNear(spec, path) : undefined;
    if (!keyword) return undefined;
    const count = docsExamples!.filter((e) => e.keywords.includes(keyword)).length;
    return count ? { keyword, count } : undefined;
  }, [spec, path, docsExamples]);

  const paletteItems: PickerItem[] = useMemo(
    () =>
      helpers.flatMap((h) =>
        h.choices.map((c, i) => ({
          key: `${h.id}-${c.label}-${i}`,
          group: h.label,
          label: c.label,
          detail: c.detail,
          summary: c.summary,
          route: c.route,
          run: () => runChoice(c),
        }))
      ),
    [helpers, runChoice]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <DocShell chromeless>
      <div className="sp-page">
        <header className="sp-bar">
          <Link href="/" className="sp-brand">
            <ArrowLeft className="size-4" />
            <ElicitWordmark className="h-4" />
            <span className="sr-only">Elicit.js</span>
          </Link>
          <span className="sp-bar-title">Playground</span>
          <div className="sp-examples">
            <button type="button" className="sp-select" onClick={() => (examplesOpen ? setExamplesOpen(false) : openExamples())} aria-expanded={examplesOpen}>
              <span className="sp-muted">Example</span> {source ? source.title : 'Your spec'} <ChevronDown className="size-3.5" />
            </button>
            {examplesOpen ? (
              <Picker
                className="sp-picker-examples"
                placeholder="Search by title, page or keyword: maintainSum, line.draw, geo…"
                title={docsExamples ? `Start from an example · ${exampleItems.length}` : 'Start from an example'}
                initialQuery={examplesQuery}
                onClose={() => setExamplesOpen(false)}
                items={exampleItems}
              />
            ) : null}
          </div>
          <div className="sp-bar-actions">
            <button type="button" className="sp-icon-btn" title="Undo (⌘Z)" onClick={() => { const v = view(); if (v) undo(v); }}>
              <Undo2 className="size-4" />
            </button>
            <button type="button" className="sp-icon-btn" title="Redo (⇧⌘Z)" onClick={() => { const v = view(); if (v) redo(v); }}>
              <Redo2 className="size-4" />
            </button>
            <button type="button" className="sp-icon-btn" title="Format (⇧⌥F)" onClick={format} disabled={!parsed.ok}>
              <Wand2 className="size-4" />
            </button>
            <span className="sp-bar-sep" />
            <button type="button" className="sp-text-btn" onClick={() => copy('json')}>
              {copied === 'json' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} JSON
            </button>
            <button type="button" className="sp-text-btn" onClick={() => copy('js')}>
              {copied === 'js' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} JS
            </button>
            <button type="button" className="sp-text-btn" onClick={() => copy('link')} disabled={!parsed.ok}>
              {copied === 'link' ? <Check className="size-3.5" /> : <Link2 className="size-3.5" />} Share
            </button>
            <ThemeToggle />
          </div>
        </header>

        <div className="sp-main">
          <div className="sp-left">
            <AssistBar crumbs={crumbs} doc={doc} helpers={helpers} onChoose={runChoice} onCrumb={goTo} examples={usingHere} onExamples={(keyword) => openExamples(keyword)} />
            <div className="sp-editor-wrap">
              <JsonEditor
                ref={editor}
                initial={boot.text}
                runtime={runtime}
                onChange={setText}
                onCaret={setPath}
                onProblems={setProblems}
                onCommand={format}
              />
            </div>
            <div className="sp-panel">
              <div className="sp-panel-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={panel === 'try'} className={panel === 'try' ? 'active' : ''} onClick={() => setPanel('try')}>
                  <Lightbulb className="size-3.5" /> Try next
                </button>
                <button type="button" role="tab" aria-selected={panel === 'problems'} className={panel === 'problems' ? 'active' : ''} onClick={() => setPanel('problems')}>
                  {errors ? <CircleX className="size-3.5 sp-err" /> : warnings ? <AlertTriangle className="size-3.5 sp-warn" /> : <Check className="size-3.5 sp-ok" />}
                  Problems {problems.length ? <span className="sp-count">{problems.length}</span> : null}
                </button>
                <span className="sp-panel-hint">
                  <Command className="size-3" />K adds anything · ⌃Space completes · ⌥-drag a number
                </span>
              </div>
              {panel === 'try' ? (
                <ul className="sp-suggestions">
                  {suggestions.length ? (
                    suggestions.map((s) => (
                      <li key={s.id} className={flash === s.id ? 'sp-flash' : ''}>
                        <Sparkles className="size-3.5 sp-suggest-icon" />
                        <div className="sp-suggest-body">
                          <span className="sp-suggest-text">
                            <Rich text={s.text} />
                          </span>
                          <span className="sp-suggest-why">{s.why}</span>
                        </div>
                        <button type="button" className="sp-apply" onClick={() => runSuggestion(s)}>
                          Add
                        </button>
                        <button type="button" className="sp-icon-btn sp-dismiss" title="Not now" onClick={() => setDismissed((d) => new Set(d).add(s.id))}>
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="sp-muted sp-none">Nothing to suggest. Open <b>+ Mark</b> or press ⌘K to explore.</li>
                  )}
                </ul>
              ) : (
                <ul className="sp-problems">
                  {problems.length ? (
                    problems.map((p, i) => (
                      <li key={i} className={`sp-problem sp-problem-${p.severity}`}>
                        <button type="button" className="sp-problem-main" onClick={() => (p.path ? goTo(p.path) : view()?.dispatch({ selection: { anchor: p.from }, scrollIntoView: true }))}>
                          {p.severity === 'error' ? <CircleX className="size-3.5 sp-err" /> : <AlertTriangle className="size-3.5 sp-warn" />}
                          <span className="sp-problem-msg">
                            <Rich text={p.message} />
                          </span>
                          {p.path?.length ? <code className="sp-problem-path">{formatPath(p.path)}</code> : null}
                        </button>
                        {p.actions?.map((a) => (
                          <button
                            key={a.name}
                            type="button"
                            className="sp-apply"
                            onClick={() => {
                              const v = view();
                              if (v) {
                                a.apply(v, p.from, p.to);
                                v.focus();
                              }
                            }}
                          >
                            {a.name}
                          </button>
                        ))}
                      </li>
                    ))
                  ) : (
                    <li className="sp-muted sp-none">No problems. The chart is built from this spec.</li>
                  )}
                </ul>
              )}
            </div>
          </div>

          <ChartPane
            spec={chartSpec}
            rerun={rerun}
            tryText={source?.try}
            sourceRoute={source?.route}
            stale={stale}
            onIssues={onIssues}
            onError={onError}
            onUseData={(data) => {
              const v = view();
              if (v) apply(setAt(v.state, ['data'], data));
            }}
            onReset={() => setRerun((n) => n + 1)}
          />
        </div>

        {palette ? (
          <div className="sp-palette-backdrop">
            <Picker
              className="sp-palette"
              placeholder="Add a mark, an edit, a channel, an option…"
              title={
                <>
                  Add at <code>{formatPath(path) || 'spec'}</code>
                </>
              }
              onClose={() => setPalette(false)}
              items={paletteItems}
            />
          </div>
        ) : null}
      </div>
    </DocShell>
  );
}
