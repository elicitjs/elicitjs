// @vitest-environment jsdom
// One node placed in a drawing that stays as it is (core/graph/fitNode.ts): where a new
// node goes, what becomes of one that is dropped, and `place: 'new'` in a chart.
import { describe, it, expect } from 'vitest';
import { plot, layout } from '../src/index.ts';
import { fitNodes, tidyDrop } from '../src/core/graph/fitNode.ts';
import { placeNetwork } from '../src/core/graph/index.ts';
import { turnOf } from '../src/core/graph/grid.ts';
import { layered } from '../src/core/graph/layered.ts';
import { TASTES } from '../src/core/graph/price.ts';
import { DIRECTIONS } from '../src/core/graph/shared.ts';
import { linkSides } from '../src/plot/linkEnds.ts';
import { mount, tick } from './helpers.js';

// ── helpers ──────────────────────────────────────────────────────────────────
const box = (cx, cy, hw = 60, hh = 25) => ({ cx, cy, hw, hh });
/** A new node: where it is says nothing. */
const FRESH = box(-999, 999);
const rule = linkSides;
const put = (boxes, edges, options = {}) => fitNodes(boxes, edges, [boxes.length - 1], { rule, ...options }).places.get(boxes.length - 1);
const covers = (a, b, gap = 0) => Math.abs(a.cx - b.cx) < a.hw + b.hw + gap - 0.01 && Math.abs(a.cy - b.cy) < a.hh + b.hh + gap - 0.01;
const at = (b, p) => ({ ...b, cx: p.x, cy: p.y });
/** Seeded numbers from 0 to 1. */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** A connected acyclic graph with about 1.35 links a node, each from an earlier node to a later one. */
function randomGraph(n, random) {
    const links = Array.from({ length: n - 1 }, (_, i) => [Math.floor(random() * (i + 1)), i + 1]);
    while (links.length < 1.35 * n) {
        const [a, b] = [Math.floor(random() * n), Math.floor(random() * n)].sort((p, q) => p - q);
        if (a !== b && !links.some(([s, t]) => s === a && t === b)) links.push([a, b]);
    }
    return links;
}
/** How far on `b` stands from `a`, the way the drawing runs: edge to edge. */
const ahead = (direction, a, b) => {
    const [p, q] = [a, b].map(turnOf(direction).box);
    return q.cx - q.hw - (p.cx + p.hw);
};

