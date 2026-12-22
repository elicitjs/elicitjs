// The orthogonal router and its spreading are pure geometry: anchors and boxes in,
// polylines out. These check the shapes, clearance, containers, separation and
// how a route behaves while a node moves.
import { describe, it, expect } from 'vitest';
import { routeLink, routeLinks } from '../src/plot/linkRoutes.ts';

const N = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
const box = (id, cx, cy, hw, hh) => ({ id, cx, cy, hw, hh });
/** A point on a box's side, `off` px along it. */
const at = (b, side, off = 0) => {
    const [nx, ny] = N[side];
    return { x: b.cx + nx * b.hw + (ny ? off : 0), y: b.cy + ny * b.hh + (nx ? off : 0), side };
};
const link = (A, sa, B, sb, extra = {}) => ({ a: at(A, sa), b: at(B, sb), through: [A.id, B.id], ...extra });
/** U, R, D, L per leg. */
const dirs = (pts) => pts.slice(1).map((p, i) => (p[0] > pts[i][0] + 0.01 ? 'R' : p[0] < pts[i][0] - 0.01 ? 'L' : p[1] > pts[i][1] ? 'D' : 'U')).join('');

/** Rule breaks of one route: ends, diagonals, the first and last legs, clearance. */
function problems(route, req, boxes, margin = 8) {
    const out = [];
    const p = route.points;
    const e = p[p.length - 1];
    if (p[0][0] !== req.a.x || p[0][1] !== req.a.y) out.push('start');
    if (e[0] !== req.b.x || e[1] !== req.b.y) out.push('end');
    for (let i = 1; i < p.length; i++) {
        if (Math.abs(p[i][0] - p[i - 1][0]) > 0.01 && Math.abs(p[i][1] - p[i - 1][1]) > 0.01) out.push('diagonal');
    }
    const dir = (a, b) => [Math.sign(Math.round((b[0] - a[0]) * 1e6)), Math.sign(Math.round((b[1] - a[1]) * 1e6))];
    const d0 = dir(p[0], p[1]);
    const n0 = N[req.a.side];
    if (d0[0] !== n0[0] || d0[1] !== n0[1]) out.push('first leg');
    const d1 = dir(p[p.length - 2], e);
    const n1 = N[req.b.side];
    if (d1[0] !== -n1[0] || d1[1] !== -n1[1]) out.push('last leg');
    for (let i = 1; i < p.length; i++) {
        const x0 = Math.min(p[i][0], p[i - 1][0]), x1 = Math.max(p[i][0], p[i - 1][0]);
        const y0 = Math.min(p[i][1], p[i - 1][1]), y1 = Math.max(p[i][1], p[i - 1][1]);
        for (const b of boxes) {
            if (req.through.includes(b.id)) continue;
            const m = margin - 0.5;
            if (x0 < b.cx + b.hw + m && x1 > b.cx - b.hw - m && y0 < b.cy + b.hh + m && y1 > b.cy - b.hh - m) out.push(`near ${b.id}`);
        }
    }
    return out;
}

/** Whether a leg passes through the inside of box b. */
const legsThrough = (pts, b) => pts.slice(1).some((q, i) => {
    const p = pts[i];
    const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
    return x0 < b.cx + b.hw && x1 > b.cx - b.hw && y0 < b.cy + b.hh && y1 > b.cy - b.hh;
});

/** Legs of two routes that cross each other at a right angle, away from their ends. */
function crossCount(P, Q) {
    let n = 0;
    for (let i = 1; i < P.length; i++) {
        for (let k = 1; k < Q.length; k++) {
            const [a, b] = [P[i - 1], P[i]];
            const [c, d] = [Q[k - 1], Q[k]];
            const pv = a[0] === b[0];
            const qv = c[0] === d[0];
            if (pv === qv) continue;
            const [v0, v1, h0, h1] = pv ? [a, b, c, d] : [c, d, a, b];
            const x = v0[0];
            const y = h0[1];
            if (x > Math.min(h0[0], h1[0]) + 0.5 && x < Math.max(h0[0], h1[0]) - 0.5
                && y > Math.min(v0[1], v1[1]) + 0.5 && y < Math.max(v0[1], v1[1]) - 0.5) n++;
        }
    }
    return n;
}

