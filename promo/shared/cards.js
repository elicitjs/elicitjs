/**
 * The interfaces the promo videos show. Each export takes the chart's size and
 * returns a card:
 *
 *   id, verb, hint     the card's name and the small text beside it
 *   keyword            the part of the API that makes it, which a video may print (`keywords`)
 *   spec()             the Elicit spec
 *   log(data)          optional: what the change stream prints (default: the rows)
 *   gesture(chart)     the pointer's steps, in client pixels:
 *                        { move: p }            glide to p
 *                        { drag: t => [x, y], dur }   press, follow the path, let go
 *                        { click: p, first }    glide (short unless first) and click
 */
import { plot, edit, constraints, elements, layout, widgets, ui } from 'elicitjs';
import vancouver from '../../apps/docs/data/vancouver.js';

export const fmt = (v, d = 0) => (typeof v === 'number' ? +v.toFixed(d) : v);

/** A piece of a mark, as `chart.scene` draws it, matched by its row. */
export const piece = (chart, mark, match = () => true) =>
  chart.scene().find((v) => (v.mark === mark || v.mark.startsWith(mark + '/')) && match(v.datum || {}));
const client = (chart, p) => chart.toClient(p);
const lerp = (a, b, t) => a + (b - a) * t;

/* ── Basic charts ───────────────────────────────────────────────────── */

export const budget = ({ w, h }) => ({
  id: 'budget',
  keyword: 'plot.barY',
  verb: 'Split a budget',
  hint: 'drag a bar',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 10, right: 10, bottom: 24, left: 32 },
    schema: {
      item: { type: 'categorical', domain: ['Homes', 'Buses', 'Parks', 'Schools'] },
      share: { type: 'quantitative', domain: [0, 60] },
    },
    data: [
      { item: 'Homes', share: 35 },
      { item: 'Buses', share: 25 },
      { item: 'Parks', share: 10 },
      { item: 'Schools', share: 30 },
    ],
    constraints: [
      constraints.clamp({ min: 0 }),
      constraints.maintainSum({ total: 100, strategy: 'redistribute' }),
    ],
    marks: [
      plot.barY({
        id: 'bars',
        channels: { x: 'item', y: { field: 'share', edit: edit.move() }, fill: { field: 'item' } },
      }),
    ],
  }),
  gesture: (c) => {
    const bar = piece(c, 'bars', (d) => d.item === 'Parks');
    const from = client(c, { x: bar.box.x + bar.box.width / 2, y: bar.box.y + 3 });
    const rise = c.metrics().innerHeight * c.metrics().scale * 0.55;
    return [{ move: from }, { drag: (t) => [from.x, from.y - rise * t] }];
  },
});

export const scatter = ({ w, h }) => ({
  id: 'scatter',
  keyword: 'plot.point',
  verb: 'Place people',
  hint: 'drag a point',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 10, right: 14, bottom: 36, left: 44 },
    schema: {
      age: { type: 'quantitative', domain: [18, 80] },
      trust: { type: 'quantitative', domain: [-1, 1], default: 0 },
    },
    axes: { x: { title: 'Age' }, y: { title: 'Trust' } },
    data: [
      { age: 25, trust: 0.6 },
      { age: 38, trust: 0.2 },
      { age: 47, trust: -0.1 },
      { age: 66, trust: -0.5 },
    ],
    marks: [
      plot.point({
        id: 'people',
        size: 9,
        channels: {
          x: { field: 'age' },
          y: { field: 'trust' },
          fill: { field: 'trust', scale: { scheme: 'dddiverging', reverse: true } },
        },
        edits: [edit.create({ gesture: 'dblclick' }), edit.move({ channels: ['x', 'y'] })],
      }),
    ],
  }),
  log: (rows) => rows.map((r) => ({ age: fmt(r.age), trust: fmt(r.trust, 1) })),
  gesture: (c) => {
    const x = c.scale('x').encode;
    const y = c.scale('y').encode;
    const from = client(c, { x: x(66), y: y(-0.5) });
    const to = client(c, { x: x(70), y: y(0.7) });
    return [
      { move: from },
      { drag: (t) => [lerp(from.x, to.x, t) + 30 * Math.sin(Math.PI * t), lerp(from.y, to.y, t)] },
    ];
  },
});

