/**
 * The landing page's interfaces, in the grid's order. Each has a `word`, the
 * tagline's name for it, and changes one thing in the hero, never below it:
 * `page` reads the interface's answer (its dataset's rows) into a part of `Page`, which
 * Landing.tsx applies. Charts and glyphs come from the intro gallery
 * (components/intro/tiles.ts); the boards and survey instruments are widgets.
 */
import * as elicit from '@elicit';
import type { Ink } from '../intro/steps';
import { TILES } from '../intro/tiles';

const P = elicit.plot as any;
const Ed = elicit.edit as any;
const W = elicit.widgets as any;
const C = elicit.constraints as any;
const L = elicit.layout as any;

/** What the interfaces change on the page. Each key belongs to one interface. */
export type Page = {
  /** The line under the tagline's last word: points from 0 to 1, y up. */
  underline: [number, number][];
  /** The tagline's colour, as an oklch hue and chroma. */
  accent: { h: number; c: number };
  /** Parts of the page taken off it. */
  hidden: string[];
  /** Each navigation link's size, 1 as it is. */
  nav: Record<string, number>;
  /** The tagline's letter spacing, in em. */
  tracking: number;
  /** The first reel's words. */
  who: string[];
  /** The buttons under the tagline, in order. */
  order: string[];
  /** A dot on the page for each pin, from 0 to 1 across and down. */
  pins: [number, number][];
  /** The tagline's font weight. */
  weight: number;
  /** The tagline's size, 1 as it is. */
  scale: number;
  /** The kinds of interface in the grid's order; the kinds not named come after. */
  grid: Kind[];
  /** How far up the page the background is painted, from 0 to 1. */
  fill: number;
  /** The kinds of interface drawn big or hidden in the grid. */
  sizes: Record<string, 'big' | 'hidden'>;
  /** The subtitle's size, 1 as it is. */
  sub: number;
  /** The page's style options that are on. */
  styles: string[];
  /** The time between the tagline's peeks, in ms; 0 for none. */
  peekEvery: number;
};

export type Kind = 'Charts' | 'Glyphs' | 'Boards' | 'Groups' | 'Surveys';

export type Showcase = {
  id: string;
  /** The tagline's word: "can elicit with …". */
  word: string;
  kind: Kind;
  /** What you do, in a few words (the large card's label for screen readers, and the answer's caption below). */
  what: string;
  /** Notes beside the large copy, each with a line to the piece it is about: what to do there. */
  notes: Note[];
  /** What the answer changes on this page. */
  changes: string;
  href: string;
  spec: (ink: Ink & { card: string }) => Record<string, any>;
  /** The answer, read into the page. */
  page: (data: any) => Partial<Page>;
  /** The widget it is, if one: the large copy is drawn at the box's width and gets the widget's own controls (`widgets.<name>.ui`) where it has them. */
  widget?: string;
};

const tile = (id: string) => TILES.find((x) => x.id === id)!;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

/** Where a note points: a drawn piece or a point, in the chart's plot pixels (`chart.scene`, `chart.metrics`). */
type Anchor = (chart: any) => unknown;
export type Note = {
  text: string;
  at: Anchor;
  /** The side of the drawing the note sits on, outside it; a line runs from it to the anchor's facing edge. */
  side: 'top' | 'right' | 'bottom' | 'left';
};

/** The `n`th drawn piece of a mark (or one of its parts) whose row passes `match`. */
const piece = (mark: string, match?: (d: any) => boolean, n = 0, type?: string): Anchor => (c) =>
  c.scene().filter((v: any) =>
    (v.mark === mark || v.mark.startsWith(mark + '/'))
    && (!type || v.type === type)
    && (!match || match(v.datum)))[n] ?? null;
/** A drawn piece by its row's label, as boards and hierarchies name their nodes. */
const labelled = (mark: string, label: string, type?: string) => piece(mark, (d) => d?.label === label, 0, type);
/** A point in the plot, from 0 to 1 across and down. */
const spot = (fx: number, fy: number): Anchor => (c) => {
  const m = c.metrics();
  return { x: fx * m.innerWidth, y: fy * m.innerHeight };
};
/** The first or last piece in a grid's middle row (a waffle's squares). */
const middleRowEnd = (mark: string, end: 'left' | 'right'): Anchor => (c) => {
  const views = c.scene().filter((v: any) => v.mark === mark && v.center);
  const rows = [...new Set(views.map((v: any) => Math.round(v.center.y)))].sort((a: any, b: any) => a - b);
  const mid = rows[Math.floor(rows.length / 2)];
  const row = views.filter((v: any) => Math.round(v.center.y) === mid).sort((a: any, b: any) => a.center.x - b.center.x);
  return (end === 'left' ? row[0] : row[row.length - 1]) ?? null;
};

