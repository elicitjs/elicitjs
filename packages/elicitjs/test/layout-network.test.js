// @vitest-environment jsdom
// layout.network.force and layout.network.tree: where they put nodes, that a run on their own output moves nothing, and their options.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, layout, setWarnings } from '../src/index.js';
import { tidyTree } from '../src/core/graph/tree.js';
import { stress } from '../src/core/graph/stress.js';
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
