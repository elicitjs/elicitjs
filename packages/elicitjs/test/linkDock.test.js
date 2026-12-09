// Where a link meets a node: on the outline the node mark draws. Every mark that
// can be a node hands its outline over with its box (`nodeBox`), and every end —
// sliding, pinned with an offset, orthogonal, on a side — is docked on it
// (`plot/linkDock.js`). The ends pass (`plot/linkEnds.js`) chooses sides and
// spreads ends that share one.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { dock, dockSide, insideOutline, screenBox, undock } from '../src/plot/linkDock.js';
import { resolveLinkEnds, chooseSide, sidesFacing, flowAxes } from '../src/plot/linkEnds.js';
import { LINK_SIDES, turn } from '../src/plot/linkRouter.js';
import { boxAt } from '../src/plot/nodeBox.js';
import { unitOutline, unitShape } from '../src/plot/shapes.js';

const W = 400;
const identity = {
    encode: (v, f) => (typeof v === 'number' ? v : f),
    range: () => [0, W], domain: () => [0, W], invert: (v) => v, kind: 'continuous', invertible: true,
};
const scales = { x: identity, y: identity };
const schema = normalizeSchema({
    structure: 'network',
    tables: {
        nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});

// A centre node with satellites all the way round it.
const C = { x: 200, y: 200 };
const SATELLITES = 24;
const nodes = [{ id: 'c', ...C }, ...Array.from({ length: SATELLITES }, (_, k) => {
    const a = (k / SATELLITES) * Math.PI * 2 + 0.05;
    return { id: `s${k}`, x: C.x + 150 * Math.cos(a), y: C.y + 150 * Math.sin(a) };
})];
const links = nodes.slice(1).map((n) => ({ source: 'c', target: n.id }));
const xy = { x: { field: 'x' }, y: { field: 'y' } };

/** Distance from p to a polyline closed back on itself. */
function toPolygon(pts, p) {
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)));
    }
    return best;
}

/** Distance from p to the outline a drawn scene node paints. */
function toDrawn(node, p) {
    if (node.type === 'circle') return Math.abs(Math.hypot(p.x - node.cx, p.y - node.cy) - node.r);
    if (node.type === 'path') return toPolygon(node.points, p);
    // An ellipse or a rect, in its own upright frame about its centre.
    const cx = node.type === 'rect' ? node.x + node.width / 2 : node.cx;
    const cy = node.type === 'rect' ? node.y + node.height / 2 : node.cy;
    const l = turn(p.x - cx, p.y - cy, -(node.angle || 0));
    const local = { x: l.x, y: l.y };
    const pts = [];
    if (node.type === 'ellipse') {
        for (let k = 0; k < 2000; k++) {
            const a = (k / 2000) * Math.PI * 2;
            pts.push([node.rx * Math.cos(a), node.ry * Math.sin(a)]);
        }
        return toPolygon(pts, local);
    }
    const hw = node.width / 2;
    const hh = node.height / 2;
    const r = Math.min(node.rx || 0, hw, hh);
    for (const [sx, sy, from] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) {
        for (let k = 0; k <= 200; k++) {
            const a = ((from + (90 * k) / 200) * Math.PI) / 180;
            pts.push([sx * (hw - r) + r * Math.cos(a), sy * (hh - r) + r * Math.sin(a)]);
        }
    }
    return toPolygon(pts, local);
}

/**
 * The centre node as drawn, and where every link from it starts (and, for an
 * arrowhead, where its tip lands).
 * @param {any} marks the node mark (or a glyph's parts) @param {string} drawnId the part that draws the body
 */
function harness(marks, drawnId, linkOpts) {
    const parts = [].concat(marks);
    const host = parts.find((m) => typeof m.nodeBox === 'function' && !m.labelBox);
    const drawer = parts.find((m) => m.id === drawnId) || host;
    const drawn = drawer.build(nodes, scales, W, W).find((n) => n.index === 0 && !n.hit);
    const nodeBox = (row, i, rows) => host.nodeBox(row, i, rows, scales, W, W);
    const out = plot.link({ arrow: false, ...linkOpts }).build(links, scales, W, W, {
        tables: { nodes, links }, schema, table: 'links', nodeBox,
    });
    const bodies = out.filter((n) => n.type === 'path' && !n.hit && n.points && n.fill === 'none');
    const tips = out.filter((n) => n.type === 'path' && n.fill !== 'none' && n.closed);
    return { drawn, starts: bodies.map((b) => ({ x: b.points[0][0], y: b.points[0][1] })), bodies, tips };
}