/** A hierarchy's answer: the label of the node each labelled node sits in. */
function parents(data: any): Map<string, string | undefined> {
  const nodes: any[] = data?.nodes ?? [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, string | undefined>();
  const parentOf = new Map<string, string>((data?.nesting ?? []).map((l: any) => [l.child, l.parent]));
  for (const n of nodes) out.set(n.label, byId.get(parentOf.get(n.id))?.label);
  return out;
}

/* ── The page's parts that the interfaces name ──────────────────────── */

export const BUTTONS = ['Get started', 'Try the playground', 'Install'];
export const PARTS = ['Subtitle', 'Buttons', 'Install command'];
export const NAV = ['Home', 'Docs', 'Agents', 'Playground'];
export const STYLES = ['Round corners', 'Shadows', 'Serif headline', 'Dot grid'];
const WHO_ALL = ['your agent', 'you', 'your app', 'your team', 'your survey', 'your game'];
export const WHO_SEED = ['your agent', 'you', 'your app'];
const LIKERT = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
const LIKERT_SIZE = [1.4, 1.22, 1.1, 1, 0.9];
const KINDS: Kind[] = ['Charts', 'Glyphs', 'Boards', 'Groups', 'Surveys'];
const MAP_LON = [-123.27, -123.02], MAP_LAT = [49.2, 49.32];

/** A hierarchy of boxes, as in the intro gallery's buckets and sets. */
const nested = (kinds: string[], extra: Record<string, unknown>) => ({
  structure: 'network',
  tables: {
    nodes: {
      id: { type: 'categorical', key: true, open: true },
      label: { type: 'categorical', open: true },
      kind: { type: 'categorical', domain: kinds },
      x: { type: 'quantitative', domain: [0, 100] },
      y: { type: 'quantitative', domain: [0, 100] },
      ...extra,
    },
    nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
  },
});

/* ── The interfaces ─────────────────────────────────────────────────── */

const trend: Showcase = {
  id: 'trend', word: 'line charts', kind: 'Charts', what: 'Draw a line', href: '/marks/line',
  notes: [{ text: 'Press here and sweep right to draw a line', at: spot(0.02, 0.5), side: 'left' }],
  changes: 'Your line underlines the last word of the tagline.',
  spec: tile('trend').spec,
  page: (rows: any[]) => ({
    underline: rows.filter((d) => d.y != null).sort((a, b) => a.x - b.x).map((d) => [d.x / 10, d.y / 100]),
  }),
};

const face: Showcase = {
  id: 'face', word: 'faces', kind: 'Glyphs', what: 'Show a mood', href: '/marks/face',
  notes: [
    { text: 'Drag the mouth up to smile, down to frown', at: piece('face/mouth'), side: 'left' },
    { text: 'Drag an eye to open it wider', at: piece('face/eye-right'), side: 'right' },
  ],
  changes: "The face's mood colours the tagline: warm for a smile, cool for a frown. Wider eyes make the colour brighter.",
  spec: tile('face').spec,
  page: ([d]: any[]) => {
    const v = d?.valence ?? 0.3, a = d?.arousal ?? 0.1;
    return { accent: { h: v >= 0.3 ? lerp(195, 40, (v - 0.3) / 0.7) : lerp(270, 195, (v + 1) / 1.3), c: lerp(0.05, 0.17, (a + 1) / 2) } };
  },
};

const kanban: Showcase = {
  id: 'kanban', word: 'kanban boards', kind: 'Boards', what: 'Lay out this page', href: '/widgets/diagrams#kanban', widget: 'kanban',
  notes: [
    { text: 'Drag a card here to take that part off the page', at: labelled('column/box', 'Off the page'), side: 'top' },
  ],
  changes: 'A card in "Off the page" takes that part off this page.',
  spec: () => W.kanban({
    question: 'What should this page show?',
    columns: [{ name: 'On the page', cards: PARTS }, { name: 'Off the page', cards: [] }],
  }),
  page: (data) => {
    const at = parents(data);
    return { hidden: PARTS.filter((p) => at.get(p) === 'Off the page') };
  },
};

const house: Showcase = {
  id: 'house', word: 'a house', kind: 'Glyphs', what: 'Raise a house', href: '/marks/composite',
  notes: [
    { text: 'Drag a roof up to make that link bigger', at: piece('composite/14', (d) => d?.cause === 'Docs'), side: 'top' },
  ],
  changes: 'Each house sizes its link in the navigation bar at the top.',
  spec: (ink) => ({
    ...tile('house').spec(ink),
    schema: { cause: { type: 'categorical', domain: NAV }, share: { type: 'quantitative', domain: [0, 100] } },
    data: NAV.map((cause) => ({ cause, share: 25 })),
  }),
  page: (rows: any[]) => ({ nav: Object.fromEntries(rows.map((d) => [d.cause, clamp(d.share / 25, 0.55, 2.2)])) }),
};

/** A Du Bois spiral, in plot pixels: from the top, clockwise and inward. */
const SPIRAL = (() => {
  const C = 150, R0 = 128, R1 = 40, TURNS = 2.5, pts: [number, number][] = [];
  for (let deg = 0; deg <= TURNS * 360; deg += 4) {
    const t = (deg * Math.PI) / 180, r = R0 - ((R0 - R1) * deg) / (TURNS * 360);
    pts.push([C + r * Math.sin(t), C - r * Math.cos(t)]);
  }
  return pts;
})();
/** The point `f` (0 to 1) of the way along the spiral, by length. */
const alongSpiral = (f: number): Anchor => () => {
  const legs = SPIRAL.slice(1).map((p, i) => Math.hypot(p[0] - SPIRAL[i][0], p[1] - SPIRAL[i][1]));
  let d = clamp(f, 0, 1) * legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legs.length; i++) {
    if (d <= legs[i]) {
      const t = legs[i] ? d / legs[i] : 0;
      return { x: lerp(SPIRAL[i][0], SPIRAL[i + 1][0], t), y: lerp(SPIRAL[i][1], SPIRAL[i + 1][1], t) };
    }
    d -= legs[i];
  }
  const [x, y] = SPIRAL[SPIRAL.length - 1];
  return { x, y };
};
/** How far round the spiral is, 0 to 100, to letter spacing in em. */
const spacing = (v: number) => lerp(-0.06, 0.1, v / 100);

