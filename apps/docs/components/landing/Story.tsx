'use client';

/**
 * The landing page's story (story-steps.tsx): chapters of steps scroll on the left,
 * and a stage stays pinned beside them with the code each step needs and the
 * live interface it builds. The rail at the top of the stage names the
 * chapters and jumps to one.
 *
 * A drawn pointer shows each step's gesture through the library's external
 * control (`chart.emit`), and scrolling moves it: how far a step's text has
 * passed the middle of the window is how far along the gesture it is, so
 * scrolling back runs it in reverse. It steps aside while your pointer is on
 * the interface, stops for a step once you have used it, and puts the rows back
 * when you leave a step you did not touch.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as elicit from '@elicit';
import { chartThemeFor, useChartMode } from '../../lib/chartTheme';
import { diffLines, highlightLine } from '../../lib/specDiff';
import { refLines } from '../../lib/codeRefs';
import { inkFor } from '../intro/steps';
import { splitSpec } from '../intro/tiles';
import { cn } from '../../lib/utils';
import { CHAPTERS, SEEDS, STEPS, WIDGET_PICKS, type Demo, type Drag, type Pt, type Rows, type Taps } from './story-steps';

type Step = (typeof STEPS)[number];
type Gesture = Drag | Taps;

/** How far along its gesture step `el` is: 0 until its text is a fifth of the
 * way past the middle of the window, 1 once it is seven tenths of the way. */
function progress(el: HTMLElement | null | undefined) {
  if (!el) return 0;
  const r = el.getBoundingClientRect();
  const u = Math.min(1, Math.max(0, ((window.innerHeight / 2 - r.top) / r.height - 0.2) / 0.5));
  return u * u * (3 - 2 * u);
}

/** The point `u` (0 to 1) of the way along a path, by length. */
function along(path: Pt[], u: number): Pt {
  const legs = path.slice(1).map((b, i) => Math.hypot(b[0] - path[i][0], b[1] - path[i][1]));
  let d = u * legs.reduce((s, l) => s + l, 0);
  for (let i = 0; i < legs.length; i++) {
    if (d <= legs[i] || i === legs.length - 1) {
      const t = legs[i] ? Math.min(1, d / legs[i]) : 1;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t];
    }
    d -= legs[i];
  }
  return path[0];
}

/** A drawn pointer in `host` (positioned), placed in a chart's inner pixels. */
class Pointer {
  readonly el: HTMLDivElement;
  constructor(private host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'story-pointer';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML =
      '<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 1.5 L2 20 L7 15.5 L10.5 23.5 L14 22 L10.5 14.2 L17.5 14 Z"/></svg>';
    host.append(this.el);
  }
  place(chart: any, [x, y]: Pt) {
    const c = chart.toClient({ x, y }), box = this.host.getBoundingClientRect();
    this.el.style.transform = `translate(${c.x - box.left - 3}px, ${c.y - box.top - 2}px)`;
  }
  show(on: boolean) { this.el.classList.toggle('is-on', on); }
  press(on: boolean) { this.el.classList.toggle('is-down', on); }
  tap() {
    this.press(true);
    setTimeout(() => this.press(false), 160);
  }
  remove() { this.el.remove(); }
}

/** A number as a reader would log it: two places at most. */
const fmt = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : typeof v === 'string' ? `"${v}"` : JSON.stringify(v));

/* ── The rows ─────────────────────────────────────────────────────────── */

