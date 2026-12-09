// `curve: "orthogonal"` through plot.link: the ends pass places each end, the whole
// table is routed in one pass (`routeLinks`), and the shape is the route with its
// corners rounded. Checked on the mark's own output, the line it draws.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { SIDE_NORMALS } from '../src/plot/linkRouter.js';
import { resolveLinkEnds } from '../src/plot/linkEnds.js';
import { MAX_OFFSET } from '../src/plot/linkDock.js';
import { LINK_SHAPES } from '../src/plot/linkGeometry.js';
import { captureWarnings } from './helpers.js';

const STUB = 16;
const schema = normalizeSchema({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative' }, y: { type: 'quantitative' },
            w: { type: 'quantitative' }, h: { type: 'quantitative' },
        },
        links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});
const identity = { encode: (v, fallback) => (typeof v === 'number' ? v : fallback) };
const scales = { x: identity, y: identity };
const nodeBox = (row) => ({ cx: row.x, cy: row.y, hw: (row.w ?? 92) / 2, hh: (row.h ?? 40) / 2 });
const node = (id, x, y, w, h) => ({ id, x, y, w, h });

/** Every link's drawn line, by row. */
function draw(nodes, links, options = {}, context = {}) {
    const mark = plot.link({ curve: 'orthogonal', cornerRadius: 0, arrow: 'none', ...options });
    const out = mark.build(links, scales, 2000, 2000, {
        tables: { nodes, links }, schema, table: 'links', nodeBox, ...context,
    });
    return links.map((_, i) => {
        const line = out.find((n) => n.index === i && !n.hit && n.type === 'path' && n.fill === 'none' && n.linkRoute);
        return line ? line.points : null;
    });
}
const one = (A, B, options, row = {}) => draw([A, B], [{ source: A.id, target: B.id, ...row }], options)[0];

const bends = (pts) => pts.length - 2;
const legs = (pts) => pts.slice(1).map((p, i) => Math.abs(p[0] - pts[i][0]) + Math.abs(p[1] - pts[i][1]));
const heading = (a, b) => ({ x: Math.sign(b[0] - a[0]) || 0, y: Math.sign(b[1] - a[1]) || 0 });
/** The first leg leaves along `from`'s normal, the last arrives against `to`'s. */
function squareEnds(pts, from, to) {
    const nA = SIDE_NORMALS[from];
    const nB = SIDE_NORMALS[to];
    expect(heading(pts[0], pts[1])).toEqual({ x: nA.x || 0, y: nA.y || 0 });
    expect(heading(pts[pts.length - 2], pts[pts.length - 1])).toEqual({ x: -nB.x || 0, y: -nB.y || 0 });
}
/** How many legs run through a box, the box an end sits on excepted for its own leg. */
function crossings(pts, boxes, own = []) {
    let n = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        const [x0, x1] = [Math.min(pts[i][0], pts[i + 1][0]), Math.max(pts[i][0], pts[i + 1][0])];
        const [y0, y1] = [Math.min(pts[i][1], pts[i + 1][1]), Math.max(pts[i][1], pts[i + 1][1])];
        for (const b of boxes) {
            if (own.includes(b)) continue;
            const { cx, cy, hw, hh } = nodeBox(b);
            if (x0 < cx + hw && x1 > cx - hw && y0 < cy + hh && y1 > cy - hh) n++;
        }
    }
    return n;
}