const NODES = {
    'point (round)': () => [plot.point({ channels: { ...xy, size: { value: 18 } } })],
    'point (square)': () => [plot.point({ shape: 'square', channels: { ...xy, size: { value: 18 } } })],
    ellipse: () => [plot.ellipse({ channels: { ...xy, rx: { value: 34 }, ry: { value: 16 } } })],
    'turned ellipse': () => [plot.ellipse({ channels: { ...xy, rx: { value: 34 }, ry: { value: 16 }, angle: { value: 35 } } })],
    rect: () => [plot.rect({ channels: { ...xy, width: { value: 70 }, height: { value: 36 } } })],
    'rect with cornerRadius': () => [plot.rect({ channels: { ...xy, width: { value: 70 }, height: { value: 36 }, cornerRadius: { value: 14 } } })],
    'turned rect': () => [plot.rect({ channels: { ...xy, width: { value: 70 }, height: { value: 36 }, cornerRadius: { value: 6 }, angle: { value: 25 } } })],
    'shape: triangle': () => [plot.shape({ symbol: 'triangle', channels: { ...xy, size: { value: 24 } } })],
    'shape: star': () => [plot.shape({ symbol: 'star', channels: { ...xy, size: { value: 26 } } })],
    'shape: diamond': () => [plot.shape({ symbol: 'diamond', channels: { ...xy, size: { value: 22 } } })],
    'shape: cross': () => [plot.shape({ symbol: 'cross', channels: { ...xy, size: { value: 22 } } })],
    'shape: circle': () => [plot.shape({ symbol: 'circle', channels: { ...xy, size: { value: 20 } } })],
    'turned triangle': () => [plot.shape({ symbol: 'triangle', channels: { ...xy, size: { value: 24 }, angle: { value: 20 } } })],
    sticker: () => [].concat(plot.sticker({ channels: { ...xy, text: { field: 'id' } } })),
    'face (a box-mode composite)': () => [].concat(plot.face({ channels: { ...xy, size: { value: 26 } } })),
};
const DRAWN = { sticker: 'sticker/body', 'face (a box-mode composite)': 'face/head' };

const KINDS = {
    sliding: { curve: 'line', curvature: 0 },
    'pinned with an offset': { curve: 'bezier', curvature: 0, sourceSide: 'top', sourceOffset: 0.3 },
    'pinned at the far corner': { curve: 'line', curvature: 0, sourceSide: 'right', sourceOffset: -0.5 },
    'on a side (spread)': { curve: 'line', curvature: 0, dock: 'side' },
    orthogonal: { curve: 'orthogonal', cornerRadius: 0 },
};