export const trend = ({ w, h }) => ({
  id: 'trend',
  keyword: 'plot.lineY',
  verb: 'Draw a trend',
  hint: 'sweep across',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 10, right: 12, bottom: 22, left: 32 },
    data: [],
    schema: {
      s: { type: 'categorical' },
      x: { type: 'quantitative', domain: [0, 10] },
      y: { type: 'quantitative', domain: [0, 100] },
    },
    marks: [
      plot.lineY({
        stroke: '#50AEB7',
        strokeWidth: 3.5,
        curve: 'catmullRom',
        channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y' } },
        edits: [edit.line.draw({ along: 'x', value: 'y', series: 's', samples: 10 })],
      }),
    ],
  }),
  log: (rows) => rows.filter((r) => r.y != null).sort((a, b) => a.x - b.x).map((r) => ({ x: fmt(r.x, 1), y: fmt(r.y) })),
  gesture: (c) => {
    const x = c.scale('x').encode;
    const y = c.scale('y').encode;
    const curve = (t) => 22 + 60 * t - 26 * Math.sin(t * Math.PI * 1.6) * (1 - t * 0.4);
    const at = (t) => client(c, { x: x(0.1 + 9.85 * t), y: y(curve(t)) });
    return [{ move: at(0) }, { drag: (t) => { const p = at(t); return [p.x, p.y]; }, dur: 820 }];
  },
});

/* ── Glyphs and gauges ──────────────────────────────────────────────── */

// The dial runs from lower left, over the top, to lower right (maths degrees).
const DIAL = [225, -45];

export const dial = ({ w, h }) => ({
  id: 'dial',
  keyword: 'plot.needle',
  verb: 'Turn a dial',
  hint: 'how likely?',
  spec: () => ({
    width: w,
    height: h,
    axes: false,
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
    data: [{ chance: 0.2 }],
    schema: { chance: { type: 'quantitative', domain: [0, 1] } },
    marks: [
      elements.axisRadial({
        outerRadius: 70 * (h / 200),
        ticks: 5,
        tickFormat: '.0%',
        channels: { theta: { field: 'chance', scale: { range: DIAL } } },
      }),
      plot.needle({
        length: 60 * (h / 200),
        fill: '#EE7B5E',
        channels: {
          theta: {
            field: 'chance',
            scale: { range: DIAL },
            edit: edit.rotate({ pivot: 'mark', fold: false, pick: 'direct' }),
          },
        },
      }),
      plot.text({
        fontSize: 20,
        format: '.0%',
        dy: 44 * (h / 200),
        channels: { text: { field: 'chance' }, textAnchor: { value: 'middle' }, lineAnchor: { value: 'middle' } },
      }),
    ],
  }),
  gesture: (c) => {
    const m = c.metrics();
    const pivot = { x: m.innerWidth / 2, y: m.innerHeight / 2 };
    const at = (n) => {
      const a = ((DIAL[0] + (DIAL[1] - DIAL[0]) * n) * Math.PI) / 180;
      const r = 46 * (h / 200);
      return client(c, { x: pivot.x + r * Math.cos(a), y: pivot.y - r * Math.sin(a) });
    };
    return [{ move: at(0.2) }, { drag: (t) => { const p = at(0.2 + 0.6 * t); return [p.x, p.y]; } }];
  },
});

export const face = ({ w, h }) => ({
  id: 'face',
  keyword: 'plot.face',
  verb: 'Show a mood',
  hint: 'drag the mouth',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
    data: [{ valence: -0.6, arousal: 0.1 }],
    schema: {
      valence: { type: 'quantitative', domain: [-1, 1] },
      arousal: { type: 'quantitative', domain: [-1, 1] },
    },
    marks: [
      plot.face({
        id: 'face',
        channels: {
          mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
          eyeScale: { field: 'arousal', edit: edit.slide({ axis: 'x', increase: 'right' }) },
        },
      }),
    ],
  }),
  gesture: (c) => {
    const from = client(c, piece(c, 'face/mouth').center);
    const k = c.metrics().scale * (h / 200);
    return [{ move: from }, { drag: (t) => [from.x, from.y - 58 * k * t] }];
  },
});

