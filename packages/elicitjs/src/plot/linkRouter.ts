// linkRouter.ts — the geometry of a node's box that links share: its sides, their
// normals, turning a point with a turned box, and the edges a self-loop uses. Pure:
// boxes in, points out. Orthogonal routes are found in `linkRoutes.ts`.

import { degToRad } from '../core/util.ts';

// Order matters: loops walk the sides clockwise in this order.
/** The four edges of a node box: what a side may name. */
export const LINK_SIDES = ['top', 'right', 'bottom', 'left'];

// A box's `angle` turns it about its centre, in math degrees (counter-clockwise on
// screen, like a node's `angle`). `hw` / `hh` are its half-extents before turning.

/** Turn the offset (dx, dy) by `deg` counter-clockwise on screen. */
export function turn(dx: number, dy: number, deg: number): { x: number, y: number } {
    if (!deg) return { x: dx, y: dy };
    const a = degToRad(deg);
    const c = Math.cos(a), s = Math.sin(a);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** A point given as if the box were upright, where it is on the turned box. */
export function fromBox(box: LinkBox, p: { x: number, y: number }): { x: number, y: number } {
    if (!box.angle) return { x: p.x, y: p.y };
    const t = turn(p.x - box.cx, p.y - box.cy, box.angle);
    return { x: box.cx + t.x, y: box.cy + t.y };
}

/** A scene point, where it would be if the box were upright. */
export function toBox(box: LinkBox, p: { x: number, y: number }): { x: number, y: number } {
    if (!box.angle) return { x: p.x, y: p.y };
    const t = turn(p.x - box.cx, p.y - box.cy, -box.angle);
    return { x: box.cx + t.x, y: box.cy + t.y };
}

/**
 * The upright box around a turned one: the space it takes. An upright box comes
 * back as it is.
 */
export function boxBounds<B extends LinkBox>(box: B): B {
    if (!box || !box.angle) return box;
    const a = degToRad(box.angle);
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    // The outline is in the turned box's frame, so it does not carry over.
    const { angle, outline, cornerRadius, ...rest } = box as any;
    if (box.round) {
        // A turned ellipse's extent; a circle's stays the same.
        const hw = Math.hypot(box.hw * c, box.hh * s);
        const hh = Math.hypot(box.hw * s, box.hh * c);
        return { ...rest, hw, hh, round: Math.abs(box.hw - box.hh) < 0.01 } as B;
    }
    return { ...rest, hw: box.hw * c + box.hh * s, hh: box.hw * s + box.hh * c, round: false } as B;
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
 * @param outs sides the loop may leave by
 * @param ins sides it may return by
 * @param rank this loop's place among the loops on its node
 * @param used how many other links' ends sit on each side
 */
export function loopSides(
    outs: string[] | null,
    ins: string[] | null,
    pinnedOut: string | null,
    pinnedIn: string | null,
    rank: number,
    used: Record<string, number> = {},
): { out: string, in: string, nest: number } {
    const outOk = outs || LINK_SIDES;
    const inOk = ins || LINK_SIDES;
    const nearest = (from: string, among: string[]) => {
        if (among.includes(from)) return from;
        const i = LINK_SIDES.indexOf(from);
        const steps = (s: string) => {
            const d = Math.abs(LINK_SIDES.indexOf(s) - i);
            return Math.min(d, 4 - d);
        };
        return among.slice().sort((a, b) => steps(a) - steps(b))[0];
    };
    if (pinnedOut || pinnedIn) {
        const out = pinnedOut || nearest(pinnedIn as string, outOk);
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

/** outward normal per side */
export const SIDE_NORMALS: Record<string, { x: number, y: number }> = {
    top: { x: 0, y: -1 },
    right: { x: 1, y: 0 },
    bottom: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
};

/** A side's outward normal on a box, turned with it. */
export function sideNormal(box: LinkBox, side: string): { x: number, y: number } {
    const n = SIDE_NORMALS[side];
    return turn(n.x, n.y, box.angle || 0);
}

/** A node's rectangle in scene coordinates, as centre plus half-extents. */
export type LinkBox = {
    cx: number;
    cy: number;
    hw: number;
    hh: number;
    /** turned about its centre, math degrees */
    angle?: number;
    round?: boolean;
};