// The largest distance from either polyline to the other: how far a route jumped.
const sample = (pts) => {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const n = Math.max(1, Math.ceil(l / 4));
        for (let k = 0; k <= n; k++) out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / n, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / n]);
    }
    return out;
};
const segDist = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
const toPoly = (p, pts) => pts.slice(1).reduce((m, q, i) => Math.min(m, segDist(p, pts[i], q)), Infinity);
const jump = (p, q) => Math.max(...sample(p).map((s) => toPoly(s, q)), ...sample(q).map((s) => toPoly(s, p)));

/** A seeded scene of boxes on a loose grid and links between them, sides facing. */
function randomScene(seed) {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const boxes = [];
    for (let i = 0; i < 20; i++) {
        if (rnd() < 0.25) continue;
        boxes.push(box(i + 1, (i % 5) * 170 + (rnd() - 0.5) * 20, Math.floor(i / 5) * 120 + (rnd() - 0.5) * 20, 25 + rnd() * 25, 12 + rnd() * 10));
    }
    const used = new Map();
    const reqs = [];
    for (let k = 0; k < 10; k++) {
        const A = boxes[Math.floor(rnd() * boxes.length)];
        const B = boxes[Math.floor(rnd() * boxes.length)];
        if (A === B) continue;
        const [sa, sb] = facing(A, B);
        const end = (b, side) => {
            const n = used.get(b.id + side) || 0;
            used.set(b.id + side, n + 1);
            return at(b, side, (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 8);
        };
        reqs.push({ a: end(A, sa), b: end(B, sb), through: [A.id, B.id], key: String(k) });
    }
    return { boxes, reqs };
}

/** The sides that face, by the larger gap. */
function facing(A, B) {
    const gx = Math.abs(B.cx - A.cx) - A.hw - B.hw;
    const gy = Math.abs(B.cy - A.cy) - A.hh - B.hh;
    if (gx >= gy) return B.cx >= A.cx ? ['right', 'left'] : ['left', 'right'];
    return B.cy >= A.cy ? ['bottom', 'top'] : ['top', 'bottom'];
}

describe('routeLink shapes', () => {
    it('goes straight when the anchors line up', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, 300, 0, 40, 20);
        expect(routeLink(link(A, 'right', B, 'left'), [A, B]).points).toEqual([[40, 0], [260, 0]]);
    });

    it('takes an L when the sides cross', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, 300, 200, 40, 20);
        const r = routeLink(link(A, 'right', B, 'top'), [A, B]);
        expect(dirs(r.points)).toBe('RD');
    });

    it('puts a Z\'s middle leg in the middle of the gap', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, 300, 100, 40, 20);
        const r = routeLink(link(A, 'right', B, 'left'), [A, B]);
        expect(dirs(r.points)).toBe('RDR');
        expect(r.points[1][0]).toBe(150);
    });

    it('turns back with a U when the target is behind', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, -200, 150, 40, 20);
        const r = routeLink(link(A, 'right', B, 'right'), [A, B]);
        expect(dirs(r.points)).toBe('RDL');
        expect(r.crossings).toBe(0);
    });

    it('goes around a box in the way, keeping its margin', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, 400, 0, 40, 20), C = box(3, 200, 0, 30, 30);
        const req = link(A, 'right', B, 'left');
        const r = routeLink(req, [A, B, C]);
        expect(problems(r, req, [A, B, C])).toEqual([]);
        expect(r.crossings).toBe(0);
    });

    it('routes to a free end', () => {
        const A = box(1, 0, 0, 40, 20);
        const req = { a: at(A, 'right'), b: { x: 200, y: 120, side: null }, through: [1] };
        const r = routeLink(req, [A]);
        const p = r.points;
        expect(p[0]).toEqual([40, 0]);
        expect(p[p.length - 1]).toEqual([200, 120]);
        expect(dirs(p)).toBe('RD');
    });

    it('is never silent: no route only for one point, crossings otherwise', () => {
        const A = box(1, 0, 0, 40, 20);
        expect(routeLink({ a: { x: 5, y: 5, side: 'right' }, b: { x: 5, y: 5, side: 'left' } }, [A])).toBeNull();
        // The target sits inside a box the link may not enter.
        const B = box(2, 300, 0, 40, 20), W = box(3, 300, 0, 80, 60);
        const r = routeLink(link(A, 'right', B, 'left'), [A, B, W]);
        expect(r).not.toBeNull();
        expect(r.crossings).toBeGreaterThan(0);
    });

    it('a far box changes nothing', () => {
        const A = box(1, 0, 0, 40, 20), B = box(2, 300, 140, 40, 20), C = box(3, 150, 60, 30, 20);
        const req = link(A, 'right', B, 'left');
        const near = routeLink(req, [A, B, C]);
        const far = routeLink(req, [A, B, C, box(4, 2000, 2000, 50, 50), box(5, -900, 400, 80, 30)]);
        expect(far).toEqual(near);
        const all = routeLinks([req], [A, B, C, box(4, 2000, 2000, 50, 50)]);
        expect(all[0]).toEqual(routeLinks([req], [A, B, C])[0]);
    });
});

