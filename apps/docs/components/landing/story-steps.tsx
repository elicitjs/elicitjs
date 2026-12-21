/**
 * The landing page's story, below the hero: what Elicit.js does, one chapter
 * at a time. Each step has the code it needs (only that part of a spec), the
 * interface that code builds, and the gesture a drawn pointer shows on it as
 * you scroll (Story.tsx). Steps that name the same `data` share their rows, so
 * an answer carries from step to step.
 */
import type { ReactNode } from 'react';
import * as elicit from '@elicit';
import type { Ink } from '../intro/steps';
import { findTarget, findTargets } from '../intro/pointer';

const P = elicit.plot as any;
const Ed = elicit.edit as any;
const C = elicit.constraints as any;
const El = elicit.elements as any;
const W = elicit.widgets as any;

/* ── The answers the story asks for ─────────────────────────────────── */

export const ACTIVITIES = ['Sleep', 'Work', 'People', 'Play'];
export const COLOURS = ['#2B5D87', '#50AEB7', '#E8A33D', '#C3B9DF'];
const colourOf = (a: string) => COLOURS[ACTIVITIES.indexOf(a)] ?? '#94A5B3';

export type Rows = Record<string, any>[];
export const SEEDS: Record<string, Rows> = {
  day: [
    { activity: 'Sleep', hours: 8 },
    { activity: 'Work', hours: 8 },
    { activity: 'People', hours: 4 },
    { activity: 'Play', hours: 4 },
  ],
  breaks: [{ at: 10.5 }, { at: 13 }, { at: 16 }],
  moods: [
    { activity: 'Sleep', mood: 0.6 },
    { activity: 'Work', mood: -0.3 },
    { activity: 'People', mood: 0.5 },
    { activity: 'Play', mood: 0.9 },
  ],
};

export const DAY_SCHEMA = {
  activity: { type: 'categorical', domain: ACTIVITIES },
  hours: { type: 'quantitative', domain: [0, 16] },
};
const DAY_RULES = () => [
  C.maintainSum({ field: 'hours', total: 24, strategy: 'redistribute' }),
  C.clamp({ field: 'hours', min: 0, max: 16 }),
  C.snap({ field: 'hours', step: 0.5 }),
];
/** Rows that add up to 24 hours, for a step whose rules ask for that. */
export const toDay = (rows: Rows) => {
  const sum = rows.reduce((s, d) => s + (d.hours || 0), 0) || 1;
  const out = rows.map((d) => ({ ...d, hours: Math.min(16, Math.round(((d.hours * 24) / sum) * 2) / 2) }));
  // Rounding can leave the total a half hour off: the largest row takes it.
  const off = 24 - out.reduce((s, d) => s + d.hours, 0);
  if (off && out.length) out.reduce((a, b) => (b.hours > a.hours ? b : a)).hours += off;
  return out;
};
const BREAK_SCHEMA = { at: { type: 'quantitative', domain: [8, 20] } };

/* ── Charts ──────────────────────────────────────────────────────────── */

const READABLE = { axis: { fontSize: 14 } };
const FRAME = { width: 480, height: 340, theme: READABLE, margins: { top: 20, right: 16, bottom: 36, left: 40 } };
/** The breaks' day: one line across, the breaks on it at `LINE` pixels down. */
const LINE = 61;
const STRIP = {
  width: 480, height: 190, theme: READABLE, margins: { top: 24, right: 24, bottom: 44, left: 24 },
  axes: { x: { tickFormat: (v: number) => `${v}:00` }, y: false },
};

const bars = (edit = false) => P.barY({
  channels: {
    x: { field: 'activity' },
    y: { field: 'hours', ...(edit ? { edit: Ed.move() } : {}) },
    fill: { field: 'activity', scale: { range: COLOURS } },
  },
});

const breaks = ({ create = false, remove = false } = {}) => [
  P.ruleY({ stroke: '#94A5B3', strokeWidth: 1.5, channels: { y: { value: LINE } } }),
  P.point({
    size: 11,
    fill: '#50AEB7',
    stroke: '#2B5D87',
    strokeWidth: 1.5,
    channels: { x: { field: 'at', edit: Ed.move() }, y: { value: LINE } },
    edits: [...(create ? [Ed.create()] : []), ...(remove ? [Ed.remove()] : [])],
  }),
];

