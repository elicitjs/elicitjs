// bench-diagrams.mjs — large diagrams and hierarchies for the benchmark, and the
// loop that times each phase of using one: mounting, hovering across it, dragging,
// the release (its commit and layout), the frames that ease after it, and folding.
// It runs in a browser page or jsdom, on either renderer; see bench.mjs `--diagrams`.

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

const MARGINS = { top: 12, right: 12, bottom: 12, left: 12 };

/** The nodes, nesting and links tables a nested diagram uses. */
const nestedSchema = (/** @type {any} */ links = {}) => ({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            kind: { type: 'categorical', domain: ['group', 'item'] },
            label: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            w: { type: 'quantitative', domain: [0, 2000], default: 90 },
            h: { type: 'quantitative', domain: [0, 2000], default: 28 },
            folded: { type: 'boolean' },
        },
        nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        links: { directed: true, multi: true, fields: { source: { type: 'source' }, target: { type: 'target' }, label: { type: 'categorical', open: true } }, ...links },
    },
});

/** `groups` boxes on a grid, each holding `per` items, and `links` links between items. */
function nestedData({ groups, per, links, seed, across }) {
    const rnd = seeded(seed);
    const nodes = [], nesting = [], out = [];
    const down = Math.ceil(groups / across);
    for (let g = 0; g < groups; g++) {
        const x = ((g % across) + 0.5) / across * 100, y = 100 - (Math.floor(g / across) + 0.5) / down * 100;
        nodes.push({ id: `g${g}`, kind: 'group', label: `Group ${g}`, x, y, w: 110, h: 60, folded: false });
        for (let k = 0; k < per; k++) {
            nodes.push({ id: `i${g}-${k}`, kind: 'item', label: `Item ${g}.${k}`, x, y: y + (per / 2 - k) * 0.6, w: 90, h: 24, folded: false });
            nesting.push({ child: `i${g}-${k}`, parent: `g${g}` });
        }
    }
    const pick = () => `i${Math.floor(rnd() * groups)}-${Math.floor(rnd() * per)}`;
    while (out.length < links) {
        const source = pick(), target = pick();
        if (source !== target) out.push({ source, target, label: `call ${out.length}` });
    }
    return { nodes, nesting, links: out };
}

/**
 * @param {any} E the library's exports
 * @param {number} [size] how many times the elements: groups, cards, nodes and links
 */