describe('every end lies on the drawn outline', () => {
    for (const [name, make] of Object.entries(NODES)) {
        for (const [kind, opts] of Object.entries(KINDS)) {
            it(`${name}, ${kind}`, () => {
                const { drawn, starts } = harness(make(), DRAWN[name], opts);
                expect(drawn).toBeTruthy();
                expect(starts).toHaveLength(SATELLITES);
                const worst = Math.max(...starts.map((p) => toDrawn(drawn, p)));
                expect(worst).toBeLessThan(0.5);
            });
        }
    }

    it('an arrowhead\'s tip lands on the outline', () => {
        const { drawn, tips } = harness(NODES['shape: triangle'](), null, { curve: 'line', curvature: 0, arrow: 'source' });
        expect(tips).toHaveLength(SATELLITES);
        // The tip is the triangle's first point.
        const worst = Math.max(...tips.map((t) => toDrawn(drawn, { x: t.points[0][0], y: t.points[0][1] })));
        expect(worst).toBeLessThan(0.5);
    });

    it('`top` on a triangle is its apex, and an offset on a circle lands on the arc', () => {
        const tri = { cx: 0, cy: 0, hw: 20, hh: 20, outline: [[0, -17], [20, 17], [-20, 17]] };
        expect(dock(tri, { side: 'top' }, { x: 0, y: 0 })).toMatchObject({ x: 0, y: -17, side: 'top' });
        const circle = { cx: 0, cy: 0, hw: 10, hh: 10, round: true };
        const p = dock(circle, { side: 'top', offset: 0.3 }, { x: 0, y: 0 });
        expect(Math.hypot(p.x, p.y)).toBeCloseTo(10, 6);
        expect(p.x).toBeCloseTo(6, 6);
    });

    it('clamps an offset past the outline\'s reach on that side to it', () => {
        // A diamond's top reaches across its whole width; a narrow polygon does not.
        const narrow = { cx: 0, cy: 0, hw: 20, hh: 20, outline: [[-5, -20], [5, -20], [5, 20], [-5, 20]] };
        const p = dockSide(narrow, 'top', 18);
        expect(p.x).toBeCloseTo(5, 1);
        expect(p.y).toBeCloseTo(-20, 6);
    });

    it('docks a turned node on its screen outline for a route on the screen\'s axes', () => {
        const box = { cx: 0, cy: 0, hw: 30, hh: 10, angle: 45 };
        const s = screenBox(box);
        expect(s.angle).toBeUndefined();
        const p = dock(s, { side: 'right' }, { x: 0, y: 0 });
        // Level with the centre, the turned box's edge is 10·√2 out (not the box's 30).
        expect(s.hw).toBeCloseTo(40 / Math.SQRT2, 6);
        expect(p.y).toBeCloseTo(0, 6);
        expect(p.x).toBeCloseTo(10 * Math.SQRT2, 6);
    });
});

describe('a body drop lands inside the outline, not the box', () => {
    const tri = { cx: 100, cy: 100, hw: 20, hh: 20, outline: [[0, -17], [20, 17], [-20, 17]] };
    const rule = () => tri;

    it('a point in the empty corner of a triangle\'s square is not on it', () => {
        expect(insideOutline(tri, { x: 85, y: 85 })).toBe(false);
        expect(boxAt({ x: 85, y: 85 }, [{}], rule, { outline: true })).toBeNull();
        // Its box alone would take it.
        expect(boxAt({ x: 85, y: 85 }, [{}], rule)).toBe(0);
    });

    it('a point inside the triangle is', () => {
        expect(boxAt({ x: 100, y: 105 }, [{}], rule, { outline: true })).toBe(0);
    });

    it('a rounded corner and a circle cut their corners off too', () => {
        expect(insideOutline({ cx: 0, cy: 0, hw: 20, hh: 20, cornerRadius: 10 }, { x: 19, y: 19 })).toBe(false);
        expect(insideOutline({ cx: 0, cy: 0, hw: 20, hh: 20, cornerRadius: 10 }, { x: 19, y: 0 })).toBe(true);
        expect(insideOutline({ cx: 0, cy: 0, hw: 20, hh: 20, round: true }, { x: 15, y: 15 })).toBe(false);
    });
});

const box = (cx, cy, w = 60, h = 40) => ({ cx, cy, hw: w / 2, hh: h / 2 });