describe('routeLink clearance', () => {
    it('keeps every route clear on seeded random scenes', () => {
        let routes = 0;
        const bad = [];
        for (let seed = 1; seed <= 200; seed++) {
            const { boxes, reqs } = randomScene(seed);
            for (const gap of [0, 10]) {
                routeLinks(reqs, boxes, { gap }).forEach((r, i) => {
                    routes++;
                    const p = problems(r, reqs[i], boxes);
                    if (r.crossings) p.push('crossings');
                    if (p.length) bad.push(`seed ${seed} gap ${gap} link ${i}: ${p.join(', ')}`);
                });
            }
        }
        expect(routes).toBeGreaterThan(3000);
        expect(bad).toEqual([]);
    });
});

describe('routeLink continuity', () => {
    // B orbits A. Old router (linkRouter.ts before this rework), as changes of shape /
    // jumps over 12 px / worst jump / frames through a box:
    //   fixed 6/4/126/20, with a bystander 10/8/134/30; facing 12/4/81/0;
    //   free 16/8/119/721.
    const A = box(1, 300, 300, 60, 25);
    const C = box(3, 300, 180, 60, 25);
    const apart = (P, Q) => Math.abs(P.cx - Q.cx) > P.hw + Q.hw + 16 || Math.abs(P.cy - Q.cy) > P.hh + Q.hh + 16;
    function orbit(mode, bystander) {
        let prev = null;
        const stats = { changes: 0, jumps: 0, worst: 0, crossings: 0 };
        for (let k = 0; k <= 720; k++) {
            const t = (k / 720) * Math.PI * 2;
            const B = box(2, 300 + Math.cos(t) * 230, 300 + Math.sin(t) * 170, 60, 25);
            const [sa, sb] = mode === 'fixed' ? ['right', 'left'] : facing(A, B);
            const b = mode === 'free' ? { x: B.cx, y: B.cy, side: null } : at(B, sb);
            const boxes = bystander ? [A, B, C] : [A, B];
            const r = routeLink({ a: at(A, sa), b, through: [1, 2] }, boxes);
            // Frames where B overlaps the bystander can't be clear.
            if (r.crossings && (!bystander || apart(B, C))) stats.crossings++;
            if (prev) {
                if (dirs(prev) !== dirs(r.points)) stats.changes++;
                const j = jump(prev, r.points);
                if (j > 12) stats.jumps++;
                stats.worst = Math.max(stats.worst, j);
            }
            prev = r.points;
        }
        return stats;
    }

    it('pinned sides: no crossings, fewer and smaller jumps than the old router', () => {
        const s = orbit('fixed', false);
        expect(s.crossings).toBe(0);
        expect(s.changes).toBeLessThanOrEqual(6);
        expect(s.jumps).toBeLessThanOrEqual(6);
        expect(s.worst).toBeLessThan(126);
        const by = orbit('fixed', true);
        expect(by.crossings).toBe(0);
        expect(by.changes).toBeLessThanOrEqual(10);
        // A U's far leg keeps a stub (16 px) off the box it wraps, so a flip moves it further.
        expect(by.worst).toBeLessThan(142);
    });

    it('the caller\'s facing sides: a jump only where a side flips', () => {
        const s = orbit('facing', false);
        expect(s.crossings).toBe(0);
        expect(s.changes).toBeLessThanOrEqual(12);
        expect(s.jumps).toBeLessThanOrEqual(4);
        const by = orbit('facing', true);
        expect(by.crossings).toBe(0);
        expect(by.jumps).toBeLessThanOrEqual(8);
    });

    it('a free end never crosses and seldom jumps', () => {
        const s = orbit('free', false);
        expect(s.crossings).toBe(0);
        expect(s.jumps).toBeLessThanOrEqual(4);
        expect(orbit('free', true).crossings).toBe(0);
    });

    it('a detour switches sides once, where the target crosses over', () => {
        const A0 = box(1, 0, 0, 40, 20), C0 = box(3, 200, 0, 40, 40);
        let prev = null;
        const flips = [];
        for (let dy = -6; dy <= 6; dy += 0.25) {
            const B0 = box(2, 400, dy, 40, 20);
            const r = routeLink(link(A0, 'right', B0, 'left'), [A0, B0, C0]);
            if (prev && jump(prev, r.points) > 2) flips.push(dy);
            prev = r.points;
        }
        // Level with A the tie goes up; below it the route goes under.
        expect(flips).toEqual([0.25]);
    });
});