export function diagrams(E, size = 1) {
    const times = (/** @type {number} */ n) => Math.round(n * size);
    const { Elicit, plot, edit, layout, constraints } = E;
    const isGroup = (/** @type {any} */ d) => d.kind === 'group';
    const isItem = (/** @type {any} */ d) => d.kind !== 'group';
    const drag = edit.move({ channels: ['x', 'y'], mode: 'relative' });
    const box = { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } };
    const card = (/** @type {string} */ id, /** @type {any} */ where, /** @type {any} */ edits, /** @type {any} */ more = {}) => plot.composite({
        id, where, channels: { x: { field: 'x' }, y: { field: 'y' } },
        parts: [
            plot.rect({ id: `${id}/box`, cornerRadius: 6, fill: '#fff', stroke: '#94A3B8', edits, channels: { width: box.width, height: box.height, ...more } }),
            plot.text({ fontSize: 11, channels: { text: { field: 'label' }, dy: { fn: (/** @type {any} */ d) => (isGroup(d) && !d.folded ? -d.h / 2 + 14 : 0) } } }),
        ],
    });
    const contain = layout.hierarchy.contain({ where: isGroup, padding: { top: 28, right: 10, bottom: 10, left: 10 }, fit: true });

    return [
        {
            name: 'architecture, 20 groups x 8, 150 orthogonal links',
            grab: 'item', dragBy: [160, 120],
            make: (/** @type {any} */ base) => Elicit({
                ...base, width: 1600, height: times(1500), margins: MARGINS, axes: false,
                schema: nestedSchema(), data: nestedData({ groups: times(20), per: 8, links: times(150), seed: 1, across: 5 }),
                constraints: [constraints.contain({ parent: isGroup })],
                layout: [contain, layout.column({ gap: 8, stretch: true })],
                marks: [
                    card('group', isGroup, [drag]),
                    card('item', isItem, [drag, edit.hierarchy.nest(), edit.editText()], { ports: { value: true, edit: edit.network.connect({ table: 'links' }) } }),
                    plot.link({ table: 'links', curve: 'orthogonal', cornerRadius: 6, labelBackground: '#DBEAFE', channels: { text: { field: 'label' } }, edits: [edit.network.rewire()] }),
                ],
            }),
        },
        {
            name: 'folding tree, 30 groups x 10, dodge, 200 links',
            grab: 'group', dragBy: [120, 90], fold: true,
            make: (/** @type {any} */ base) => Elicit({
                ...base, width: 1800, height: times(2400), margins: MARGINS, axes: false,
                schema: nestedSchema(), data: nestedData({ groups: times(30), per: 10, links: times(200), seed: 2, across: 6 }),
                constraints: [constraints.contain({ parent: isGroup })],
                layout: [contain, layout.column({ gap: 6 }), layout.dodge({ where: isGroup, in: 'roots' })],
                marks: [
                    plot.rect({
                        cornerRadius: 6, stroke: '#46596B', edits: [drag, edit.hierarchy.nest()],
                        channels: { ...box, fill: { fn: (/** @type {any} */ d) => (isGroup(d) ? '#EDF7F8' : '#B2CEE6') }, fold: { field: 'folded', edit: edit.hierarchy.fold() } },
                    }),
                    plot.link({ table: 'links' }),
                    plot.text({ fontSize: 11, channels: { x: box.x, y: box.y, text: { field: 'label' }, dy: { fn: (/** @type {any} */ d) => (isGroup(d) && !d.folded ? -d.h / 2 + 14 : 0) } } }),
                ],
            }),
        },
        {
            name: 'board, 8 columns x 40 cards',
            grab: 'item', dragBy: [260, 200],
            make: (/** @type {any} */ base) => Elicit({
                ...base, width: 1400, height: times(1700), margins: MARGINS, axes: false,
                schema: nestedSchema(), data: nestedData({ groups: 8, per: times(40), links: 0, seed: 3, across: 8 }),
                constraints: [constraints.contain({ parent: isGroup })],
                layout: [contain, layout.column({ gap: 8, stretch: true }), layout.dodge({ gap: 8, where: isGroup, in: 'roots' })],
                marks: [card('group', isGroup, [drag]), card('item', isItem, [drag, edit.hierarchy.nest(), edit.editText()])],
            }),
        },
        {
            name: 'neighbour highlight, 400 nodes, 600 links',
            grab: 'node', dragBy: [140, 100],
            make: (/** @type {any} */ base) => {
                const rnd = seeded(4);
                const nodes = Array.from({ length: times(400) }, (_, i) => ({ id: `n${i}`, label: `n${i}`, x: rnd() * 100, y: rnd() * 100 }));
                const links = Array.from({ length: times(600) }, () => ({ source: `n${Math.floor(rnd() * times(400))}`, target: `n${Math.floor(rnd() * times(400))}` })).filter((l) => l.source !== l.target);
                return Elicit({
                    ...base, width: 1200, height: 900, margins: MARGINS, axes: false,
                    schema: {
                        structure: 'network',
                        tables: {
                            nodes: {
                                id: { type: 'categorical', key: true, open: true }, label: { type: 'categorical', open: true },
                                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] },
                            },
                            links: { multi: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
                        },
                    },
                    data: { nodes, links },
                    effects: { hovered: { neighbours: true, others: { opacity: 0.2 } } },
                    marks: [
                        plot.link({ curve: 'bezier', stroke: '#7D8B99' }),
                        plot.node({ channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' } }, edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })] }),
                    ],
                });
            },
        },
        {
            name: 'statechart, 150 stickers with ports, 220 bezier links',
            grab: 'state', dragBy: [140, 100],
            make: (/** @type {any} */ base) => {
                const rnd = seeded(5);
                const nodes = Array.from({ length: times(150) }, (_, i) => ({ id: `s${i}`, kind: 'item', label: `State ${i}`, x: ((i % 15) + 0.5) / 15 * 100, y: (Math.floor(i / 15) + 0.5) * 10 / size }));
                const links = Array.from({ length: times(220) }, (_, i) => ({ source: `s${Math.floor(rnd() * times(150))}`, target: `s${Math.floor(rnd() * times(150))}`, label: `e${i}` })).filter((l) => l.source !== l.target);
                return Elicit({
                    ...base, width: 1900, height: times(1200), margins: MARGINS, axes: false,
                    schema: nestedSchema(), data: { nodes, nesting: [], links },
                    marks: [
                        plot.sticker({
                            id: 'state', fontSize: 12, padding: 9, cornerRadius: 12, minWidth: 70, edits: [drag, edit.editText()],
                            channels: { x: box.x, y: box.y, text: { field: 'label' }, ports: { value: true, edit: edit.network.connect({ table: 'links' }) } },
                        }),
                        plot.link({ table: 'links', curve: 'bezier', dock: 'side', motion: true, labelBackground: '#fff', channels: { text: { field: 'label' } }, edits: [edit.network.rewire()] }),
                    ],
                });
            },
        },
    ];
}

const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const top = (/** @type {number[]} */ xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] : 0);

/**
 * Mount each diagram and time what a person does with it. Animation frames are
 * taken over, so each eased frame is run and timed here, one after the other.
 * @param {any} E
 * @param {{ only?: string, layout?: boolean, renderer?: string, size?: number }} [opts]
 * @returns {Promise<{ name: string, phases: Record<string, { mean: number, p95: number, n: number }>, changed: boolean }[]>}
 */
