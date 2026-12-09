// The orthogonal link router is pure geometry — boxes and resolved ends in, a
// polyline out — so its rules are checked here without a chart. The ends come
// from the ends pass (`resolveLinkEnds`), as `link` resolves them: an unpinned end
// sits on the side facing the other node; a pinned end sits on its side; a route
// that crosses a node is repaired on the grid.
import { describe, it, expect } from 'vitest';
import {
    routeOrthogonal, routingGrid, legCrossesBox, SIDE_NORMALS, MIN_STUB,
} from '../src/plot/linkRouter.js';
import { resolveLinkEnds } from '../src/plot/linkEnds.js';
import { MAX_OFFSET } from '../src/plot/linkDock.js';
import { LINK_SHAPES } from '../src/plot/linkGeometry.js';

const box = (cx, cy, w, h) => ({ cx, cy, hw: w / 2, hh: h / 2 });
const port = (side = null, offset = null) => ({ side, offset });

/** Both ends of A→B as `link` resolves them for an orthogonal curve. */
function endsOf(A, B, opts = {}) {
    const end = (b, node, p) => ({ box: b, node, side: p.side, offset: p.offset, dock: 'side' });
    return resolveLinkEnds([{
        source: end(A, 0, opts.sourcePort || port()),
        target: end(B, 1, opts.targetPort || port()),
        align: true,
    }])[0];
}

/** Route A→B with every box in `others` as an obstacle; `withGrid` enables the detour. */
function route(A, B, others = [], opts = {}) {
    const obstacles = [A, B, ...others];
    const { a, b } = endsOf(A, B, opts);
    return routeOrthogonal({
        source: { box: A, anchor: a },
        target: { box: B, anchor: b },
        sourceGap: opts.sourceGap || 0,
        targetGap: opts.targetGap || 0,
        obstacles,
        grid: opts.withGrid ? routingGrid(obstacles) : undefined,
    });
}

const legs = (pts) => pts.slice(1).map((p, i) => Math.abs(p[0] - pts[i][0]) + Math.abs(p[1] - pts[i][1]));
const bends = (pts) => pts.length - 2;
const dir = (a, b) => ({ x: Math.sign(b[0] - a[0]) || 0, y: Math.sign(b[1] - a[1]) || 0 });

/** The first leg runs along the source normal, the last along the target's. */
function squareEnds(r) {
    const pts = r.points;
    const first = dir(pts[0], pts[1]);
    const last = dir(pts[pts.length - 2], pts[pts.length - 1]);
    const nA = SIDE_NORMALS[r.sourceSide];
    const nB = SIDE_NORMALS[r.targetSide];
    expect(first).toEqual({ x: nA.x || 0, y: nA.y || 0 });
    expect(last).toEqual({ x: -nB.x || 0, y: -nB.y || 0 });
}

/** Does any leg run through a box it does not dock to? Unpadded: the real rectangle. */
function crossings(r, boxes, A, B) {
    const pts = r.points;
    let n = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        for (const b of boxes) {
            if (i === 0 && b === A) continue;
            if (i === pts.length - 2 && b === B) continue;
            if (legCrossesBox(pts[i], pts[i + 1], b, 0)) n++;
        }
    }
    return n;
}