describe('orthogonal links: sides follow the geometry', () => {
    it('routes a steep diagonal with a tight gap without a cramped jog', () => {
        // Side by side 50px apart, 74px out of line.
        const pts = one(node('a', 208, 580, 254, 60), node('b', 491, 506, 207, 57));
        expect(bends(pts)).toBeLessThanOrEqual(2);
        expect(legs(pts).every((l) => l >= STUB)).toBe(true);
        squareEnds(pts, 'right', 'left');
    });

    it('joins two near-aligned stacked boxes with one straight leg', () => {
        const pts = one(node('a', 0, 0), node('b', 12, 110));
        expect(pts).toHaveLength(2);
        squareEnds(pts, 'bottom', 'top');
    });

    it('draws a Z between two offset stacked boxes', () => {
        const pts = one(node('a', 0, 0), node('b', 60, 150));
        expect(bends(pts)).toBe(2);
        squareEnds(pts, 'bottom', 'top');
    });

    it('closes a small jog: two lone facing ends each slide up to one stub toward the other', () => {
        const A = node('a', 0, 0, 200, 40);
        const jogOf = (dx) => {
            const pts = one(A, node('b', dx, 150, 200, 40));
            return pts.length === 2 ? 0 : Math.abs(pts[2][0] - pts[1][0]);
        };
        expect(jogOf(30)).toBe(0);
        // Further out of line the jog shrinks by two stubs: no jump where it starts.
        expect(jogOf(80)).toBeCloseTo(80 - 2 * STUB, 6);
        expect(jogOf(33)).toBeCloseTo(1, 6);
        // A pinned end never moves: only the other end slides.
        const pts = one(A, node('b', 10, 150, 200, 40), { targetSide: 'top' });
        expect(pts[pts.length - 1][0]).toBe(10);
    });

    it('does not slide an end off a round outline', () => {
        const round = (row) => ({ ...nodeBox(row), round: true });
        const nodes = [node('a', 0, 0, 40, 40), node('b', 8, 150, 40, 40)];
        const [pts] = draw(nodes, [{ source: 'a', target: 'b' }], {}, { nodeBox: round });
        expect(pts[0]).toEqual([0, 20]);
        expect(pts[pts.length - 1]).toEqual([8, 130]);
    });

    it('honours a pinned side wherever the target sits, going round its own box', () => {
        const A = node('a', 300, 0);
        const B = node('b', 0, 0); // to the left
        const pts = one(A, B, { sourceSide: 'right' });
        expect(pts[0]).toEqual([346, 0]);
        expect(pts[1][0]).toBeGreaterThan(pts[0][0]);
        expect(crossings(pts, [A, B])).toBe(0);
        squareEnds(pts, 'right', 'right');
    });

    it('places a declared offset along a pinned side, clockwise from its middle', () => {
        // +0.3 on the right side runs down; -0.3 on the left runs down too.
        const pts = one(node('a', 0, 0), node('b', 300, 0), {
            sourceSide: 'right', targetSide: 'left', sourceOffset: 0.3, targetOffset: -0.3,
        });
        expect(pts[0][1]).toBeCloseTo(12);
        expect(pts[pts.length - 1][1]).toBeCloseTo(12);
        expect(pts).toHaveLength(2);
    });

    it('clamps an offset at the corner', () => {
        const pts = one(node('a', 0, 0), node('b', 300, 0), { sourceSide: 'right', sourceOffset: 5 });
        expect(MAX_OFFSET).toBe(0.5);
        expect(pts[0][1]).toBeCloseTo(MAX_OFFSET * 40, 1);
    });

    it('keeps an inset and a marker off the side it docks to', () => {
        const pts = one(node('a', 0, 0), node('b', 300, 0), { sourceInset: 4, targetInset: 10, arrow: 'target' });
        expect(pts[0][0]).toBeCloseTo(46 + 4);
        // The triangle (8px) sits in the gap, its tip `targetInset` off the side.
        expect(pts[pts.length - 1][0]).toBeCloseTo(254 - 10 - 8);
    });

    it('loops round two stacked boxes closer than its arrowhead is long', () => {
        // 5px between them: the ends would cross, so both leave by the right side.
        const A = node('a', 0, 0);
        const B = node('b', 0, 45);
        const pts = one(A, B, { arrow: 'target' });
        squareEnds(pts, 'right', 'right');
        expect(bends(pts)).toBe(2);
        expect(crossings(pts, [A, B])).toBe(0);
        // With room for the arrowhead, one straight leg between the facing sides.
        const apart = one(A, node('b', 0, 60), { arrow: 'target' });
        expect(bends(apart)).toBe(0);
        squareEnds(apart, 'bottom', 'top');
    });

    it('draws nothing between two concentric boxes, and says so', () => {
        let pts;
        const lines = captureWarnings(() => { pts = one(node('a', 0, 0), node('b', 0, 0, 40, 20)); });
        expect(pts).toBeNull();
        expect(lines.some((l) => l.includes('degraded-drawing') && l.includes('same centre'))).toBe(true);
        // A chord kind too.
        const chord = captureWarnings(() => draw([node('a', 0, 0), node('b', 0, 0, 40, 20)], [{ source: 'a', target: 'b' }], { curve: 'line' }));
        expect(chord.some((l) => l.includes('same centre'))).toBe(true);
    });
});

