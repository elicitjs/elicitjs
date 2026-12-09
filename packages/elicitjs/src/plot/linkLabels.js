// @ts-check
// linkLabels.js — where each link's label goes. Paths, label sizes and boxes in,
// label centres out; nothing here knows marks, scales or rows.
//
// A label sits centred on its link's best straight run: the longest, with a
// horizontal run counted double, since a label reads along it and its plate masks
// the line. If it would overlap a box, a label already placed or another link's
// line, it slides along that run, then tries the other runs, then slides along the
// whole path from its midpoint. Where nothing is clear of the other lines, the same
// search runs again letting them pass under it; last it sits at the midpoint.
// Labels are placed in index order.
//
// So that a label doesn't hop between runs as a node moves a pixel, every run within
// PREFER of the best counts as tied, and the first of those along the path wins.

import { BoxIndex } from './linkRoutes.js';

/** @typedef {import('./linkRoutes.js').RouteBox} RouteBox */
/**
 * @typedef {object} LabelOptions
 * @property {number} [pad] clear space kept around a label, in px (4)
 * @property {number} [corner] how far a label stays from either end of its run, in px (4)
 * @property {number} [step] how far each slide moves, in px (4)
 */

/** A run this close to the best one's score counts as tied with it. */
const PREFER = 0.25;
/** A vertical run counts for this fraction of its length; a slanted one for less. */
const VERTICAL = 0.5;
const SLANTED = 0.35;

/**
 * The straight runs of a polyline: consecutive segments heading the same way.
 * @param {[number, number][]} pts
 */
function runsOf(pts) {
    /** @type {{ x0: number, y0: number, ux: number, uy: number, len: number, s: number }[]} */
    const runs = [];
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0];
        const dy = pts[i + 1][1] - pts[i][1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) continue;
        const ux = dx / len;
        const uy = dy / len;
        const run = runs[runs.length - 1];
        if (run && run.s + run.len === s && Math.abs(run.ux * uy - run.uy * ux) < 1e-3 && run.ux * ux + run.uy * uy > 0) {
            run.len += len;
        } else {
            runs.push({ x0: pts[i][0], y0: pts[i][1], ux, uy, len, s });
        }
        s += len;
    }
    return { runs, total: s };
}

/**
 * The point `t` px along a polyline.
 * @param {[number, number][]} pts @param {number} t
 * @returns {[number, number]}
 */
function along(pts, t) {
    let left = t;
    for (let i = 0; i < pts.length - 1; i++) {
        const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (left <= len || i === pts.length - 2) {
            const f = len ? Math.min(1, Math.max(0, left / len)) : 0;
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
        }
        left -= len;
    }
    return [pts[0][0], pts[0][1]];
}

/**
 * Offsets 0, +step, -step, +2·step, … up to ±reach.
 * @param {number} reach @param {number} step
 */
function* slides(reach, step) {
    yield 0;
    for (let k = 1; k * step <= reach + 1e-9; k++) {
        yield k * step;
        yield -k * step;
    }
}

/**
 * Where each link's label goes.
 * @param {([number, number][] | null)[]} paths each link's drawn polyline (any curve, sampled)
 * @param {({ w: number, h: number } | null)[]} sizes each label's measured box, null for none
 * @param {RouteBox[]} boxes what a label must not cover; a box that holds other boxes (a
 *   container) only counts where a label would cross its edge
 * @param {LabelOptions} [options]
 * @returns {({ x: number, y: number } | null)[]} label centres
 */