const spiral: Showcase = {
  id: 'spiral', word: 'spirals', kind: 'Charts', what: 'Wind a spiral', href: '/case-studies/du-bois-spiral',
  notes: [{ text: 'Drag the end of the spiral round, in or out', at: (c) => alongSpiral((c.getData()[0]?.v ?? 25) / 100)(c), side: 'right' }],
  changes: "The further the spiral runs, the wider the tagline's letter spacing.",
  spec: () => ({
    width: 300, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    schema: { v: { type: 'quantitative', domain: [0, 100] } },
    data: [{ v: 25 }],
    constraints: [C.snap({ field: 'v', step: 1 })],
    marks: [
      P.track({
        path: 'M' + SPIRAL.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L'),
        channels: {
          length: { field: 'v', edit: Ed.move({ guide: { track: true } }) },
          stroke: { value: '#DC1F45' }, strokeWidth: { value: 15 },
        },
      }),
      P.text({
        channels: {
          x: { value: 150 }, y: { value: 150 }, fontSize: { value: 15 },
          text: { fn: (d: any) => `${spacing(d.v).toFixed(2).replace('-', '\u2212')} em` },
        },
      }),
    ],
  }),
  page: ([d]: any[]) => ({ tracking: spacing(d?.v ?? 25) }),
};

