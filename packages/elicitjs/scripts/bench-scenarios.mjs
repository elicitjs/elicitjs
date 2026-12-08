// bench-scenarios.mjs — the charts the benchmark times, and the loop that times them.
// It runs unchanged in node (jsdom) and in a browser page; see bench.mjs.

/** A repeatable random number in [0, 1). */
function seeded(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const SIZE = { width: 640, height: 400, margins: { top: 20, right: 20, bottom: 30, left: 40 } };
// The plot is 580 x 350; a stroke runs between two points inside it.
const STROKE = { from: [290, 175], to: [330, 95] };

/**
 * Each scenario makes its charts and says where to drag: a `stroke`, or `grab()`
 * for a mark that is grabbed directly, which also names its node. `watch` reads the value the drag must change, so
 * a stroke that did nothing is reported, not timed as fast.
 * @param {any} E the library's exports
 * @param {any} d3
 */
export function scenarios(E, d3) {
    const { Elicit, plot, edit, layout } = E;
    return [
        {
            name: 'line, 200 points',
            make() {
                const data = Array.from({ length: 200 }, (_, i) => ({ t: i, v: 50 + 30 * Math.sin(i / 15) }));
                const chart = Elicit({
                    ...SIZE, motion: false, data,
                    schema: { t: { type: 'quantitative', domain: [0, 199] }, v: { type: 'quantitative', domain: [0, 100] } },
                    marks: [plot.line({
                        channels: { x: { field: 't' }, y: { field: 'v' } },
                        edits: [edit.move({ channels: ['y'], pick: 'nearest' })],
                    })],
                });
                return { charts: [chart], watch: () => JSON.stringify(chart.getData().map((d) => d.v)) };
            },
        },
        {
            name: 'scatter, 500 points',
            make() {
                const rnd = seeded(1);
                const data = Array.from({ length: 500 }, () => ({ x: rnd() * 100, y: rnd() * 100 }));
                const chart = Elicit({
                    ...SIZE, motion: false, data,
                    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
                    marks: [plot.point({
                        channels: { x: { field: 'x' }, y: { field: 'y' } },
                        edits: [edit.move({ channels: ['x', 'y'], pick: 'nearest' })],
                    })],
                });
                return { charts: [chart], watch: () => JSON.stringify(chart.getData()) };
            },
        },
        {
            name: 'network, 100 nodes (force)',
            make() {
                const rnd = seeded(2);
                const nodes = Array.from({ length: 100 }, (_, i) => ({ id: `n${i}`, label: `n${i}` }));
                // A spanning chain keeps it connected; the rest are random.
                const links = nodes.slice(1).map((n, i) => ({ source: `n${Math.floor(rnd() * (i + 1))}`, target: n.id }));
                for (let i = 0; i < 50; i++) links.push({ source: `n${Math.floor(rnd() * 100)}`, target: `n${Math.floor(rnd() * 100)}` });
                const chart = Elicit({
                    width: 900, height: 700, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false, motion: false,
                    schema: {
                        structure: 'network',
                        tables: {
                            nodes: { role: 'nodes', fields: {
                                id: { type: 'categorical', key: true, open: true },
                                label: { type: 'categorical', open: true },
                                x: { type: 'quantitative', domain: [0, 100] },
                                y: { type: 'quantitative', domain: [0, 100] },
                            } },
                            links: { role: 'links', selfLoops: true, multi: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
                        },
                    },
                    data: { nodes, links },
                    layout: [layout.network.force({ length: 60 })],
                    marks: [
                        plot.link({ stroke: '#7D8B99' }),
                        plot.node({
                            channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' } },
                            edits: [edit.move({ channels: ['x', 'y'], pick: 'nearest' })],
                        }),
                    ],
                });
                return { charts: [chart], stroke: { from: [440, 340], to: [500, 300] }, watch: () => JSON.stringify(chart.getData().nodes.map((d) => [d.x, d.y])) };
            },
        },
        {
            name: 'map, 10k-vertex basemap, 20 pins',
            make() {
                const rnd = seeded(3);
                // 40 wobbly rings of 250 vertices on a 8 x 5 grid over a small region.
                const features = [];
                for (let k = 0; k < 40; k++) {
                    const cx = -123.3 + (k % 8) * 0.05, cy = 49.1 + Math.floor(k / 8) * 0.05;
                    const ring = [];
                    for (let i = 0; i < 250; i++) {
                        const a = -(i / 250) * 2 * Math.PI;
                        const r = 0.018 + 0.004 * Math.sin(i / 7) + 0.002 * rnd();
                        ring.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
                    }
                    ring.push(ring[0]);
                    features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } });
                }
                const geojson = { type: 'FeatureCollection', features };
                const W = 640, H = 400;
                const projection = { type: 'mercator', domain: geojson, inset: 10 };
                const data = Array.from({ length: 20 }, () => ({ lon: -123.3 + rnd() * 0.35, lat: 49.1 + rnd() * 0.2 }));
                const chart = Elicit({
                    width: W, height: H, margins: { top: 0, right: 0, bottom: 0, left: 0 }, motion: false, projection, data,
                    schema: { lon: { type: 'quantitative' }, lat: { type: 'quantitative' } },
                    marks: [
                        plot.geoBasemap({ geojson }),
                        plot.geoPoint({
                            size: 6,
                            channels: { lon: { field: 'lon' }, lat: { field: 'lat' } },
                            edits: [edit.geo.move()],
                        }),
                    ],
                });
                // A pin is grabbed directly, so the stroke names its node, read once drawn.
                return {
                    charts: [chart],
                    grab: () => {
                        const pin = { ...chart.dom().querySelector('circle.mark').__data__ };
                        return { node: pin, from: [pin.cx, pin.cy], to: [pin.cx + 40, pin.cy - 40] };
                    },
                    watch: () => JSON.stringify(chart.getData()),
                };
            },
        },
        {
            name: 'shared dataset, 3 charts x 100 rows',
            make() {
                const rnd = seeded(4);
                const ds = Elicit.dataset({
                    schema: {
                        i: { type: 'quantitative', domain: [0, 99] },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                    data: Array.from({ length: 100 }, (_, i) => ({ i, x: rnd() * 100, y: rnd() * 100 })),
                });
                const size = { width: 420, height: 300, margins: SIZE.margins, motion: false };
                const charts = [
                    ds.chart({ ...size, marks: [plot.point({
                        channels: { x: { field: 'x' }, y: { field: 'y' } },
                        edits: [edit.move({ channels: ['x', 'y'], pick: 'nearest' })],
                    })] }),
                    ds.chart({ ...size, marks: [plot.line({ channels: { x: { field: 'i' }, y: { field: 'y' } } })] }),
                    ds.chart({ ...size, marks: [plot.point({ channels: { x: { field: 'i' }, y: { field: 'x' } } })] }),
                ];
                return { charts, stroke: { from: [180, 125], to: [220, 85] }, watch: () => JSON.stringify(ds.getData()) };
            },
        },
    ];
}