describe('fitNodes', () => {
    it.each(DIRECTIONS)('goes on from what leads to it, straight if there is room (%s)', (direction) => {
        const { back } = turnOf(direction);
        const [a, b, c] = [100, 300, 500].map((x) => back({ x, y: 100 }));
        // Square, so the gap is the same whichever way the drawing runs.
        const square = (p) => box(p.x, p.y, 60, 60);
        const p = put([square(a), square(b), square(a)], [[0, 1], [1, 2]], { direction, rankGap: 80 });
        expect(p.x).toBeCloseTo(c.x);
        expect(p.y).toBeCloseTo(c.y);
    });

    it('stands beside the others where the straight way is taken, in their column and on nothing', () => {
        const a = box(100, 100), b = box(276, 100);
        const p = put([a, b, FRESH], [[0, 1], [0, 2]]);
        expect(p.x).toBeCloseTo(276);
        expect(Math.abs(p.y - 100)).toBeGreaterThanOrEqual(50 + 40);
    });

    it('goes between what leads to it and what it leads to', () => {
        const p = put([box(100, 100), box(500, 100), FRESH], [[0, 2], [2, 1]]);
        expect(p).toEqual({ x: 300, y: 100 });
    });

    it('stands clear of every node, and after its sources but where that crosses links, in any graph that grows', () => {
        const random = dice(5);
        let on = 0, all = 0;
        for (let k = 0; k < 12; k++) {
            const n = 10 + (k % 4) * 3, links = randomGraph(n, random), direction = DIRECTIONS[k % 4];
            const sizes = Array.from({ length: n }, () => box(0, 0, 30 + random() * 40, 15 + random() * 20));
            let boxes = [sizes[0]];
            for (let i = 1; i < n; i++) {
                const known = links.filter((l) => l[0] <= i && l[1] <= i);
                const before = JSON.stringify(boxes);
                const { places, clear } = fitNodes([...boxes, at(FRESH, FRESH)].map((b, j) => ({ ...b, hw: sizes[j].hw, hh: sizes[j].hh })), known, [i], { rule, direction, gap: 24, rankGap: 48 });
                expect(clear).toBe(true);
                expect([...places.keys()]).toEqual([i]);
                expect(JSON.stringify(boxes)).toBe(before);
                const self = at(sizes[i], places.get(i));
                for (const b of boxes) expect(covers(self, b, 24)).toBe(false);
                for (const [s, t] of known) if (t === i) { all++; if (ahead(direction, boxes[s], self) >= -0.01) on++; }
                boxes = [...boxes, self];
            }
        }
        // Two crossings cost more than one link that runs back.
        expect(on / all).toBeGreaterThan(0.9);
    });

    it('places several new nodes, each after what leads to it, whatever order they come in', () => {
        const boxes = [box(100, 100), FRESH, FRESH, FRESH];
        for (const fresh of [[1, 2, 3], [3, 2, 1]]) {
            const { places, clear } = fitNodes(boxes, [[0, 1], [1, 2], [1, 3]], fresh, { rule });
            const all = boxes.map((b, i) => (places.has(i) ? at(b, places.get(i)) : b));
            expect(clear).toBe(true);
            expect([...places.keys()].sort()).toEqual([1, 2, 3]);
            for (const [s, t] of [[0, 1], [1, 2], [1, 3]]) expect(ahead('right', all[s], all[t])).toBeGreaterThan(0);
            all.forEach((b, i) => all.slice(i + 1).forEach((c) => expect(covers(b, c)).toBe(false)));
        }
    });

    it('gives the same places twice', () => {
        const random = dice(9), links = randomGraph(16, random);
        const boxes = layered(links.slice(0, 16).map((_, i) => box(i, i)), links, { direction: 'right' }).map((p) => box(p.x, p.y));
        const run = () => [...fitNodes(boxes, links, [4, 11], { rule }).places];
        expect(run()).toEqual(run());
    });

    it('leaves room for a link label', () => {
        const place = (label) => put([box(100, 100), FRESH], [[0, 1]], { labels: [label] }).x;
        expect(place(null)).toBeCloseTo(100 + 120 + 56);
        expect(place({ w: 90, h: 14 })).toBeCloseTo(100 + 120 + 90 + 16);
    });

    it('puts a node of a container in it, and keeps the others out', () => {
        // who → in1 → db, and in2 below in1, in one container; in3 joins them and `out` does not.
        const boxes = [box(100, 100), box(300, 100), box(300, 190), box(560, 100), FRESH, FRESH];
        const pad = { left: 12, right: 12, top: 24, bottom: 12 };
        const { places, clear } = fitNodes(boxes, [[0, 1], [1, 3], [2, 4], [0, 5]], [4, 5], { rule, holds: [[1, 2, 4]], pad });
        expect(clear).toBe(true);
        const all = boxes.map((b, i) => (places.has(i) ? at(b, places.get(i)) : b));
        const held = [1, 2, 4].map((i) => all[i]);
        const wall = {
            x0: Math.min(...held.map((b) => b.cx - b.hw)) - 12, x1: Math.max(...held.map((b) => b.cx + b.hw)) + 12,
            y0: Math.min(...held.map((b) => b.cy - b.hh)) - 24, y1: Math.max(...held.map((b) => b.cy + b.hh)) + 12,
        };
        const round = box((wall.x0 + wall.x1) / 2, (wall.y0 + wall.y1) / 2, (wall.x1 - wall.x0) / 2, (wall.y1 - wall.y0) / 2);
        for (const i of [0, 3, 5]) expect(covers(round, all[i]), `node ${i} is in the container`).toBe(false);
    });

    it('stands beside the drawing when it has no links, and by its neighbours in a container', () => {
        const drawn = [box(100, 100), box(276, 100), box(452, 100)];
        const loose = put([...drawn, FRESH], [[0, 1], [1, 2]]);
        expect(loose.y - 25).toBeGreaterThanOrEqual(125);
        const held = put([...drawn, FRESH], [[0, 1], [1, 2]], { holds: [[2, 3]] });
        expect(Math.abs(held.x - 452) + Math.abs(held.y - 100)).toBeLessThan(200);
    });

    it('says when there was no clear place', () => {
        const within = { x0: 0, y0: 0, x1: 260, y1: 120 };
        expect(fitNodes([box(130, 60), FRESH], [[0, 1]], [1], { rule, within }).clear).toBe(false);
        expect(fitNodes([box(65, 60), FRESH], [[0, 1]], [1], { rule, gap: 5, rankGap: 5, within }).clear).toBe(true);
    });

    it('looks at no more of a big drawing than of a small one', () => {
        const looks = (n) => {
            const links = randomGraph(n, dice(3)), size = Array.from({ length: n }, (_, i) => box(i, i));
            const boxes = layered(size, links, { direction: 'right' }).map((p) => box(p.x, p.y));
            let sum = 0;
            fitNodes(boxes, links, [n - 1], { rule: (b, l) => { sum += b.length * l.length; return rule(b, l); } });
            return sum;
        };
        expect(looks(300)).toBeLessThan(150000);
        expect(looks(300)).toBeGreaterThan(0);
    });
});