const sets: Showcase = {
  id: 'sets', word: 'sets', kind: 'Groups', what: 'Choose who asks', href: '/marks/hierarchy/arrange',
  notes: [
    { text: 'Drag a word into Asks to put it on the first reel', at: labelled('feature-0', 'your team', 'circle'), side: 'right' },
  ],
  changes: 'The words in "Asks" fill the tagline\'s first reel.',
  spec: () => ({
    width: 520, height: 320, axes: false, margins: { top: 24, right: 14, bottom: 14, left: 14 },
    schema: nested(['set', 'item'], { r: { type: 'quantitative', domain: [0, 300], default: 30 } }),
    data: {
      nodes: [
        { id: 'asks', label: 'Asks', kind: 'set', x: 28, y: 50, r: 30 },
        { id: 'not', label: "Doesn't ask", kind: 'set', x: 72, y: 50, r: 30 },
        ...WHO_ALL.map((label, i) => ({ id: `w${i}`, label, kind: 'item', x: WHO_SEED.includes(label) ? 28 : 72, y: 50, r: 30 })),
      ],
      nesting: WHO_ALL.map((label, i) => ({ child: `w${i}`, parent: WHO_SEED.includes(label) ? 'asks' : 'not' })),
    },
    constraints: [C.contain({ parent: (d: any) => d.kind === 'set', child: (d: any) => d.kind === 'item' })],
    layout: [L.hierarchy.contain({ padding: 6, fit: true }), L.pack({ gap: 3 })],
    marks: [
      P.point({
        stroke: '#46596B',
        edits: [Ed.move({ channels: ['x', 'y'], mode: 'relative' }), Ed.hierarchy.nest()],
        channels: {
          x: { field: 'x' }, y: { field: 'y' }, size: { field: 'r', scale: null },
          fill: { fn: (d: any) => (d.kind === 'set' ? '#EDF7F8' : '#C3B9DF') },
        },
      }),
      P.text({
        fontSize: 11,
        channels: {
          fill: { fn: (d: any) => (d.kind === 'set' ? null : '#14283A') },
          x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' }, dy: { fn: (d: any) => (d.kind === 'set' ? -d.r - 8 : 0) },
        },
      }),
    ],
  }),
  page: (data) => {
    const at = parents(data);
    return { who: WHO_ALL.filter((w) => at.get(w) === 'Asks') };
  },
};

const ranking: Showcase = {
  id: 'ranking', word: 'rankings', kind: 'Surveys', what: 'Rank the buttons', href: '/widgets#ranking', widget: 'ranking',
  notes: [{ text: 'Drag a row up or down to reorder the buttons', at: piece('rank/body', undefined, 1), side: 'right' }],
  changes: 'The buttons under the tagline follow your order.',
  spec: () => W.ranking({ question: 'Which button should come first?', options: BUTTONS }),
  page: (rows: any[]) => ({ order: [...rows].sort((a, b) => a.rank - b.rank).map((d) => d.item) }),
};

const map: Showcase = {
  id: 'map', word: 'maps', kind: 'Charts', what: 'Drop pins on a map', href: '/marks/geo/points',
  notes: [
    { text: 'Drag a pin to move it', at: piece('feature-1', undefined, 0, 'circle'), side: 'left' },
    { text: 'Click the map to drop another pin', at: spot(0.8, 0.75), side: 'right' },
  ],
  changes: 'Each pin puts a dot behind the tagline, at the pin\'s place on the map.',
  spec: tile('map').spec,
  page: (rows: any[]) => ({
    pins: rows.map((d) => [
      (d.lon - MAP_LON[0]) / (MAP_LON[1] - MAP_LON[0]),
      1 - (d.lat - MAP_LAT[0]) / (MAP_LAT[1] - MAP_LAT[0]),
    ]),
  }),
};

const dial: Showcase = {
  id: 'dial', word: 'gauges', kind: 'Charts', what: 'Turn a dial', href: '/marks/needle',
  notes: [{ text: 'Drag the needle round', at: piece('feature-1', undefined, 0, 'path'), side: 'right' }],
  changes: "The dial sets how heavy the tagline's letters are.",
  spec: (ink) => ({ ...tile('dial').spec(ink), data: [{ n: 0.57 }] }),
  page: ([d]: any[]) => ({ weight: Math.round(lerp(200, 900, d?.n ?? 0.57)) }),
};