/** A jar the hours fill. The liquid's top reads `hours`; the lid, the label and
 * the bubbles sit on the same frame. */
const JAR = { floor: -0.95, top: 1.9 };
const level = (d: any) => JAR.floor + ((JAR.top - JAR.floor) * d.hours) / 16;
const BUBBLES: [number, number][] = [[-0.25, -0.55], [0.22, -0.05], [-0.18, 0.55], [0.2, 1.1], [-0.05, 1.6]];
const jars = (ink: Ink) => P.composite({
  channels: { x: { field: 'activity' }, y: { value: 196 }, size: { value: 62 } },
  parts: [
    P.rect({ channels: {
      x1: { frame: -0.62 }, x2: { frame: 0.62 }, y1: { frame: -1 }, y2: { frame: 2 },
      fill: { value: '#50AEB7' }, fillOpacity: { value: 0.08 },
    } }),
    P.rect({ channels: {
      x1: { frame: -0.55 }, x2: { frame: 0.55 }, y1: { frame: JAR.floor },
      y2: { field: 'hours', frame: [JAR.floor, JAR.top], edit: Ed.move({ mode: 'relative' }) },
      fill: { fn: (d: any) => colourOf(d.activity) },
    } }),
    ...BUBBLES.map(([x, y]) => P.point({ channels: {
      x: { frame: x }, y: { frame: y }, size: { frame: 0.07 },
      fill: { fn: (d: any) => (level(d) > y + 0.12 ? '#FFFFFF' : 'none') },
      fillOpacity: { value: 0.55 },
    } })),
    P.rect({ channels: {
      x1: { frame: -0.62 }, x2: { frame: 0.62 }, y1: { frame: -1 }, y2: { frame: 2 },
      fill: { value: 'none' }, stroke: { value: ink.line }, strokeWidth: { value: 2 },
    } }),
    P.rect({ channels: {
      x1: { frame: -0.7 }, x2: { frame: 0.7 }, y1: { frame: 2 }, y2: { frame: 2.25 },
      fill: { value: ink.line },
    } }),
    P.text({ channels: { y: { frame: 2.55 }, text: { fn: (d: any) => `${d.hours} h` }, fontSize: { value: 15 } } }),
    P.text({ channels: { y: { frame: -1.4 }, text: { field: 'activity' }, fontSize: { value: 14 } } }),
  ],
});

const faces = () => P.face({
  size: 46,
  channels: {
    x: { field: 'activity' },
    mouthCurve: { field: 'mood', edit: Ed.slide({ axis: 'y', increase: 'up' }) },
  },
});

/** The chat step's card, as an agent sends it: JSON. */
export const dayJson = (rows: Rows) => ({
  title: 'How do you split a typical day?',
  width: 440, height: 300, margins: { top: 14, right: 12, bottom: 32, left: 40 },
  data: toDay(rows),
  schema: DAY_SCHEMA,
  constraints: [
    { type: 'maintainSum', field: 'hours', total: 24, strategy: 'redistribute' },
    { type: 'clamp', field: 'hours', min: 0, max: 16 },
    { type: 'snap', field: 'hours', step: 0.5 },
  ],
  marks: [{
    type: 'barY',
    channels: {
      x: { field: 'activity' },
      y: { field: 'hours', edit: { type: 'move' } },
      fill: { field: 'activity', scale: { range: COLOURS } },
    },
  }],
});

/* ── Demos: the gesture the pointer shows ───────────────────────────── */

export type Pt = [number, number];
/** A drag: the scene node it grabs and the path the pointer takes, in inner pixels. */
export type Drag = { kind: 'drag'; node: any; path: Pt[] };
/** Taps: each happens once scrolling passes `at` (0 to 1). One with `node` taps that node, else empty space. */
export type Tap = { at: number; x: number; y: number; node?: () => any };
export type Taps = { kind: 'taps'; taps: Tap[] };
/** Find a step's gesture on its drawn chart; null until the chart has drawn. */
export type Demo = (root: HTMLElement, chart: any, rows: Rows) => Drag | Taps | null;