describe('the side that faces the other node', () => {
    it('is the side the two boxes are apart on', () => {
        const A = box(0, 0);
        expect(chooseSide(A, box(200, 10), LINK_SIDES)).toBe('right');
        expect(chooseSide(A, box(-200, -10), LINK_SIDES)).toBe('left');
        expect(chooseSide(A, box(10, 150), LINK_SIDES)).toBe('bottom');
        expect(chooseSide(A, box(-20, -150), LINK_SIDES)).toBe('top');
    });

    it('prefers the facing side on the other axis when that one is not allowed', () => {
        expect(chooseSide(box(0, 0), box(200, 80), ['top', 'bottom'])).toBe('bottom');
        expect(sidesFacing(box(0, 0), box(200, 80))).toEqual(['right', 'bottom', 'top', 'left']);
    });

    it('goes round two boxes with no room between them for a route', () => {
        const A = box(0, 0);
        // 5px between two stacked boxes, and the route's ends need 8: both take the right side.
        expect(sidesFacing(A, box(0, 45), null, 8)[0]).toBe('right');
        expect(sidesFacing(box(0, 45), A, null, 8)[0]).toBe('right');
        // Side by side, the bottom.
        expect(sidesFacing(A, box(65, 0), null, 8)[0]).toBe('bottom');
        // Overlapping a little counts as no room, whatever the ends need.
        expect(sidesFacing(A, box(0, 38), null, 0)[0]).toBe('right');
        // Room enough: the facing sides, as with no route.
        expect(sidesFacing(A, box(0, 48), null, 8)[0]).toBe('bottom');
        expect(sidesFacing(A, box(0, 45))[0]).toBe('bottom');
    });

    it('keeps the facing rule where one box holds the centre of the other', () => {
        const container = box(0, 0, 300, 200);
        const inside = box(120, 0, 40, 40);
        expect(sidesFacing(container, inside, null, 8)).toEqual(sidesFacing(container, inside));
        expect(sidesFacing(inside, container, null, 8)).toEqual(sidesFacing(inside, container));
    });

    it('flips no more than four times as a node orbits another', () => {
        for (const flow of [null, 'x', 'y']) {
            const A = box(0, 0);
            let flips = 0;
            let last = null;
            for (let k = 0; k <= 720; k++) {
                const a = (k / 720) * Math.PI * 2;
                const side = chooseSide(A, box(130 * Math.cos(a), 130 * Math.sin(a)), LINK_SIDES, flow);
                if (last && side !== last) flips++;
                last = side;
            }
            expect(flips).toBeLessThanOrEqual(4);
        }
    });

    it('gives a left-to-right layered drawing right and left ends, without pinning', () => {
        // Three ranks 120px apart; the middle rank fans out well past the first.
        const ranks = [[box(0, 150)], [box(120, 0), box(120, 150), box(120, 300)], [box(240, 60), box(240, 240)]];
        const end = (b, node) => ({ box: b, node, dock: 'side' });
        const ids = new Map(ranks.flat().map((b, i) => [b, i]));
        const input = [];
        for (let r = 0; r < ranks.length - 1; r++) {
            for (const a of ranks[r]) for (const b of ranks[r + 1]) input.push({ source: end(a, ids.get(a)), target: end(b, ids.get(b)) });
        }
        const ends = resolveLinkEnds(input);
        expect(ends.every((e) => e.a.side === 'right' && e.b.side === 'left')).toBe(true);
    });

    it('decides a diagonal by the links at its own two nodes, so a far node moving changes nothing', () => {
        const end = (b, node) => ({ box: b, node, dock: 'side' });
        // A top-down pair: A above B, and a diagonal A -> C wider than it is tall.
        const A = box(0, 0), B = box(0, 120), C = box(260, 160);
        // Far away, D and E: side by side, then one above the other.
        const sides = (d, e) => {
            const input = [
                { source: end(A, 0), target: end(B, 1) },
                { source: end(A, 0), target: end(C, 2) },
                { source: end(D0, 3), target: end(d, 4) },
                { source: end(D0, 3), target: end(e, 5) },
            ];
            const ends = resolveLinkEnds(input);
            return [ends[1].a.side, ends[1].b.side];
        };
        const D0 = box(900, 900);
        const across = sides(box(1100, 900), box(1300, 900));
        const down = sides(box(900, 1100), box(900, 1300));
        // A's other link runs down, so the diagonal leaves A's bottom, whatever D's links do.
        expect(across).toEqual(['bottom', 'top']);
        expect(down).toEqual(across);
        expect(flowAxes([{ source: end(A, 0), target: end(B, 1) }, { source: end(A, 0), target: end(C, 2) }])[1]).toBe('y');
    });

    it('gives a top-down one bottom and top ends', () => {
        const ranks = [[box(150, 0)], [box(0, 120), box(150, 120), box(300, 120)]];
        const end = (b, node) => ({ box: b, node, dock: 'side' });
        const input = ranks[1].map((b, i) => ({ source: end(ranks[0][0], 0), target: end(b, i + 1) }));
        const ends = resolveLinkEnds(input);
        expect(ends.every((e) => e.a.side === 'bottom' && e.b.side === 'top')).toBe(true);
    });
});