const flower: Showcase = {
  id: 'flower', word: 'flowers', kind: 'Glyphs', what: 'Grow a flower', href: '/case-studies/glyphs#plant',
  notes: [
    { text: 'Drag the bloom up to grow it', at: piece('composite/4'), side: 'right' },
    { text: 'Drag a leaf outward', at: piece('composite/1'), side: 'left' },
  ],
  changes: 'The taller the flower, the bigger the tagline.',
  spec: () => ({
    width: 320, height: 340,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    data: [{ energy: 0.5, joy: 0.4, support: 0.5 }],
    schema: {
      energy: { type: 'quantitative', domain: [0, 1] },
      joy: { type: 'quantitative', domain: [0, 1] },
      support: { type: 'quantitative', domain: [0, 1] },
    },
    marks: [P.composite({
      channels: { size: { value: 150 } },
      parts: [
        P.ruleX({ channels: {
          x: { frame: 0 }, y1: { frame: -0.55 }, y2: { field: 'energy', frame: [-0.15, 0.65] },
          stroke: { value: '#4d7c0f' }, strokeWidth: { value: 6 },
        } }),
        P.ellipse({ channels: {
          x: { field: 'support', frame: [-0.08, -0.3] }, y: { frame: -0.3 },
          rx: { field: 'support', frame: [0.06, 0.28], edit: Ed.slide({ axis: 'x', increase: 'left' }) },
          ry: { frame: 0.07 }, angle: { value: -25 }, fill: { value: '#65a30d' },
        } }),
        P.ellipse({ channels: {
          x: { field: 'support', frame: [0.08, 0.3] }, y: { frame: -0.3 },
          rx: { field: 'support', frame: [0.06, 0.28], edit: Ed.slide({ axis: 'x', increase: 'right' }) },
          ry: { frame: 0.07 }, angle: { value: 25 }, fill: { value: '#65a30d' },
        } }),
        P.rect({ channels: {
          x1: { frame: -0.3 }, x2: { frame: 0.3 }, y1: { frame: -0.95 }, y2: { frame: -0.55 },
          fill: { value: '#b45309' },
        } }),
        P.point({ channels: {
          y: { field: 'energy', frame: [-0.15, 0.65], edit: Ed.move({ channels: ['y'] }) },
          size: { field: 'joy', frame: [0.08, 0.3], edit: Ed.slide({ axis: 'x', increase: 'right' }) },
          fill: { value: '#db2777' },
        } }),
        P.point({ channels: {
          y: { field: 'energy', frame: [-0.15, 0.65] },
          size: { field: 'joy', frame: [0.03, 0.11] },
          fill: { value: '#fde047' },
        } }),
      ],
    })],
  }),
  page: ([d]: any[]) => ({ scale: lerp(0.7, 1.3, d?.energy ?? 0.5) }),
};

const cardSort: Showcase = {
  id: 'cards', word: 'card sorts', kind: 'Boards', what: 'Order the grid', href: '/widgets/diagrams#card-sort', widget: 'cardSort',
  notes: [
    { text: 'Drop a kind in a category to move it up the grid', at: labelled('category/box', 'Show first'), side: 'top' },
    { text: 'Right-click the board to add a category', at: piece('pile/box'), side: 'bottom' },
  ],
  changes: "The small interfaces follow your categories' order. Kinds you leave out come last.",
  spec: () => W.cardSort({
    question: 'Which kinds of interface should come first?',
    cards: KINDS,
    categories: ['Show first', 'Show next'],
  }),
  page: (data) => {
    const at = parents(data);
    const names: string[] = (data?.nodes ?? []).filter((n: any) => n.kind === 'category').map((n: any) => n.label);
    return { grid: names.flatMap((name) => KINDS.filter((k) => at.get(k) === name)) };
  },
};

const waffle: Showcase = {
  id: 'waffle', word: 'waffles', kind: 'Charts', what: 'Paint a proportion', href: '/marks/waffle',
  notes: [{ text: 'Click a square to paint that much of the hero', at: middleRowEnd('feature-2', 'right'), side: 'right' }],
  changes: 'The same share of the hero fills with colour, from the bottom up.',
  spec: (ink) => ({ ...tile('waffle').spec(ink), data: [{ cat: 'belief', value: 0.1 }] }),
  page: ([d]: any[]) => ({ fill: d?.value ?? 0 }),
};

