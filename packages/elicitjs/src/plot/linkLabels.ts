// linkLabels.ts — where each link's label goes. Paths, label sizes and boxes in,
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

import { BoxIndex, sameBox, samePoints } from './linkRoutes.ts';
import type { RouteBox } from './linkRoutes.ts';

export type LabelOptions = {
    /** clear space kept around a label, in px (4) */
    pad?: number;
    /** how far a label stays from either end of its run, in px (4) */
    corner?: number;
    /** how far each slide moves, in px (4) */
    step?: number;
};

/** Every link's segments, by the cell they cross. */
type SegmentCells = Map<number, { li: number, ax: number, ay: number, bx: number, by: number }[]>;

/**
 * What `placeLabels` keeps between two calls, so the next one places again only the
 * labels near something that changed. Hand it the same object each time.
 */
export type LabelMemo = {
    paths?: ([number, number][] | null)[];
    sizes?: ({ w: number, h: number } | null)[];
    boxes?: RouteBox[];
    container?: boolean[];
    settings?: string;
    at?: ({ x: number, y: number } | null)[];
    /** the grid cells of every place tried for each label */
    looked?: (number[] | null)[];
    /** whether each label was placed clear of the other lines; null where no place was clear at all */
    strict?: (boolean | null)[];
};

/** The grid cell labels are hashed by, and the finer one for lines and for what changed, in px. */
const CELL = 64;
const FINE = 24;
/**
 * Call `fn` with each grid cell a rectangle touches, until it returns false.
 * @returns false when `fn` stopped it
 */
function cells(
    size: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (key: number) => boolean | void,
): boolean {
    const c0 = Math.floor(x0 / size), c1 = Math.floor(x1 / size), r1 = Math.floor(y1 / size);
    for (let r = Math.floor(y0 / size); r <= r1; r++) {
        for (let c = c0; c <= c1; c++) if (fn(r * 100003 + c) === false) return false;
    }
    return true;
}

// The fine cells of the plane on a bitmap that wraps every WRAP cells (about 12,000
// px): two places that share a bit only make a label check a place it could skip.
// Each cell holds the LEFT and CAME flags of the call under way.
const WRAP = 512;
const LEFT = 1;
const CAME = 2;
const FLAGS = new Uint8Array(WRAP * WRAP);
/** The cells flagged, to clear them for the next call. */
let flagged: number[] = [];
const clearFlags = () => {
    for (const key of flagged) FLAGS[key] = 0;
    flagged = [];
};
function setFlag(flag: number, x0: number, y0: number, x1: number, y1: number) {
    const c0 = Math.floor(x0 / FINE), c1 = Math.floor(x1 / FINE), r1 = Math.floor(y1 / FINE);
    for (let r = Math.floor(y0 / FINE); r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            const key = (r & (WRAP - 1)) * WRAP + (c & (WRAP - 1));
            if (!FLAGS[key]) flagged.push(key);
            FLAGS[key] |= flag;
        }
    }
}
/** Does a rectangle touch a cell with this flag? */
function hasFlag(flag: number, x0: number, y0: number, x1: number, y1: number) {
    const c0 = Math.floor(x0 / FINE), c1 = Math.floor(x1 / FINE), r1 = Math.floor(y1 / FINE);
    for (let r = Math.floor(y0 / FINE); r <= r1; r++) {
        for (let c = c0; c <= c1; c++) if (FLAGS[(r & (WRAP - 1)) * WRAP + (c & (WRAP - 1))] & flag) return true;
    }
    return false;
}
/** Add a rectangle's cells to `keys`. */
function noteCells(keys: Set<number>, x0: number, y0: number, x1: number, y1: number) {
    const c0 = Math.floor(x0 / FINE), c1 = Math.floor(x1 / FINE), r1 = Math.floor(y1 / FINE);
    for (let r = Math.floor(y0 / FINE); r <= r1; r++) {
        for (let c = c0; c <= c1; c++) keys.add((r & (WRAP - 1)) * WRAP + (c & (WRAP - 1)));
    }
}

/** A run this close to the best one's score counts as tied with it. */
const PREFER = 0.25;
/** A vertical run counts for this fraction of its length; a slanted one for less. */
const VERTICAL = 0.5;
const SLANTED = 0.35;

/** The straight runs of a polyline: consecutive segments heading the same way. */
function runsOf(pts: [number, number][]) {
    const runs: { x0: number, y0: number, ux: number, uy: number, len: number, s: number }[] = [];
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

/** Each segment's length. */
const lengthsOf = (pts: [number, number][]) => pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));

/**
 * The point `t` px along a polyline.
 * @param lengths its segments' (`lengthsOf`)
 */
function along(pts: [number, number][], lengths: number[], t: number): [number, number] {
    let left = t;
    for (let i = 0; i < pts.length - 1; i++) {
        const len = lengths[i];
        if (left <= len || i === pts.length - 2) {
            const f = len ? Math.min(1, Math.max(0, left / len)) : 0;
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
        }
        left -= len;
    }
    return [pts[0][0], pts[0][1]];
}