/** As far as `want` pixels in the usual direction if there is room, else back. */
const reach = (want: number, ahead: number, behind: number, keep = 6) => {
  if (ahead - keep >= want) return want;
  if (behind - keep >= want) return -want;
  return ahead >= behind ? Math.max(0, ahead - keep) : -Math.max(0, behind - keep);
};

/** Raise bar `i` by `dy` pixels, or lower it when it is near the top. */
const raiseBar = (i: number, dy: number): Demo => (root) => {
  const t = findTarget(root, (n) => n.type === 'rect' && n.bandAxis === 'x' && n.editable && n.index === i);
  if (!t) return null;
  const { x, y, width, height } = t.node;
  const d = reach(dy, y, height);
  return { kind: 'drag', node: t.node, path: [[x + width / 2, y + 2], [x + width / 2, y + 2 - d]] };
};

/** Raise jar `i`'s liquid by `dy` pixels, or lower it when it is near the top. */
const raiseJar = (i: number, dy: number): Demo => (root) => {
  const t = findTarget(root, (n) => n.type === 'rect' && n.editable && n.index === i);
  if (!t) return null;
  const { x, y, width, height } = t.node;
  const d = reach(dy, 170 - height, height - 4);
  return { kind: 'drag', node: t.node, path: [[x + width / 2, y + 3], [x + width / 2, y + 3 - d]] };
};

/** Drag break `i` (from the left) along the day by `dx` pixels. */
const slideBreak = (i: number, dx: number): Demo => (root) => {
  const all = findTargets(root, (n) => n.type === 'circle' && n.editable).sort((a, b) => a.node.cx - b.node.cx);
  const t = all[Math.min(i, all.length - 1)];
  if (!t) return null;
  const { cx, cy } = t.node;
  return { kind: 'drag', node: t.node, path: [[cx, cy], [cx + dx, cy]] };
};

/** Taps on the empty day at these hours, spread over the scroll from `from` to `to`. */
const tapHours = (hours: number[], from = 0.15, to = 0.75): Demo => (_root, chart) => {
  const x = chart.scale('x');
  if (!x?.encode) return null;
  return {
    kind: 'taps',
    taps: hours.map((h, k) => ({ at: from + ((to - from) * k) / Math.max(1, hours.length - 1), x: x.encode(h), y: LINE })),
  };
};

/** A tap on the break nearest `hour`. */
const tapBreak = (hour: number): Demo => (root, chart) => {
  const x = chart.scale('x');
  if (!x?.encode) return null;
  const want = x.encode(hour);
  const nearest = () => findTargets(root, (n) => n.type === 'circle' && n.editable)
    .reduce<ReturnType<typeof findTargets>[number] | null>((a, b) => (!a || Math.abs(b.node.cx - want) < Math.abs(a.node.cx - want) ? b : a), null);
  const t = nearest();
  if (!t) return null;
  return { kind: 'taps', taps: [{ at: 0.4, x: t.node.cx, y: t.node.cy, node: () => nearest()?.node }] };
};

/* ── The chapters ────────────────────────────────────────────────────── */

/** What the stage shows beside the code. */
export type View = 'rows' | 'chart' | 'chat' | 'app' | 'widgets';

export type Step = {
  id: string;
  /** The step's text: what it shows, with the part to look at in `<b>`, drawn as a highlight. */
  body: ReactNode;
  more?: { href: string; label: string };
  /** The code pane's tab. */
  file: string;
  /** Only the code this step needs. */
  code: string;
  /** Lines holding one of these are the point of the step. */
  focus?: string[];
  /** The line over the interface. */
  question?: string;
  view: View;
  /** Whose rows the step draws and carries. */
  data?: keyof typeof SEEDS;
  /** The rows table under the interface. */
  rows?: boolean;
  /** The interface: a spec, given the step's rows. With no `data` in it, it draws the rows as they stand. */
  build?: (ink: Ink, rows: Rows) => Record<string, any>;
  /** A widget step: the index into `WIDGET_PICKS` whose spec and controls it shows. */
  widget?: number;
  demo?: Demo;
};
export type Chapter = { id: string; name: string; steps: Step[] };