describe('ends sharing a side are spread', () => {
    const end = (b, node, extra = {}) => ({ box: b, node, dock: 'side', ...extra });
    const A = box(0, 0, 60, 60);

    it('`gap` px apart, centred on the side, in the order of the other ends', () => {
        const others = [box(200, 40), box(200, -40), box(200, 0)];
        const ends = resolveLinkEnds(others.map((b, i) => ({ source: end(A, 0), target: end(b, i + 1) })), { gap: 10 });
        const ys = ends.map((e) => e.a.y);
        expect(ends.every((e) => e.a.side === 'right' && e.a.x === 30)).toBe(true);
        // The link to the highest node leaves highest, so none cross by the node.
        expect(ys[1]).toBeCloseTo(-10);
        expect(ys[2]).toBeCloseTo(0);
        expect(ys[0]).toBeCloseTo(10);
    });

    it('parallel curves take the slots they fan toward, so they never cross by a node', () => {
        const B = box(200, 0, 60, 60);
        // Row 0 bows down (+y), row 1 bows up: row 1 takes the upper slot at both ends.
        const ends = resolveLinkEnds([
            { source: end(A, 0), target: end(B, 1), bow: 0.2 },
            { source: end(A, 0), target: end(B, 1), bow: -0.2 },
        ], { gap: 10 });
        expect(ends[1].a.y).toBeLessThan(ends[0].a.y);
        expect(ends[1].b.y).toBeLessThan(ends[0].b.y);
        // Reversed rows and the opposite bows fan the same way.
        const back = resolveLinkEnds([
            { source: end(B, 1), target: end(A, 0), bow: -0.2 },
            { source: end(B, 1), target: end(A, 0), bow: 0.2 },
        ], { gap: 10 });
        expect(back[1].a.y).toBeLessThan(back[0].a.y);
    });

    it('compresses to fit a short side', () => {
        const others = Array.from({ length: 8 }, (_, i) => box(200, -70 + i * 20));
        const ends = resolveLinkEnds(others.map((b, i) => ({ source: end(A, 0), target: end(b, i + 1) })), { gap: 10 });
        const ys = ends.map((e) => e.a.y).sort((p, q) => p - q);
        // Within 0.4 of the 60px side from its middle: ±24.
        expect(ys[0]).toBeGreaterThanOrEqual(-24 - 1e-9);
        expect(ys[7]).toBeLessThanOrEqual(24 + 1e-9);
        expect(ys[1] - ys[0]).toBeCloseTo(48 / 7);
    });

    it('`gap: 0` puts them on one point, and an explicit offset is kept as written', () => {
        const others = [box(200, 40), box(200, -40)];
        const one = resolveLinkEnds(others.map((b, i) => ({ source: end(A, 0), target: end(b, i + 1) })), { gap: 0 });
        expect(one[0].a.y).toBe(one[1].a.y);
        const kept = resolveLinkEnds([
            { source: end(A, 0, { offset: 0.25 }), target: end(others[0], 1) },
            { source: end(A, 0), target: end(others[1], 2) },
        ], { gap: 10 });
        expect(kept[0].a.y).toBeCloseTo(15);
        expect(kept[1].a.y).toBeCloseTo(0);
    });

    it('two links into one side of a circle end at different points, both on the circle', () => {
        const dot = { cx: 0, cy: 0, hw: 20, hh: 20, round: true };
        const ends = resolveLinkEnds([
            { source: end(box(-200, -60), 1), target: end(dot, 0) },
            { source: end(box(-200, 60), 2), target: end(dot, 0) },
        ]);
        expect(ends[0].b.side).toBe('left');
        expect(Math.abs(ends[0].b.y - ends[1].b.y)).toBeCloseTo(10, 1);
        for (const e of ends) expect(Math.hypot(e.b.x, e.b.y)).toBeCloseTo(20, 6);
    });
});

