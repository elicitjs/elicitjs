// @ts-check
// linkDock.js — where something meets a node: on the outline its mark declares
// with its box (`NodeBox`). Pure geometry: boxes in, points out.
//
// The outline, the first that applies:
//
//   outline        a closed polygon, as offsets from the centre in the upright box
//   round          the ellipse of radii hw, hh
//   cornerRadius   the box with its corners rounded
//   (none)         the box
//
// `dock` is the one way onto it, for every kind of end:
//
//   slide   where the line from the centre toward a point leaves the outline
//   side    start on that side of the box, at a place along it, and travel inward
//           along the side's normal until the outline is touched
//
// `undock` runs it backward: a point near the outline to the side and offset
// that dock there, for an edit that records where a link end was dropped.
//
// Everything is worked out on the upright box and turned with it (`angle`).

import { SIDE_NORMALS, LINK_SIDES, fromBox, toBox, sideNormal, turn } from './linkRouter.js';

/** How far from its side's midpoint an offset may reach, as a fraction of the side: the corner. */
export const MAX_OFFSET = 0.5;

// Ends spread on one side stay within this fraction of it from the midpoint.
const SPREAD_REACH = 0.4;

// How many points a turned ellipse or rounded box is sampled into, for routing on the screen's axes.
const ROUND_SAMPLES = 64;

// How many places along a side undock tries on a polygon outline, before refining.
const UNDOCK_SAMPLES = 32;

/**
 * Where a link meets a node, resolved: the point on the outline, the side it
 * belongs to, its place along that side and the way out of the node there.
 * @typedef {object} LinkAnchor
 * @property {number} x @property {number} y the point on the outline
 * @property {string} side one of LINK_SIDES
 * @property {number} offset clockwise fraction of the side from its midpoint
 * @property {{ x: number, y: number }} normal the side's outward normal, turned with the box
 * @property {boolean} slides whether it slid (`dock: 'slide'`) rather than sat on a side
 */

/** @typedef {import('./linkRouter.js').LinkBox & { outline?: [number, number][], cornerRadius?: number }} DockBox */

/** @param {DockBox} box */
const radiusOf = (box) => Math.max(0, Math.min(+(box.cornerRadius || 0), box.hw, box.hh));

/** @param {DockBox} box */
const polygonOf = (box) => (Array.isArray(box.outline) && box.outline.length >= 3 ? box.outline : null);

/**
 * A side's frame on the upright box: `t` runs clockwise along it, `n` points out.
 * @param {DockBox} box @param {string} side
 */
function frameOf(box, side) {
    const n = SIDE_NORMALS[side];
    const t = { x: -n.y, y: n.x };
    return { n, t, halfT: n.x ? box.hh : box.hw, halfN: n.x ? box.hw : box.hh };
}

/**
 * Every distance along the ray (ox, oy) + s·(dx, dy), s ≥ 0, at which it meets a polygon.
 * @param {[number, number][]} pts @param {number} ox @param {number} oy @param {number} dx @param {number} dy
 * @returns {number[]}
 */
function rayHits(pts, ox, oy, dx, dy) {
    /** @type {number[]} */
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        const [px, py] = pts[i];
        const [qx, qy] = pts[(i + 1) % n];
        const ex = qx - px;
        const ey = qy - py;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = px - ox;
        const wy = py - oy;
        const s = (wx * ey - wy * ex) / den;
        const u = (wx * dy - wy * dx) / den;
        if (u >= -1e-9 && u <= 1 + 1e-9 && s >= -1e-9) out.push(s);
    }
    return out;
}

/**
 * Where a ray from the centre along (dx, dy) leaves the outline, in the upright
 * box's own coordinates (offsets from the centre).
 * @param {DockBox} box @param {number} dx @param {number} dy
 * @returns {{ x: number, y: number }}
 */