/** A name in the text. Hovering it marks where it sits in the code. */
const c = (s: string) => <code className="inline story-ref" data-ref={s}>{s}</code>;

const DAY_DATA = `  data: [
    { activity: "Sleep",  hours: 8 },
    { activity: "Work",   hours: 8 },
    { activity: "People", hours: 4 },
    { activity: "Play",   hours: 4 },
  ],`;
const DAY_RULES_CODE = `  constraints: [
    maintainSum({
      field: "hours",
      total: 24,
      strategy: "redistribute",
    }),
    clamp({ field: "hours", min: 0, max: 16 }),
    snap({ field: "hours", step: 0.5 }),
  ],`;
const BARS = (edit = false) => `  marks: [
    barY({
      channels: {
        x: { field: "activity" },
        y: { field: "hours"${edit ? ', edit: move()' : ''} },
        fill: { field: "activity" },
      },
    }),
  ],`;
const BREAKS = (create: boolean, remove: boolean) => `const chart = Elicit({
  schema: {
    at: { type: "quantitative", domain: [8, 20] },
  },
  data: [{ at: 10.5 }, { at: 13 }, { at: 16 }],
  marks: [
    point({
      channels: {
        x: { field: "at", edit: move() },
      },${create || remove ? `
      edits: [${[create && 'create()', remove && 'remove()'].filter(Boolean).join(', ')}],` : ''}
    }),
  ],
});`;

/**
 * The diagram widgets the last chapter offers. Each one's code is the spec the
 * pane shows and the widget builds from, so the two cannot drift apart.
 */
const pick = (name: string, label: string, body: string) => ({
  name, label,
  code: `widgets.${name}({\n${body}\n})`,
  spec: () => W[name](new Function(`return {\n${body}\n}`)()),
});

export const WIDGET_PICKS: { name: string; label: string; code: string; spec: () => Record<string, any> }[] = [
  pick('flowchart', 'Flowchart', `  question: "What happens after an order is placed?",
  steps: [
    { id: "start", label: "Order placed", kind: "terminal" },
    { id: "stock", label: "In stock?", kind: "decision" },
    { id: "supplier", label: "Order from supplier" },
    { id: "pack", label: "Pack the order" },
    { id: "ship", label: "Ship it", kind: "terminal" },
  ],
  links: [
    { source: "start", target: "stock" },
    { source: "stock", target: "pack", label: "yes" },
    { source: "stock", target: "supplier", label: "no" },
    { source: "supplier", target: "pack" },
    { source: "pack", target: "ship" },
  ],`),
  pick('causalMap', 'Causal map', `  question: "How do these drive a town's traffic?",
  factors: ["Traffic", "Road building", "Travel time",
    "Driving", "Public transport", "Air quality"],
  links: [
    { source: "traffic", target: "travel-time" },
    { source: "travel-time", target: "road-building" },
    { source: "road-building", target: "travel-time", sign: "-" },
    { source: "travel-time", target: "driving", sign: "-" },
    { source: "driving", target: "traffic" },
    { source: "travel-time", target: "public-transport" },
    { source: "public-transport", target: "driving", sign: "-" },
    { source: "traffic", target: "air-quality", sign: "-" },
  ],`),
  pick('sequence', 'Sequence', `  question: "What happens when someone signs in?",
  participants: [{ name: "User", kind: "actor" }, "App", "Server"],
  messages: [
    { source: "User", target: "App", label: "Sign in" },
    { source: "App", target: "Server", label: "Check" },
    { source: "Server", target: "App", label: "Token", kind: "reply" },
    { source: "App", target: "User", label: "Welcome", kind: "reply" },
  ],`),
  pick('architecture', 'Architecture', `  question: "How does the shop handle an order?",
  direction: "down",
  nodes: [
    { id: "web", label: "Web app", technology: "React" },
    { id: "backend", label: "Backend", nodes: [
      { id: "api", label: "Shop API", technology: "Node.js" },
      { id: "db", label: "Orders", kind: "database" },
    ] },
  ],
  relationships: [
    { source: "web", target: "api", label: "Place order" },
    { source: "api", target: "db", label: "Save" },
  ],`),
  pick('stateMachine', 'State machine', `  question: "How does a video player move between states?",
  direction: "down",
  states: ["Idle", "Playing", "Paused"],
  transitions: [
    { source: "idle", target: "playing", event: "play" },
    { source: "playing", target: "paused", event: "pause" },
    { source: "paused", target: "idle", event: "stop" },
  ],`),
  pick('phases', 'Phases', `  question: "How should we roll out the redesign?",
  phases: ["Plan", "Build", "Ship"],
  tasks: [
    { id: "audit", label: "Audit", phase: "Plan", status: "done" },
    { id: "pages", label: "Pages", phase: "Build", after: "audit", status: "doing" },
    { id: "tests", label: "Tests", phase: "Build", after: "audit" },
    { id: "ship", label: "Publish", phase: "Ship", after: ["pages", "tests"] },
  ],`),
];