describe('routeLink containers', () => {
    // Rows inside containers: a row's links may cross its own containers' walls.
    const GA = box(10, 100, 200, 100, 110);
    const a1 = box(11, 100, 150, 60, 12);
    const a2 = box(12, 100, 250, 60, 12);
    const GB = box(20, 700, 200, 100, 110);
    const b1 = box(21, 700, 240, 60, 12);
    const GC = box(30, 400, 200, 70, 130);
    const c1 = box(31, 400, 200, 50, 12);
    const boxes = [GA, a1, a2, GB, b1, GC, c1];

    it('rows of A to rows of B cross both walls', () => {
        const r = routeLink({ a: at(a1, 'right'), b: at(b1, 'left'), through: [11, 21, 10, 20] }, [GA, a1, GB, b1]);
        expect(r.crossings).toBe(0);
        expect(r.points[0]).toEqual([160, 150]);
        expect(r.points[r.points.length - 1]).toEqual([640, 240]);
    });

    it('goes around a third container in the way', () => {
        const req = { a: at(a1, 'right'), b: at(b1, 'left'), through: [11, 21, 10, 20] };
        const r = routeLink(req, boxes);
        expect(r.crossings).toBe(0);
        expect(legsThrough(r.points, GC)).toBe(false);
        expect(problems(r, req, boxes)).toEqual([]);
    });

    it('goes round a container that holds neither end when the way round is short', () => {
        const G = { ...box(30, 400, 200, 70, 70), holds: true };
        const inner = box(31, 400, 200, 50, 12);
        const req = { a: at(a1, 'right'), b: at(b1, 'left'), through: [11, 21, 10, 20] };
        const r = routeLink(req, [GA, a1, GB, b1, G, inner], { bounds: { x0: 0, y0: 0, x1: 800, y1: 400 } });
        expect(legsThrough(r.points, G)).toBe(false);
        expect(r.crossings).toBe(0);
    });

    it('crosses a container that spans the way, keeping off what it holds and inside the plot', () => {
        // Top to bottom of the plot: there is no way round inside it.
        const lane = { ...box(30, 400, 200, 70, 200), holds: true };
        const inner = box(31, 400, 200, 50, 12);
        const req = { a: at(a1, 'right'), b: at(b1, 'left'), through: [11, 21, 10, 20] };
        const r = routeLink(req, [GA, a1, GB, b1, lane, inner], { bounds: { x0: 0, y0: 0, x1: 800, y1: 400 } });
        expect(r.crossings).toBe(0);
        expect(legsThrough(r.points, lane)).toBe(true);
        expect(legsThrough(r.points, inner)).toBe(false);
        for (const [x, y] of r.points) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(800);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(400);
        }
    });

    it('a link between two rows of one container stays inside it', () => {
        const r = routeLink({ a: at(a1, 'right'), b: at(a2, 'right'), through: [11, 12, 10] }, boxes);
        expect(r.crossings).toBe(0);
        for (const [x, y] of r.points) {
            expect(x).toBeLessThanOrEqual(GA.cx + GA.hw);
            expect(y).toBeGreaterThanOrEqual(GA.cy - GA.hh);
            expect(y).toBeLessThanOrEqual(GA.cy + GA.hh);
        }
    });
});