function exitLocal(box, dx, dy) {
    const poly = polygonOf(box);
    if (poly) {
        const hits = rayHits(poly, 0, 0, dx, dy);
        if (hits.length) {
            const s = Math.max(...hits);
            return { x: dx * s, y: dy * s };
        }
    }
    const hw = box.hw;
    const hh = box.hh;
    if (box.round) {
        const t = 1 / (Math.hypot(dx / (hw || 1e-9), dy / (hh || 1e-9)) || 1);
        return { x: dx * t, y: dy * t };
    }
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    const p = { x: dx * t, y: dy * t };
    const r = radiusOf(box);
    if (r && Math.abs(p.x) > hw - r + 1e-9 && Math.abs(p.y) > hh - r + 1e-9) {
        // In a rounded corner: where the ray leaves that corner's circle.
        const cx = Math.sign(dx) * (hw - r);
        const cy = Math.sign(dy) * (hh - r);
        const a = dx * dx + dy * dy;
        const b = -2 * (dx * cx + dy * cy);
        const c = cx * cx + cy * cy - r * r;
        const s = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
        return { x: dx * s, y: dy * s };
    }
    return p;
}

/**
 * The range along a side, in clockwise px from its midpoint, over which travelling
 * inward meets the outline.
 * @param {DockBox} box @param {string} side
 * @returns {[number, number]}
 */
export function sideReach(box, side) {
    const { t, halfT } = frameOf(box, side);
    const poly = polygonOf(box);
    if (!poly) return [-halfT, halfT];
    let lo = Infinity;
    let hi = -Infinity;
    for (const [x, y] of poly) {
        const u = x * t.x + y * t.y;
        if (u < lo) lo = u;
        if (u > hi) hi = u;
    }
    return [lo, hi];
}

/**
 * Travel inward from a side, `along` px clockwise from its midpoint, to the
 * outline. Upright coordinates. Null when the line misses it.
 * @param {DockBox} box @param {string} side @param {number} along
 * @returns {{ x: number, y: number } | null}
 */
function enterLocal(box, side, along) {
    const { n, t, halfT, halfN } = frameOf(box, side);
    const poly = polygonOf(box);
    /** @type {number} */
    let v;
    if (poly) {
        const ox = t.x * along + n.x * (halfN + 1);
        const oy = t.y * along + n.y * (halfN + 1);
        const hits = rayHits(poly, ox, oy, -n.x, -n.y);
        if (!hits.length) return null;
        v = halfN + 1 - Math.min(...hits);
    } else {
        const a = Math.abs(along);
        if (a > halfT + 1e-9) return null;
        if (box.round) {
            v = halfT ? halfN * Math.sqrt(Math.max(0, 1 - (a / halfT) ** 2)) : halfN;
        } else {
            const r = radiusOf(box);
            const q = a - (halfT - r);
            v = r && q > 0 ? halfN - r + Math.sqrt(Math.max(0, r * r - q * q)) : halfN;
        }
    }
    return { x: t.x * along + n.x * v, y: t.y * along + n.y * v };
}

/**
 * A place along a side kept just inside the outline's reach there.
 * @param {number} lo @param {number} hi @param {number} along
 */
function clampAlong(lo, hi, along) {
    const eps = Math.min(0.01, (hi - lo) / 4);
    return hi - lo < 1e-6 ? (lo + hi) / 2 : Math.min(hi - eps, Math.max(lo + eps, along || 0));
}

/**
 * Dock on a side: start `along` px clockwise from the side's midpoint and travel
 * inward along its normal to the outline. A place past the outline's reach on
 * that side is clamped to it.
 * @param {DockBox} box @param {string} side @param {number} along
 * @returns {{ x: number, y: number, along: number }}
 */
export function dockSide(box, side, along) {
    const [lo, hi] = sideReach(box, side);
    const a = clampAlong(lo, hi, along);
    const local = enterLocal(box, side, a) || enterLocal(box, side, (lo + hi) / 2) || { x: 0, y: 0 };
    const p = fromBox(box, { x: box.cx + local.x, y: box.cy + local.y });
    return { x: p.x, y: p.y, along: a };
}

/**
 * The side of the box a direction leaves by (upright, from the centre). A zero
 * direction leaves by the right.
 * @param {DockBox} box @param {number} dx @param {number} dy
 * @returns {string}
 */