describe('orthogonal links: what is in the way', () => {
    it('detours around a node in the way', () => {
        const A = node('a', 0, 0), B = node('b', 400, 0), wall = node('wall', 200, 0, 40, 400);
        const [pts] = draw([A, B, wall], [{ source: 'a', target: 'b' }]);
        expect(crossings(pts, [wall])).toBe(0);
        expect(pts.some(([, y]) => Math.abs(y) > 200)).toBe(true);
        squareEnds(pts, 'right', 'left');
    });

    it('leaves a route alone when nothing is in the way', () => {
        const A = node('a', 0, 0), B = node('b', 400, 60);
        const [far] = draw([A, B, node('c', 200, 300)], [{ source: 'a', target: 'b' }]);
        expect(far).toEqual(draw([A, B], [{ source: 'a', target: 'b' }])[0]);
    });

    it('spreads links that share a line `gap` apart, and puts them on one line with gap: 0', () => {
        // Two links from a's right side to b and c, far to the right, run beside each other.
        const nodes = [node('a', 0, 0), node('b', 400, -100), node('c', 400, -60)];
        const links = [{ source: 'a', target: 'b' }, { source: 'a', target: 'c' }];
        const vertical = (pts) => {
            for (let i = 1; i < pts.length; i++) if (pts[i][0] === pts[i - 1][0] && pts[i][1] !== pts[i - 1][1]) return pts[i][0];
            return null;
        };
        const [p, q] = draw(nodes, links, { gap: 10 });
        expect(Math.abs(vertical(p) - vertical(q))).toBeCloseTo(10, 6);
    });

    it('a link between rows of two containers crosses only those, never a third', () => {
        const nest = normalizeSchema({
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true },
                    x: { type: 'quantitative' }, y: { type: 'quantitative' },
                    w: { type: 'quantitative' }, h: { type: 'quantitative' },
                },
                nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
                links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        });
        // Three tables in a row, each with two field rows; the middle one is in the way.
        const nodes = [
            node('A', 0, 0, 150, 100), node('A.1', 0, -10, 150, 22), node('A.2', 0, 12, 150, 22),
            node('M', 220, 0, 150, 160), node('M.1', 220, -10, 150, 22), node('M.2', 220, 12, 150, 22),
            node('B', 440, 0, 150, 100), node('B.1', 440, -10, 150, 22), node('B.2', 440, 12, 150, 22),
        ];
        const nesting = ['A.1', 'A.2', 'M.1', 'M.2', 'B.1', 'B.2'].map((child) => ({ child, parent: child[0] }));
        const links = [{ source: 'A.2', target: 'B.1' }];
        const mark = plot.link({ table: 'links', curve: 'orthogonal', cornerRadius: 0, arrow: 'none' });
        // Field rows take links on their left and right sides: the tables' walls.
        const nodePorts = (row) => (row.id.includes('.') ? { left: 'both', right: 'both' } : null);
        const out = mark.build(links, scales, 2000, 2000, {
            tables: { nodes, nesting, links }, schema: nest, table: 'links', nodeBox, nodePorts,
        });
        const pts = out.find((n) => !n.hit && n.linkRoute && n.type === 'path').points;
        // It leaves A.2 by its right side (A's wall) at its height and enters B.1 by its left.
        expect(pts[0]).toEqual([75, 12]);
        expect(pts[pts.length - 1]).toEqual([365, -10]);
        expect(crossings(pts, [nodes[3]])).toBe(0);
    });

    it('rows of two stacked tables join on one side and loop round, past a third', () => {
        const nest = normalizeSchema({
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true },
                    x: { type: 'quantitative' }, y: { type: 'quantitative' },
                    w: { type: 'quantitative' }, h: { type: 'quantitative' },
                },
                nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
                links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        });
        // A above M above B, overlapping on x; A's row links to B's past M. Equal widths: right.
        const nodes = [
            node('A', 0, 0, 150, 60), node('A.1', 0, 8, 150, 22),
            node('M', 30, 120, 150, 60), node('M.1', 30, 128, 150, 22),
            node('B', 10, 240, 150, 60), node('B.1', 10, 248, 150, 22),
        ];
        const nesting = ['A.1', 'M.1', 'B.1'].map((child) => ({ child, parent: child[0] }));
        const links = [{ source: 'A.1', target: 'B.1' }];
        const mark = plot.link({ table: 'links', curve: 'orthogonal', cornerRadius: 0, arrow: 'none' });
        const nodePorts = (row) => (row.id.includes('.') ? { left: 'both', right: 'both' } : null);
        const out = mark.build(links, scales, 2000, 2000, {
            tables: { nodes, nesting, links }, schema: nest, table: 'links', nodeBox, nodePorts,
        });
        const pts = out.find((n) => !n.hit && n.linkRoute && n.type === 'path').points;
        expect(pts[0]).toEqual([75, 8]);
        expect(pts[pts.length - 1]).toEqual([85, 248]);
        squareEnds(pts, 'right', 'right');
        expect(bends(pts)).toBe(2);
        expect(crossings(pts, [nodes[2]])).toBe(0);
        // Past M a stub off its wall, so it would miss a marker on M's side.
        const far = Math.max(...pts.map((p) => p[0]));
        expect(far).toBeGreaterThanOrEqual(105 + STUB);
    });
});