export const tokens = ({ w, h }) => ({
  id: 'tokens',
  keyword: 'plot.dotStack',
  verb: 'Spread your chances',
  hint: 'tap to drop',
  spec: () => ({
    width: w,
    height: h,
    axes: { x: { tickFormat: '.0%', tickValues: [0, 0.2, 0.4, 0.6, 0.8, 1] }, y: false },
    margins: { top: 8, right: 16, bottom: 24, left: 16 },
    data: [0.2, 0.3, 0.3, 0.4, 0.4, 0.4, 0.5].map((bin) => ({ bin })),
    schema: { bin: { type: 'categorical', domain: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] } },
    scales: { x: { type: 'point' } },
    constraints: [constraints.count({ max: 20 })],
    marks: [
      plot.dotStack({
        size: 11,
        channels: { x: { field: 'bin' } },
        edits: [edit.create({ gesture: 'click', channels: ['x'] }), edit.remove()],
      }),
    ],
  }),
  gesture: (c) => {
    const x = c.scale('x').encode;
    return [0.5, 0.6, 0.6, 0.7, 0.5].map((bin, i) => ({ click: client(c, { x: x(bin), y: 12 }), first: i === 0 }));
  },
});

export const guess = ({ w, h }) => ({
  id: 'guess',
  keyword: 'plot.ellipse',
  verb: 'Guess, with doubt',
  hint: 'drag the dot',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 8, right: 14, bottom: 24, left: 32 },
    data: [{ cost: 30, benefit: 40, sd: 12 }],
    schema: {
      cost: { type: 'quantitative', domain: [0, 100] },
      benefit: { type: 'quantitative', domain: [0, 100] },
      sd: { type: 'quantitative', domain: [2, 30] },
    },
    marks: [
      plot.composite({
        parts: [
          plot.ellipse({
            channels: {
              x: { field: 'cost' },
              y: { field: 'benefit' },
              rx: { field: 'sd', scale: { range: [6, 70] }, edit: edit.slide({ axis: 'x', increase: 'right' }) },
              ry: { field: 'sd', scale: { range: [6, 40] } },
              fill: { value: '#50AEB7' },
              fillOpacity: { value: 0.25 },
              stroke: { value: '#37919B' },
            },
          }),
          plot.point({
            channels: {
              x: { field: 'cost', edit: edit.move({ channels: ['x', 'y'] }) },
              y: { field: 'benefit' },
              size: { value: 6 },
              fill: { value: '#2B5D87' },
            },
          }),
        ],
      }),
    ],
  }),
  log: (rows) => rows.map((r) => ({ cost: fmt(r.cost), benefit: fmt(r.benefit), sd: fmt(r.sd, 1) })),
  gesture: (c) => {
    const x = c.scale('x').encode;
    const y = c.scale('y').encode;
    const from = client(c, { x: x(30), y: y(40) });
    const to = client(c, { x: x(70), y: y(72) });
    return [
      { move: from },
      { drag: (t) => [lerp(from.x, to.x, t), lerp(from.y, to.y, t) - 26 * Math.sin(Math.PI * t)] },
    ];
  },
});