describe('tidyDrop', () => {
    const drop = (boxes, edges, options = {}) => tidyDrop(boxes, edges, boxes.length - 1, { rule, ...options });

    it.each(DIRECTIONS)('sets a node dropped 7 px off a row on it, and leaves one 60 px off (%s)', (direction) => {
        const { back } = turnOf(direction);
        const square = (x, y) => { const p = back({ x, y }); return box(p.x, p.y, 40, 40); };
        const on = back({ x: 300, y: 100 });
        const p = drop([square(100, 100), square(300, 107)], [[0, 1]], { direction });
        expect(p.x).toBeCloseTo(on.x);
        expect(p.y).toBeCloseTo(on.y);
        expect(drop([square(100, 100), square(300, 160)], [[0, 1]], { direction })).toBe(null);
    });

    it('sets a node on the edge a column shares', () => {
        const p = drop([box(100, 100), box(300, 100, 60), box(276, 220, 30)], [[0, 1], [0, 2]]);
        expect(p).toEqual({ x: 270, y: 220 });
    });

    it('leaves a node that is on a line, or alone', () => {
        expect(drop([box(100, 100), box(300, 100)], [[0, 1]])).toBe(null);
        expect(drop([box(100, 100)], [])).toBe(null);
    });

    it('sets a node dropped on another beside it, on the near side', () => {
        const boxes = [box(100, 100), box(300, 100), box(310, 112)];
        const p = drop(boxes, [[0, 1]]);
        expect(covers(at(boxes[2], p), boxes[1])).toBe(false);
        expect(Math.abs(p.x - 310) + Math.abs(p.y - 112)).toBeLessThan(110);
    });

    it('moves nothing the second time', () => {
        const random = dice(17);
        for (let k = 0; k < 20; k++) {
            const links = randomGraph(9, random), boxes = layered(Array.from({ length: 9 }, (_, i) => box(i, i)), links, { direction: 'right' }).map((p) => box(p.x, p.y));
            const last = boxes[8];
            const dropped = box(last.cx + random() * 30 - 15, last.cy + random() * 30 - 15);
            const p = tidyDrop([...boxes.slice(0, 8), dropped], links, 8, { rule });
            if (p) expect(tidyDrop([...boxes.slice(0, 8), at(dropped, p)], links, 8, { rule })).toBe(null);
        }
    });
});