describe('routeOrthogonal: sides follow the geometry', () => {
    it('routes a steep diagonal with a tight gap without a cramped jog', () => {
        // The pair from the bug report: side by side 50px apart, 74px out of line.
        const A = box(208, 580, 254, 60);
        const B = box(491, 506, 207, 57);
        const r = route(A, B);
        expect(r).not.toBeNull();
        expect(bends(r.points)).toBeLessThanOrEqual(2);
        expect(legs(r.points).every((l) => l >= MIN_STUB)).toBe(true);
        squareEnds(r);
    });

    it('joins two near-aligned stacked boxes with one straight leg', () => {
        const A = box(0, 0, 92, 40);
        const B = box(12, 110, 92, 40);
        const r = route(A, B);
        expect(r.points).toHaveLength(2);
        expect(r.sourceSide).toBe('bottom');
        expect(r.targetSide).toBe('top');
        squareEnds(r);
    });

    it('draws a Z between two offset stacked boxes', () => {
        const A = box(0, 0, 92, 40);
        const B = box(60, 150, 92, 40);
        const r = route(A, B);
        expect(bends(r.points)).toBe(2);
        squareEnds(r);
    });

    it('closes a small jog: each end on its side moves up to one stub toward the other', () => {
        const A = box(0, 0, 200, 40);
        const jogOf = (dx) => {
            const r = route(A, box(dx, 150, 200, 40));
            return r.points.length === 2 ? 0 : Math.abs(r.points[2][0] - r.points[1][0]);
        };
        // Both ends start at their sides' middles, so the raw jog is dx; two
        // stubs of it close.
        expect(jogOf(30)).toBe(0);
        expect(jogOf(80)).toBeCloseTo(80 - 2 * MIN_STUB, 6);
        // A pinned end never moves: only the other end absorbs.
        const r = route(A, box(10, 150, 200, 40), [], { targetPort: port('top') });
        expect(r.points[r.points.length - 1][0]).toBe(10);
    });

    it('honours a pinned side wherever the target sits, going round its own box', () => {
        const A = box(300, 0, 92, 40);
        const B = box(0, 0, 92, 40); // to the LEFT
        // The plain same-side route would run straight back through A; the grid
        // repair (always present in a chart) takes it around.
        const r = route(A, B, [], { sourcePort: port('right'), withGrid: true });
        expect(r.sourceSide).toBe('right');
        expect(r.points[0]).toEqual([A.cx + A.hw, A.cy]);
        expect(r.points[1][0]).toBeGreaterThan(r.points[0][0]);
        expect(crossings(r, [A, B], A, B)).toBe(0);
        squareEnds(r);
    });

    it('places a declared offset along a pinned edge, clockwise from its midpoint', () => {
        const A = box(0, 0, 92, 40);
        const B = box(300, 0, 92, 40);
        // +0.3 on the right edge runs DOWN; -0.3 on the left edge runs down too,
        // because positive is clockwise around each box.
        const r = route(A, B, [], { sourcePort: port('right', 0.3), targetPort: port('left', -0.3) });
        expect(r.points[0][1]).toBeCloseTo(A.cy + 0.3 * 40);
        expect(r.points[r.points.length - 1][1]).toBeCloseTo(B.cy + 0.3 * 40);
        expect(r.points).toHaveLength(2);
        squareEnds(r);
    });

    it('clamps an offset at the corner', () => {
        const A = box(0, 0, 92, 40);
        const B = box(300, 0, 92, 40);
        const r = route(A, B, [], { sourcePort: port('right', 5) });
        expect(MAX_OFFSET).toBe(0.5);
        expect(r.points[0][1]).toBeCloseTo(A.cy + MAX_OFFSET * 40, 1);
    });

    it('keeps an arrowhead gap off the edge it docks to', () => {
        const A = box(0, 0, 92, 40);
        const B = box(300, 0, 92, 40);
        const r = route(A, B, [], { sourceGap: 4, targetGap: 10 });
        expect(r.points[0][0]).toBeCloseTo(A.cx + A.hw + 4);
        expect(r.points[r.points.length - 1][0]).toBeCloseTo(B.cx - B.hw - 10);
    });

    it('declines two concentric boxes', () => {
        const A = box(0, 0, 92, 40);
        expect(route(A, box(0, 0, 40, 20))).toBeNull();
    });
});