/** A flower glyph: its height, bloom and leaves each hold a value. */
export const flower = ({ w, h }) => ({
  id: 'flower',
  keyword: 'plot.composite',
  verb: 'Grow a flower',
  hint: 'drag the bloom, a leaf',
  spec: () => ({
    width: w,
    height: h,
    axes: false,
    margins: { top: 4, right: 4, bottom: 4, left: 4 },
    data: [{ energy: 0.25, joy: 0.35, support: 0.3 }],
    schema: {
      energy: { type: 'quantitative', domain: [0, 1] },
      joy: { type: 'quantitative', domain: [0, 1] },
      support: { type: 'quantitative', domain: [0, 1] },
    },
    marks: [
      plot.composite({
        id: 'flower',
        channels: { size: { value: Math.min(w, h) / 2 - 6 } },
        parts: [
          plot.ruleX({
            channels: {
              x: { frame: 0 },
              y1: { frame: -0.55 },
              y2: { field: 'energy', frame: [-0.15, 0.65] },
              stroke: { value: '#4d7c0f' },
              strokeWidth: { value: 5 },
            },
          }),
          plot.ellipse({
            channels: {
              x: { field: 'support', frame: [-0.08, -0.3] },
              y: { frame: -0.3 },
              rx: { field: 'support', frame: [0.06, 0.28], edit: edit.slide({ axis: 'x', increase: 'left' }) },
              ry: { frame: 0.07 },
              angle: { value: -25 },
              fill: { value: '#65a30d' },
            },
          }),
          plot.ellipse({
            channels: {
              x: { field: 'support', frame: [0.08, 0.3] },
              y: { frame: -0.3 },
              rx: { field: 'support', frame: [0.06, 0.28], edit: edit.slide({ axis: 'x', increase: 'right' }) },
              ry: { frame: 0.07 },
              angle: { value: 25 },
              fill: { value: '#65a30d' },
            },
          }),
          plot.rect({
            channels: {
              x1: { frame: -0.3 },
              x2: { frame: 0.3 },
              y1: { frame: -0.95 },
              y2: { frame: -0.55 },
              fill: { value: '#b45309' },
            },
          }),
          plot.point({
            channels: {
              y: { field: 'energy', frame: [-0.15, 0.65], edit: edit.move({ channels: ['y'] }) },
              size: { field: 'joy', frame: [0.08, 0.3], edit: edit.slide({ axis: 'x', increase: 'right' }) },
              fill: { value: '#db2777' },
            },
          }),
          plot.point({
            channels: {
              y: { field: 'energy', frame: [-0.15, 0.65] },
              size: { field: 'joy', frame: [0.03, 0.11] },
              fill: { value: '#fde047' },
            },
          }),
        ],
      }),
    ],
  }),
  gesture: (c) => {
    const R = (Math.min(w, h) / 2 - 6) * c.metrics().scale;
    const bloom = client(c, piece(c, 'flower/4').center);
    const leaf = piece(c, 'flower/2');
    // Press on the leaf's outer half, so the drag pulls it outward.
    const grip = client(c, { x: leaf.center.x + (leaf.box?.width ?? 20) * 0.25, y: leaf.center.y });
    // The leaf's anchor point after the flower has grown is unchanged: leaves sit at a fixed height.
    return [
      { move: bloom },
      // Up grows the stem (energy); rightward the bloom slides bigger (joy).
      { drag: (t) => [bloom.x + R * 0.45 * t, bloom.y - R * 0.5 * t], dur: 900 },
      { move: grip },
      { drag: (t) => [grip.x + R * 0.35 * t, grip.y - 6 * Math.sin(Math.PI * t)], dur: 600 },
    ];
  },
});

/** A Du Bois spiral: a value drawn as a length along a winding route. */
export const spiral = ({ w, h }) => {
  const cx = w / 2, cy = h / 2;
  const R0 = Math.min(w, h) / 2 - 12, R1 = R0 * 0.3, TURNS = 2.5;
  const pts = [];
  for (let deg = 0; deg <= TURNS * 360; deg += 4) {
    const a = (deg * Math.PI) / 180, r = R0 - ((R0 - R1) * deg) / (TURNS * 360);
    pts.push([cx + r * Math.sin(a), cy - r * Math.cos(a)]);
  }
  const legs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = legs.reduce((a, b) => a + b, 0);
  /** The point `f` (0 to 1) of the way along the spiral, by length. */
  const along = (f) => {
    let d = Math.min(1, Math.max(0, f)) * total;
    for (let i = 0; i < legs.length; i++) {
      if (d <= legs[i]) return { x: lerp(pts[i][0], pts[i + 1][0], d / legs[i]), y: lerp(pts[i][1], pts[i + 1][1], d / legs[i]) };
      d -= legs[i];
    }
    return { x: pts.at(-1)[0], y: pts.at(-1)[1] };
  };
  return {
    id: 'spiral',
    keyword: 'plot.track',
    verb: 'Wind a spiral',
    hint: 'drag the end',
    spec: () => ({
      width: w,
      height: h,
      axes: false,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      schema: { value: { type: 'quantitative', domain: [0, 100] } },
      data: [{ value: 20 }],
      constraints: [constraints.snap({ field: 'value', step: 1 })],
      marks: [
        plot.track({
          path: 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L'),
          channels: {
            length: { field: 'value', edit: edit.move({ guide: { track: true } }) },
            stroke: { value: '#DC1F45' },
            strokeWidth: { value: 13 },
          },
        }),
        plot.text({
          channels: {
            x: { value: cx },
            y: { value: cy },
            fontSize: { value: 18 },
            text: { fn: (d) => `${d.value}%` },
          },
        }),
      ],
    }),
    gesture: (c) => {
      // Steps a little short of each point, so the press lands on the bar's end.
      const at = (v) => client(c, along(v / 100));
      const from = at(19);
      return [{ move: from }, { drag: (t) => { const p = at(19 + 64 * t); return [p.x, p.y]; }, dur: 1000 }];
    },
  };
};