/** The rows as a table, each column headed by its field and type. A value that changes flashes. */
function RowsTable({ rows, schema, big = false }: { rows: Rows; schema?: Record<string, any>; big?: boolean }) {
  const last = useRef<Rows>(rows);
  const before = last.current;
  useEffect(() => { last.current = rows; }, [rows]);
  const fields = rows.length ? Object.keys(rows[0]) : Object.keys(schema ?? {});
  return (
    <div className={cn('story-rows', big && 'is-big')}>
      <div className="story-rows-head">
        <span>chart.getData()</span>
        <span>{rows.length} {rows.length === 1 ? 'row' : 'rows'}</span>
      </div>
      <table>
        <thead>
          <tr>
            {fields.map((f) => (
              <th key={f} scope="col">
                {f}
                {schema?.[f]?.type ? <span className="story-type">{schema[f].type}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cn(!before[i] && before.length && 'is-new')}>
              {fields.map((f) => {
                const changed = before[i] && fmt(before[i][f]) !== fmt(r[f]);
                return (
                  <td key={f} className={typeof r[f] === 'number' ? 'is-num' : undefined}>
                    <span key={fmt(r[f])} className={changed ? 'story-flash' : undefined}>{fmt(r[f])}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── The code ─────────────────────────────────────────────────────────── */

/** A line's own indent, as padding, so a wrapped line hangs under where it started. */
const indentOf = (text: string) => {
  const n = text.length - text.trimStart().length;
  return { text: text.slice(n), style: { paddingLeft: `calc(1rem + ${n}ch)` } };
};

/**
 * The step's code. Lines that hold the step's point are marked; lines new since
 * the step before, in the same chapter, are marked as added. The lines come in
 * one after another.
 */
function Code({ code, prev, focus = [], refTerm }: { code: string; prev: string | null; focus?: string[]; refTerm: string | null }) {
  const lines = useMemo(() => code.split('\n'), [code]);
  const added = useMemo(() => {
    if (!prev) return new Set<number>();
    return new Set(diffLines(prev.split('\n'), lines).filter((o) => o.kind === 'add').map((o) => o.at));
  }, [prev, lines]);
  const refs = useMemo(() => (refTerm ? refLines(lines, refTerm) : new Set<number>()), [lines, refTerm]);
  const preRef = useRef<HTMLPreElement>(null);

  // Bring the first marked line into view.
  useEffect(() => {
    const pre = preRef.current;
    const hit = pre?.querySelector<HTMLElement>('.is-ref') ?? pre?.querySelector<HTMLElement>('.is-focus');
    if (pre) pre.scrollTo({ top: hit ? Math.max(0, hit.offsetTop - pre.clientHeight * 0.3) : 0, behavior: 'smooth' });
  }, [code, refs]);

  return (
    <pre ref={preRef} className="story-code">
      {lines.map((line, i) => {
        const { text, style } = indentOf(line);
        const isFocus = focus.some((f) => line.includes(f));
        return (
          <span
            key={i}
            className={cn('ln', isFocus && 'is-focus', added.has(i) && 'is-add', refs.has(i) && 'is-ref')}
            style={{ ...style, '--i': i } as CSSProperties}
            dangerouslySetInnerHTML={{ __html: highlightLine(text) || '​' }}
          />
        );
      })}
    </pre>
  );
}

/* ── The story ────────────────────────────────────────────────────────── */

export function Story() {
  const mode = useChartMode();
  const [active, setActive] = useState(0);
  const [rows, setRows] = useState<Record<string, Rows>>(() => structuredClone(SEEDS));
  const rowsRef = useRef<Record<string, Rows>>(structuredClone(SEEDS));
  const [live, setLive] = useState<Rows>([]);
  const [pick, setPick] = useState(1);
  const [refTerm, setRefTerm] = useState<string | null>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const stepEls = useRef<(HTMLElement | null)[]>([]);
  const used = useRef<Set<number>>(new Set());
  const hover = useRef(false);
  const update = useRef<() => void>(() => {});
  const activeRef = useRef(0);
  activeRef.current = active;

  // Scrolling picks the step: the last one whose top has passed the middle of
  // the window (so a jump lands on the right one too). Then it moves that
  // step's gesture.
  useEffect(() => {
    let frame = 0;
    const pickStep = () => {
      const middle = window.innerHeight / 2;
      let at = 0;
      stepEls.current.forEach((el, i) => { if (el && el.getBoundingClientRect().top <= middle) at = i; });
      setActive(at);
    };
    pickStep();
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; pickStep(); update.current(); });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // Your pointer on the interface sends the drawn one away; a press means you
  // have taken over this step.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const enter = () => { hover.current = true; update.current(); };
    const leave = () => { hover.current = false; update.current(); };
    const down = (e: PointerEvent) => { if (e.isTrusted) used.current.add(activeRef.current); };
    view.addEventListener('pointerenter', enter);
    view.addEventListener('pointerleave', leave);
    view.addEventListener('pointerdown', down);
    return () => {
      view.removeEventListener('pointerenter', enter);
      view.removeEventListener('pointerleave', leave);
      view.removeEventListener('pointerdown', down);
    };
  }, []);

  // Build the active step's interface; scrolling then drives its gesture until you take over.
  useEffect(() => {
    const step = STEPS[active];
    const slot = slotRef.current, view = viewRef.current;
    const key = step.data;
    if (key) setLive(rowsRef.current[key]);
    if (!slot || !view) return;
    const shown = step.view === 'widgets' ? pick : step.widget;
    const spec = shown != null ? WIDGET_PICKS[shown].spec() : step.build?.(inkFor(mode), key ? rowsRef.current[key] : []);
    if (!spec) {
      slot.replaceChildren();
      return;
    }
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    const { dataset, chart: chartSpec } = splitSpec(spec);
    if (key && !('data' in dataset)) dataset.data = structuredClone(rowsRef.current[key]);
    const ds = (elicit.Elicit as any).dataset(dataset);
    // A widget lays itself out across its width: give it the box's, so its text keeps its own size.
    // A diagram needs about 560 px, and 420 on a phone, below which a sequence's heads overlap.
    const box = Math.round(slot.clientWidth);
    const chart = ds.chart({ ...chartSpec, ...(shown != null ? { width: box < 480 ? Math.max(420, box) : Math.max(560, box) } : {}), responsive: 'scale' });
    const dom = chart.dom() as HTMLElement & { __chart?: unknown };
    dom.__chart = chart; // for the browser gate, as ExampleLive does
    slot.replaceChildren(dom);
    const put = () => {
      const m = chart.metrics();
      // On the slot: its box takes the drawing's shape, and the svg inside fits it.
      if (m.width > 0 && m.height > 0) slot.style.setProperty('--ar', String(m.width / m.height));
    };
    put();
    const offRender = chart.on('render', put);
    if (shown != null) {
      const preset = (elicit.widgets as any)[WIDGET_PICKS[shown].name]?.ui;
      if (preset) (elicit.ui as any).attach(chart, preset(chart));
    }
    view.setAttribute('data-ready', '');

    const sync = () => {
      const next = structuredClone(ds.getData()) as Rows;
      if (key) {
        rowsRef.current = { ...rowsRef.current, [key]: next };
        setRows(rowsRef.current);
      }
      setLive(next);
    };
    sync();
    const off = ds.on('change', sync);

    // The drawn pointer and the step's gesture.
    let alive = true;
    const pointer = new Pointer(view);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const base = JSON.stringify(ds.getData());
    const restore = () => {
      if (JSON.stringify(ds.getData()) === base) return;
      ds.setData(JSON.parse(base));
      sync();
    };
    let gesture: Gesture | null = null;
    let held: Drag | null = null;
    let last: Pt = [0, 0];
    let done = 0;
    let tries = 0;
    const find = () => (step.demo as Demo)(slot, chart, ds.getData() as Rows);
    const release = () => {
      if (!held) return;
      chart.emit({ type: 'dragend', node: held.node, x: last[0], y: last[1] });
      held = null;
      pointer.press(false);
    };
    const scrub = () => {
      if (!alive || !step.demo || reduced) return;
      if (hover.current || used.current.has(active)) {
        release();
        pointer.show(false);
        return;
      }
      const u = progress(stepEls.current[active]);
      if (!gesture || (gesture.kind === 'drag' && !held && u > 0)) {
        if (u > 0) restore();
        gesture = find();
      }
      // The chart may not have drawn yet.
      if (!gesture) { if (tries++ < 30) requestAnimationFrame(scrub); return; }
      if (gesture.kind === 'drag') {
        const at = along(gesture.path, u);
        if (u > 0 && !held) {
          held = gesture;
          const [x0, y0] = gesture.path[0];
          chart.emit({ type: 'dragstart', node: held.node, x: x0, y: y0 });
          chart.emit({ type: 'drag', node: held.node, x: x0, y: y0 });
          pointer.press(true);
        }
        if (held) {
          chart.emit({ type: 'drag', node: held.node, x: at[0], y: at[1] });
          last = at;
        }
        if (u <= 0) { release(); restore(); gesture = null; }
        pointer.place(chart, at);
      } else {
        const taps = gesture.taps;
        const want = taps.filter((t) => u >= t.at).length;
        if (want < done) {
          // Scrolling back: start again from the step's own rows.
          restore();
          done = 0;
          gesture = find();
          if (!gesture || gesture.kind !== 'taps') return;
        }
        const now = (gesture as Taps).taps;
        while (done < want && done < now.length) {
          const t = now[done];
          chart.emit({ type: 'click', ...(t.node ? { node: t.node() } : {}), x: t.x, y: t.y });
          pointer.tap();
          done++;
        }
        const next = now[Math.min(done, now.length - 1)];
        const prev = now[Math.max(0, done - 1)];
        pointer.place(chart, done === 0 || done >= now.length ? [next.x, next.y] : [prev.x, prev.y]);
      }
      pointer.show(true);
    };
    update.current = scrub;
    requestAnimationFrame(scrub);

    return () => {
      alive = false;
      update.current = () => {};
      release();
      if (!used.current.has(active)) restore();
      pointer.remove();
      off();
      offRender?.();
      view.removeAttribute('data-ready');
      chart.destroy();
    };
  }, [active, mode, pick]);

  const step = STEPS[active];
  const chapter = CHAPTERS[step.chapter];
  const prevStep = active > 0 && STEPS[active - 1].chapter === step.chapter ? STEPS[active - 1] : null;
  const code = step.view === 'widgets' ? `const chart = Elicit(${WIDGET_PICKS[pick].code});` : step.code;
  // The table heads each column with its type, from the step's schema (the
  // first step draws nothing, so its schema is the next one's).
  const schemaOf = (s: Step) => {
    const from = s.build ? s : STEPS.find((t) => t.data === s.data && t.build);
    return from?.build?.(inkFor(mode), SEEDS[s.data ?? ''] ?? [])?.schema as Record<string, any> | undefined;
  };
  const answer = (rows.day ?? []).map((r) => `${r.activity} ${fmt(r.hours)}`).join(', ');
  const jump = (ci: number) => {
    const i = STEPS.findIndex((s) => s.chapter === ci);
    stepEls.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  let n = 0;
  return (
    <section className="story" aria-labelledby="story-title">
      <header className="story-intro">
        <p className="story-kicker">How it works</p>
        <h2 id="story-title">Building an interface from a question</h2>
        <p>
          Elicit.js builds an interface from the data you want back, the marks that draw the rows, the
          edits that change the rows and the constraints that correct each change. Each step below adds
          one piece of the spec. Scroll to run each step&rsquo;s gesture on the live interface, or make
          the gesture yourself.
        </p>
      </header>

      <div className="story-body">
        <div
          className="story-steps"
          onMouseOver={(e) => {
            const el = (e.target as Element).closest<HTMLElement>('.story-step.is-active .story-ref');
            setRefTerm(el ? el.dataset.ref ?? null : null);
          }}
          onMouseLeave={() => setRefTerm(null)}
        >
          {CHAPTERS.map((ch, ci) => (
            <div key={ch.id} className={cn('story-chapter', ci === step.chapter && 'is-active')} id={`story-${ch.id}`}>
              {ch.steps.map((s, si) => {
                const i = n++;
                const prev = i > 0 && STEPS[i - 1].chapter === ci ? STEPS[i - 1].code : null;
                return (
                  <article
                    key={s.id}
                    ref={(el) => { stepEls.current[i] = el; }}
                    data-step={i}
                    className={cn('story-step', i === active && 'is-active')}
                  >
                    {si === 0 ? (
                      <p className="story-label">
                        <span className="story-label-num">{String(ci + 1).padStart(2, '0')}</span> {ch.name}
                      </p>
                    ) : null}
                    <p>{s.body}</p>
                    {s.more ? <Link className="story-more" href={s.more.href}>{s.more.label} →</Link> : null}
                    {s.code ? (
                      <div className="story-inline">
                        <Code code={s.code} prev={prev} focus={s.focus} refTerm={null} />
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ))}
        </div>

        <div className="story-stage">
          <nav className="story-rail" aria-label="Chapters">
            {CHAPTERS.map((ch, ci) => (
              <button
                key={ch.id}
                type="button"
                className={cn('story-rail-item', ci === step.chapter && 'is-active', ci < step.chapter && 'is-past')}
                aria-current={ci === step.chapter ? 'step' : undefined}
                onClick={() => jump(ci)}
              >
                <span className="story-rail-num">{String(ci + 1).padStart(2, '0')}</span>
                <span className="story-rail-name">{ch.name}</span>
              </button>
            ))}
          </nav>
          <div className="story-panes" data-wide={step.widget != null || step.view === 'widgets' ? '' : undefined}>
            <div className="story-pane story-code-pane">
              <div className="story-pane-head">
                <span className="story-file">{step.file}</span>
                <span>{chapter.name.toLowerCase()}</span>
              </div>
              <Code key={step.view === 'widgets' ? `${step.id}-${pick}` : step.id} code={code} prev={prevStep?.code ?? null} focus={step.focus} refTerm={refTerm} />
            </div>
            <div className="story-pane story-view-pane">
              <div className="story-view" ref={viewRef} data-view={step.view}>
                {step.view === 'chat' ? (
                  <div className="story-chat">
                    <p className="story-msg is-person">Help me plan a calmer week.</p>
                    <p className="story-msg">First, how do you split a typical day? Drag the bars. The four bars always add up to 24 hours.</p>
                    <div className="story-card">
                      <div className="story-fit" ref={slotRef} />
                      <p className="story-reads" aria-live="polite"><b>The agent reads</b> {answer}</p>
                    </div>
                  </div>
                ) : step.view === 'app' ? (
                  <div className="story-app">
                    <ol className="story-log">
                      <li className="is-person">Add a question to onboarding: how people split their day.</li>
                      <li><code>elicitjs_docs(&quot;maintainSum&quot;)</code></li>
                      <li>Wrote <code>DaySplit.tsx</code> and <code>day-spec.js</code></li>
                      <li><code>check_spec</code> found nothing to fix</li>
                      <li><code>check_spec</code> dragged Work to 12 hours, and the four activities still add up to 24</li>
                    </ol>
                    <div className="story-preview">
                      <div className="story-preview-bar" aria-hidden="true"><i /><i /><i /><span>localhost:3000/onboarding</span></div>
                      <div className="story-fit" ref={slotRef} />
                    </div>
                  </div>
                ) : (
                  <>
                    {step.view === 'widgets' ? (
                      <div className="story-picks" role="radiogroup" aria-label="Widget">
                        {WIDGET_PICKS.map((w, i) => (
                          <button
                            key={w.name}
                            type="button"
                            role="radio"
                            aria-checked={i === pick}
                            className={cn('story-pick', i === pick && 'is-active')}
                            onClick={() => setPick(i)}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    ) : step.question ? (
                      <p className="story-question">{step.question}</p>
                    ) : null}
                    {step.view !== 'rows' ? <div key={step.id} className="story-fit story-chart" ref={slotRef} /> : <div ref={slotRef} hidden />}
                    {step.rows ? <RowsTable rows={step.data ? live : []} schema={schemaOf(step)} big={step.view === 'rows'} /> : null}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="story-end">
        <h2>Ask with anything</h2>
        <p>Start from a widget, or write your own spec. Elicit.js writes every gesture to the rows that <code className="inline">getData()</code> returns.</p>
        <div className="landing-actions">
          <Link className="landing-btn is-primary" href="/start">Get started</Link>
          <Link className="landing-btn" href="/concepts">Read the docs</Link>
          <Link className="landing-btn" href="/agents">Use with agents</Link>
          <Link className="landing-btn" href="/playground">Try the playground</Link>
        </div>
      </div>
    </section>
  );
}