function sideToward(box, dx, dy) {
    const hw = box.hw || 1e-6;
    const hh = box.hh || 1e-6;
    if (Math.abs(dx) * hh >= Math.abs(dy) * hw) return dx >= 0 ? 'right' : 'left';
    return dy >= 0 ? 'bottom' : 'top';
}

/**
 * The full length of a side of the box, which an offset is a fraction of.
 * @param {DockBox} box @param {string} side
 */
export function sideLength(box, side) {
    return 2 * frameOf(box, side).halfT;
}

/**
 * The one docking function: where an end meets a node's outline.
 *
 *   port.side set    on that side, `offset` (a clockwise fraction of the side,
 *                    clamped to the corner) from its midpoint
 *   port.side null   slides: where the line toward `toward` leaves the outline,
 *                    moved along its side by `offset` when one is given
 *
 * @param {DockBox} box
 * @param {{ side: string | null, offset?: number }} port
 * @param {{ x: number, y: number }} toward
 * @returns {LinkAnchor}
 */
export function dock(box, port, toward) {
    const offset = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, +(port.offset || 0)));
    if (port.side) {
        const side = port.side;
        const edge = sideLength(box, side);
        const at = dockSide(box, side, offset * edge);
        return { x: at.x, y: at.y, side, offset: edge ? at.along / edge : 0, normal: sideNormal(box, side), slides: false };
    }
    const local = toBox(box, toward);
    let dx = local.x - box.cx;
    let dy = local.y - box.cy;
    if (!dx && !dy) dx = 1;
    const side = sideToward(box, dx, dy);
    const edge = sideLength(box, side);
    const out = exitLocal(box, dx, dy);
    const { t } = frameOf(box, side);
    const along = out.x * t.x + out.y * t.y;
    if (offset) {
        const at = dockSide(box, side, along + offset * edge);
        return { x: at.x, y: at.y, side, offset: edge ? at.along / edge : 0, normal: sideNormal(box, side), slides: true };
    }
    const p = fromBox(box, { x: box.cx + out.x, y: box.cy + out.y });
    return { x: p.x, y: p.y, side, offset: edge ? along / edge : 0, normal: sideNormal(box, side), slides: true };
}

/**
 * The inverse of `dock`: the place on the outline nearest a point, as the side and
 * offset that dock there (`dock(box, { side, offset }, …)` lands on `x`, `y`).
 * Each side offers the outline point straight in from the pointer's place along
 * it; the nearest wins. `sides` limits the sides offered (a node's ports). Null
 * when no side reaches the outline.
 * @param {DockBox} box
 * @param {{ x: number, y: number }} point
 * @param {string[]} [sides]
 * @returns {{ side: string, offset: number, x: number, y: number, distance: number } | null}
 */
export function undock(box, point, sides = LINK_SIDES) {
    const p = toBox(box, point);
    const qx = p.x - box.cx;
    const qy = p.y - box.cy;
    /** @type {{ side: string, along: number, local: { x: number, y: number }, distance: number } | null} */
    let best = null;
    for (const side of sides) {
        const { t } = frameOf(box, side);
        const [lo, hi] = sideReach(box, side);
        /** @param {number} along */
        const at = (along) => {
            const local = enterLocal(box, side, along);
            return local ? { along, local, distance: Math.hypot(local.x - qx, local.y - qy) } : null;
        };
        // The projection is exact on a convex outline. A concave one may hide
        // a nearer place elsewhere on the side, so sample the reach and refine.
        let here = at(clampAlong(lo, hi, qx * t.x + qy * t.y));
        if (box.outline && hi > lo) {
            const step = (hi - lo) / UNDOCK_SAMPLES;
            for (let k = 0; k <= UNDOCK_SAMPLES; k++) {
                const c = at(clampAlong(lo, hi, lo + k * step));
                if (c && (!here || c.distance < here.distance)) here = c;
            }
            for (let h = step / 2; here && h > 1e-3; h /= 2) {
                for (const along of [here.along - h, here.along + h]) {
                    const c = at(clampAlong(lo, hi, along));
                    if (c && c.distance < here.distance) here = c;
                }
            }
        }
        if (here && (!best || here.distance < best.distance - 1e-9)) best = { side, ...here };
    }
    if (!best) return null;
    const edge = sideLength(box, best.side);
    const at = fromBox(box, { x: box.cx + best.local.x, y: box.cy + best.local.y });
    return { side: best.side, offset: edge ? best.along / edge : 0, x: at.x, y: at.y, distance: best.distance };
}