/* ── Maps ───────────────────────────────────────────────────────────── */

export const map = ({ w, h }) => ({
  id: 'map',
  keyword: 'plot.geoPoint',
  verb: 'Drop pins on a map',
  hint: 'tap, then drag',
  spec: () => ({
    width: w,
    height: h,
    margins: { top: 6, right: 6, bottom: 6, left: 6 },
    projection: { type: 'mercator', domain: vancouver, inset: 4 },
    data: [{ lon: -123.155, lat: 49.268 }],
    schema: {
      lon: { type: 'quantitative', domain: [-123.27, -123.02] },
      lat: { type: 'quantitative', domain: [49.2, 49.32] },
    },
    marks: [
      plot.geoBasemap({ geojson: vancouver, fill: '#EDF7F8', stroke: '#94A5B3', strokeWidth: 0.8 }),
      plot.geoPoint({
        id: 'pins',
        size: 9,
        fill: '#EE7B5E',
        stroke: '#fff',
        strokeWidth: 2,
        channels: { lon: { field: 'lon' }, lat: { field: 'lat' } },
        edits: [edit.geo.move(), edit.geo.create()],
      }),
    ],
  }),
  log: (rows) => rows.map((r) => ({ lon: fmt(r.lon, 3), lat: fmt(r.lat, 3) })),
  gesture: (c) => {
    const m = c.metrics();
    const at = (fx, fy) => client(c, { x: fx * m.innerWidth, y: fy * m.innerHeight });
    const pin = piece(c, 'pins');
    const from = client(c, pin.center);
    const to = at(0.3, 0.72);
    return [
      { click: at(0.62, 0.35), first: true },
      { click: at(0.8, 0.62) },
      { move: from },
      { drag: (t) => [lerp(from.x, to.x, t), lerp(from.y, to.y, t)], dur: 600 },
    ];
  },
});

/* ── Diagrams and hierarchies ───────────────────────────────────────── */

const STEPS = [
  { id: 'start', label: 'Order placed', kind: 'terminal' },
  { id: 'stock', label: 'In stock?', kind: 'decision' },
  { id: 'supplier', label: 'Order from supplier' },
  { id: 'pack', label: 'Pack the order' },
  { id: 'ship', label: 'Ship it' },
  { id: 'end', label: 'Delivered', kind: 'terminal' },
];

/** A flowchart widget, laid out left to right to fit a wide card. */
export const flowchart = ({ w, h }) => ({
  id: 'flow',
  keyword: 'widgets.flowchart',
  verb: 'Map a process',
  hint: 'add, name, link',
  spec: ({ theme } = {}) => ({
    ...widgets.flowchart({
      theme: theme ?? 'dd',
      steps: STEPS,
      links: [
        { source: 'start', target: 'stock' },
        { source: 'stock', target: 'pack', label: 'yes' },
        { source: 'stock', target: 'supplier', label: 'no' },
        { source: 'pack', target: 'ship' },
        { source: 'ship', target: 'end' },
      ],
    }),
    width: w,
    height: h,
    margins: { top: 10, right: 6, bottom: 10, left: 6 },
    layout: [layout.network.layered({ table: 'links', direction: 'right', gap: 40, rankGap: 36 })],
  }),
  // Steps by name, links by step names.
  log: (data) => {
    const name = new Map(data.steps.map((d) => [d.id, d.label]));
    return {
      steps: data.steps.map((d) => d.label),
      links: data.links.map((l) => `${name.get(l.source)} → ${name.get(l.target)}`),
    };
  },
  ui: (chart) => ui.attach(chart, widgets.flowchart.ui(chart)),
  gesture: function* (c) {
    const node = (match) => c.scene().find((v) => v.datum && match(v.datum) && v.box && !v.channel);
    const port = (from, to) =>
      c.scene()
        .filter((v) => v.channel === 'port' && v.datum?.id === from.datum.id && v.center)
        .sort((a, b) => Math.hypot(a.center.x - to.center.x, a.center.y - to.center.y) - Math.hypot(b.center.x - to.center.x, b.center.y - to.center.y))[0] ?? from;
    const link = (fromNode, toNode, dur = 800) => {
      const from = client(c, port(fromNode, toNode).center);
      const to = client(c, toNode.center);
      return [
        { move: from },
        { drag: (t) => [lerp(from.x, to.x, t), lerp(from.y, to.y, t) - 20 * Math.sin(Math.PI * t)], dur },
      ];
    };
    // Link the supplier step to "Pack the order".
    yield* link(node((d) => d.id === 'supplier'), node((d) => d.id === 'pack'));
    // Add a step with the button under the chart, and name it.
    const button = c.dom().closest('.card').querySelector('button[aria-label="Add a step"]').getBoundingClientRect();
    yield { click: { x: button.x + button.width / 2, y: button.y + button.height / 2 }, first: true, wait: 300 };
    // A step's text is multi-line: select what is there, type, and commit with Cmd/Ctrl+Enter.
    yield { keys: ['ControlOrMeta+a', ...'Gift wrap', 'ControlOrMeta+Enter'] };
    // Then link it into the diagram: "Pack the order" leads to it.
    yield* link(node((d) => d.id === 'pack'), node((d) => d.label === 'Gift wrap'));
  },
});