/** Offsets 0, +step, -step, +2·step, … up to ±reach. */
function* slides(reach: number, step: number) {
    yield 0;
    for (let k = 1; k * step <= reach + 1e-9; k++) {
        yield k * step;
        yield -k * step;
    }
}

/**
 * Where each link's label goes.
 * @param paths each link's drawn polyline (any curve, sampled)
 * @param sizes each label's measured box, null for none
 * @param boxes what a label must not cover; a box that holds other boxes (a
 *   container) only counts where a label would cross its edge
 * @param memo kept by the caller: the labels go to the same places with or without it
 * @returns label centres
 */
export function placeLabels(
    paths: ([number, number][] | null)[],
    sizes: ({ w: number, h: number } | null)[],
    boxes: RouteBox[],
    options: LabelOptions = {},
    memo: LabelMemo | undefined = undefined,
): ({ x: number, y: number } | null)[] {
    const pad = options.pad ?? 4;
    const corner = options.corner ?? 4;
    const step = Math.max(1, options.step ?? 4);
    const index = new BoxIndex(boxes, 0);
    const settings = [pad, corner, step].join();
    const kept = memo && memo.settings === settings && memo.paths && memo.sizes && memo.boxes && memo.container && memo.at && memo.looked && memo.strict
        && memo.paths.length === paths.length && memo.boxes.length === boxes.length
        ? (memo as Required<LabelMemo>) : null;
    // A container holds another box: a label inside it is fine, across its edge is not.
    const container = kept && boxes.every((b, i) => sameBox(kept.boxes[i], b)) ? kept.container : boxes.map((b) => {
        let holds = false;
        index.query(b.cx - b.hw, b.cy - b.hh, b.cx + b.hw, b.cy + b.hh, (o) => {
            if (o !== b && !holds && o.hw <= b.hw && o.hh <= b.hh
                && Math.abs(o.cx - b.cx) + o.hw <= b.hw && Math.abs(o.cy - b.cy) + o.hh <= b.hh
                && (o.hw < b.hw || o.hh < b.hh)) holds = true;
        });
        return holds;
    });
    // The grid cells that boxes, lines and labels left since the last call, and those
    // they came to. A place that was taken is free only if something left it, and the
    // place a label has is taken only if something came to it.
    clearFlags();
    const mark = (flag: number, cx: number, cy: number, hw: number, hh: number) => {
        setFlag(flag, cx - hw, cy - hh, cx + hw, cy + hh);
    };
    const markLine = (flag: number, pts: [number, number][] | null) => {
        for (let i = 0; pts && i < pts.length - 1; i++) {
            const [ax, ay] = pts[i];
            const [bx, by] = pts[i + 1];
            setFlag(flag, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by));
        }
    };
    const samePath: boolean[] = [];
    if (kept) {
        boxes.forEach((b, i) => {
            const was = kept.boxes[i];
            if (sameBox(was, b) && kept.container[i] === container[i]) return;
            mark(LEFT, was.cx, was.cy, was.hw, was.hh);
            mark(CAME, b.cx, b.cy, b.hw, b.hh);
        });
        paths.forEach((pts, li) => {
            const was = kept.paths[li];
            samePath[li] = pts === was || !!(pts && was && samePoints(pts, was));
            if (samePath[li]) return;
            markLine(LEFT, was);
            markLine(CAME, pts);
        });
    }
    /** Is label `li` asked the same as last time: the same line, the same size? */
    const sameAsk = (li: number) => {
        const s = sizes[li], was = kept && kept.sizes[li];
        return !!kept && samePath[li] && !!s && !!was && s.w === was.w && s.h === was.h && !!kept.at[li] && !!kept.looked[li];
    };
    /** Does the place label `li` has still stand, with nothing left that kept it from another? */
    const stands = (li: number) => {
        if (!kept || !sameAsk(li)) return false;
        const { w, h } = sizes[li] as { w: number, h: number };
        const p = kept.at[li] as { x: number, y: number };
        return !(kept.strict[li] !== null && hasFlag(CAME, p.x - w / 2 - pad, p.y - h / 2 - pad, p.x + w / 2 + pad, p.y + h / 2 + pad))
            && !(flagged.length && (kept.looked[li] as number[]).some((key) => FLAGS[key] & LEFT));
    };
    if (kept && !flagged.length && paths.every((_, li) => stands(li) || (!sizes[li] && !kept.sizes[li]))) return kept.at;

    // The labels placed so far, hashed by cell.
    const placed: Map<number, RouteBox[]> = new Map();

    // Every link's segments, hashed by cell, so a label can keep off the other lines.
    // Made for the first label that asks.
    let hashed = null as SegmentCells | null;
    const linesAt = (key: number) => {
        if (!hashed) {
            const lines: SegmentCells = (hashed = new Map());
            paths.forEach((pts, li) => {
                for (let i = 0; pts && i < pts.length - 1; i++) {
                    const [ax, ay] = pts[i];
                    const [bx, by] = pts[i + 1];
                    const seg = { li, ax, ay, bx, by };
                    cells(FINE, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (k) => {
                        const list = lines.get(k);
                        if (list) list.push(seg); else lines.set(k, [seg]);
                    });
                }
            });
        }
        return hashed.get(key) || [];
    };
    const crossesLine = (li: number, x0: number, y0: number,
        x1: number, y1: number) => !cells(FINE, x0, y0, x1, y1, (key) => {
        for (const g of linesAt(key)) {
            if (g.li !== li && segmentHitsBox(g, x0, y0, x1, y1)) return false;
        }
    });

    /** The cells of the places tried for the label being placed. */
    let tried: Set<number> = new Set();
    // Where the label being placed was and whether clear of the lines, while the places
    // it tried last time come up in the same order.
    let last: { x: number, y: number, strict: boolean | null } | null = null;
    const clear = (li: number, strict: boolean,
        x: number, y: number, hw: number, hh: number) => {
        const x0 = x - hw - pad, x1 = x + hw + pad, y0 = y - hh - pad, y1 = y + hh + pad;
        if (last) {
            if (last.strict === strict && last.x === x && last.y === y) {
                last = null;
                if (!hasFlag(CAME, x0, y0, x1, y1)) return true;
            } else if (!hasFlag(LEFT, x0, y0, x1, y1)) return false;
        }
        // Until then last time's list covers it.
        if (memo && !last) noteCells(tried, x0, y0, x1, y1);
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
        return ok && cells(CELL, x0, y0, x1, y1, (key) => {
            for (const o of placed.get(key) || []) {
                if (x0 < o.cx + o.hw && x1 > o.cx - o.hw && y0 < o.cy + o.hh && y1 > o.cy - o.hh) return false;
            }
        });
    };

    const looked: (number[] | null)[] = [];
    const strictly: (boolean | null)[] = [];
    const at = paths.map((pts, li) => {
        looked[li] = null;
        strictly[li] = null;
        const size = sizes[li];
        const old = kept ? kept.at[li] : null;
        const oldSize = kept ? kept.sizes[li] : null;
        if (!pts || !pts.length || !size) {
            if (old && oldSize) mark(LEFT, old.x, old.y, oldSize.w / 2, oldSize.h / 2);
            return null;
        }
        const hw = Math.max(0, size.w) / 2;
        const hh = Math.max(0, size.h) / 2;
        /** Asked the same as last time, a label looks at the same places first. */
        let again: number[] | null = null;
        const put = (x: number, y: number) => {
            const box = { id: li, cx: x, cy: y, hw, hh };
            cells(CELL, x - hw, y - hh, x + hw, y + hh, (key) => {
                const list = placed.get(key);
                if (list) list.push(box); else placed.set(key, [box]);
            });
            looked[li] = !again ? [...tried] : !tried.size ? again : [...new Set([...again, ...tried])];
            if (old && oldSize) {
                if (old.x === x && old.y === y && oldSize.w === size.w && oldSize.h === size.h) return old;
                mark(LEFT, old.x, old.y, oldSize.w / 2, oldSize.h / 2);
            }
            if (kept) mark(CAME, x, y, hw, hh);
            return { x, y };
        };
        if (old && stands(li)) {
            again = (kept as Required<LabelMemo>).looked[li];
            tried = new Set();
            strictly[li] = (kept as Required<LabelMemo>).strict[li];
            return put(old.x, old.y);
        }
        tried = new Set();
        last = null;
        if (old && kept && sameAsk(li)) {
            last = { x: old.x, y: old.y, strict: kept.strict[li] };
            again = kept.looked[li];
        }
        if (pts.length === 1) return put(pts[0][0], pts[0][1]);

        const { runs, total } = runsOf(pts);
        const lengths = lengthsOf(pts);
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
                    if (clear(li, strict, x, y, hw, hh)) { strictly[li] = strict; return put(x, y); }
                }
            }
            // No run has room: slide along the whole path from its midpoint.
            for (const off of slides(total / 2, step)) {
                const [x, y] = along(pts, lengths, total / 2 + off);
                if (clear(li, strict, x, y, hw, hh)) { strictly[li] = strict; return put(x, y); }
            }
        }
        const [x, y] = along(pts, lengths, total / 2);
        return put(x, y);
    });
    if (memo) Object.assign(memo, { paths, sizes, boxes, container, settings, at, looked, strict: strictly });
    return at;
}

/** Whether a segment touches a box (Liang–Barsky clipping). */
function segmentHitsBox(
    g: { ax: number, ay: number, bx: number, by: number },
    x0: number,
    y0: number,
    x1: number,
    y1: number,
) {
    const { ax, ay, bx, by } = g;
    // Both ends past one edge: the common case, and no division.
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) return false;
    const dx = bx - ax;
    const dy = by - ay;
    let t0 = 0;
    let t1 = 1;
    if (Math.abs(dx) >= 1e-12) {
        const p = (x0 - ax) / dx, q = (x1 - ax) / dx;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
    }
    if (Math.abs(dy) >= 1e-12) {
        const p = (y0 - ay) / dy, q = (y1 - ay) / dy;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
    }
    return t0 <= t1;
}
