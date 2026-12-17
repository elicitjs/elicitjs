'use client';

/**
 * The landing page's showcase: one large live interface above a grid of small
 * ones (showcase.ts). Every chart draws with `responsive: 'scale'`, whose
 * viewBox fits it to its box (styles/landing.css), so no box scrolls. Each
 * interface has one dataset, so a small copy follows what you do in the large
 * one, and an answer survives a change of colour mode.
 */
import { useEffect, useRef } from 'react';
import * as elicit from '@elicit';
import { chartThemeFor, useChartMode } from '../../lib/chartTheme';
import { READABLE, inkFor } from '../intro/steps';
import { splitSpec } from '../intro/tiles';
import { cn } from '../../lib/utils';
import { SHOWCASE, type Note, type Page, type Showcase } from './showcase';

type Entry = { ds: any; seed: unknown };
type Spec = Record<string, any>;

/**
 * The large chart and its small copy draw one dataset, so their hover is linked.
 * The copy shows the same rows, so the hover keeps its highlight and drops the
 * mute that linked charts give the other rows.
 */
const unmuted = (chart: Spec): Spec => {
  const hovered = chart.effects?.hovered;
  if (hovered === false) return chart;
  return { ...chart, effects: { ...chart.effects, hovered: { ...hovered, others: false } } };
};

/** A CSS colour token, resolved to a colour the library can paint. */
function cssColor(token: string, host: Element | null = document.body): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  (host ?? document.body).append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

/** The point of an anchor that faces `side`: the middle of a piece's box edge, a piece's centre, or the point. */
function facing(a: any, side: Note['side']): { x: number; y: number } | null {
  if (!a) return null;
  const b = a.box, c = a.center;
  if (b && b.width + b.height > 0) {
    const mx = b.x + b.width / 2, my = b.y + b.height / 2;
    return side === 'left' ? { x: b.x, y: my } : side === 'right' ? { x: b.x + b.width, y: my }
      : side === 'top' ? { x: mx, y: b.y } : { x: mx, y: b.y + b.height };
  }
  if (c) return { x: c.x, y: c.y };
  return Number.isFinite(a.x) && Number.isFinite(a.y) ? { x: a.x, y: a.y } : null;
}

/** The narrowest a widget is laid out: narrower, a board's columns run past its edge. The drawing then scales down to fit. */
const WIDGET_MIN = 640;

/** The margin the drawing gives up on a side with notes, for their text. */
const GUTTER = { left: '9.5rem', right: '9.5rem', top: '2.5rem', bottom: '2.5rem' } as const;

/**
 * The notes beside the large copy: each a short instruction outside the
 * drawing, on the side it names, with a line to the piece it is about. The
 * drawing gives up a margin on those sides (GUTTER). A part of the chart's UI
 * layer (`ui.custom`), laid out again on every render and resize. They fade
 * while the pointer is on something it can act on (data-acting, styles/landing.css).
 */