describe('routeLinks separation', () => {
    // Three sources on the left, all into one side of a hub: their middle legs share
    // one line until spread.
    const hub = box(9, 400, 100, 50, 60);
    const srcs = [box(1, 0, 0, 40, 15), box(2, 0, 100, 40, 15), box(3, 0, 200, 40, 15)];
    const reqs = srcs.map((s, i) => ({
        a: at(s, 'right'), b: at(hub, 'left', (i - 1) * 20), through: [s.id, 9], key: String(i),
    }));
    const boxes = [hub, ...srcs];
    const middles = (routes) => routes.map((r) => r.points).filter((p) => p.length === 4).map((p) => p[1][0]);

    it('leaves legs whose spans don\'t meet in the middle of the gap', () => {
        const routes = routeLinks(reqs, boxes, { gap: 10 });
        expect(middles(routes)).toEqual([195, 195]);
        for (let i = 0; i < routes.length; i++) {
            expect(routes[i].crossings).toBe(0);
            expect(problems(routes[i], reqs[i], boxes)).toEqual([]);
            for (let k = i + 1; k < routes.length; k++) expect(crossCount(routes[i].points, routes[k].points)).toBe(0);
        }
    });

    it('spreads three legs on one line, ordered so they part without crossing', () => {
        const hub3 = box(9, 400, 300, 50, 60);
        const reqs3 = srcs.map((s, i) => ({
            a: at(s, 'right'), b: at(hub3, 'left', (i - 1) * 20), through: [s.id, 9], key: String(i),
        }));
        const routes = routeLinks(reqs3, [hub3, ...srcs], { gap: 10 });
        const xs = middles(routes);
        expect(xs.length).toBe(3);
        const sorted = [...xs].sort((a, b) => a - b);
        expect(sorted[1] - sorted[0]).toBeCloseTo(10, 6);
        expect(sorted[2] - sorted[1]).toBeCloseTo(10, 6);
        for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) expect(crossCount(routes[i].points, routes[k].points)).toBe(0);
        // Without spreading they share one line.
        const stacked = middles(routeLinks(reqs3, [hub3, ...srcs], { gap: 0 }));
        expect(new Set(stacked).size).toBe(1);
    });

    it('never moves a stub', () => {
        const spread = routeLinks(reqs, boxes, { gap: 10 });
        const plain = routeLinks(reqs, boxes, { gap: 0 });
        spread.forEach((r, i) => {
            const p = r.points, q = plain[i].points;
            expect(p[0]).toEqual(q[0]);
            expect(p[1][1]).toBe(q[1][1]);
            expect(p[p.length - 1]).toEqual(q[q.length - 1]);
            expect(p[p.length - 2][1]).toBe(q[q.length - 2][1]);
        });
    });

    it('is deterministic and independent of request order', () => {
        const a = routeLinks(reqs, boxes, { gap: 10 });
        const b = routeLinks([...reqs].reverse(), boxes, { gap: 10 }).reverse();
        expect(b).toEqual(a);
    });

    it('routes 150 boxes and 300 links quickly', () => {
        const big = [];
        for (let i = 0; i < 150; i++) big.push(box(i + 1, (i % 15) * 140, Math.floor(i / 15) * 90, 40, 18));
        let s = 7;
        const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const many = [];
        for (let k = 0; k < 300; k++) {
            const A = big[Math.floor(rnd() * 150)];
            const near = big.filter((o) => o !== A && Math.abs(o.cx - A.cx) <= 300 && Math.abs(o.cy - A.cy) <= 200);
            const B = near[Math.floor(rnd() * near.length)];
            const [sa, sb] = facing(A, B);
            many.push({ a: at(A, sa), b: at(B, sb), through: [A.id, B.id], key: String(k) });
        }
        routeLinks(many, big);
        const t = performance.now();
        const routes = routeLinks(many, big);
        const ms = performance.now() - t;
        expect(routes.every((r) => r && r.crossings === 0)).toBe(true);
        expect(ms).toBeLessThan(200);
    });
});