const SETS = [['Likely', 'likely'], ['Unlikely', 'unlikely']];
const ITEMS = [['Rain', 22, 'likely'], ['Wind', 16, 'likely'], ['Heat', 18, 'likely'], ['Fog', 14, 'likely'], ['Snow', 20, 'unlikely'], ['Hail', 15, 'unlikely']];

/** Items nested in sets: a hierarchy you edit by dragging an item across. */
export const sets = ({ w, h }) => ({
  id: 'sets',
  keyword: 'edit.hierarchy.nest',
  verb: 'Sort into groups',
  hint: 'drag one across',
  spec: () => ({
    width: w,
    height: h,
    axes: false,
    margins: { top: 26, right: 12, bottom: 10, left: 12 },
    schema: {
      structure: 'network',
      tables: {
        nodes: {
          id: { type: 'categorical', key: true, open: true },
          label: { type: 'categorical', open: true },
          kind: { type: 'categorical', domain: ['set', 'item'] },
          x: { type: 'quantitative', domain: [0, 100] },
          y: { type: 'quantitative', domain: [0, 100] },
          r: { type: 'quantitative', domain: [0, 300], default: 30 },
        },
        nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
      },
    },
    data: {
      nodes: [
        ...SETS.map(([label, id], i) => ({ id, label, kind: 'set', x: i ? 74 : 26, y: 50, r: 30 })),
        ...ITEMS.map(([label, r, set]) => ({ id: label.toLowerCase(), label, kind: 'item', x: set === 'likely' ? 26 : 74, y: 50, r })),
      ],
      nesting: ITEMS.map(([label, , parent]) => ({ child: label.toLowerCase(), parent })),
    },
    constraints: [constraints.contain({ parent: (d) => d.kind === 'set', child: (d) => d.kind === 'item' })],
    layout: [layout.hierarchy.contain({ padding: 6, fit: true }), layout.pack({ gap: 3 })],
    marks: [
      plot.point({
        id: 'sets',
        stroke: '#46596B',
        edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()],
        channels: {
          x: { field: 'x' },
          y: { field: 'y' },
          size: { field: 'r', scale: null },
          fill: { fn: (d) => (d.kind === 'set' ? '#EDF7F8' : '#C3B9DF') },
        },
      }),
      plot.text({
        fontSize: 12,
        channels: {
          fill: { fn: (d) => (d.kind === 'set' ? null : '#14283A') },
          x: { field: 'x' },
          y: { field: 'y' },
          text: { field: 'label' },
          dy: { fn: (d) => (d.kind === 'set' ? -d.r - 9 : 0) },
        },
      }),
    ],
  }),
  log: (data) => data.nesting,
  gesture: (c) => {
    const item = piece(c, 'sets', (d) => d.label === 'Fog');
    const into = piece(c, 'sets', (d) => d.id === 'unlikely');
    const from = client(c, item.center);
    const to = client(c, { x: into.center.x, y: into.center.y + (into.box?.height ?? 60) * 0.28 });
    return [
      { move: from },
      { drag: (t) => [lerp(from.x, to.x, t), lerp(from.y, to.y, t) - 40 * Math.sin(Math.PI * t)], dur: 850 },
    ];
  },
});