describe("place: 'new'", () => {
    const spec = (algorithm, options) => ({ type: `network.${algorithm}`, algorithm, options: { gap: 20, rankGap: 40, place: 'new', ...options } });
    const run = (l, boxes, edges, fresh, more = {}) => placeNetwork(l, {
        boxes, edges, unplaced: new Set(fresh), locked: new Set(), held: new Set(), width: 900, height: 600, sides: linkSides, ...more,
    });

    it('crosses no link where the drawing has a place that crosses none', () => {
        // a → b → c in a line; d comes from a and leads to c.
        const boxes = [box(100, 300), box(300, 300), box(500, 300), FRESH];
        const d = run(spec('layered', { direction: 'right' }), boxes, [[0, 1], [1, 2], [0, 3], [3, 2]], [3]).get(3);
        expect(d.x).toBeCloseTo(300);
        expect(Math.abs(d.y - 300)).toBeGreaterThanOrEqual(70);
    });

    it('answers only for the new nodes, in a tree that runs right and in a radial one', () => {
        const boxes = [box(100, 300), box(300, 300), FRESH, FRESH];
        const out = run(spec('tree', { direction: 'right' }), boxes, [[0, 1], [1, 2], [1, 3]], [2, 3]);
        expect([...out.keys()].sort()).toEqual([2, 3]);
        const radial = run(spec('tree', { direction: 'radial' }), boxes, [[0, 1], [1, 2], [1, 3]], [2, 3]);
        const [p, q] = [at(boxes[2], radial.get(2)), at(boxes[3], radial.get(3))];
        for (const b of [boxes[0], boxes[1], q]) expect(covers(p, b)).toBe(false);
    });

    it('still places a node when the plot has no room for it', () => {
        const out = run(spec('layered', { direction: 'down' }), [box(100, 50), FRESH], [[0, 1]], [1], { width: 200, height: 100 });
        expect(Number.isFinite(out.get(1).x) && Number.isFinite(out.get(1).y)).toBe(true);
    });

    // Inner size 600 x 400 with identity scales, so a row's x and y are its pixel centre.
    const chart = (nodes, links, more = {}) => mount({
        width: 600, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
                links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        },
        data: { nodes, links },
        marks: [plot.link({ id: 'links' }), plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } } })],
        layout: [layout.network.layered({ direction: 'right' })],
        ...more,
    });
    const drawn = [{ id: 'a', x: 63.5, y: 201.25 }, { id: 'b', x: 190, y: 120 }, { id: 'c', x: 205, y: 260 }];
    const joins = [['a', 'b'], ['a', 'c']].map(([source, target]) => ({ source, target }));

    it.each([['no locked rows', {}], ['locked rows', { lock: (d, i, table) => table === 'nodes' && d.id !== 'd' }]])('changes the new row and no other, once (%s)', async (_, more) => {
        const el = chart(drawn, joins, more);
        await tick();
        el.setData({ nodes: [...drawn, { id: 'd', x: null, y: null }], links: [...joins, { source: 'c', target: 'd' }] });
        await tick();
        const { nodes, links } = el.getData();
        expect(nodes.slice(0, 3)).toEqual(drawn);
        const d = nodes[3];
        expect(d.x - 30).toBeGreaterThanOrEqual(205 + 30);
        for (const o of drawn) expect(Math.abs(o.x - d.x) < 60 && Math.abs(o.y - d.y) < 30).toBe(false);
        // Settled again, nothing moves.
        el.setData({ nodes, links });
        await tick();
        expect(el.getData().nodes).toEqual(nodes);
        expect(chart(nodes, links, more).getData().nodes).toEqual(nodes);
    });

    it('fits a web without a direction', () => {
        const p = put([box(100, 100), box(500, 100), FRESH], [[0, 2], [1, 2]], { taste: TASTES.web });
        expect(p).toEqual({ x: 300, y: 100 });
    });
});