const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };

/**
 * Mount each scenario, drag across it, and time every drag event.
 * @param {any} E @param {any} d3
 * @param {{ events?: number, rounds?: number, only?: string, layout?: boolean }} [opts]
 *   `layout` reads the page's size after each event, so the browser's style and layout are timed too
 * @returns {Promise<{ name: string, mountMs: number, eventMs: number, p95Ms: number, rendersPerEvent: number, changed: boolean }[]>}
 */
export async function run(E, d3, opts = {}) {
    const { events = 100, rounds = 5, only, layout = false } = opts;
    const out = [];
    for (const scenario of scenarios(E, d3)) {
        if (only && !scenario.name.includes(only)) continue;
        const t0 = performance.now();
        const made = scenario.make();
        const host = document.createElement('div');
        document.body.appendChild(host);
        for (const c of made.charts) host.appendChild(c.dom());
        // Let anything deferred to the next task settle before timing.
        await new Promise((r) => setTimeout(r, 0));
        const mountMs = performance.now() - t0;

        const [driven] = made.charts;
        let renders = 0;
        const offs = made.charts.map((c) => c.on('render', () => { renders++; }));
        const grabbed = made.grab ? made.grab() : null;
        const { from, to } = grabbed || made.stroke || STROKE;
        const node = grabbed ? { node: grabbed.node } : {};
        const before = made.watch();
        /** @type {number[]} */
        const times = [];
        // A browser's clock is coarse (0.1 ms), so the mean comes from whole strokes.
        let strokeMs = 0;
        // One stroke more than is kept: the first warms the code up.
        let drawn = 0;
        for (let round = 0; round <= rounds; round++) {
            driven.emit({ type: 'hover', x: from[0], y: from[1], ...node });
            driven.emit({ type: 'dragstart', x: from[0], y: from[1], ...node });
            renders = 0;
            const s0 = performance.now();
            for (let i = 1; i <= events; i++) {
                // Out and back, so every round starts from the same rows.
                const k = (i <= events / 2 ? i : events - i) / (events / 2);
                const x = from[0] + (to[0] - from[0]) * k, y = from[1] + (to[1] - from[1]) * k;
                const t = performance.now();
                driven.emit({ type: 'drag', x, y, ...node });
                if (layout) void host.offsetHeight;
                if (round > 0) times.push(performance.now() - t);
            }
            if (round > 0) strokeMs += performance.now() - s0;
            drawn = renders;
            driven.emit({ type: 'dragend', x: from[0], y: from[1], ...node });
        }
        // Did the stroke write? Read it mid-way, since it ends where it began.
        driven.emit({ type: 'hover', x: from[0], y: from[1], ...node });
        driven.emit({ type: 'dragstart', x: from[0], y: from[1], ...node });
        driven.emit({ type: 'drag', x: to[0], y: to[1], ...node });
        driven.emit({ type: 'dragend', x: to[0], y: to[1], ...node });
        const changed = made.watch() !== before;

        out.push({
            name: scenario.name,
            mountMs,
            eventMs: strokeMs / (rounds * events),
            p95Ms: quantile(times, 0.95),
            rendersPerEvent: drawn / events,
            changed,
        });
        offs.forEach((off) => off());
        made.charts.forEach((c) => c.destroy());
        host.remove();
    }
    return out;
}