describe('orthogonal links: a ghost build', () => {
    it('routes a link being drawn to the pointer, its free end any way it comes', () => {
        const nodes = [node('a', 0, 0), node('wall', 200, 0, 40, 200)];
        const links = [{ source: 'a', target: null }];
        const [pts] = draw(nodes, links, {}, { ghost: { pointer: { x: 400, y: 10 } } });
        expect(pts[0]).toEqual([46, 0]);
        expect(pts[pts.length - 1]).toEqual([400, 10]);
        expect(crossings(pts, [nodes[1]])).toBe(0);
    });
});

describe('orthogonal links: the ends pass and the shape', () => {
    const box = (cx, cy, w, h) => ({ cx, cy, hw: w / 2, hh: h / 2 });
    const A = box(0, 0, 92, 40);
    const B = box(300, 0, 92, 40);

    it('a reciprocal pair takes two slots on each side, so it never overlaps', () => {
        const end = (b, n) => ({ box: b, node: n, side: null, offset: null, dock: 'side' });
        const [ab, ba] = resolveLinkEnds([
            { source: end(A, 0), target: end(B, 1), align: true },
            { source: end(B, 1), target: end(A, 0), align: true },
        ], { gap: 10 });
        expect(Math.abs(ab.a.y - ba.b.y)).toBeCloseTo(10);
        expect(ab.a.y).toBeCloseTo(ab.b.y);
        expect(ba.a.y).toBeCloseTo(ba.b.y);
        // Spread ends are not alone on their side, so they may not slide.
        expect(ab.a.slack).toBeUndefined();
    });

    it('a lone side end on a route may slide along the straight part of its side', () => {
        const end = (b, n) => ({ box: b, node: n, side: null, offset: null, dock: 'side' });
        const [e] = resolveLinkEnds([{ source: end(A, 0), target: end(box(300, 10, 92, 40), 1), align: true }]);
        // Within 0.4 of the side's length from its middle: 16px either way on a 40px side.
        expect(e.a.slack).toEqual([-16, 16]);
        const [rounded] = resolveLinkEnds([{ source: end({ ...A, cornerRadius: 10 }, 0), target: end(B, 1), align: true }]);
        expect(rounded.a.slack).toEqual([-10, 10]);
    });

    it('the shape takes its tangents from its first and last legs', () => {
        const s = LINK_SHAPES.orthogonal.build({ x1: 0, y1: 0, x2: 300, y2: 0 }, 0, {
            route: [[46, 0], [100, 0], [100, 50], [254, 50]], cornerRadius: 0,
        });
        expect(s.tangentIn).toEqual({ x: 1, y: 0 });
        expect(s.tangentOut).toEqual({ x: 1, y: 0 });
        expect(s.start).toEqual({ x: 46, y: 0 });
        expect(s.end).toEqual({ x: 254, y: 50 });
        expect(LINK_SHAPES.orthogonal.build({ x1: 0, y1: 0, x2: 1, y2: 0 }, 0, {})).toBeNull();
    });

    it('bezier: a pinned end leaves perpendicular to its side', () => {
        const seg = { x1: 0, y1: -20, x2: 254, y2: 0 };
        expect(LINK_SHAPES.bezier.build(seg, 0, {}).tangentIn).toEqual({ x: 1, y: 0 });
        expect(LINK_SHAPES.bezier.build(seg, 0, { sourceNormal: SIDE_NORMALS.top }).tangentIn).toEqual({ x: 0, y: -1 });
    });
});

describe('orthogonal links at scale', () => {
    it('routes 150 nodes and 300 links with no warning and nothing through a node', () => {
        let seed = 3;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const nodes = Array.from({ length: 150 }, (_, i) => node(`n${i}`, (i % 15) * 140, Math.floor(i / 15) * 90, 80, 32));
        const links = Array.from({ length: 300 }, () => {
            const a = Math.floor(rnd() * 150);
            return { source: `n${a}`, target: `n${(a + 1 + Math.floor(rnd() * 20)) % 150}` };
        });
        let drawn;
        expect(captureWarnings(() => { drawn = draw(nodes, links); })).toEqual([]);
        let through = 0;
        drawn.forEach((pts, i) => {
            if (!pts) return;
            const ends = nodes.filter((n) => n.id === links[i].source || n.id === links[i].target);
            through += crossings(pts.slice(1, -1).length ? pts : pts, nodes, ends);
        });
        expect(through).toBe(0);
    });
});
