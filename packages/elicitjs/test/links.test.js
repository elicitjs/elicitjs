// @vitest-environment jsdom
// plot.link: its shapes and curve names, the node key it reads, and a tip found on a curved body.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, setWarnings, onWarning } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { LINK_SHAPES } from '../src/plot/linkGeometry.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

// Identity scales: a row's x and y are its pixel centre, in a 60 x 30 box.
const networkSchema = (facts = { directed: true }) => ({
    structure: 'network',
    tables: {
        nodes: { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        links: { ...facts, fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});
const boxMark = () => plot.rect({
    id: 'nodes',
    channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } },
});
const network = (nodes, links, layouts, extra = {}) => ({
    ...frame, schema: networkSchema(), data: { nodes, links }, marks: [plot.link({ id: 'links' }), boxMark()], layout: layouts, ...extra,
});
const pairs = (list) => list.map(([source, target]) => ({ source, target }));

describe('link shapes', () => {
    /** Distance from a point to a polyline. */
    const off = (points, p) => {
        let best = Infinity;
        for (let i = 1; i < points.length; i++) {
            const [ax, ay] = points[i - 1], [bx, by] = points[i];
            const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
            const t = len2 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2)) : 0;
            best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)));
        }
        return best;
    };

    it('a step puts its label on the line', () => {
        const seg = { x1: 0, y1: 0, x2: 100, y2: 60 };
        for (const [kind, bow] of [['stepAfter', 0], ['stepBefore', 0], ['step', 0.2], ['step', 0]]) {
            const shape = LINK_SHAPES[kind].build(seg, bow, {});
            expect(off(shape.points, shape.mid)).toBeCloseTo(0, 6);
        }
        // An unbowed step keeps its label in the middle of the jog.
        expect(LINK_SHAPES.step.build(seg, 0, {}).mid).toEqual({ x: 50, y: 30 });
    });

    it('a bezier bows to the side an arc does, as far, so a → b and b → a part', () => {
        const seg = { x1: 0, y1: 0, x2: 100, y2: 0 };
        for (const bow of [0.2, -0.2]) {
            const arc = LINK_SHAPES.arc.build(seg, bow, {}).mid;
            const bez = LINK_SHAPES.bezier.build(seg, bow, {}).mid;
            expect(bez.y).toBeCloseTo(arc.y, 6);
            expect(Math.sign(bez.y)).toBe(Math.sign(bow));
        }
        // The pair: the same chord each way, its own bow, on opposite sides.
        const there = LINK_SHAPES.bezier.build(seg, 0.2, {}).mid;
        const back = LINK_SHAPES.bezier.build({ x1: 100, y1: 0, x2: 0, y2: 0 }, 0.2, {}).mid;
        expect(Math.abs(there.y - back.y)).toBeGreaterThan(15);
        // A lone link (bow 0) is still the S-curve, unmoved.
        expect(LINK_SHAPES.bezier.build({ x1: 0, y1: 0, x2: 100, y2: 60 }, 0, {}).mid).toEqual({ x: 50, y: 30 });
    });

    it('curve: "loop" on a link between two nodes warns and draws a line', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({
                ...frame, schema: networkSchema(),
                data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 200 }], links: pairs([['a', 'b']]) },
                marks: [plot.link({ id: 'links', curve: 'loop', arrow: 'none' }), boxMark()],
            });
            await tick();
        });
        expect(seen.some((m) => /curve: "loop"/.test(m))).toBe(true);
        const body = nodesOf(el, 'path').find((n) => n.index === 0 && !n.hit);
        expect(body.d).toBeUndefined();
        expect(body.points).toHaveLength(2);
    });

    it('loops on a node with no box take different sides, then nest', async () => {
        for (const directed of [true, false]) {
            const el = mount({
                ...frame,
                schema: {
                    structure: 'network',
                    tables: {
                        nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
                        links: { directed, multi: true, selfLoops: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
                    },
                },
                data: { nodes: [{ id: 'a', x: 200, y: 150 }], links: pairs([['a', 'a'], ['a', 'a'], ['a', 'a'], ['a', 'a']]) },
                marks: [plot.link({ id: 'links', arrow: 'none' })],
            });
            await tick();
            const loops = nodesOf(el, 'path').filter((n) => n.d && !n.hit && n.index != null).map((n) => n.d);
            expect(loops).toHaveLength(4);
            expect(new Set(loops).size).toBe(4);
        }
    });
});

