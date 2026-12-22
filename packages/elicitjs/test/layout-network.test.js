// @vitest-environment jsdom
// layout.network.force and layout.network.tree: where they put nodes, that a run on their own output moves nothing, and their options.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, layout, setWarnings } from '../src/index.ts';
import { tidyTree } from '../src/core/graph/tree.ts';
import { stress } from '../src/core/graph/stress.ts';
import { placeNetwork } from '../src/core/graph/index.ts';
import { mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };
const invalid = (lines) => lines.filter((l) => l.includes('invalid-value') || l.includes('unknown-option'));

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
const overlapping = (rows, hw = 30, hh = 15) => {
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
            if (Math.abs(rows[i].x - rows[j].x) < 2 * hw - 0.01 && Math.abs(rows[i].y - rows[j].y) < 2 * hh - 0.01) n++;
        }
    }
    return n;
};
const scattered = (ids) => ids.map((id, i) => ({ id, x: 60 + (i * 97) % 500, y: 40 + (i * 53) % 400 }));

describe('layout.network.force', () => {
    it('leaves a lone node where it is, and places one with no position', () => {
        expect(stress([{ x: 3, y: 4 }], [], {}).points).toEqual([{ x: 3, y: 4 }]);
        const placed = mount(network([{ id: 'a', x: 100, y: 100 }], [], [layout.network.force({ place: 'all' })]));
        expect(placed.getData().nodes).toEqual([{ id: 'a', x: 100, y: 100 }]);
        const fresh = mount(network([{ id: 'a', x: null, y: null }], [], [layout.network.force()])).getData().nodes[0];
        expect(Number.isFinite(fresh.x) && Number.isFinite(fresh.y)).toBe(true);
    });

    it('places a locked node that has no position, and leaves a placed locked node where it is', () => {
        const lock = (d) => d.id === 'a';
        const fresh = mount(network([{ id: 'a', x: null, y: null }, { id: 'b', x: null, y: null }], pairs([['a', 'b']]), [layout.network.force()], { lock })).getData().nodes;
        expect(fresh.every((r) => Number.isFinite(r.x) && Number.isFinite(r.y))).toBe(true);
        const kept = mount(network([{ id: 'a', x: 40, y: 50 }, { id: 'b', x: null, y: null }], pairs([['a', 'b']]), [layout.network.force({ place: 'all' })], { lock })).getData().nodes;
        expect(kept[0]).toEqual({ id: 'a', x: 40, y: 50 });
    });

    it('starts an unlinked new node from the middle of the placed ones, whichever rows they are', () => {
        const a = { x: 0, y: 0 }, b = { x: 0, y: 40 };
        const one = stress([null, a, b], [[1, 2]], { fixed: new Set([1, 2]) }).points[0];
        const two = stress([null, b, a], [[1, 2]], { fixed: new Set([1, 2]) }).points[0];
        expect(one.x).toBeCloseTo(two.x, 6);
        expect(one.y).toBeCloseTo(two.y, 6);
    });

    it('run on its own output writes nothing', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        const links = pairs([['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'e'], ['c', 'f'], ['e', 'a'], ['f', 'g']]);
        const big = { width: 900, height: 700 };
        const first = mount({ ...network(scattered(ids), links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        const second = mount({ ...network(first, links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        expect(second).toEqual(first);
    });
});

/** Run the force layout on 60 x 30 boxes; `at` gives a node's centre, or null for none. */
const forceRun = (at, edges, { labels = null, width = 600, height = 400, length = 100, gap = 8, place = 'new' } = {}) => {
    const out = placeNetwork(
        { type: 'network.force', algorithm: 'force', options: { length, gap, place } },
        {
            boxes: at.map((p) => ({ cx: p ? p.x : width / 2, cy: p ? p.y : height / 2, hw: 30, hh: 15 })),
            edges, labels, unplaced: new Set(at.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0)),
            locked: new Set(), held: new Set(), width, height,
        },
    );
    return at.map((p, i) => out.get(i) || p);
};
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

describe('layout.network.force and link labels', () => {
    it('draws a labelled link long enough for its label between the two boxes', () => {
        const plain = forceRun([null, null], [[0, 1]]);
        expect(far(plain[0], plain[1])).toBeCloseTo(100, 0);
        const labelled = forceRun([null, null], [[0, 1]], { labels: [{ w: 120, h: 20 }] });
        expect(far(labelled[0], labelled[1])).toBeGreaterThanOrEqual(30 + 30 + 120 - 0.5);
    });

    it('reads the labels a link mark draws', () => {
        const nodes = () => ['a', 'b', 'c'].map((id) => ({ id, x: null, y: null }));
        const links = pairs([['a', 'b'], ['b', 'c']]).map((l) => ({ ...l, label: 'a long linking phrase' }));
        const spec = (marks) => ({ ...network(nodes(), links, [layout.network.force({ length: 80 })]), width: 900, height: 600, marks });
        const plain = mount(spec([plot.link({ id: 'links' }), boxMark()])).getData().nodes;
        const labelled = mount(spec([plot.link({ id: 'links', channels: { text: { field: 'label' } } }), boxMark()])).getData().nodes;
        expect(far(labelled[0], labelled[1])).toBeGreaterThan(far(plain[0], plain[1]) + 40);
    });
});

describe('layout.network.force with parts that do not link', () => {
    // A chain of three, a pair and a lone node.
    const edges = [[0, 1], [1, 2], [3, 4]];
    const partOf = [0, 0, 0, 1, 1, 2];
    const clearOf = (pts, gap) => {
        for (let i = 0; i < pts.length; i++) {
            for (let j = i + 1; j < pts.length; j++) {
                if (partOf[i] === partOf[j]) continue;
                const apart = Math.abs(pts[i].x - pts[j].x) >= 60 + gap - 0.5 || Math.abs(pts[i].y - pts[j].y) >= 30 + gap - 0.5;
                if (!apart) return false;
            }
        }
        return true;
    };

    it('packs the parts round the middle of the plot, gap apart, away from the walls', () => {
        const pts = forceRun(new Array(6).fill(null), edges);
        expect(clearOf(pts, 8)).toBe(true);
        for (const p of pts) {
            expect(p.x).toBeGreaterThan(30 + 20);
            expect(p.x).toBeLessThan(570 - 20);
            expect(p.y).toBeGreaterThan(15 + 20);
            expect(p.y).toBeLessThan(385 - 20);
        }
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(300, 0);
        expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(200, 0);
    });

    it('keeps the parts where they are when it runs on its own drawing', () => {
        const first = forceRun(new Array(6).fill(null), edges);
        const second = forceRun(first, edges, { place: 'all' });
        second.forEach((p, i) => {
            expect(p.x).toBeCloseTo(first[i].x, 6);
            expect(p.y).toBeCloseTo(first[i].y, 6);
        });
        const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
        const links = pairs([['a', 'b'], ['b', 'c'], ['d', 'e']]);
        const big = { width: 900, height: 700 };
        const once = mount({ ...network(ids.map((id) => ({ id, x: null, y: null })), links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        const twice = mount({ ...network(once, links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        expect(twice).toEqual(once);
    });

    it('keeps a placed node where it is and packs a new part clear of it', () => {
        // The lone node is placed mid-plot; the rest are new.
        const at = [null, null, null, null, null, { x: 300, y: 200 }];
        const pts = forceRun(at, edges);
        expect(pts[5]).toEqual({ x: 300, y: 200 });
        expect(clearOf(pts, 8)).toBe(true);
    });
});

describe('layout.network.force in a plot too small for its links', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const chain = pairs(ids.slice(1).map((id, i) => [ids[i], id]));

    it('warns when the walls hold the links well short of their length', async () => {
        const lines = await captureWarnings(() => {
            mount(network(ids.map((id) => ({ id, x: null, y: null })), chain, [layout.network.force({ length: 300 })]));
        });
        expect(lines.some((l) => l.includes('degraded-drawing') && l.includes('of the length they want'))).toBe(true);
    });

    it('does not warn when the links fit', async () => {
        const lines = await captureWarnings(() => {
            mount({ ...network(ids.map((id) => ({ id, x: null, y: null })), chain, [layout.network.force({ length: 80 })]), width: 900, height: 700 });
        });
        expect(lines).toEqual([]);
    });
});

describe('layout.network.force({ length })', () => {
    it('warns on 0, and still uses 100', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.network.force({ length: 0 }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.network.force({ length: 0 }) takes a number of px, more than 0. Using 100.',
        ]);
        expect(l.options.length).toBe(100);
    });

    it('warns on a negative length, and still uses 100', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.network.force({ length: -5 }); });
        expect(invalid(lines)).toHaveLength(1);
        expect(l.options.length).toBe(100);
    });

    it('does not warn on a length or none', () => {
        let a, b;
        const lines = captureWarnings(() => { a = layout.network.force({ length: 60 }); b = layout.network.force(); });
        expect(invalid(lines)).toEqual([]);
        expect(a.options.length).toBe(60);
        expect(b.options.length).toBe(100);
    });
});

describe('layout.network.tree, radial', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    const links = pairs([['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'e'], ['b', 'f'], ['c', 'g'], ['d', 'h'], ['d', 'i']]);
    const radial = () => [layout.network.tree({ direction: 'radial', place: 'all' })];
    // The tree layout runs on a links table declared a tree.
    const big = { width: 900, height: 700, schema: networkSchema({ tree: true }) };

    it('run on its own output moves nothing', () => {
        const first = mount({ ...network(scattered(ids), links, radial()), ...big }).getData().nodes;
        const second = mount({ ...network(first, links, radial()), ...big }).getData().nodes;
        second.forEach((row, i) => {
            expect(row.x).toBeCloseTo(first[i].x, 6);
            expect(row.y).toBeCloseTo(first[i].y, 6);
        });
    });

    it('is a fixed point with several roots too', () => {
        const boxes = scattered(ids).map((d) => ({ cx: d.x, cy: d.y, hw: 30, hh: 15 }));
        const edges = [[0, 1], [0, 2], [0, 3], [4, 5], [4, 6], [7, 8]];
        const first = tidyTree(boxes, edges, { direction: 'radial' }).points;
        // Read back from somewhere else on the page, as the engine places it.
        const moved = boxes.map((b, i) => ({ ...b, cx: first[i].x + 311, cy: first[i].y + 207 }));
        const second = tidyTree(moved, edges, { direction: 'radial' }).points;
        second.forEach((p, i) => {
            expect(p.x).toBeCloseTo(first[i].x, 6);
            expect(p.y).toBeCloseTo(first[i].y, 6);
        });
    });

    it('grows a ring until its nodes clear each other', () => {
        const star = Array.from({ length: 31 }, (_, i) => `n${i}`);
        const rows = mount({
            ...network(star.map((id) => ({ id, x: null, y: null })), star.slice(1).map((id) => ({ source: 'n0', target: id })), radial()),
            width: 1600, height: 1600, schema: networkSchema({ tree: true }),
        }).getData().nodes;
        expect(overlapping(rows)).toBe(0);
        // A ring with room keeps its radius: 30 + 40 (the widest box, plus rankGap).
        const few = tidyTree(Array.from({ length: 4 }, (_, i) => ({ cx: i * 10, cy: i * 7, hw: 15, hh: 15 })), [[0, 1], [0, 2], [0, 3]], { direction: 'radial' }).points;
        expect(Math.hypot(few[1].x - few[0].x, few[1].y - few[0].y)).toBeCloseTo(70, 6);
    });
});
