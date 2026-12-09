// The orthogonal router reroutes a link that crosses a node on a grid over every
// node box. Past its size limit (about 125 nodes) it draws the plain route, through
// the nodes in its way; that warns once (`degraded-drawing`).
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { routeOrthogonal, routingGrid } from '../src/plot/linkRouter.js';
import { captureWarnings } from './helpers.js';

const box = (cx, cy, w, h) => ({ cx, cy, hw: w / 2, hh: h / 2 });
// Where each route leaves its box: A's right side, B's left.
const right = (b) => ({ side: 'right', x: b.cx + b.hw, y: b.cy });
const left = (b) => ({ side: 'left', x: b.cx - b.hw, y: b.cy });

/** A at the left, B at the right, a wall between them, and `extra` small boxes far below on their own lines. */
function layout(extra) {
    const A = box(0, 0, 92, 40);
    const B = box(400, 0, 92, 40);
    const wall = box(200, 0, 40, 400);
    const others = Array.from({ length: extra }, (_, i) => box(1000 + i * 37, 1000 + i * 41, 10, 10));
    return { A, B, wall, all: [A, B, wall, ...others] };
}
const route = ({ A, B, all }, grid = true) => routeOrthogonal({
    source: { box: A, anchor: right(A) }, target: { box: B, anchor: left(B) },
    obstacles: all, grid: grid ? routingGrid(all) : undefined,
});

describe('orthogonal router size limit', () => {
    it('reroutes around the wall under the limit, and says nothing', () => {
        const small = layout(20);
        let r;
        const lines = captureWarnings(() => { r = route(small); });
        expect(lines).toEqual([]);
        expect(r.crossings).toBe(0);
    });

    it('over the limit, draws the plain route through the wall and warns once', () => {
        const big = layout(150);
        let r;
        const lines = captureWarnings(() => { r = route(big); route(big); route(big); });
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^\[elicit\] degraded-drawing: link\(\) with curve: "orthogonal": 153 nodes make a routing grid of \d+ points, over the limit of 250000 \(about 125 nodes\), so a link that crosses a node is not rerouted around it/);
        // The same route as with no repair at all.
        expect(r.crossings).toBeGreaterThan(0);
        expect(r.points).toEqual(route(big, false).points);
    });

    it('over the limit, a route that crosses nothing needs no repair and says nothing', () => {
        const big = layout(150);
        const clear = { ...big, all: big.all.filter((b) => b !== big.wall) };
        const lines = captureWarnings(() => { route(clear); });
        expect(lines).toEqual([]);
    });
});

describe('through plot.link', () => {
    const schema = normalizeSchema({
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true },
                x: { type: 'quantitative', domain: [0, 10000] },
                y: { type: 'quantitative', domain: [0, 10000] },
            },
            links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    });
    const identity = { encode: (v, fallback) => (typeof v === 'number' ? v : fallback) };
    const scales = { x: identity, y: identity };
    const nodeBox = (row) => ({ cx: row.x, cy: row.y, hw: row.w ?? 5, hh: row.h ?? 5 });
    const nodesOf = (extra) => [
        { id: 'a', x: 100, y: 100, w: 46, h: 20 },
        { id: 'b', x: 500, y: 100, w: 46, h: 20 },
        { id: 'wall', x: 300, y: 100, w: 20, h: 200 },
        ...Array.from({ length: extra }, (_, i) => ({ id: `n${i}`, x: 1000 + i * 37, y: 1000 + i * 41 })),
    ];
    const build = (nodes) => {
        const links = [{ source: 'a', target: 'b' }];
        const mark = plot.link({ curve: 'orthogonal', cornerRadius: 0 });
        return mark.build(links, scales, 10000, 10000, { tables: { nodes, links }, schema, table: 'links', nodeBox });
    };

    it('warns once over many builds of a large chart, and not for a small one', () => {
        expect(captureWarnings(() => { build(nodesOf(20)); build(nodesOf(20)); })).toEqual([]);
        const lines = captureWarnings(() => { build(nodesOf(150)); build(nodesOf(150)); });
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('degraded-drawing: link() with curve: "orthogonal": 153 nodes');
    });
});