const notesPart = (notes: Note[]) => (elicit.ui as any).custom((ctx: any) => {
  const { chart, layer } = ctx;
  const host = chart.dom() as HTMLElement;
  for (const side of new Set(notes.map((n) => n.side))) {
    host.style.setProperty(`padding-${side}`, GUTTER[side]);
  }
  const NS = 'http://www.w3.org/2000/svg';
  const lines = document.createElementNS(NS, 'svg');
  lines.classList.add('landing-note-lines');
  lines.setAttribute('aria-hidden', 'true');
  layer.append(lines);
  const items = notes.map((n) => {
    const el = document.createElement('div');
    el.className = 'landing-note';
    el.dataset.side = n.side;
    el.textContent = n.text;
    layer.append(el);
    const path = document.createElementNS(NS, 'path');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '2.5');
    lines.append(path, dot);
    return { n, el, path, dot };
  });

  const GAP = 14;
  const layout = () => {
    const svg = host.querySelector(':scope > svg');
    if (!svg) return;
    const h = host.getBoundingClientRect(), d = svg.getBoundingClientRect();
    const S = { l: d.left - h.left, t: d.top - h.top, r: d.right - h.left, b: d.bottom - h.top };
    const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    for (const { n, el, path, dot } of items) {
      let p: { x: number; y: number } | null = null;
      try { p = facing(n.at(chart), n.side); } catch { p = null; }
      el.hidden = !p;
      path.style.display = dot.style.display = p ? '' : 'none';
      if (!p) continue;
      const c = chart.toClient(p);
      // Never past the drawing's edge on the note's side, so the line cannot run back across its text.
      const ax = n.side === 'left' ? Math.max(c.x - h.left, S.l) : n.side === 'right' ? Math.min(c.x - h.left, S.r) : c.x - h.left;
      const ay = n.side === 'top' ? Math.max(c.y - h.top, S.t) : n.side === 'bottom' ? Math.min(c.y - h.top, S.b) : c.y - h.top;
      const w = el.offsetWidth, ht = el.offsetHeight;
      let x: number, y: number, lx: number, ly: number;
      if (n.side === 'left' || n.side === 'right') {
        x = n.side === 'left' ? S.l - GAP - w : S.r + GAP;
        y = clampTo(ay - ht / 2, 0, h.height - ht);
        lx = n.side === 'left' ? x + w + 4 : x - 4;
        ly = y + ht / 2;
      } else {
        x = clampTo(ax - w / 2, 0, h.width - w);
        y = n.side === 'top' ? S.t - GAP - ht : S.b + GAP;
        lx = x + w / 2;
        ly = n.side === 'top' ? y + ht + 3 : y - 3;
      }
      el.style.transform = `translate(${x}px, ${y}px)`;
      // An elbow: straight out from the text, then to the piece.
      const bend = n.side === 'left' || n.side === 'right' ? `L${(lx + ax) / 2},${ly}` : `L${lx},${(ly + ay) / 2}`;
      path.setAttribute('d', `M${lx},${ly} ${bend} L${ax},${ay}`);
      dot.setAttribute('cx', String(ax));
      dot.setAttribute('cy', String(ay));
    }
  };
  layout();
  const off = chart.on('render', layout);
  const ro = new ResizeObserver(layout);
  ro.observe(host);
  document.fonts?.ready.then(layout);

  // The notes step aside while the pointer is on something it can act on, and
  // while it presses, and come back when it moves off. Something to act on: a
  // spot the library gives an action cursor (grab, resize, crosshair…), or a
  // piece of a mark that has an edit (a glyph part may drag with no cursor of its own).
  const PASSIVE = new Set(['', 'auto', 'default', 'inherit', 'initial']);
  let pressed = false, frame = 0;
  const acting = (on: boolean) => host.toggleAttribute('data-acting', on);
  const onEditable = (x: number, y: number) => {
    const marks = new Set(chart.edits().filter((e: any) => e.available && e.mark).map((e: any) => e.mark));
    const p = chart.toInner({ x, y });
    return chart.scene().some((v: any) => marks.has(v.mark) && v.box
      && p.x >= v.box.x && p.x <= v.box.x + v.box.width && p.y >= v.box.y && p.y <= v.box.y + v.box.height);
  };
  const look = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y);
    if (!el || !host.contains(el)) return acting(pressed);
    acting(pressed || !PASSIVE.has(getComputedStyle(el).cursor) || onEditable(x, y));
  };
  const move = (e: PointerEvent) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => look(e.clientX, e.clientY));
  };
  const down = () => { pressed = true; acting(true); };
  const up = (e: PointerEvent) => { pressed = false; look(e.clientX, e.clientY); };
  const leave = () => { if (!pressed) { cancelAnimationFrame(frame); acting(false); } };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  host.addEventListener('pointerleave', leave);
  return () => {
    cancelAnimationFrame(frame);
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerdown', down);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    host.removeEventListener('pointerleave', leave);
    host.removeAttribute('data-acting');
    off?.();
    ro.disconnect();
    for (const side of Object.keys(GUTTER)) host.style.removeProperty(`padding-${side}`);
  };
});

/** Give a chart's container its drawing's shape, which the CSS fits to the box (styles/landing.css); again whenever a widget resizes itself. */
function keepShape(chart: any) {
  const host = chart.dom() as HTMLElement;
  const put = () => {
    const m = chart.metrics();
    if (m.width > 0 && m.height > 0) host.style.setProperty('--ar', String(m.width / m.height));
  };
  put();
  chart.on('render', put);
}