describe('a link with no mark drawing the nodes', () => {
    it('says no mark draws the nodes, once per link mark, and not that the nodes share a centre', async () => {
        const nodes = [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 250, y: 150 }, { id: 'c', x: 150, y: 250 }];
        const seen = await captureWarnings(async () => {
            const el = mount(network(nodes, pairs([['a', 'b'], ['b', 'c'], ['a', 'c']]), [], {
                marks: [plot.link(), plot.link({ curve: 'arc' })],
            }));
            await tick();
            el.setData({ nodes, links: pairs([['a', 'b'], ['c', 'a']]) });
            await tick();
        });
        const missing = seen.filter((m) => m.includes('missing-option') && m.includes('no mark draws'));
        expect(missing).toHaveLength(2);
        expect(missing[0]).toContain('"nodes"');
        expect(seen.some((m) => m.includes('same centre'))).toBe(false);
    });

    it('hints at a mark that draws the nodes table', async () => {
        const records = [];
        const off = onWarning((w) => { records.push(w); });
        await captureWarnings(async () => {
            mount(network([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 250, y: 150 }], pairs([['a', 'b']]), [], { marks: [plot.link({ id: 'links' })] }));
            await tick();
        });
        off();
        const record = records.find((w) => w.code === 'missing-option');
        expect(record).toBeTruthy();
        expect(record.hint).toMatch(/mark that draws the "nodes" table/);
        expect(record.path).toBe('marks[0]');
    });

    it('says nothing when a node mark places the nodes', async () => {
        const seen = await captureWarnings(async () => {
            mount(network([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 250, y: 150 }], pairs([['a', 'b']]), []));
            await tick();
        });
        expect(seen.some((m) => m.includes('no mark draws'))).toBe(false);
    });
});

describe('link curve names', () => {
    it('"smooth" is gone: it meets the unknown-curve warning', async () => {
        const seen = await captureWarnings(async () => {
            mount(network([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 250, y: 150 }], pairs([['a', 'b']]), [], {
                marks: [plot.link({ id: 'links', curve: 'smooth' }), boxMark()],
            }));
            await tick();
        });
        expect(seen.some((m) => /curve: "smooth", which it doesn't know/.test(m))).toBe(true);
        expect(LINK_SHAPES.smooth).toBeUndefined();
        expect(LINK_SHAPES.loop).toBeDefined();
    });
});

describe('link without a node key', () => {
    it('does not recommend an option link() lacks', () => {
        const schema = normalizeSchema({
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical' }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
                links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        });
        const links = [{ source: 'a', target: 'b' }];
        const seen = captureWarnings(() => plot.link().build(links, {}, 400, 300, { tables: { nodes: [], links }, schema, table: 'links' }));
        const msg = seen.find((m) => /identifies a node/.test(m));
        expect(msg).toBeTruthy();
        expect(msg).not.toMatch(/link\(\{ key/);
    });
});

describe('a tip over a curved link', () => {
    // Inner plot 300x200 unless the spec says otherwise; waits for the first render.
    const base = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    async function mount(spec) {
        const el = Elicit({ ...base, ...spec });
        attach(el);
        await tick();
        return el;
    }

    it('finds the link from its body', async () => {
        const el = await mount({
            width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            scales: { x: { range: [0, 400] }, y: { range: [0, 300] } },
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
                    links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' }, why: { type: 'categorical' } } },
                },
            },
            data: { nodes: [{ id: 'a', x: 100, y: 150 }, { id: 'b', x: 300, y: 150 }], links: [{ source: 'a', target: 'b', why: 'because' }] },
            marks: [
                plot.link({ curve: 'arc', curvature: 0.6, tip: ['why'] }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
            ],
        });
        const body = nodesOf(el, 'path').find((n) => n.d && !n.hit && n.data && n.data.why);
        const hit = nodesOf(el, 'path').find((n) => n.hit);
        const [mx, my] = hit.points[Math.floor(hit.points.length / 2)];
        expect(Math.abs(my - 150)).toBeGreaterThan(20); // well off the chord
        el.emit({ type: 'pointermove', x: mx, y: my });
        const texts = [...el.dom().querySelectorAll('.guide-front-layer text')].map((t) => t.textContent);
        expect(texts.some((t) => /because/.test(t))).toBe(true);
    });
});