export const CHAPTERS: Chapter[] = [
  {
    id: 'elicit', name: 'Schema',
    steps: [{
      id: 'schema',
      body: <><b>Start by declaring the data you want back.</b> {c('schema')} declares each field&rsquo;s data type and the domain of {c('hours')}, from 0 to 16. {c('data')} sets the rows that people start from.</>,
      more: { href: '/concepts', label: 'Core concepts' },
      file: 'day.js',
      code: `const chart = Elicit({
  schema: {
    activity: { type: "categorical" },
    hours: { type: "quantitative", domain: [0, 16] },
  },
${DAY_DATA}
});`,
      focus: ['schema', 'type:'],
      question: 'How do you split a typical day?',
      view: 'rows', data: 'day', rows: true,
    }],
  },
  {
    id: 'marks', name: 'Marks',
    steps: [
      {
        id: 'bars',
        body: <><b>A mark draws the rows.</b> {c('barY')} draws one bar for each row. {c('x')} places each bar by {c('activity')}. {c('y')} sets the bar&rsquo;s height from {c('hours')}. Elicit.js infers both scale types from the schema&rsquo;s data types.</>,
        more: { href: '/marks/bar', label: 'Marks' },
        file: 'day.js',
        code: `const chart = Elicit({
  schema: { … },
  data: [ … ],
${BARS()}
});`,
        focus: ['barY', 'x:', 'y:', 'fill:'],
        question: 'How do you split a typical day?',
        view: 'chart', data: 'day', rows: true,
        build: () => ({ ...FRAME, schema: DAY_SCHEMA, marks: [bars()] }),
      },
      {
        id: 'stack',
        body: <><b>A different mark draws the same rows as one bar.</b> {c('barX')} with a {c('stack')} channel places the four activities end to end, so the bar spans the 24-hour day.</>,
        more: { href: '/marks/bar', label: 'Bar' },
        file: 'day.js',
        code: `const chart = Elicit({
  schema: { … },
  data: [ … ],
  marks: [
    barX({
      channels: {
        x: { field: "hours" },
        stack: { field: "activity" },
        fill: { field: "activity" },
      },
    }),
  ],
});`,
        focus: ['barX', 'stack:'],
        question: 'How do you split a typical day?',
        view: 'chart', data: 'day', rows: true,
        build: () => ({
          width: 480, height: 150, theme: READABLE, margins: { top: 10, right: 16, bottom: 30, left: 16 },
          schema: { ...DAY_SCHEMA, hours: { type: 'quantitative', domain: [0, 24] } },
          elements: [El.legendColor({ anchor: 'bottom' })],
          marks: [P.barX({ channels: { x: { field: 'hours' }, stack: { field: 'activity' }, fill: { field: 'activity', scale: { range: COLOURS } } } })],
        }),
      },
    ],
  },
  {
    id: 'edits', name: 'Edits',
    steps: [{
      id: 'move',
      body: <><b>An edit on a channel lets people change the field that the channel encodes.</b> {c('move()')} on {c('y')} converts a drag on a bar into a new {c('hours')} value and writes the value to the row. {c('on("change")')} runs your function after each change. {c('getData()')} returns the rows. <b>Drag a bar</b> to change its hours.</>,
      more: { href: '/editing', label: 'Editing' },
      file: 'day.js',
      code: `const chart = Elicit({
  schema: { … },
  data: [ … ],
${BARS(true)}
});

chart.on("change", () => save(chart.getData()));`,
      focus: ['move()', 'chart.on'],
      question: 'How do you split a typical day?',
      view: 'chart', data: 'day', rows: true,
      build: () => ({ ...FRAME, schema: DAY_SCHEMA, marks: [bars(true)] }),
      demo: raiseBar(2, 90),
    }],
  },
  {
    id: 'rows', name: 'Rows',
    steps: [
      {
        id: 'change',
        body: <><b>Each break on the line comes from one row.</b> {c('move()')} on {c('x')} converts a drag along the line into a new time in {c('at')}. <b>Drag a break</b> to change its time.</>,
        more: { href: '/editing/gestures', label: 'Gestures' },
        file: 'breaks.js',
        code: BREAKS(false, false),
        focus: ['move()'],
        question: 'When will you take breaks tomorrow?',
        view: 'chart', data: 'breaks', rows: true,
        build: () => ({ ...STRIP, schema: BREAK_SCHEMA, marks: breaks() }),
        demo: slideBreak(1, 70),
      },
      {
        id: 'create',
        body: <><b>{c('create()')} adds a row where people click.</b> Elicit.js converts the click&rsquo;s position into an hour and writes the hour to the new row&rsquo;s {c('at')}. <b>Click the empty line</b> to add a break.</>,
        more: { href: '/editing/existence', label: 'Create & remove' },
        file: 'breaks.js',
        code: BREAKS(true, false),
        focus: ['create()'],
        question: 'When will you take breaks tomorrow?',
        view: 'chart', data: 'breaks', rows: true,
        build: () => ({ ...STRIP, schema: BREAK_SCHEMA, marks: breaks({ create: true }) }),
        demo: tapHours([9, 18.5]),
      },
      {
        id: 'remove',
        body: <><b>{c('remove()')} deletes the row that people click.</b> A drag on a break still moves the break. A click on the empty line still adds a break. <b>Click a break</b> to remove the break.</>,
        more: { href: '/editing/existence', label: 'Create & remove' },
        file: 'breaks.js',
        code: BREAKS(true, true),
        focus: ['remove()'],
        question: 'When will you take breaks tomorrow?',
        view: 'chart', data: 'breaks', rows: true,
        build: () => ({ ...STRIP, schema: BREAK_SCHEMA, marks: breaks({ create: true, remove: true }) }),
        demo: tapBreak(13),
      },
    ],
  },
  {
    id: 'control', name: 'Constraints',
    steps: [
      {
        id: 'sum',
        body: <><b>Constraints correct each change before Elicit.js writes it.</b> {c('maintainSum')} keeps the four values at a total of 24 hours, so raising one bar lowers the other bars. {c('clamp')} keeps each {c('hours')} value between 0 and 16. {c('snap')} rounds each value to the nearest half hour. <b>Drag a bar</b> to see the other bars change.</>,
        more: { href: '/constraints', label: 'Constraints' },
        file: 'day.js',
        code: `const chart = Elicit({
  schema: { … },
  data: [ … ],
${DAY_RULES_CODE}
  marks: [ barY({ … }) ],
});`,
        focus: ['maintainSum', 'clamp', 'snap'],
        question: 'How do you split a typical day?',
        view: 'chart', data: 'day', rows: true,
        build: (_ink, rows) => ({ ...FRAME, schema: DAY_SCHEMA, data: toDay(rows), constraints: DAY_RULES(), marks: [bars(true)] }),
        demo: raiseBar(1, 90),
      },
      {
        id: 'count',
        body: <><b>Constraints also limit how many rows people add.</b> {c('count({ max: 5 })')} keeps the five newest breaks, so a sixth click drops the oldest break. {c('snap')} moves each break to the nearest quarter hour. <b>Keep clicking the line</b> until the line holds five breaks.</>,
        more: { href: '/constraints', label: 'Constraints' },
        file: 'breaks.js',
        code: `const chart = Elicit({
  schema: { … },
  data: [ … ],
  constraints: [
    count({ max: 5 }),
    snap({ field: "at", step: 0.25 }),
  ],
  marks: [ point({ … }) ],
});`,
        focus: ['count(', 'snap('],
        question: 'When will you take breaks tomorrow?',
        view: 'chart', data: 'breaks', rows: true,
        build: (_ink, rows) => ({
          ...STRIP, schema: BREAK_SCHEMA,
          data: rows.slice(0, 5).map((d) => ({ at: Math.round(d.at * 4) / 4 })),
          constraints: [C.count({ max: 5 }), C.snap({ field: 'at', step: 0.25 })],
          marks: breaks({ create: true, remove: true }),
        }),
        demo: tapHours([9.2, 11.6, 14.4, 17.3, 19.1], 0.1, 0.8),
      },
    ],
  },
  {
    id: 'glyphs', name: 'Glyphs',
    steps: [
      {
        id: 'jars',
        body: <><b>A composite builds a glyph from other marks.</b> {c('composite')} draws each row as a jar made of rects, points and text. The top of the liquid, {c('y2')}, encodes {c('hours')}. The day&rsquo;s constraints still correct each change, so filling one jar lowers the liquid in the other jars. <b>Drag the top of the liquid</b> to fill a jar.</>,
        more: { href: '/marks/composite', label: 'Composite & glyphs' },
        file: 'jars.js',
        code: `composite({
  channels: { x: { field: "activity" } },
  parts: [
    // the liquid: its top is the answer
    rect({ channels: {
      y1: { frame: -0.95 },
      y2: { field: "hours", frame: [-0.95, 1.9],
            edit: move() },
      fill: { field: "activity" },
    } }),
    // a bubble shows once the liquid covers it
    ...BUBBLES.map(([x, y]) => point({ channels: {
      x: { frame: x }, y: { frame: y },
      fill: { fn: (d) => covered(d, y) ? "white" : "none" },
    } })),
    // the glass, the lid and the labels
    rect({ … }), rect({ … }), text({ … }), text({ … }),
  ],
})`,
        focus: ['composite', 'frame: [-0.95, 1.9]', 'edit: move()'],
        question: 'How do you split a typical day?',
        view: 'chart', data: 'day', rows: true,
        build: (ink, rows) => ({
          ...FRAME, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
          schema: DAY_SCHEMA, data: toDay(rows), constraints: DAY_RULES(), marks: [jars(ink)],
        }),
        demo: raiseJar(3, 60),
      },
      {
        id: 'faces',
        body: <><b>A glyph mark draws a whole figure for each row.</b> {c('face')} draws a face for each row. {c('slide()')} on {c('mouthCurve')} converts a vertical drag on the mouth into a {c('mood')} between -1 and 1. <b>Drag a mouth up</b> to make the face smile.</>,
        more: { href: '/marks/face', label: 'Face' },
        file: 'moods.js',
        code: `const chart = Elicit({
  schema: {
    activity: { type: "categorical" },
    mood: { type: "quantitative", domain: [-1, 1] },
  },
  data: [ … ],
  marks: [
    face({
      channels: {
        x: { field: "activity" },
        mouthCurve: {
          field: "mood",
          edit: slide({ axis: "y", increase: "up" }),
        },
      },
    }),
  ],
});`,
        focus: ['face(', 'mouthCurve', 'slide('],
        question: 'How does each part of your day feel?',
        view: 'chart', data: 'moods', rows: true,
        build: () => ({
          width: 480, height: 220, theme: READABLE, margins: { top: 16, right: 16, bottom: 36, left: 16 },
          axes: { x: {}, y: false },
          schema: { activity: { type: 'categorical', domain: ACTIVITIES }, mood: { type: 'quantitative', domain: [-1, 1] } },
          marks: [faces()],
        }),
      },
    ],
  },
  {
    id: 'agents', name: 'Agents',
    steps: [
      {
        id: 'chat',
        body: <><b>An AI agent can ask its question with a chart in the chat.</b> With the {c('elicitjs-mcp')} server, the agent writes the spec as JSON. The chat shows the chart as a card. The agent reads the rows that people set on the card. <b>Drag a bar on the card.</b></>,
        more: { href: '/agents/mcp/chat', label: 'Asking in a chat' },
        file: 'ask_with_visual',
        code: `ask_with_visual({
  "spec": {
    "title": "How do you split a typical day?",
    "data": [ … ],
    "schema": { … },
    "constraints": [
      { "type": "maintainSum", "field": "hours",
        "total": 24, "strategy": "redistribute" }
    ],
    "marks": [{
      "type": "barY",
      "channels": {
        "x": { "field": "activity" },
        "y": { "field": "hours", "edit": { "type": "move" } }
      }
    }]
  }
})`,
        focus: ['ask_with_visual', '"type": "barY"', '"edit"'],
        view: 'chat', data: 'day',
        build: (_ink, rows) => elicit.compile(dayJson(rows) as any) as any,
        demo: raiseBar(0, 50),
      },
      {
        id: 'app',
        body: <><b>A coding agent can also build the chart into your app.</b> The agent writes the component, then tests the spec with {c('check_spec')}. {c('check_spec')} lists what to fix, runs gestures on the chart and reports the rows that result.</>,
        more: { href: '/agents/mcp/build', label: 'Building with an agent' },
        file: 'DaySplit.tsx',
        code: `import { Elicit } from "elicitjs";
import { useEffect, useRef } from "react";
import { daySpec } from "./day-spec";

export function DaySplit({ onAnswer }) {
  const host = useRef(null);
  useEffect(() => {
    const chart = Elicit(daySpec);
    host.current.append(chart.dom());
    chart.on("change", () => onAnswer(chart.getData()));
    return () => chart.destroy();
  }, []);
  return <div ref={host} />;
}`,
        focus: ['Elicit(daySpec)', 'chart.on'],
        view: 'app', data: 'day',
        build: (_ink, rows) => ({ ...FRAME, schema: DAY_SCHEMA, data: toDay(rows), constraints: DAY_RULES(), marks: [bars(true)] }),
      },
    ],
  },
  {
    id: 'widgets', name: 'Widgets',
    steps: [
      {
        id: 'diagram',
        body: <><b>A widget builds a complete interface from one call.</b> {c('widgets.flowchart')} draws a flowchart from a list of steps and links. People can move, connect, add and remove steps. Elicit.js writes each change to the {c('steps')} and {c('links')} tables. <b>Drag a step, connect two steps, or add a step.</b></>,
        more: { href: '/widgets/diagrams', label: 'Diagram widgets' },
        file: 'order.js',
        code: `const chart = Elicit(${WIDGET_PICKS[0].code});`,
        focus: ['widgets.flowchart'],
        view: 'chart',
        widget: 0,
      },
      {
        id: 'gallery',
        body: <><b>Elicit.js offers a widget for each common diagram.</b> The causal map, sequence, architecture, state machine and phases widgets each build their diagram from one call, like the flowchart. Other widgets ask for ratings, rankings, budgets and boards. When no widget fits, build the interface from marks, edits and constraints. <b>Pick a widget</b> above the interface to see its spec.</>,
        more: { href: '/widgets', label: 'Every widget' },
        file: 'widget.js',
        code: '',
        view: 'widgets',
      },
    ],
  },
];

/** Every step in order, with its chapter's index. */
export const STEPS = CHAPTERS.flatMap((ch, ci) => ch.steps.map((step) => ({ ...step, chapter: ci })));