/**
 * How far along a side ends may be spread from its midpoint, in px: within
 * SPREAD_REACH of the side, and within the outline's reach there.
 * @param {DockBox} box @param {string} side
 * @returns {[number, number]}
 */
export function spreadReach(box, side) {
    const [lo, hi] = sideReach(box, side);
    const limit = sideLength(box, side) * SPREAD_REACH;
    const margin = (hi - lo) * (0.5 - SPREAD_REACH);
    const a = Math.max(-limit, lo + margin);
    const b = Math.min(limit, hi - margin);
    return a <= b ? [a, b] : [(lo + hi) / 2, (lo + hi) / 2];
}

/**
 * Whether a point lies inside the outline (a body drop lands only there).
 * @param {DockBox} box @param {{ x: number, y: number }} point
 * @returns {boolean}
 */
export function insideOutline(box, point) {
    const p = toBox(box, point);
    const x = p.x - box.cx;
    const y = p.y - box.cy;
    if (Math.abs(x) > box.hw || Math.abs(y) > box.hh) return false;
    const poly = polygonOf(box);
    if (poly) {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const [xi, yi] = poly[i];
            const [xj, yj] = poly[j];
            if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
    }
    if (box.round) return (x / (box.hw || 1e-9)) ** 2 + (y / (box.hh || 1e-9)) ** 2 <= 1;
    const r = radiusOf(box);
    const qx = Math.abs(x) - (box.hw - r);
    const qy = Math.abs(y) - (box.hh - r);
    return !(r && qx > 0 && qy > 0 && qx * qx + qy * qy > r * r);
}

/**
 * The outline as a polygon of offsets from the centre, upright.
 * @param {DockBox} box
 * @returns {[number, number][]}
 */
function polygonOutline(box) {
    const poly = polygonOf(box);
    if (poly) return poly;
    if (box.round) {
        return Array.from({ length: ROUND_SAMPLES }, (_, k) => {
            const a = (k / ROUND_SAMPLES) * Math.PI * 2;
            return /** @type {[number, number]} */ ([box.hw * Math.cos(a), box.hh * Math.sin(a)]);
        });
    }
    const r = radiusOf(box);
    const { hw, hh } = box;
    if (!r) return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    /** @type {[number, number][]} */
    const pts = [];
    const quarter = ROUND_SAMPLES / 4;
    for (const [sx, sy, from] of /** @type {[number, number, number][]} */ ([[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]])) {
        for (let k = 0; k <= quarter; k++) {
            const a = ((from + (90 * k) / quarter) * Math.PI) / 180;
            pts.push([sx * (hw - r) + r * Math.cos(a), sy * (hh - r) + r * Math.sin(a)]);
        }
    }
    return pts;
}

/**
 * A turned box seen on the screen's axes: upright, the size of the space it
 * takes, with its real outline turned into it. An orthogonal route docks on this,
 * so it leaves along a screen axis and still touches the node. An upright box
 * comes back as it is.
 * @param {DockBox} box
 * @returns {DockBox}
 */
export function screenBox(box) {
    if (!box || !box.angle) return box;
    const outline = polygonOutline(box).map(([x, y]) => {
        const p = turn(x, y, /** @type {number} */ (box.angle));
        return /** @type {[number, number]} */ ([p.x, p.y]);
    });
    let hw = 0;
    let hh = 0;
    for (const [x, y] of outline) { hw = Math.max(hw, Math.abs(x)); hh = Math.max(hh, Math.abs(y)); }
    return { cx: box.cx, cy: box.cy, hw, hh, outline };
}

export { LINK_SIDES };