export function placeLabels(paths, sizes, boxes, options = {}) {
    const pad = options.pad ?? 4;
    const corner = options.corner ?? 4;
    const step = Math.max(1, options.step ?? 4);
    const index = new BoxIndex(boxes, 0);
    // A container holds another box: a label inside it is fine, across its edge is not.
    const container = boxes.map((b) => {
        let holds = false;
        index.query(b.cx - b.hw, b.cy - b.hh, b.cx + b.hw, b.cy + b.hh, (o) => {
            if (o !== b && !holds && o.hw <= b.hw && o.hh <= b.hh
                && Math.abs(o.cx - b.cx) + o.hw <= b.hw && Math.abs(o.cy - b.cy) + o.hh <= b.hh
                && (o.hw < b.hw || o.hh < b.hh)) holds = true;
        });
        return holds;
    });
    // The labels placed so far, hashed by cell.
    const CELL = 64;
    /** @type {Map<number, RouteBox[]>} */
    const placed = new Map();
    const cells = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1,
        /** @type {(key: number) => boolean | void} */ fn) => {
        for (let r = Math.floor(y0 / CELL); r <= Math.floor(y1 / CELL); r++) {
            for (let c = Math.floor(x0 / CELL); c <= Math.floor(x1 / CELL); c++) {
                if (fn(r * 100003 + c) === false) return false;
            }
        }
        return true;
    };

    // Every link's segments, hashed by cell, so a label can keep off the other lines.
    /** @type {Map<number, { li: number, ax: number, ay: number, bx: number, by: number }[]>} */
    const lines = new Map();
    paths.forEach((pts, li) => {
        if (!pts) return;
        for (let i = 0; i < pts.length - 1; i++) {
            const [ax, ay] = pts[i];
            const [bx, by] = pts[i + 1];
            const seg = { li, ax, ay, bx, by };
            cells(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (key) => {
                const list = lines.get(key);
                if (list) list.push(seg); else lines.set(key, [seg]);
            });
        }
    });
    const crossesLine = (/** @type {number} */ li, /** @type {number} */ x0, /** @type {number} */ y0,
        /** @type {number} */ x1, /** @type {number} */ y1) => !cells(x0, y0, x1, y1, (key) => {
        for (const g of lines.get(key) || []) {
            if (g.li !== li && segmentHitsBox(g, x0, y0, x1, y1)) return false;
        }
    });

    const clear = (/** @type {number} */ li, /** @type {boolean} */ strict,
        /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ hw, /** @type {number} */ hh) => {
        const x0 = x - hw - pad, x1 = x + hw + pad, y0 = y - hh - pad, y1 = y + hh + pad;
        if (strict && crossesLine(li, x - hw, y - hh, x + hw, y + hh)) return false;
        let ok = true;
        index.query(x0, y0, x1, y1, (o, i) => {
            if (!ok) return;
            const l = o.cx - o.hw, r = o.cx + o.hw, t = o.cy - o.hh, b = o.cy + o.hh;
            if (!(x0 < r && x1 > l && y0 < b && y1 > t)) return;
            // Wholly inside a container is fine.
            if (container[i] && x0 >= l && x1 <= r && y0 >= t && y1 <= b) return;
            ok = false;
        });
        return ok && cells(x0, y0, x1, y1, (key) => {
            for (const o of placed.get(key) || []) {
                if (x0 < o.cx + o.hw && x1 > o.cx - o.hw && y0 < o.cy + o.hh && y1 > o.cy - o.hh) return false;
            }
        });
    };

    return paths.map((pts, li) => {
        const size = sizes[li];
        if (!pts || !pts.length || !size) return null;
        const hw = Math.max(0, size.w) / 2;
        const hh = Math.max(0, size.h) / 2;
        const put = (/** @type {number} */ x, /** @type {number} */ y) => {
            const box = { id: li, cx: x, cy: y, hw, hh };
            cells(x - hw, y - hh, x + hw, y + hh, (key) => {
                const list = placed.get(key);
                if (list) list.push(box); else placed.set(key, [box]);
            });
            return { x, y };
        };
        if (pts.length === 1) return put(pts[0][0], pts[0][1]);

        const { runs, total } = runsOf(pts);
        // The runs a label fits on, best first: those within PREFER of the best in
        // path order, then the rest by score.
        const fits = runs.map((r) => {
            const extent = Math.abs(r.ux) * hw * 2 + Math.abs(r.uy) * hh * 2;
            const kind = Math.abs(r.uy) < 1e-3 ? 1 : Math.abs(r.ux) < 1e-3 ? VERTICAL : SLANTED;
            return { r, extent, score: (r.len - extent) * kind };
        }).filter((f) => f.r.len >= f.extent + 2 * corner);
        const best = fits.reduce((m, f) => Math.max(m, f.score), 0);
        const near = fits.filter((f) => f.score >= best * (1 - PREFER));
        const rest = fits.filter((f) => f.score < best * (1 - PREFER)).sort((p, r) => r.score - p.score);
        for (const strict of [true, false]) {
            for (const { r, extent } of [...near, ...rest]) {
                const reach = (r.len - extent) / 2 - corner;
                for (const off of slides(reach, step)) {
                    const t = r.len / 2 + off;
                    const x = r.x0 + r.ux * t;
                    const y = r.y0 + r.uy * t;
                    if (clear(li, strict, x, y, hw, hh)) return put(x, y);
                }
            }
            // No run has room: slide along the whole path from its midpoint.
            for (const off of slides(total / 2, step)) {
                const [x, y] = along(pts, total / 2 + off);
                if (clear(li, strict, x, y, hw, hh)) return put(x, y);
            }
        }
        const [x, y] = along(pts, total / 2);
        return put(x, y);
    });
}

/**
 * Whether a segment touches a box (Liang–Barsky clipping).
 * @param {{ ax: number, ay: number, bx: number, by: number }} g
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 */
function segmentHitsBox(g, x0, y0, x1, y1) {
    const dx = g.bx - g.ax;
    const dy = g.by - g.ay;
    let t0 = 0;
    let t1 = 1;
    for (const [p, q] of [[-dx, g.ax - x0], [dx, x1 - g.ax], [-dy, g.ay - y0], [dy, y1 - g.ay]]) {
        if (Math.abs(p) < 1e-12) {
            if (q < 0) return false;
            continue;
        }
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
}