export function LandingShowcase({ featured, onPick, onAnswer, sizes = {}, grid = [] }: {
  featured: string;
  onPick: (id: string) => void;
  /** An interface's answer, each time it changes: its dataset's rows. */
  onAnswer: (id: string, data: any) => void;
  /** Kinds drawn big or hidden in the grid (the buckets' answer). */
  sizes?: Page['sizes'];
  /** Kinds in the grid's order (the card sort's answer); the rest keep their place after them. */
  grid?: Page['grid'];
}) {
  const mode = useChartMode();
  const datasets = useRef(new Map<string, Entry>());
  const onAnswerRef = useRef(onAnswer);
  onAnswerRef.current = onAnswer;
  const offs = useRef<(() => void)[]>([]);
  useEffect(() => () => offs.current.forEach((off) => off()), []);
  const bigBox = useRef<HTMLDivElement>(null);
  const thumbBoxes = useRef<(HTMLDivElement | null)[]>([]);

  // `card` is the colour behind a chart (the hourglass cuts its glass out of it).
  const ink = (token: string, host?: Element | null) => ({ ...inkFor(mode), card: cssColor(token, host) });
  const entryOf = (tile: Showcase, spec: Spec) => {
    let entry = datasets.current.get(tile.id);
    if (!entry) {
      const ds = (elicit.Elicit as any).dataset(splitSpec(spec).dataset);
      entry = { ds, seed: structuredClone(ds.getData()) };
      datasets.current.set(tile.id, entry);
      // Every answer changes something on the page.
      offs.current.push(ds.on('change', (data: any) => onAnswerRef.current(tile.id, data)));
      onAnswerRef.current(tile.id, ds.getData());
    }
    return entry;
  };

  // The small ones: a picture of each interface, which a click shows large.
  useEffect(() => {
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    const colours = ink('--card');
    const made = SHOWCASE.map((tile, i) => {
      const spec = tile.spec(colours) as Spec;
      const { ds } = entryOf(tile, spec);
      const chart = ds.chart({ ...unmuted(splitSpec(spec).chart), responsive: 'scale' });
      (chart.dom() as HTMLElement & { __chart?: unknown }).__chart = chart; // for the browser gate, as ExampleLive does
      thumbBoxes.current[i]!.replaceChildren(chart.dom());
      keepShape(chart);
      return chart;
    });
    return () => made.forEach((chart) => chart.destroy());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // The large one.
  useEffect(() => {
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    const tile = SHOWCASE.find((t) => t.id === featured) ?? SHOWCASE[0];
    const spec = tile.spec(ink('--landing-surface', bigBox.current)) as Spec;
    const { ds } = entryOf(tile, spec);
    const { chart: chartSpec } = splitSpec(spec);
    // A widget's theme may be a design's name ('survey'): keep it as it is.
    const theme = typeof chartSpec.theme === 'string' ? chartSpec.theme : { ...READABLE, ...chartSpec.theme };
    const box = bigBox.current!;
    // A widget lays itself out across its width and sets its own height: give
    // it the width the box leaves beside the notes, so its text keeps its own size.
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    // A narrow card (a phone) has no room beside the drawing: its first note goes under it.
    const notes = box.clientWidth < 35 * rem ? tile.notes.slice(0, 1).map((n) => ({ ...n, side: 'bottom' as const })) : tile.notes;
    const beside = notes.filter((n) => n.side === 'left' || n.side === 'right');
    const gutters = [...new Set(beside.map((n) => n.side))].reduce((w, side) => w + parseFloat(GUTTER[side]) * rem, 0);
    const chart = ds.chart({ ...unmuted(chartSpec), ...(tile.widget ? { width: Math.max(WIDGET_MIN, box.clientWidth - gutters) } : {}), responsive: 'scale', theme });
    (chart.dom() as HTMLElement & { __chart?: unknown }).__chart = chart;
    box.replaceChildren(chart.dom());
    keepShape(chart);
    // A diagram's own controls (+ at an edge, a menu), as on its docs page.
    const preset = tile.widget && (elicit.widgets as any)[tile.widget].ui;
    (elicit.ui as any).attach(chart, [...(preset ? preset(chart) : []), notesPart(notes)], { motion: true });
    box.closest('.landing-feature')?.setAttribute('data-ready', '');
    return () => {
      chart.destroy();
      box.closest('.landing-feature')?.removeAttribute('data-ready');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [featured, mode]);

  const tile = SHOWCASE.find((t) => t.id === featured) ?? SHOWCASE[0];
  const reset = () => {
    const e = datasets.current.get(tile.id);
    if (!e) return;
    // A reseed is a new start, not an answer: it fires no `change`, so tell the page.
    e.ds.setData(structuredClone(e.seed));
    onAnswer(tile.id, e.ds.getData());
  };

  return (
    <div className="landing-show">
      <div className="landing-feature" data-tile={tile.id}>
        <div className="landing-feature-head">
          {/* What to do is written on the chart itself (the notes); this line says what it changes. */}
          <h2 className="sr-only">{tile.what}</h2>
          <p className="landing-changes">{tile.changes}</p>
          <div className="landing-feature-actions">
            <button type="button" onClick={reset}>Reset</button>
            <a href={tile.href}>Open the docs →</a>
          </div>
        </div>
        <div key={tile.id} className="landing-fit landing-feature-chart" ref={bigBox} />
      </div>
      <div className="landing-thumbs">
        {SHOWCASE.map((t, i) => (
          <button
            key={t.id}
            type="button"
            className={cn('landing-thumb', t.id === tile.id && 'is-active', sizes[t.kind] === 'big' && 'is-big')}
            hidden={sizes[t.kind] === 'hidden'}
            style={grid.includes(t.kind) ? { order: grid.indexOf(t.kind) - grid.length } : undefined}
            data-tile={t.id}
            data-kind={t.kind}
            aria-pressed={t.id === tile.id}
            aria-label={t.word}
            title={t.word}
            onClick={() => onPick(t.id)}
          >
            {/* A picture: the button takes the click, the chart inside takes nothing. */}
            <div className="landing-fit" inert ref={(el) => { thumbBoxes.current[i] = el; }} />
          </button>
        ))}
      </div>
    </div>
  );
}
