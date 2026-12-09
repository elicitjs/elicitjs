// @ts-check
// morph.js — the geometry of a route that changes form (a link whose side flips,
// a Z that becomes an L). Pure functions on polylines; core/motion.js keeps the
// clock and the memory.
//
// A morph is an offset that fades: at each fraction of the length, the drawn
// route is the goal plus (1 - k) of how far the old route stood from the new one
// when the form changed. The goal is read every frame, so a route that follows a
// moving node stays on it; only the change of form eases.

/** @typedef {[number, number]} Pt */

/**
 * Each vertex's fraction of the polyline's length, from 0 to 1.
 * @param {Pt[]} points @returns {number[]}
 */
export function fractionsOf(points) {
    const out = [0];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
        out.push(total);
    }
    return out.map((d) => (total > 0 ? d / total : 0));
}

/**
 * The polyline's points at the given fractions of its length (sorted, ascending).
 * @param {Pt[]} points @param {number[]} cum `fractionsOf(points)` @param {number[]} at
 * @returns {Pt[]}
 */
function sampleAt(points, cum, at) {
    /** @type {Pt[]} */
    const out = [];
    let i = 1;
    for (const f of at) {
        while (i < points.length - 1 && cum[i] < f) i++;
        const a = points[Math.max(0, i - 1)];
        const b = points[Math.min(points.length - 1, i)];
        const span = cum[i] - cum[i - 1];
        const t = span > 0 ? Math.min(1, Math.max(0, (f - cum[i - 1]) / span)) : 0;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
}

/** Closer than this, two fractions are one point. */
const SAME = 1e-3;

/**
 * The route drawn part-way through a change of form. `from` is what was drawn when
 * the form changed, `base` the goal then, `goal` the goal now, `k` from 0 (the old
 * route) to 1 (the goal). Matched by fraction of length; every vertex of the three
 * is kept, so corners stay sharp. At `k` 1 it is `goal` itself.
 * @param {Pt[]} from @param {Pt[]} base @param {Pt[]} goal @param {number} k
 * @returns {Pt[]}
 */
export function blendRoutes(from, base, goal, k) {
    if (k >= 1 || from.length < 2 || base.length < 2 || goal.length < 2) return goal;
    const cf = fractionsOf(from), cb = fractionsOf(base), cg = fractionsOf(goal);
    const at = [...cf, ...cb, ...cg].sort((a, b) => a - b);
    /** @type {number[]} */
    const keep = [];
    for (const f of at) if (!keep.length || f - keep[keep.length - 1] > SAME) keep.push(f);
    if (keep.length < 2) return goal;
    keep[keep.length - 1] = 1;
    const pf = sampleAt(from, cf, keep), pb = sampleAt(base, cb, keep), pg = sampleAt(goal, cg, keep);
    const w = 1 - Math.max(0, k);
    return pg.map((g, i) => /** @type {Pt} */ ([g[0] + w * (pf[i][0] - pb[i][0]), g[1] + w * (pf[i][1] - pb[i][1])]));
}

/**
 * A polyline moved the way its ends moved: each point by a blend of the two end
 * shifts, by its fraction of the length. An end whose shift is null stays.
 * @param {Pt[]} points @param {{ x: number, y: number } | null} start @param {{ x: number, y: number } | null} end
 * @returns {Pt[]}
 */
export function shiftRoute(points, start, end) {
    if (!start && !end) return points;
    const s = start || { x: 0, y: 0 };
    const e = end || { x: 0, y: 0 };
    const cum = fractionsOf(points);
    return points.map((p, i) => /** @type {Pt} */ ([
        p[0] + s.x * (1 - cum[i]) + e.x * cum[i],
        p[1] + s.y * (1 - cum[i]) + e.y * cum[i],
    ]));
}

/**
 * Where a point lies along a polyline, as a fraction of its length (the nearest point).
 * @param {Pt[]} points @param {{ x: number, y: number }} p @returns {number}
 */
export function fractionNear(points, p) {
    const cum = fractionsOf(points);
    let best = Infinity, at = 0;
    for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1];
        const dx = points[i][0] - ax, dy = points[i][1] - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.y - ay) * dy) / len2)) : 0;
        const d = Math.hypot(ax + dx * t - p.x, ay + dy * t - p.y);
        if (d < best) { best = d; at = cum[i - 1] + (cum[i] - cum[i - 1]) * t; }
    }
    return at;
}

/** Ease out (cubic): fast, then settling. @param {number} t @returns {number} */
export function easeOut(t) {
    const u = 1 - Math.min(1, Math.max(0, t));
    return 1 - u * u * u;
}

/**
 * The turn and shift that carry what sits at one end of `goal` (a marker, a
 * handle) to the same end of `drawn`: about the goal's end point, by the change in
 * the last leg's direction.
 * @param {Pt[]} goal @param {Pt[]} drawn @param {'source' | 'target'} end
 * @returns {{ cx: number, cy: number, cos: number, sin: number, dx: number, dy: number }}
 */
export function endMove(goal, drawn, end) {
    const tip = (/** @type {Pt[]} */ pts) => (end === 'target' ? pts[pts.length - 1] : pts[0]);
    const lean = (/** @type {Pt[]} */ pts) => {
        const n = pts.length;
        // The last leg longer than half a pixel, walking in from the end.
        for (let k = 1; k < n; k++) {
            const a = end === 'target' ? pts[n - 1 - k] : pts[k];
            const b = tip(pts);
            const dx = b[0] - a[0], dy = b[1] - a[1];
            if (Math.hypot(dx, dy) > 0.5) return Math.atan2(dy, dx);
        }
        return 0;
    };
    const g = tip(goal), d = tip(drawn);
    const turn = lean(drawn) - lean(goal);
    return { cx: g[0], cy: g[1], cos: Math.cos(turn), sin: Math.sin(turn), dx: d[0] - g[0], dy: d[1] - g[1] };
}

/**
 * A point carried by `endMove`'s result.
 * @param {{ cx: number, cy: number, cos: number, sin: number, dx: number, dy: number }} m
 * @param {number} x @param {number} y @returns {Pt}
 */
export function moveBy(m, x, y) {
    const rx = x - m.cx, ry = y - m.cy;
    return [m.cx + rx * m.cos - ry * m.sin + m.dx, m.cy + rx * m.sin + ry * m.cos + m.dy];
}