const buckets: Showcase = {
  id: 'buckets', word: 'buckets', kind: 'Groups', what: 'Size the interfaces', href: '/marks/hierarchy/containers',
  notes: [{ text: 'Drag a kind into Big or Hidden', at: labelled('feature-0', 'Glyphs', 'rect'), side: 'bottom' }],
  changes: 'Each kind of interface in the grid is drawn big, small or not at all.',
  spec: () => ({
    width: 520, height: 320, axes: false, margins: { top: 16, right: 14, bottom: 14, left: 14 },
    lock: (d: any, _i: number, table: string) => table === 'nodes' && d.kind === 'bucket',
    schema: nested(['bucket', 'card'], { w: { type: 'quantitative', domain: [0, 600] }, h: { type: 'quantitative', domain: [0, 400] } }),
    data: {
      nodes: [
        { id: 'big', label: 'Big', kind: 'bucket', x: 18, y: 50, w: 150, h: 230 },
        { id: 'small', label: 'Small', kind: 'bucket', x: 50, y: 50, w: 150, h: 230 },
        { id: 'hidden', label: 'Hidden', kind: 'bucket', x: 82, y: 50, w: 150, h: 230 },
        ...KINDS.map((label, i) => ({ id: `k${i}`, label, kind: 'card', x: 50, y: 50, w: 110, h: 26 })),
      ],
      nesting: KINDS.map((_, i) => ({ child: `k${i}`, parent: 'small' })),
    },
    constraints: [C.contain({ parent: (d: any) => d.kind === 'bucket', child: (d: any) => d.kind === 'card' })],
    layout: [L.hierarchy.contain({ padding: { top: 26 } }), L.dodge()],
    marks: [
      P.rect({
        cornerRadius: 6, stroke: '#46596B',
        edits: [Ed.move({ channels: ['x', 'y'], mode: 'relative' }), Ed.hierarchy.nest()],
        channels: {
          x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null },
          fill: { fn: (d: any) => (d.kind === 'bucket' ? '#EDF7F8' : '#B7DEE1') },
        },
      }),
      P.text({
        fontSize: 12, fill: '#14283A',
        channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' }, dy: { fn: (d: any) => (d.kind === 'bucket' ? -d.h / 2 + 13 : 0) } },
      }),
    ],
  }),
  page: (data) => {
    const at = parents(data);
    const sizes: Page['sizes'] = {};
    for (const k of KINDS) {
      const b = at.get(k);
      if (b === 'Big') sizes[k] = 'big';
      else if (b === 'Hidden') sizes[k] = 'hidden';
    }
    return { sizes };
  },
};

const likert: Showcase = {
  id: 'likert', word: 'Likert scales', kind: 'Surveys', what: 'Rate a statement', href: '/widgets#likert', widget: 'likert',
  notes: [{ text: 'Click the answer that fits', at: piece('likert'), side: 'bottom' }],
  changes: 'The less you agree, the larger the text under the tagline gets.',
  spec: () => W.likert({ question: 'The text under the tagline is easy to read', options: LIKERT, value: 'Agree', theme: { widget: { design: 'block' } } }),
  page: ([d]: any[]) => ({ sub: LIKERT_SIZE[Math.max(0, LIKERT.indexOf(d?.choice ?? 'Agree'))] }),
};

const hourglass: Showcase = {
  id: 'hourglass', word: 'hourglasses', kind: 'Glyphs', what: 'Estimate a duration', href: '/case-studies/glyphs',
  notes: [{ text: 'Drag the sand to set the time between peeks', at: piece('composite/0'), side: 'right' }],
  changes: 'Each week of sand adds 1.2 seconds between the tagline\'s peeks. With no sand, the tagline stops peeking.',
  spec: tile('hourglass').spec,
  page: ([d]: any[]) => ({ peekEvery: (d?.weeks ?? 4) * 1200 }),
};

const choice: Showcase = {
  id: 'choice', word: 'checkboxes', kind: 'Surveys', what: 'Pick a style', href: '/widgets#choice', widget: 'multipleChoice',
  notes: [{ text: 'Tick what this page should have', at: piece('choice'), side: 'left' }],
  changes: 'Each box turns a style of this page on or off.',
  spec: () => W.multipleChoice({ question: 'Which should this page have?', options: STYLES, maxChoices: STYLES.length, value: ['Round corners'], theme: { widget: { design: 'box' } } }),
  page: (rows: any[]) => ({ styles: rows.map((d) => d.choice).filter(Boolean) }),
};

/** In the grid's order: two rows of eight, the kinds mixed. */
export const SHOWCASE: Showcase[] = [
  trend, face, kanban, house, spiral, sets, ranking, map,
  dial, flower, cardSort, waffle, buckets, likert, hourglass, choice,
];

/** The tagline's second reel: the first interface, "anything", then the rest in grid order. */
export const WORDS = [SHOWCASE[0].word, 'anything', ...SHOWCASE.slice(1).map((s) => s.word)];
export const byWord = (w: string) => SHOWCASE.find((s) => s.word === w);