describe('routeOrthogonal: obstacles', () => {
    it('reports a crossing and leaves it when there is no grid', () => {
        const A = box(0, 0, 92, 40);
        const B = box(400, 0, 92, 40);
        const C = box(200, 0, 92, 40);
        expect(route(A, B, [C]).crossings).toBeGreaterThan(0);
    });

    it('detours around a box in the way when given the grid', () => {
        const A = box(0, 0, 92, 40);
        const B = box(400, 0, 92, 40);
        const wall = box(200, 0, 40, 400);
        const r = route(A, B, [wall], { withGrid: true });
        expect(r.crossings).toBe(0);
        expect(crossings(r, [A, B, wall], A, B)).toBe(0);
        expect(r.points.some(([, y]) => Math.abs(y) > 200)).toBe(true);
        squareEnds(r);
    });

    it('leaves a route alone when nothing is in the way, grid or not', () => {
        const A = box(0, 0, 92, 40);
        const B = box(400, 60, 92, 40);
        const C = box(200, 300, 92, 40);
        expect(route(A, B, [C], { withGrid: true }).points).toEqual(route(A, B, [C]).points);
    });

    it('falls back to the plain route when the boxes overlap and no path exists', () => {
        const A = box(0, 0, 92, 40);
        const B = box(30, 10, 92, 40);
        const r = route(A, B, [], { withGrid: true });
        expect(r).not.toBeNull();
        expect(r.points).toEqual(route(A, B).points);
    });
});

describe('routingGrid', () => {
    it('has a line at every padded edge and the midline of every gap', () => {
        const g = routingGrid([box(0, 0, 100, 40), box(300, 0, 100, 40)], 8);
        expect(g.xs).toEqual([-58, 0, 58, 150, 242, 300, 358]);
        expect(g.ys).toEqual([-28, 0, 28]);
    });
});

describe('LINK_SHAPES', () => {
    const A = box(0, 0, 92, 40);
    const B = box(300, 0, 92, 40);
    const shape = (ends, extra = {}) => LINK_SHAPES.orthogonal.build({ x1: 0, y1: 0, x2: 300, y2: 0 }, 0, {
        source: A, target: B, sourceAnchor: ends.a, targetAnchor: ends.b, cornerRadius: 0, ...extra,
    });

    it('orthogonal: a reciprocal pair takes two slots on each side, so it never overlaps', () => {
        const end = (b, node) => ({ box: b, node, side: null, offset: null, dock: 'side' });
        const [ab, ba] = resolveLinkEnds([
            { source: end(A, 0), target: end(B, 1), align: true },
            { source: end(B, 1), target: end(A, 0), align: true },
        ], { gap: 10 });
        expect(Math.abs(ab.a.y - ba.b.y)).toBeCloseTo(10);
        // The same link stays level: each one's two ends share a slot height.
        expect(ab.a.y).toBeCloseTo(ab.b.y);
        expect(ba.a.y).toBeCloseTo(ba.b.y);
    });

    it('orthogonal: reports the sides it leaves by as its tangents', () => {
        const s = shape(endsOf(A, B));
        expect(s.tangentIn).toEqual({ x: 1, y: 0 });
        expect(s.tangentOut).toEqual({ x: 1, y: 0 });
        expect(s.start).toEqual({ x: 46, y: 0 });
        expect(s.end).toEqual({ x: 254, y: 0 });
    });

    it('orthogonal: leaves by a pinned side', () => {
        const s = shape(endsOf(A, B, { sourcePort: port('top') }));
        expect(s.tangentIn).toEqual({ x: 0, y: -1 });
        expect(s.start).toEqual({ x: 0, y: -20 });
    });

    it('bezier: a pinned end leaves perpendicular to its edge', () => {
        const seg = { x1: 0, y1: -20, x2: 254, y2: 0 };
        const free = LINK_SHAPES.bezier.build(seg, 0, {});
        const pinned = LINK_SHAPES.bezier.build(seg, 0, { sourceNormal: SIDE_NORMALS.top });
        expect(free.tangentIn).toEqual({ x: 1, y: 0 });
        expect(pinned.tangentIn).toEqual({ x: 0, y: -1 });
    });
});