export async function runDiagrams(E, opts = {}) {
    const { only, layout = false, renderer, size = 1 } = opts;
    const out = [];
    const raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame;
    /** @type {Map<number, (t: number) => void>} */
    const queue = new Map();
    let ids = 0;
    globalThis.requestAnimationFrame = (cb) => { queue.set(++ids, cb); return ids; };
    globalThis.cancelAnimationFrame = (id) => { queue.delete(id); };
    try {
        for (const d of diagrams(E, size)) {
            if (only && !d.name.includes(only)) continue;
            /** @type {Record<string, number[]>} */
            const times = {};
            const host = document.createElement('div');
            document.body.appendChild(host);
            const timed = (/** @type {string} */ phase, /** @type {() => void} */ fn) => {
                const t = performance.now();
                fn();
                if (layout) void host.offsetHeight;
                (times[phase] || (times[phase] = [])).push(performance.now() - t);
            };
            /** Run every eased frame that is due, 16 ms apart, until the chart rests. */
            const settle = async (/** @type {string} */ phase) => {
                for (let k = 0; k < 40 && queue.size; k++) {
                    const due = [...queue.values()];
                    queue.clear();
                    await new Promise((r) => setTimeout(r, 12));
                    timed(phase, () => due.forEach((cb) => cb(performance.now())));
                }
            };
            const t0 = performance.now();
            const chart = d.make(renderer ? { renderer } : {});
            host.appendChild(chart.dom());
            // The first draw is on a timer.
            await new Promise((r) => { const off = chart.on('render', () => { off(); r(null); }); });
            if (layout) void host.offsetHeight;
            times.mount = [performance.now() - t0];
            await settle('mounted');
            // The nodes a person would point at, one for each row, by where they are drawn now.
            const targets = () => {
                const seen = new Set();
                return chart.scene({ table: 'nodes' }).filter((/** @type {any} */ v) => {
                    if (seen.has(v.index) || !v.editable || !v.center || v.type === 'text' || v.side) return false;
                    if (d.fold && (v.datum.kind === 'group') !== (d.grab === 'group')) return false;
                    if (d.grab === 'item' && v.datum.kind !== 'item') return false;
                    seen.add(v.index);
                    return true;
                });
            };
            const list = targets();
            const rest = JSON.stringify(chart.getData());
            // Hover from node to node, with a frame of easing between.
            for (let i = 0; i < 25; i++) {
                const v = list[(i * 37) % list.length];
                timed('hover', () => chart.emit({ type: 'pointerover', node: v, x: v.center.x, y: v.center.y }));
                if (queue.size) { const due = [...queue.values()]; queue.clear(); timed('hover ease', () => due.forEach((cb) => cb(performance.now()))); }
            }
            timed('hover', () => chart.emit({ type: 'pointerout' }));
            await settle('hover ease');
            // Three strokes, each from a different node.
            for (let s = 0; s < 3; s++) {
                const node = targets()[7 + s * 3];
                const { x, y } = node.center;
                const at = (/** @type {number} */ k) => ({ x: x + d.dragBy[0] * k, y: y + d.dragBy[1] * k, node });
                chart.emit({ type: 'pointerover', node, x, y });
                timed('press', () => chart.emit({ type: 'dragstart', ...at(0) }));
                for (let i = 1; i <= 40; i++) timed('drag', () => chart.emit({ type: 'drag', ...at(i / 40) }));
                timed('release', () => chart.emit({ type: 'dragend', ...at(1) }));
                chart.emit({ type: 'pointerout' });
                await settle('settle');
            }
            if (d.fold) {
                // Fold three containers and open them again, by their buttons.
                for (let g = 0; g < 6; g++) {
                    const i = chart.getData().nodes.findIndex((/** @type {any} */ n) => n.id === `g${Math.floor(g / 2) * 4}`);
                    const node = chart.scene({ table: 'nodes', index: i }).find((/** @type {any} */ v) => v.channel === 'fold' && v.type === 'circle');
                    timed('fold', () => chart.emit({ type: 'click', node, ...node.center }));
                    await settle('fold ease');
                }
            }
            /** @type {Record<string, { mean: number, p95: number, n: number }>} */
            const phases = {};
            for (const [k, xs] of Object.entries(times)) phases[k] = { mean: mean(xs), p95: top(xs), n: xs.length };
            out.push({ name: d.name, phases, changed: JSON.stringify(chart.getData()) !== rest });
            chart.destroy();
            host.remove();
            queue.clear();
        }
    } finally {
        globalThis.requestAnimationFrame = raf;
        globalThis.cancelAnimationFrame = caf;
    }
    return out;
}
