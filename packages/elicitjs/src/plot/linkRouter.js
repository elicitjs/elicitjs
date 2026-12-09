// @ts-check
// linkRouter.js — the geometry of a node's box that links share: its sides, their
// normals, turning a point with a turned box, and the edges a self-loop uses. Pure:
// boxes in, points out. Orthogonal routes are found in `linkRoutes.js`.

import { degToRad } from '../core/util.js';

// Order matters: loops walk the sides clockwise in this order.
/** The four edges of a node box: what a side may name. */
export const LINK_SIDES = ['top', 'right', 'bottom', 'left'];

// A box's `angle` turns it about its centre, in math degrees (counter-clockwise on
// screen, like a node's `angle`). `hw` / `hh` are its half-extents before turning.

/**
 * Turn the offset (dx, dy) by `deg` counter-clockwise on screen.
 * @param {number} dx @param {number} dy @param {number} deg
 * @returns {{ x: number, y: number }}
 */
export function turn(dx, dy, deg) {
    if (!deg) return { x: dx, y: dy };
    const a = degToRad(deg);
    const c = Math.cos(a), s = Math.sin(a);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/**
 * A point given as if the box were upright, where it is on the turned box.
 * @param {LinkBox} box @param {{ x: number, y: number }} p
 * @returns {{ x: number, y: number }}
 */
export function fromBox(box, p) {
    if (!box.angle) return { x: p.x, y: p.y };
    const t = turn(p.x - box.cx, p.y - box.cy, box.angle);
    return { x: box.cx + t.x, y: box.cy + t.y };
}

/**
 * A scene point, where it would be if the box were upright.
 * @param {LinkBox} box @param {{ x: number, y: number }} p
 * @returns {{ x: number, y: number }}
 */
export function toBox(box, p) {
    if (!box.angle) return { x: p.x, y: p.y };
    const t = turn(p.x - box.cx, p.y - box.cy, -box.angle);
    return { x: box.cx + t.x, y: box.cy + t.y };
}

/**
 * The upright box around a turned one: the space it takes. An upright box comes
 * back as it is.
 * @template {LinkBox} B
 * @param {B} box
 * @returns {B}
 */
export function boxBounds(box) {
    if (!box || !box.angle) return box;
    const a = degToRad(box.angle);
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    // The outline is in the turned box's frame, so it does not carry over.
    const { angle, outline, cornerRadius, ...rest } = /** @type {any} */ (box);
    if (box.round) {
        // A turned ellipse's extent; a circle's stays the same.
        const hw = Math.hypot(box.hw * c, box.hh * s);
        const hh = Math.hypot(box.hw * s, box.hh * c);
        return /** @type {B} */ ({ ...rest, hw, hh, round: Math.abs(box.hw - box.hh) < 0.01 });
    }
    return /** @type {B} */ ({ ...rest, hw: box.hw * c + box.hh * s, hh: box.hw * s + box.hh * c, round: false });
}

/**
 * The edges a self-loop leaves and returns by, and how far out it nests:
 *
 *   a side both ends may use   a teardrop on it; the k-th loop takes the k-th such
 *                              side, the sides other links use least first, and
 *                              nests once every side holds one
 *   no shared side             out by one edge, back by the nearest other
 *
 * A pinned end keeps its side; an unpinned one takes the pinned one's if allowed, else
 * the nearest allowed. `outs`/`ins` null means any side.
 * @param {string[] | null} outs sides the loop may leave by
 * @param {string[] | null} ins sides it may return by
 * @param {string | null} pinnedOut @param {string | null} pinnedIn
 * @param {number} rank this loop's place among the loops on its node
 * @param {Record<string, number>} [used] how many other links' ends sit on each side
 * @returns {{ out: string, in: string, nest: number }}
 */
export function loopSides(outs, ins, pinnedOut, pinnedIn, rank, used = {}) {
    const outOk = outs || LINK_SIDES;
    const inOk = ins || LINK_SIDES;
    /** @param {string} from @param {string[]} among */
    const nearest = (from, among) => {
        if (among.includes(from)) return from;
        const i = LINK_SIDES.indexOf(from);
        const steps = (/** @type {string} */ s) => {
            const d = Math.abs(LINK_SIDES.indexOf(s) - i);
            return Math.min(d, 4 - d);
        };
        return among.slice().sort((a, b) => steps(a) - steps(b))[0];
    };
    if (pinnedOut || pinnedIn) {
        const out = pinnedOut || nearest(/** @type {string} */ (pinnedIn), outOk);
        return { out, in: pinnedIn || nearest(out, inOk), nest: rank };
    }
    // The sides other links use least go first (ties in LINK_SIDES order).
    const both = LINK_SIDES.filter((s) => outOk.includes(s) && inOk.includes(s))
        .sort((a, b) => (used[a] || 0) - (used[b] || 0));
    if (both.length) {
        const side = both[rank % both.length];
        return { out: side, in: side, nest: Math.floor(rank / both.length) };
    }
    const out = outOk[0];
    return { out, in: nearest(out, inOk), nest: rank };
}

/** @type {Record<string, { x: number, y: number }>} outward normal per side */
export const SIDE_NORMALS = {
    top: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    bottom: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
};

/**
 * A side's outward normal on a box, turned with it.
 * @param {LinkBox} box @param {string} side
 * @returns {{ x: number, y: number }}
 */
export function sideNormal(box, side) {
    const n = SIDE_NORMALS[side];
    return turn(n.x, n.y, box.angle || 0);
}

/**
 * A node's rectangle in scene coordinates, as centre plus half-extents.
 * @typedef {object} LinkBox
 * @property {number} cx @property {number} cy
 * @property {number} hw @property {number} hh
 * @property {number} [angle] turned about its centre, math degrees
 * @property {boolean} [round]
 */