/** The same numbers on every run. */
const seeded = (s) => () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('a routing memo', () => {
    it('gives the routes a fresh search gives, while boxes move, come and go', () => {
        const rand = seeded(3);
        const sides = Object.keys(N);
        for (let trial = 0; trial < 8; trial++) {
            let boxes = [];
            for (let i = 0; i < 24; i++) boxes.push(box(i, rand() * 900, rand() * 700, 20 + rand() * 30, 12 + rand() * 15));
            boxes.push({ ...box(24, 450, 350, 160, 120), holds: true });
            const links = Array.from({ length: 24 }, () => [Math.floor(rand() * 16), Math.floor(rand() * 16), sides[Math.floor(rand() * 4)], sides[Math.floor(rand() * 4)]])
                .filter(([a, b]) => a !== b);
            const of = (id) => boxes.find((b) => b.id === id);
            const requests = () => links.map(([a, b, sa, sb], i) => link(of(a), sa, of(b), sb, { key: String(i) }));
            const memo = {};
            for (let step = 0; step < 12; step++) {
                const opts = { gap: 10, bounds: trial % 2 ? { x0: 0, y0: 0, x1: 900, y1: 700 } : null };
                const kept = routeLinks(requests(), boxes, opts, memo);
                expect(kept).toEqual(routeLinks(requests(), boxes, opts));
                if (step === 4) boxes = boxes.filter((b) => b.id !== 20);
                else if (step === 7) boxes = [...boxes, box(30, rand() * 900, rand() * 700, 40, 20)];
                else {
                    const k = Math.floor(rand() * boxes.length);
                    boxes = boxes.map((b, i) => (i === k ? { ...b, cx: b.cx + rand() * 80 - 40, cy: b.cy + rand() * 80 - 40 } : b));
                }
            }
        }
    });

    it('hands back the same route object for a link nothing moved near', () => {
        const [a, b, c, d] = [box(1, 0, 0, 20, 10), box(2, 200, 60, 20, 10), box(3, 0, 600, 20, 10), box(4, 200, 660, 20, 10)];
        const memo = {};
        const run = (far) => routeLinks([link(a, 'right', b, 'left'), link(c, 'right', far, 'left')], [a, b, c, far], { gap: 10 }, memo);
        const first = run(d);
        const second = run({ ...d, cy: d.cy + 30 });
        expect(second[0]).toBe(first[0]);
        expect(second[1]).not.toEqual(first[1]);
    });
});