describe('undock: a point on the outline back to its side and offset', () => {
    const KINDS = {
        box: { cx: 50, cy: 40, hw: 60, hh: 30 },
        rounded: { cx: 50, cy: 40, hw: 60, hh: 30, cornerRadius: 12 },
        ellipse: { cx: 50, cy: 40, hw: 60, hh: 30, round: true },
        triangle: { cx: 50, cy: 40, hw: 40, hh: 35, outline: [[0, -35], [40, 35], [-40, 35]] },
        diamond: { cx: 50, cy: 40, hw: 40, hh: 30, outline: [[0, -30], [40, 0], [0, 30], [-40, 0]] },
    };
    const OFFSETS = [-0.45, -0.3, -0.25, -0.1, 0, 0.1, 0.2, 0.25, 0.4];

    for (const [name, base] of Object.entries(KINDS)) {
        for (const angle of [0, 30]) {
            const box = angle ? { ...base, angle } : base;
            it(`${name}${angle ? ', turned' : ''}: dock(undock(p)) is p, and undock(dock(s)) docks at the same point`, () => {
                for (const side of LINK_SIDES) {
                    for (const offset of OFFSETS) {
                        const p = dock(box, { side, offset }, { x: 0, y: 0 });
                        const u = undock(box, p);
                        expect(u).not.toBeNull();
                        expect(u.distance).toBeLessThan(1e-6);
                        expect(Math.hypot(u.x - p.x, u.y - p.y)).toBeLessThan(1e-6);
                        const back = dock(box, { side: u.side, offset: u.offset }, { x: 0, y: 0 });
                        expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(1e-6);
                    }
                }
            });
        }
    }

    it('keeps the side and offset of a point away from the corners', () => {
        const box = KINDS.rounded;
        for (const side of LINK_SIDES) {
            for (const offset of [-0.2, 0, 0.15]) {
                const u = undock(box, dock(box, { side, offset }, { x: 0, y: 0 }));
                expect(u.side).toBe(side);
                expect(u.offset).toBeCloseTo(offset, 9);
            }
        }
    });

    it('finds the outline from a point just inside or outside it', () => {
        const box = KINDS.box;
        const out = undock(box, { x: 50 + 60 + 5, y: 40 + 15 });
        expect(out).toMatchObject({ side: 'right', x: 110, y: 55 });
        expect(out.offset).toBeCloseTo(0.25, 9);
        expect(out.distance).toBeCloseTo(5, 9);
        const inside = undock(box, { x: 50 - 20, y: 40 - 30 + 3 });
        expect(inside).toMatchObject({ side: 'top', x: 30, y: 10 });
        expect(inside.distance).toBeCloseTo(3, 9);
        // Offered only the left side, a point by the right one still docks on the left.
        expect(undock(box, { x: 112, y: 40 }, ['left']).side).toBe('left');
    });

    it('on a concave star, finds the nearest point near every edge, and docks back on it', () => {
        const pts = unitOutline(unitShape('star')).map(([x, y]) => [x * 40, y * 40]);
        const box = {
            cx: 0, cy: 0,
            hw: Math.max(...pts.map((p) => Math.abs(p[0]))),
            hh: Math.max(...pts.map((p) => Math.abs(p[1]))),
            outline: pts,
        };
        const nearest = (q) => {
            let best = Infinity;
            pts.forEach((a, i) => {
                const b = pts[(i + 1) % pts.length];
                const dx = b[0] - a[0], dy = b[1] - a[1];
                const t = Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / (dx * dx + dy * dy)));
                best = Math.min(best, Math.hypot(a[0] + dx * t - q.x, a[1] + dy * t - q.y));
            });
            return best;
        };
        pts.forEach((a, i) => {
            const b = pts[(i + 1) % pts.length];
            let nx = b[1] - a[1], ny = a[0] - b[0];
            const len = Math.hypot(nx, ny);
            for (const t of [0.2, 0.5, 0.8]) {
                const mx = a[0] + (b[0] - a[0]) * t, my = a[1] + (b[1] - a[1]) * t;
                const out = nx * mx + ny * my < 0 ? -1 : 1;
                for (const off of [3, -3]) {
                    const q = { x: mx + (out * off * nx) / len, y: my + (out * off * ny) / len };
                    const u = undock(box, q);
                    expect(u.distance - nearest(q)).toBeLessThan(0.05);
                    const back = dock(box, { side: u.side, offset: u.offset }, { x: 0, y: 0 });
                    expect(Math.hypot(back.x - u.x, back.y - u.y)).toBeLessThan(1e-6);
                }
            }
        });
    });
});
