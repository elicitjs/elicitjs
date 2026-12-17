// @ts-check
// fit.js — settles spatial layout geometry after every commit and for outside data.
// Works across tables, networks and hierarchies (`spec.layout` + `mark.contains`).
// Results are written into the data through the channels' own scales, so no mark
// changes and `getData()` reports the settled geometry. Steps, in order:
//   PLACE   (hierarchy) a nested row with no position gets one inside its container
//   CARRY   (hierarchy) a container the commit moved takes its subtree by the same pixel delta
//   SPACE   bottom-up per container (and then top-level roots / flat table rows):
//           unfitted containers keep contents inside padding; `row`, `column`,
//           `grid` and `pack` place items in slots (core/arrange.js); `dodge`
//           pushes overlapping siblings apart
//   FIT     in the same walk, a fitted container takes its children's union, padded.
//           One that just lost its last child takes its columns' schema `default`
//   GRAPH   before SPACE: `layout.network.*` place nodes by their links and
//           `layout.tidy` lines rows up (core/graph/), in declared order
//   CUSTOM  any `layout.custom` passes run in declared order

import { scaleFor, isDiscrete } from './scales.js';
import { treeOf, nestingOf } from './hierarchy.js';
import { setsOf, membershipOf } from './sets.js';
import { SLOTTED, slotsOf, nearestSlot, insertSlot, readingOrder } from './arrange.js';
import { warn } from './dev.js';
import { clamp } from './util.js';
import { boxBounds } from '../plot/linkRouter.js';
import { placeNetwork, tidy } from './graph/index.js';

/** Padding between a container's edge and its contents, when none is stated. */
export const DEFAULT_PADDING = 10;

/** How far apart PLACE staggers siblings that arrive with no position, in px. */
const PLACE_STEP = 18;

/** Below this many pixels a fitted value is the one already there (no write). */
const EPSILON = 0.01;

/** The gap `dodge` and slot arrangements keep when none is stated, in px. */
export const DEFAULT_GAP = 8;

/** Where a layout works when its `in` is unset, by pass. */
const DEFAULT_IN = { slot: 'containers', dodge: 'all', tidy: 'all' };

/**
 * Does a layout's `in` take the sibling group under `parentIndex` (null = the roots)?
 * One rule for every layout that has `in`. A flat table is one group, its roots:
 * `'containers'` and a predicate take nothing there (the engine warns once).
 * @param {import('../types').LayoutSpec} layout
 * @param {number | null} parentIndex
 * @param {any[]} rows
 * @param {boolean} isHierarchy
 * @returns {boolean}
 */
export function scopeTakes(layout, parentIndex, rows, isHierarchy) {
    const given = layout.options ? layout.options.in : undefined;
    if (!isHierarchy) return given === undefined || given === 'all' || given === 'roots';
    const scope = given === undefined ? /** @type {Record<string, string>} */ (DEFAULT_IN)[layout.pass] || 'all' : given;
    if (scope === 'all') return true;
    if (scope === 'roots') return parentIndex === null;
    if (parentIndex === null) return false;
    if (scope === 'containers') return true;
    return typeof scope === 'function' && !!scope(rows[parentIndex], parentIndex, rows);
}

/** How many rounds of pushing apart one group gets before the rows are packed. */
const DODGE_PASSES = 40;

/**
 * @typedef {{ cx: number, cy: number, hw: number, hh: number, x0: number, y0: number, gap: number | null, rank: number, round: boolean, guest?: boolean, holds?: boolean }} Spaced
 * @typedef {{ x: boolean, y: boolean, x0: number, x1: number, y0: number, y1: number } | null} Bounds
 * @typedef {{ top: number, right: number, bottom: number, left: number }} Sides
 * @typedef {{ x: boolean, y: boolean }} FitAxes
 */

/** Is a cell empty: no value, or not a number where one was expected?
 *  @param {any} v */
const missingValue = (v) => v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));

/** Would two dodging rows at these centres sit closer than their gap?
 *  @param {Spaced} a @param {Spaced} b @param {number} ax @param {number} ay @param {number} bx @param {number} by */
function collides(a, b, ax, ay, bx, by) {
    const gap = Math.max(a.gap || 0, b.gap || 0);
    // Two circles are clear by the distance between their centres.
    if (a.round && b.round) return Math.hypot(ax - bx, ay - by) < a.hw + b.hw + gap - EPSILON;
    return Math.abs(ax - bx) < a.hw + b.hw + gap - EPSILON && Math.abs(ay - by) < a.hh + b.hh + gap - EPSILON;
}

/** Is a centre inside the walls along one axis? A row wider than the room sits in its middle.
 *  @param {number} c @param {number} half @param {number} lo @param {number} hi */
function insideWalls(c, half, lo, hi) {
    if (lo + half > hi - half) return Math.abs(c - (lo + hi) / 2) < EPSILON;
    return c - half >= lo - EPSILON && c + half <= hi + EPSILON;
}

/**
 * Could these rows fit between the walls at all? Each keeps half its gap clear all
 * round, so those areas cannot overlap and must add up to no more than the room.
 * False means they surely do not fit; true means they might.
 * @param {Spaced[]} rows
 * @param {Bounds} bounds
 */
function roomFor(rows, bounds) {
    if (!bounds || !bounds.x || !bounds.y) return true;
    let gap = 0;
    for (const m of rows) gap = Math.max(gap, m.gap || 0);
    const w = bounds.x1 - bounds.x0 + gap, h = bounds.y1 - bounds.y0 + gap;
    let area = 0;
    for (const m of rows) {
        const g = m.gap || 0;
        const box = Math.min(2 * m.hw + g, w) * Math.min(2 * m.hh + g, h);
        area += m.round ? Math.min(box, Math.PI * (m.hw + g / 2) ** 2) : box;
    }
    return area <= w * h + EPSILON;
}

/** @typedef {{ m: Spaced, x: number, y: number, n: number }} Placed */

/**
 * Place rows one at a time, each at the cheapest spot clear of the rows placed so
 * far and of the locked rows. Returns null when a row has nowhere to go.
 *
 * `near` takes the spot nearest where the row was: its own spot when clear, else a
 * point where the edges of the blocked area meet each other, a wall, or the row's
 * own line. Only rows near enough to matter are asked, in a widening square.
 * `reading` takes the top-most, then left-most spot: each candidate line from the
 * top, the first clear spot on it flush against a wall or a row crossing that line.
 * A spatial grid answers which placed rows a spot could touch.
 * @param {Spaced[]} movers every dodging sibling (locked ones are obstacles)
 * @param {Bounds} bounds
 * @param {Spaced[]} order the rows to place
 * @param {'near' | 'reading'} mode
 * @param {(a: Spaced, b: Spaced) => boolean} [passes] pairs that may overlap
 * @returns {Map<Spaced, { x: number, y: number }> | null}
 */
function pack(movers, bounds, order, mode, passes) {
    let maxHw = 0, maxHh = 0, maxGap = 0;
    for (const m of movers) { maxHw = Math.max(maxHw, m.hw); maxHh = Math.max(maxHh, m.hh); maxGap = Math.max(maxGap, m.gap || 0); }
    const cw = Math.max(1, 2 * maxHw + maxGap), ch = Math.max(1, 2 * maxHh + maxGap);
    /** @type {Placed[]} */
    const placed = [];
    /** @type {Map<number, Placed[]>} */
    const grid = new Map();
    const cellKey = (/** @type {number} */ gx, /** @type {number} */ gy) => gx * 4194304 + gy;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    /** @param {Spaced} m @param {number} x @param {number} y */
    const put = (m, x, y) => {
        const p = { m, x, y, n: placed.length };
        placed.push(p);
        const key = cellKey(Math.floor(p.x / cw), Math.floor(p.y / ch));
        const cell = grid.get(key);
        if (cell) cell.push(p); else grid.set(key, [p]);
        left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
    };
    /** The placed rows whose centre is inside a rectangle.
     *  @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 */
    const inside = (x0, x1, y0, y1) => {
        /** @type {Placed[]} */
        const found = [];
        const gx0 = Math.floor(Math.max(x0, left) / cw), gx1 = Math.floor(Math.min(x1, right) / cw);
        const gy0 = Math.floor(Math.max(y0, top) / ch), gy1 = Math.floor(Math.min(y1, bottom) / ch);
        for (let gx = gx0; gx <= gx1; gx++) {
            for (let gy = gy0; gy <= gy1; gy++) {
                const cell = grid.get(cellKey(gx, gy));
                if (cell) for (const p of cell) if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) found.push(p);
            }
        }
        return found;
    };
    /** Is a spot for `m` clear of every placed row? @param {Spaced} m @param {number} x @param {number} y */
    const clear = (m, x, y) => {
        const rx = m.hw + maxHw + maxGap, ry = m.hh + maxHh + maxGap;
        const gx1 = Math.floor((x + rx) / cw), gy1 = Math.floor((y + ry) / ch);
        for (let gx = Math.floor((x - rx) / cw); gx <= gx1; gx++) {
            for (let gy = Math.floor((y - ry) / ch); gy <= gy1; gy++) {
                const cell = grid.get(cellKey(gx, gy));
                if (!cell) continue;
                for (const p of cell) if (!(passes && passes(m, p.m)) && collides(m, p.m, x, y, p.x, p.y)) return false;
            }
        }
        return true;
    };
    for (const m of movers) if (m.rank === 2) put(m, m.cx, m.cy);

    /**
     * Where `m` is kept from going: around each placed row, the box its centre must
     * stay out of. `kx`/`ky` order equal-cost spots: own spot, walls, then the rows
     * in the order they were placed, left/top edge before right/bottom.
     * @param {Spaced} m
     */
    const around = (m) => {
        const w = (/** @type {Placed} */ p) => p.m.hw + m.hw + Math.max(m.gap || 0, p.m.gap || 0);
        const h = (/** @type {Placed} */ p) => p.m.hh + m.hh + Math.max(m.gap || 0, p.m.gap || 0);
        const inX = (/** @type {number} */ x) => !(bounds && bounds.x) || insideWalls(x, m.hw, bounds.x0, bounds.x1);
        const inY = (/** @type {number} */ y) => !(bounds && bounds.y) || insideWalls(y, m.hh, bounds.y0, bounds.y1);
        // The row's own line and the walls, each with its order.
        /** @type {[number, number][]} */
        const xs0 = [[m.x0, 0]];
        /** @type {[number, number][]} */
        const ys0 = [[m.y0, 0]];
        if (bounds && bounds.x) [bounds.x0 + m.hw, bounds.x1 - m.hw, (bounds.x0 + bounds.x1) / 2].forEach((v, n) => xs0.push([v, 1 + n]));
        if (bounds && bounds.y) [bounds.y0 + m.hh, bounds.y1 - m.hh, (bounds.y0 + bounds.y1) / 2].forEach((v, n) => ys0.push([v, 1 + n]));
        return { w, h, inX, inY, xs0: xs0.filter(([v]) => inX(v)), ys0: ys0.filter(([v]) => inY(v)) };
    };
    /** The order key of a row's edge. @param {Placed} p @param {number} side 0 left/top, 1 right/bottom */
    const keyOf = (p, side) => 4 + 2 * p.n + side;

    /** @param {Spaced} m @returns {{ x: number, y: number } | null} */
    const nearest = (m) => {
        const own = (!(bounds && bounds.x) || insideWalls(m.x0, m.hw, bounds.x0, bounds.x1))
            && (!(bounds && bounds.y) || insideWalls(m.y0, m.hh, bounds.y0, bounds.y1));
        if (own && clear(m, m.x0, m.y0)) return { x: m.x0, y: m.y0 };
        const { w, h, inX, inY, xs0, ys0 } = around(m);
        const rx = m.hw + maxHw + maxGap, ry = m.hh + maxHh + maxGap;
        for (let r = Math.max(1, m.hw, m.hh); ; r *= 2) {
            // Every row that can bound a spot within `r` of the start is in this square.
            const all = m.x0 - r - rx <= left && m.x0 + r + rx >= right && m.y0 - r - ry <= top && m.y0 + r + ry >= bottom;
            const near = all ? placed : inside(m.x0 - r - rx, m.x0 + r + rx, m.y0 - r - ry, m.y0 + r + ry);
            let found = false, bx = 0, by = 0, bc = Infinity, bkx = 0, bky = 0;
            const offer = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ kx, /** @type {number} */ ky) => {
                const c = Math.hypot(x - m.x0, y - m.y0);
                if (!all && c > r) return;
                // Cheaper, or as cheap and offered earlier.
                if (found && !(c < bc || (c === bc && (kx < bkx || (kx === bkx && ky < bky))))) return;
                if (!inX(x) || !inY(y) || !clear(m, x, y)) return;
                found = true; bx = x; by = y; bc = c; bkx = kx; bky = ky;
            };
            for (const [x, kx] of xs0) for (const [y, ky] of ys0) offer(x, y, kx, ky);
            for (const p of near) {
                const pw = w(p), ph = h(p);
                // Flush against p, on the row's own line or a wall.
                for (const [y, ky] of ys0) {
                    if (Math.abs(y - p.y) > ph) continue;
                    offer(p.x - pw, y, keyOf(p, 0), ky); offer(p.x + pw, y, keyOf(p, 1), ky);
                }
                for (const [x, kx] of xs0) {
                    if (Math.abs(x - p.x) > pw) continue;
                    offer(x, p.y - ph, kx, keyOf(p, 0)); offer(x, p.y + ph, kx, keyOf(p, 1));
                }
                // Where p's side meets the top or bottom of a row q beside it (p itself included).
                for (const q of inside(p.x - pw - rx, p.x + pw + rx, p.y - ph - ry, p.y + ph + ry)) {
                    const qw = w(q), qh = h(q);
                    if (Math.abs(p.x - q.x) > pw + qw || Math.abs(p.y - q.y) > ph + qh) continue;
                    for (let sx = 0; sx < 2; sx++) {
                        const x = sx ? p.x + pw : p.x - pw;
                        if (Math.abs(x - q.x) > qw) continue;
                        for (let sy = 0; sy < 2; sy++) {
                            const y = sy ? q.y + qh : q.y - qh;
                            if (Math.abs(y - p.y) <= ph) offer(x, y, keyOf(p, sx), keyOf(q, sy));
                        }
                    }
                }
            }
            if (found) return { x: bx, y: by };
            if (all) return null;
        }
    };

    // A line a row could not get onto stays full for a row of the same shape: rows
    // are only ever added.
    /** @type {Set<string>} */
    const full = new Set();
    /** @param {Spaced} m @returns {{ x: number, y: number } | null} */
    const firstInReading = (m) => {
        const { w, h, inX, inY, xs0, ys0 } = around(m);
        const shape = `${m.hw},${m.hh},${m.gap},${!!m.guest},${!!m.holds},`;
        /** @type {Map<number, number>} */
        const lines = new Map(ys0);
        for (const p of placed) {
            const ph = h(p);
            for (const [y, side] of [[p.y - ph, 0], [p.y + ph, 1]]) if (!lines.has(y) && inY(y)) lines.set(y, keyOf(p, side));
        }
        // With no side walls the left-most spot of all is the first candidate.
        /** @type {[number, number][]} */
        const xsAll = [...xs0];
        if (!(bounds && bounds.x)) for (const p of placed) xsAll.push([p.x - w(p), keyOf(p, 0)]);
        const rowSpan = maxHh + m.hh + maxGap;
        for (const y of [...lines.keys()].sort((a, b) => a - b)) {
            if (full.has(shape + y)) continue;
            // Only rows crossing this line leave a gap whose left end is a spot.
            /** @type {number[]} */
            const xs = xsAll.map(([v]) => v);
            for (const p of inside(-Infinity, Infinity, y - rowSpan, y + rowSpan)) {
                if (Math.abs(y - p.y) > h(p)) continue;
                xs.push(p.x - w(p), p.x + w(p));
            }
            xs.sort((a, b) => a - b);
            for (const x of xs) if (inX(x) && clear(m, x, y)) return { x, y };
            full.add(shape + y);
        }
        return null;
    };

    /** @type {Map<Spaced, { x: number, y: number }>} */
    const out = new Map();
    for (const m of order) {
        const at = mode === 'near' ? nearest(m) : firstInReading(m);
        if (!at) return null;
        put(m, at.x, at.y);
        out.set(m, { x: at.x, y: at.y });
    }
    return out;
}

/**
 * A container's padding as four sides: a number or `{ top, right, bottom, left }`
 * (a missing side takes the default).
 * @param {any} p
 * @returns {Sides}
 */
export function paddingOf(p) {
    const side = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : DEFAULT_PADDING);
    if (p && typeof p === 'object') {
        return { top: side(p.top), right: side(p.right), bottom: side(p.bottom), left: side(p.left) };
    }
    const all = side(p);
    return { top: all, right: all, bottom: all, left: all };
}

const SIDES = ['top', 'right', 'bottom', 'left'];

/**
 * Warn on a `padding` that `paddingOf` cannot read as given. The value passes
 * on unchanged, so the fallback stays: a negative side is 0, any other bad side
 * is the default.
 * @param {any} padding
 * @param {{ key: string, said: (inner: string) => string, at?: string, path?: string }} from
 *   `key` starts the dedup key, `said` writes the option as the author did, and
 *   `at` or `path` is where the warning points
 * @returns {void}
 */
export function checkPadding(padding, { key, said, at, path }) {
    if (padding === undefined) return;
    /** @param {any} v @param {string | null} side */
    const check = (v, side) => {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return;
        const using = typeof v === 'number' && v < 0 ? 0 : DEFAULT_PADDING;
        const given = side ? `{ ${side}: ${JSON.stringify(v)} }` : JSON.stringify(v);
        warn(
            'invalid-value', `${key}:padding:${side || ''}:${JSON.stringify(v)}`,
            `${said(`padding: ${given}`)} takes a number of px, 0 or more, or ` +
            `{ top, right, bottom, left } of those. Using ${using}${side ? ` for ${side}` : ''}.`, { at, path }
        );
    };
    if (padding && typeof padding === 'object' && !Array.isArray(padding)) {
        const stray = Object.keys(padding).filter((k) => !SIDES.includes(k));
        if (stray.length) {
            warn(
                'unknown-option', `${key}:padding:${stray.join(',')}`,
                `${said('padding')} names ${stray.map((k) => `"${k}"`).join(', ')}; its sides are ` +
                `top, right, bottom and left. A side not given is ${DEFAULT_PADDING}.`, { at, path }
            );
        }
        for (const side of SIDES) if (padding[side] !== undefined) check(padding[side], side);
        return;
    }
    check(padding, null);
}

/**
 * Normalize a container's `fit` (`true | false | 'x' | 'y'`) to per-axis flags.
 * @param {any} fit
 * @returns {FitAxes}
 */
export function fitAxesOf(fit) {
    if (fit === true) return { x: true, y: true };
    if (fit === 'x') return { x: true, y: false };
    if (fit === 'y') return { x: false, y: true };
    if (fit && typeof fit === 'object') return { x: !!fit.x, y: !!fit.y };
    return { x: false, y: false };
}

/**
 * Which component of a container's box each channel receives: `inner` is the union
 * of the children's boxes, `pad` the padding by side in px. A mark gains a fittable
 * channel by a row here. A round shape takes the circle/ellipse that encloses the
 * union's rectangle.
 * @type {Record<string, (inner: { cx: number, cy: number, hw: number, hh: number }, pad: Sides) => number>}
 */
const FIT_OF = {
    x: (b, p) => b.cx + (p.right - p.left) / 2,
    y: (b, p) => b.cy + (p.bottom - p.top) / 2,
    width: (b, p) => 2 * b.hw + p.left + p.right,
    height: (b, p) => 2 * b.hh + p.top + p.bottom,
    size: (b, p) => Math.hypot(b.hw + Math.abs(p.right - p.left) / 2, b.hh + Math.abs(p.bottom - p.top) / 2)
        + Math.min(p.top, p.right, p.bottom, p.left),
    rx: (b, p) => (b.hw + Math.abs(p.right - p.left) / 2) * Math.SQRT2 + Math.min(p.left, p.right),
    ry: (b, p) => (b.hh + Math.abs(p.bottom - p.top) / 2) * Math.SQRT2 + Math.min(p.top, p.bottom),
    x1: (b, p) => b.cx - b.hw - p.left,
    x2: (b, p) => b.cx + b.hw + p.right,
    y1: (b, p) => b.cy - b.hh - p.top,
    y2: (b, p) => b.cy + b.hh + p.bottom,
};

/** The arrangements that lay their items out from the container's top-left. */
const LAID_FROM_CORNER = ['row', 'column', 'grid'];

/** The channels that state a box's extent; a fitted one pulls the centre with it. */
const EXTENT_AXIS = { width: 'x', size: 'xy', rx: 'x', height: 'y', ry: 'y' };

/** The channels whose fit decides a box's extent along each pixel axis. */
const FITS_AXIS = { x: ['width', 'size', 'rx', 'x1', 'x2'], y: ['height', 'size', 'ry', 'y1', 'y2'] };

/** The channels a CARRY shifts, by the pointer axis each runs along. */
const POSITION_CHANNELS = { x: ['x', 'x1', 'x2'], y: ['y', 'y1', 'y2'] };

/**
 * The channels of one mark that `fit` writes for a container row: every field-backed
 * extent channel along the fitted axes (`fit: true | 'x' | 'y'`), plus the centre
 * (`x`/`y`) along any axis whose extent is fitted — a box sized to its contents
 * but left where it was would not cover them.
 * @param {Record<string, any>} channels
 * @param {boolean | 'x' | 'y' | FitAxes} [fit]
 * @returns {string[]}
 */
export function fitChannelsOf(channels, fit) {
    const axes = fitAxesOf(fit);
    if (!axes.x && !axes.y) return [];
    const chs = channels || {};
    const out = new Set();
    for (const axis of /** @type {('x' | 'y')[]} */ (['x', 'y'])) {
        if (!axes[axis]) continue;
        let found = false;
        for (const name of FITS_AXIS[axis]) {
            const spec = chs[name];
            if (!spec || spec.field == null || !FIT_OF[name]) continue;
            found = true;
            out.add(name);
            const ext = /** @type {Record<string, string>} */ (EXTENT_AXIS)[name];
            if (ext) for (const a of ext) if (chs[a] && chs[a].field != null) out.add(a);
        }
        if (!found) {
            warn(
                'ignored-option', `fit:axis:${axis}`,
                `\`fit\` asked to fit the ${axis} axis, but the container mark binds no ` +
                `${FITS_AXIS[axis].join('/')} channel to a field. A fitted size is written to a ` +
                `column so the drawing, links and getData() agree — bind one (e.g. ` +
                `${axis === 'x' ? "width: { field: 'w', scale: null }" : "height: { field: 'h', scale: null }"}).`
            );
        }
    }
    return [...out];
}

/**
 * A channel's current pixel value for a row, and how to turn a pixel back into the
 * column's units — or null when the channel names no column, or its scale cannot be
 * run backwards (a band). `scale: null` is a column already in pixels.
 * @param {import('../types').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {string} name
 * `stepped` marks a category scale: a pixel there snaps to the nearest category.
 * @returns {{ field: string, encode: (v: any) => number, invert: (px: number) => any, stepped?: boolean } | null}
 */
function channelIO(scales, channels, name) {
    const spec = channels && channels[name];
    if (!spec || spec.field == null) return null;
    if (spec.scale === null) {
        return { field: spec.field, encode: (v) => +v, invert: (px) => px };
    }
    const scale = scaleFor(scales, name, spec.field);
    if (!scale || !scale.invertible || typeof scale.invertValue !== 'function') return null;
    return { field: spec.field, encode: (v) => scale.encode(v), invert: (px) => scale.invertValue(px), stepped: isDiscrete(scale) };
}

/**
 * The size a container takes when it holds nothing: its size columns' schema
 * `default`, else its padding alone. Written as a patch of those columns, for a
 * row drawn in place of the real one (a folded node). The centre is kept.
 * @param {Record<string, any>} channels  the mark's channel map
 * @param {import('../types').ScaleMap} scales
 * @param {Record<string, import('../types').FieldSchema>} fields  the table's fields
 * @param {Sides} pad
 * @returns {Record<string, any>}
 */
export function emptySize(channels, scales, fields, pad) {
    /** @type {Record<string, any>} */
    const patch = {};
    for (const name of Object.keys(EXTENT_AXIS)) {
        const io = channelIO(scales, channels, name);
        if (!io) continue;
        const declared = fields && fields[io.field] && fields[io.field].default;
        patch[io.field] = declared !== undefined && declared !== null
            ? declared
            : io.invert(FIT_OF[name]({ cx: 0, cy: 0, hw: 0, hh: 0 }, pad));
    }
    return patch;
}

/** Every channel that places or sizes a node's box. */
const LAYOUT_CHANNELS = [...POSITION_CHANNELS.x, ...POSITION_CHANNELS.y, ...Object.keys(EXTENT_AXIS)];

/**
 * The columns that place and size node boxes, each with its way to pixels and
 * back. `extent` marks a size column. One entry per column, first host first.
 * @param {import('../types').ScaleMap} scales
 * @param {any[]} hosts the marks drawing the table
 * @returns {{ field: string, encode: (v: any) => number, invert: (px: number) => any, extent: boolean }[]}
 */
export function layoutIO(scales, hosts) {
    /** @type {Map<string, any>} */
    const out = new Map();
    for (const host of hosts) {
        for (const name of LAYOUT_CHANNELS) {
            const io = channelIO(scales, host.channels, name);
            if (io && !out.has(io.field)) out.set(io.field, { ...io, extent: name in EXTENT_AXIS });
        }
    }
    return [...out.values()];
}

/**
 * @typedef {object} SettleOptions
 * @property {import('../types').SchemaSpec} spec
 * @property {string} table  the table being settled
 * @property {boolean} [contained]  does the chart draw the tree over this table
 *   as containers? False settles it as a flat table. Default true
 * @property {Record<string, import('../types').Datum[]>} tables
 * @property {any[]} hosts  the marks drawing `table` that declare `nodeBox`,
 *   in preference order; a row's host is the first that yields it a box
 * @property {import('../types').ScaleMap} scales
 * @property {number} width  @property {number} height  the plot's inner size
 * @property {import('../types').Datum[] | null} [before]  the rows as last
 *   committed, for CARRY; omit for data that arrived from outside (nothing moved)
 * @property {Set<number> | null} [frozen]  row indices whose box must hold still
 *   (the ancestors of a row in mid-drag — see the nest driver)
 * @property {((row: any, i: number) => boolean) | null} [locked]  read-only rows
 * @property {((row: any, i: number, rows: any[]) => { padding: Sides, fit: FitAxes } | null) | null} [containOf]
 *   container geometry (padding + fitted axes) per row
 * @property {((parentIndex: number | null, rows: any[]) => { arrange: string, gap: number, columns: number | null, keep: 'angle' | 'distance', where?: ((d: any, i: number, rows: any[]) => boolean) | null, stretch?: boolean } | null) | null} [arrangeOf]
 *   slot arrangement for a container's children (`parentIndex >= 0`) or roots (`parentIndex === null`)
 * @property {((row: any, i: number, rows: any[], parentIndex: number | null) => number | null) | null} [dodges]
 *   the gap a row keeps from its siblings, or null for none
 * @property {{ fn: (ctx: import('../types').LayoutContext) => any, where: ((d: any, i: number, rows: any[]) => boolean) | null }[] | null} [custom]
 *   each `layout.custom` pass, and the rows it may change
 *   `layout.custom` passes, run after the built-in passes
 * @property {boolean} [spacing]  push rows apart and put slotted contents in their
 *   slots. Off mid-stroke: rows must not scatter under a carried node
 * @property {Set<number> | null} [emptied]  containers that just lost their last
 *   child: their fitted size returns to the schema `default`
 * @property {import('../types').Datum[] | null} [since]  the rows before the
 *   gesture that is now settling; a row whose box differs holds its place and its
 *   siblings make room for it
 * @property {number[] | null} [anchors]  further rows that hold their place
 * @property {Set<number> | null} [keepSize]  containers that keep their size while
 *   their contents are still spaced inside them (a preview mid-drag)
 * @property {Set<number> | null} [yields]  the rows the gesture itself moved. One
 *   never pushes a container aside: the container holds and the row gives way
 * @property {boolean} [passing]  the `yields` rows are still being dragged, so they
 *   pass over a container instead of giving way to it
 * @property {((row: any, i: number, rows: any[]) => boolean) | null} [holds]  which
 *   rows may hold others
 * @property {((row: any, i: number, rows: any[]) => any) | null} [extents]  the
 *   space a row takes as a whole (a composite: every part, label included). Used
 *   to space rows and to fit containers round them. Omit to use the drawn box
 * @property {((i: number, rows: any[]) => any) | null} [spaceBox]  the box a row
 *   is pushed apart by, when it differs from the space it takes (a folded node).
 *   Null for the row's own extent
 * @property {boolean} [setsContained]  whether this chart draws the dataset's sets table as containers
 * @property {((row: any, i: number, rows: any[]) => { padding: Sides, fit: FitAxes } | null) | null} [setsContainOf]
 *   padding and fit axes per set container row
 * @property {import('../types').LayoutSpec[] | null} [setsArrange]
 *   `layout.sets.arrange(...)` rules on this table
 * @property {string | null} [setsTable]  the sets table name, when setsContained or setsArrange is active
 * @property {{ layouts: import('../types').LayoutSpec[], edgesOf: ((layout: import('../types').LayoutSpec, tables: Record<string, any[]>, rows: any[], takes?: ((i: number) => boolean) | null) => [number, number, number][]) | null, labelOf?: ((layout: import('../types').LayoutSpec, link: number, tables: Record<string, any[]>) => { w: number, h: number } | null) | null } | null} [graph]
 *   the network layouts and tidy passes on this table, the links between its rows
 *   by index (`[source, target, link row]`, ends lifted to the rows `takes` picks),
 *   and the size of a link's label
 */

/**
 * Settle one table's rows: place, carry, space/arrange, fit, custom. Returns the
 * same array when nothing changed; otherwise only changed rows are new objects, so
 * the ghost pass finds them by identity and a locked row stays the same object.
 * @param {SettleOptions} options
 * @returns {import('../types').Datum[]}
 */
export function settleLayout({
    spec, table, contained = true, tables, hosts, scales, width, height,
    before = null, frozen = null, locked = null,
    containOf = null, arrangeOf = null, dodges = null, custom = null,
    spacing = false, emptied = null, since = null, anchors = null,
    extents = null, keepSize = null, yields = null, passing = false, holds = null, graph = null,
    spaceBox = null,
    setsContained = false, setsContainOf = null, setsArrange = null, setsTable = null,
}) {
    // A tree is settled as containers only in a chart that draws it that way.
    const nesting = contained ? nestingOf(spec) : null;
    const isHierarchy = !!(nesting && nesting.nodes === table);
    const setsSpec = (setsContained || (setsArrange && setsArrange.length)) ? membershipOf(spec, setsTable) : null;
    const isSets = !!(setsSpec && setsSpec.nodes === table);
    const rows = tables ? tables[table] : null;
    if (!rows || !rows.length || !hosts || !hosts.length) return rows || [];
    const tree = isHierarchy ? treeOf(spec, tables) : treeOf(/** @type {any} */ ({}), {});
    const setGraph = isSets ? setsOf(spec, tables, setsSpec.table) : setsOf(/** @type {any} */ ({}), {});

    let work = rows;
    /** While a `layout.custom` pass with `where` runs: may it change row `i`?
     *  @type {((i: number) => boolean) | null} */
    let gate = null;
    // The rows with no position as they came in, before PLACE gives a nested one a
    // spot inside its container: a network layout with `place: 'new'` places them.
    /** @type {Set<number>} */
    const arrivedUnplaced = new Set();
    if ((graph && graph.layouts.some((l) => l.pass === 'network')) || (setsArrange && setsArrange.length)) {
        const xs = channelIO(scales, hosts[0].channels, 'x');
        const ys = channelIO(scales, hosts[0].channels, 'y');
        rows.forEach((row, i) => {
            if (row && ((xs && missingValue(row[xs.field])) || (ys && missingValue(row[ys.field])))) arrivedUnplaced.add(i);
        });
    }
    // A locked row keeps its place. One that arrived with no place has none to keep,
    // so a layout places it like any other.
    /** @param {number} i */
    const pinned = (i) => !!(locked && locked(rows[i], i)) && !arrivedUnplaced.has(i);
    /** @param {number} i @param {Record<string, any>} patch */
    const write = (i, patch) => {
        if (pinned(i)) return;
        if (gate && !gate(i)) return;
        if (work === rows) work = rows.slice();
        work[i] = { ...work[i], ...patch };
    };
    const finite = (/** @type {any} */ b) => !!b && [b.cx, b.cy, b.hw, b.hh].every(Number.isFinite);
    /** The mark that draws row `i`, and the box it draws there.
     *  @param {number} i @param {any[]} [from] */
    const drawn = (i, from = work) => {
        const row = from[i];
        if (!row) return null;
        for (const host of hosts) {
            // A turned box takes the upright space around it.
            const box = boxBounds(host.nodeBox(row, i, from, scales, width, height));
            if (finite(box)) return { host, box };
        }
        return null;
    };
    /** The space row `i` takes as a whole: its glyph's extent, else its drawn box.
     *  @param {number} i */
    const extentOf = (i) => {
        if (extents && work[i]) {
            const box = extents(work[i], i, work);
            if (finite(box)) return box;
        }
        const at = drawn(i);
        return at ? at.box : null;
    };
    /** Shift row `i` by a pixel delta, through whichever position channels it has.
     *  @param {number} i @param {number} dx @param {number} dy */
    const shift = (i, dx, dy) => {
        const at = drawn(i);
        const host = at ? at.host : hosts[0];
        /** @type {Record<string, any>} */
        const patch = {};
        for (const [axis, d] of /** @type {[('x' | 'y'), number][]} */ ([['x', dx], ['y', dy]])) {
            if (Math.abs(d) < EPSILON) continue;
            // A column bound on this axis that no pixel move can be written to.
            /** @type {string | null} */
            let stuck = null;
            let free = false;
            for (const name of POSITION_CHANNELS[axis]) {
                const spec = host.channels && host.channels[name];
                if (!spec || spec.field == null) continue;
                const io = channelIO(scales, host.channels, name);
                if (!io || io.stepped) stuck = spec.field; else free = true;
                if (!io) continue;
                const px = io.encode(work[i][io.field]);
                if (Number.isFinite(px)) patch[io.field] = io.invert(px + d);
            }
            if (stuck != null && !free && running) {
                warn(
                    'scale-mismatch', `layout:${running}:position:${table}`,
                    `layout.${running}() moves rows of "${table}" by pixels, but the mark's ${axis} position is the column ` +
                    `"${stuck}" on a scale that cannot take a pixel move (a category scale, or one with no way back to data). ` +
                    `A row there stays put or jumps a whole category. Bind ${axis} to a quantitative field for this layout.`
                );
            }
        }
        if (Object.keys(patch).length) write(i, patch);
    };
    /** The layout whose pass is running, for a message. @type {string | null} */
    let running = null;
    /** Run one layout's pass under its name. @param {string} name @param {() => void} pass */
    const during = (name, pass) => {
        const outer = running;
        running = name;
        try { pass(); } finally { running = outer; }
    };

    // ── PLACE (hierarchy) ────────────────────────────────────────────────────
    // Top-down, so a container placed here is somewhere before its own children ask.
    const placeNested = () => {
        if (!isHierarchy) return;
        for (const i of [...tree.bottomUp].reverse()) {
            const parent = tree.parentOf(i);
            if (parent === null || !work[i]) continue;
            const host = hosts[0];
            const xs = channelIO(scales, host.channels, 'x');
            const ys = channelIO(scales, host.channels, 'y');
            if (!xs || !ys) continue;
            const missing = (/** @type {any} */ v) => v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));
            if (!missing(work[i][xs.field]) && !missing(work[i][ys.field])) continue;
            const into = drawn(parent);
            if (!into) continue;
            const k = tree.childrenOf(parent).indexOf(i);
            const parentArr = arrangeOf ? arrangeOf(parent, work) : null;
            // In a slotted container, past its far corner, so it reads as the last slot.
            if (parentArr && SLOTTED.includes(parentArr.arrange)) {
                write(i, {
                    [xs.field]: xs.invert(into.box.cx + into.box.hw + k * PLACE_STEP),
                    [ys.field]: ys.invert(into.box.cy + into.box.hh + k * PLACE_STEP),
                });
                continue;
            }
            write(i, {
                [xs.field]: xs.invert(into.box.cx + (k % 4) * PLACE_STEP),
                [ys.field]: ys.invert(into.box.cy + Math.floor(k / 4) * PLACE_STEP),
            });
        }
    };
    placeNested();

    // ── PLACE (sets) ─────────────────────────────────────────────────────────
    // A member arriving with no position starts at the mean of its sets' centres.
    if (isSets && setsContained) {
        const host = hosts[0];
        const xs = channelIO(scales, host.channels, 'x');
        const ys = channelIO(scales, host.channels, 'y');
        if (xs && ys) {
            for (const i of [...setGraph.bottomUp].reverse()) {
                const parents = setGraph.setsOf(i);
                if (!parents.length || !work[i]) continue;
                if (!missingValue(work[i][xs.field]) && !missingValue(work[i][ys.field])) continue;
                let cx = 0, cy = 0, n = 0;
                for (const p of parents) {
                    const into = drawn(p);
                    if (into) { cx += into.box.cx; cy += into.box.cy; n++; }
                }
                if (!n) continue;
                const k = setGraph.membersOf(parents[0]).indexOf(i);
                write(i, {
                    [xs.field]: xs.invert(cx / n + (k % 4) * PLACE_STEP),
                    [ys.field]: ys.invert(cy / n + Math.floor(k / 4) * PLACE_STEP),
                });
            }
        }
    }

    // ── CARRY (hierarchy) ────────────────────────────────────────────────────
    // Only a container the commit moved. A mover nested in another mover rides
    // along as a descendant, so it is not carried twice.
    if (isHierarchy && before && before.length === rows.length) {
        /** @type {Map<number, { dx: number, dy: number }>} */
        const movers = new Map();
        rows.forEach((row, i) => {
            if (row === before[i] || !tree.hasChildren(i)) return;
            const was = drawn(i, before);
            const now = drawn(i, rows);
            if (!was || !now) return;
            const dx = now.box.cx - was.box.cx;
            const dy = now.box.cy - was.box.cy;
            if (Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON) movers.set(i, { dx, dy });
        });
        for (const [i, d] of movers) {
            if (tree.ancestorsOf(i).some((a) => movers.has(a))) continue;
            for (const j of tree.descendantsOf(i)) {
                // Skip descendants the commit already moved directly (e.g. multi-selection move).
                if (rows[j] !== before[j]) continue;
                shift(j, d.dx, d.dy);
            }
        }
    }

    // ── CARRY (sets) ─────────────────────────────────────────────────────────
    // Moving a set carries its members by the same pixel delta; memberships are
    // unchanged and any other fitted set sharing a member refits around it below.
    if (isSets && setsContained && before && before.length === rows.length) {
        /** @type {Map<number, { dx: number, dy: number }>} */
        const movers = new Map();
        rows.forEach((row, i) => {
            if (row === before[i] || !setGraph.hasMembers(i)) return;
            const was = drawn(i, before);
            const now = drawn(i, rows);
            if (!was || !now) return;
            const dx = now.box.cx - was.box.cx;
            const dy = now.box.cy - was.box.cy;
            if (Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON) movers.set(i, { dx, dy });
        });
        /** @type {Set<number>} */
        const shifted = new Set();
        for (const [i, d] of movers) {
            if (setGraph.ancestorsOf(i).some((a) => movers.has(a))) continue;
            for (const j of setGraph.descendantsOf(i)) {
                if (rows[j] !== before[j] || shifted.has(j)) continue;
                shifted.add(j);
                shift(j, d.dx, d.dy);
            }
        }
    }

    // ── SPACE ────────────────────────────────────────────────────────────────
    // Who holds their place when two rows overlap: the row the gesture just put
    // there, and every container around it (it grew to take that row, so its
    // siblings make room). Everything else gives way; two of a kind split it.
    /** @type {Set<number>} */
    const held = new Set(anchors || []);
    // The rows put somewhere new: a slotted container gives each the slot nearest
    // where it was put. Unlike `held`, a row that only changed size keeps its slot.
    /** @type {Set<number>} */
    const relocated = new Set([...(anchors || []), ...(yields || [])]);
    // The rows this commit made: each goes between the others where it was made.
    /** @type {Set<number>} */
    const arrived = new Set();
    if (spacing && since && since.length <= rows.length) {
        rows.forEach((row, i) => {
            if (i >= since.length) { held.add(i); relocated.add(i); arrived.add(i); return; }
            if (row === since[i]) return;
            const was = drawn(i, since);
            const now = drawn(i, rows);
            if (!was || !now) return;
            const b = now.box, a = was.box;
            if ([b.cx - a.cx, b.cy - a.cy, b.hw - a.hw, b.hh - a.hh].some((d) => Math.abs(d) >= EPSILON)) held.add(i);
            if (Math.abs((b.cx - b.hw) - (a.cx - a.hw)) >= EPSILON || Math.abs((b.cy - b.hh) - (a.cy - a.hh)) >= EPSILON) relocated.add(i);
        });
    }
    if (isHierarchy) {
        for (const i of [...held]) for (const a of tree.ancestorsOf(i)) held.add(a);
    }

    /** Shift a row and everything inside it. @param {number} i @param {number} dx @param {number} dy */
    const shiftTree = (i, dx, dy) => {
        shift(i, dx, dy);
        if (isHierarchy) for (const j of tree.descendantsOf(i)) shift(j, dx, dy);
    };

    /**
     * `layout.tidy`: line up each group of siblings (a flat table is one group).
     * @param {import('../types').LayoutSpec} l
     * @param {Set<number>} lockedRows
     * @param {(i: number, p: { x: number, y: number }) => void} moveTo
     */
    function tidyRows(l, lockedRows, moveTo) {
        const opt = l.options || {};
        /** @type {number[][]} */
        const groups = [];
        if (scopeTakes(l, null, work, isHierarchy)) {
            groups.push(work.map((_, i) => i).filter((i) => !isHierarchy || tree.parentOf(i) === null));
        }
        if (isHierarchy) {
            work.forEach((_, i) => {
                if (tree.hasChildren(i) && scopeTakes(l, i, work, true)) groups.push(tree.childrenOf(i));
            });
        }
        for (const group of groups) {
            const ids = group.filter((i) => work[i] && extentOf(i) && (typeof opt.where !== 'function' || opt.where(work[i], i, work)));
            if (ids.length < 2) continue;
            const boxes = ids.map((i) => /** @type {any} */ (extentOf(i)));
            const fixed = new Set(ids.map((i, k) => (lockedRows.has(i) ? k : -1)).filter((k) => k >= 0));
            const pts = tidy(boxes, { snap: opt.snap, gap: opt.gap, fixed });
            pts.forEach((p, k) => { if (!fixed.has(k)) moveTo(ids[k], p); });
        }
    }

    /**
     * Space one group of siblings: keep them inside `bounds` and push dodging rows
     * apart along the axis of least overlap, moving whichever does not hold its
     * place. Bounded; with no room, rows end as close to clear as the walls allow.
     * @param {number[]} kids
     * @param {Bounds} bounds
     * @param {number | null} parentIndex
     */
    const space = (kids, bounds, parentIndex) => {
        const canDodge = !!(spacing && dodges);
        if (!bounds && !canDodge) return;
        /** @type {(Spaced & { k: number })[]} */
        const live = [];
        for (const k of kids) {
            const box = (spaceBox && spaceBox(k, work)) || extentOf(k);
            if (!box) continue;
            const fixed = !!(locked && locked(rows[k], k));
            live.push({
                k, cx: box.cx, cy: box.cy, hw: box.hw, hh: box.hh, x0: box.cx, y0: box.cy,
                gap: canDodge && dodges ? dodges(work[k], k, work, parentIndex) : null,
                rank: fixed ? 2 : held.has(k) ? 1 : 0,
                round: !!box.round && Math.abs(box.hw - box.hh) < EPSILON,
                guest: !!(yields && yields.has(k)),
                holds: isHierarchy && (tree.hasChildren(k) || !!(holds && holds(work[k], k, work))),
            });
        }
        if (!live.length) return;
        // The row the gesture moved, when the other row of a pair is a container.
        const guestOf = (/** @type {Spaced} */ a, /** @type {Spaced} */ b) =>
            (a.guest && b.holds && !b.guest ? a : b.guest && a.holds && !a.guest ? b : null);
        const passes = (/** @type {Spaced} */ a, /** @type {Spaced} */ b) => passing && !!guestOf(a, b);
        const within = (/** @type {number} */ c, /** @type {number} */ half, /** @type {number} */ lo, /** @type {number} */ hi) =>
            (lo + half > hi - half ? (lo + hi) / 2 : clamp(c, lo + half, hi - half));
        const keep = () => {
            if (!bounds) return;
            for (const m of live) {
                if (m.rank === 2) continue;
                if (bounds.x) m.cx = within(m.cx, m.hw, bounds.x0, bounds.x1);
                if (bounds.y) m.cy = within(m.cy, m.hh, bounds.y0, bounds.y1);
            }
        };
        keep();
        const movers = live.filter((m) => m.gap != null);
        for (let pass = 0; pass < DODGE_PASSES && movers.length > 1; pass++) {
            let pushed = false;
            for (let p = 0; p < movers.length; p++) {
                for (let q = p + 1; q < movers.length; q++) {
                    const a = movers[p], b = movers[q];
                    if (a.rank === 2 && b.rank === 2) continue;
                    if (passes(a, b) || !collides(a, b, a.cx, a.cy, b.cx, b.cy)) continue;
                    pushed = true;
                    const gap = Math.max(/** @type {number} */ (a.gap), /** @type {number} */ (b.gap));
                    const guest = guestOf(a, b);
                    // a's part of the move. A container never gives way to the row
                    // the gesture moved.
                    const share = guest && guest.rank < 2 ? (guest === a ? 1 : 0)
                        : a.rank > b.rank ? 0 : a.rank < b.rank ? 1 : 0.5;
                    const sx = a.hw + b.hw + gap, sy = a.hh + b.hh + gap;
                    /** @type {{ ux: number, uy: number, d: number }[]} */
                    const ways = [
                        { ux: 1, uy: 0, d: sx - (b.cx - a.cx) }, { ux: -1, uy: 0, d: sx + (b.cx - a.cx) },
                        { ux: 0, uy: 1, d: sy - (b.cy - a.cy) }, { ux: 0, uy: -1, d: sy + (b.cy - a.cy) },
                    ];
                    if (a.round && b.round) {
                        const dist = Math.hypot(b.cx - a.cx, b.cy - a.cy);
                        const ux = dist > EPSILON ? (b.cx - a.cx) / dist : 1, uy = dist > EPSILON ? (b.cy - a.cy) / dist : 0;
                        ways.push({ ux, uy, d: sx - dist });
                    }
                    ways.sort((m, n) => m.d - n.d);
                    const fitsIn = (/** @type {typeof ways[0]} */ w) => {
                        if (!bounds) return true;
                        const ok = (/** @type {Spaced} */ m, /** @type {number} */ by) => {
                            const x = m.cx + w.ux * by, y = m.cy + w.uy * by;
                            return (!bounds.x || Math.abs(w.ux * by) < EPSILON || insideWalls(x, m.hw, bounds.x0, bounds.x1))
                                && (!bounds.y || Math.abs(w.uy * by) < EPSILON || insideWalls(y, m.hh, bounds.y0, bounds.y1));
                        };
                        return ok(a, -w.d * share) && ok(b, w.d * (1 - share));
                    };
                    const way = ways.find(fitsIn) || ways[0];
                    a.cx -= way.ux * way.d * share;
                    a.cy -= way.uy * way.d * share;
                    b.cx += way.ux * way.d * (1 - share);
                    b.cy += way.uy * way.d * (1 - share);
                }
            }
            keep();
            if (!pushed) break;
        }
        // Pushing pairs apart can stall in a crowded container. Then place the rows
        // one by one: first each at the free spot nearest where it was, then, if that
        // fails, packed in reading order from the top-left. With no room for either,
        // the pushed result stands, and the layout says so.
        if (movers.some((a, p) => movers.some((b, q) => q > p && a.rank + b.rank < 4 && !passes(a, b) && collides(a, b, a.cx, a.cy, b.cx, b.cy)))) {
            const free = movers.filter((m) => m.rank !== 2);
            const reading = (/** @type {typeof live[0]} */ a, /** @type {typeof live[0]} */ b) => (a.y0 - b.y0) || (a.x0 - b.x0);
            // Containers are placed before the row the gesture moved, so it is the one that gives way.
            const anyGuest = free.some((m) => m.guest);
            const weight = (/** @type {Spaced} */ m) => (m.guest ? 0.25 : m.rank + (anyGuest && m.holds ? 0.5 : 0));
            // A row passing over a container may overlap it, so the area says nothing then.
            const placed = passing || roomFor(free, bounds) ? (pack(movers, bounds, [...free].sort((a, b) => (weight(b) - weight(a)) || reading(a, b)), 'near', passes)
                || pack(movers, bounds, [...free].sort(reading), 'reading', passes)) : null;
            if (placed) for (const [m, at] of placed) { m.cx = at.x; m.cy = at.y; }
            // Mid-drag a crowd can be passing; only a settled layout is worth a word.
            else if (!passing) {
                warn(
                    'degraded-drawing', `layout:dodge:room:${table}`,
                    `layout.dodge(): ${free.length} rows of "${table}" do not fit ${parentIndex === null ? 'in the plot' : 'in their container'} ` +
                    'with their gap between them, so some still overlap.',
                    { hint: 'Give them more room, a smaller gap, or smaller marks.' }
                );
            }
        }
        for (const m of live) {
            const dx = m.cx - m.x0;
            const dy = m.cy - m.y0;
            if (Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON) shiftTree(m.k, dx, dy);
        }
    };

    /**
     * Put a slotted group's items in their slots, in order. Items that stayed keep
     * their order; one put somewhere new takes the slot nearest it, and one just
     * made goes between the others where it was made. Mid-drag the
     * row in flight stays under the pointer and its slot stays open.
     * @param {number[]} kids
     * @param {{ cx: number, cy: number, hw: number, hh: number }} box the enclosing box (or plot)
     * @param {Sides} pad
     * @param {{ x: boolean, y: boolean }} grows the axes along which it fits
     * @param {{ arrange: string, gap: number, columns: number | null, keep: 'angle' | 'distance', where?: ((d: any, i: number, rows: any[]) => boolean) | null, stretch?: boolean }} arr
     */
    const slot = (kids, box, pad, grows, arr) => {
        /** @type {{ k: number, cx: number, cy: number, hw: number, hh: number, round: boolean, moved: boolean, made: boolean }[]} */
        const live = [];
        for (const k of kids) {
            // Only the rows `where` picks take a slot; the others stay where they are.
            if (arr.where && !arr.where(work[k], k, work)) continue;
            const b = extentOf(k);
            if (b) live.push({ k, cx: b.cx, cy: b.cy, hw: b.hw, hh: b.hh, round: !!b.round && Math.abs(b.hw - b.hh) < EPSILON, moved: relocated.has(k), made: arrived.has(k) });
        }
        if (!live.length) return;
        const origin = { x: box.cx - box.hw + pad.left, y: box.cy - box.hh + pad.top };
        const limit = {
            x: grows.x ? null : 2 * box.hw - pad.left - pad.right,
            y: grows.y ? null : 2 * box.hh - pad.top - pad.bottom,
        };
        // `stretch`: each item takes the room across the line. A fitted container's
        // room is its widest item, so it fits that and the rest stretch to it.
        const across = arr.stretch ? (arr.arrange === 'column' ? 'x' : arr.arrange === 'row' ? 'y' : null) : null;
        if (across) {
            const half = across === 'x' ? 'hw' : 'hh';
            const room = limit[across] != null ? /** @type {number} */ (limit[across]) : Math.max(...live.map((m) => 2 * m[half]));
            for (const m of live) {
                if (Math.abs(2 * m[half] - room) < EPSILON || !resize(m.k, across, 2 * m[half], room)) continue;
                const b = extentOf(m.k);
                if (b) Object.assign(m, { cx: b.cx, cy: b.cy, hw: b.hw, hh: b.hh });
            }
            // A stretched item takes the whole line, so the line never wraps.
            limit[across === 'x' ? 'y' : 'x'] = null;
        }
        const options = { arrange: arr.arrange, gap: arr.gap, columns: arr.columns, keep: arr.keep, origin, limit };
        /** @type {typeof live} */
        let order = live;
        if (arr.arrange !== 'pack') {
            const wraps = arr.arrange === 'row' ? limit.x != null : arr.arrange === 'column' ? limit.y != null : true;
            order = live.filter((m) => !m.moved).sort(readingOrder(arr.arrange, wraps));
            for (const m of live) {
                if (m.moved) order.splice(m.made ? insertSlot(order, m, arr.arrange, wraps) : nearestSlot(order, m, options), 0, m);
            }
        }
        slotsOf(order, options).forEach((at, n) => {
            const m = order[n];
            if (passing && yields && yields.has(m.k)) {
                inSlot.set(m.k, { cx: at.x, cy: at.y, hw: m.hw, hh: m.hh });
                return;
            }
            const dx = at.x - m.cx, dy = at.y - m.cy;
            if (Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON) shiftTree(m.k, dx, dy);
        });
    };
    /**
     * Resize row `i` along `axis` by the difference between its extent and `px`,
     * through the size column its mark binds there (`width`, else `x1`/`x2`).
     * False, with a warning, when no column takes it.
     * @param {number} i @param {'x' | 'y'} axis @param {number} extent @param {number} px
     */
    const resize = (i, axis, extent, px) => {
        const at = drawn(i);
        if (!at) return false;
        const ch = at.host.channels || {};
        const delta = px - extent;
        const size = channelIO(scales, ch, axis === 'x' ? 'width' : 'height');
        if (size && !size.stepped) {
            const now = size.encode(work[i][size.field]);
            if (!Number.isFinite(now)) return false;
            write(i, { [size.field]: size.invert(Math.max(0, now + delta)) });
            return true;
        }
        const [n0, n1] = axis === 'x' ? ['x1', 'x2'] : ['y1', 'y2'];
        const lo = channelIO(scales, ch, n0), hi = channelIO(scales, ch, n1);
        if (lo && hi && !lo.stepped && !hi.stepped) {
            const a = lo.encode(work[i][lo.field]), b = hi.encode(work[i][hi.field]);
            if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
            // The end further along moves; the other stays.
            if (b >= a) write(i, { [hi.field]: hi.invert(b + delta) });
            else write(i, { [lo.field]: lo.invert(a + delta) });
            return true;
        }
        warn(
            'ignored-option', `layout:${running}:stretch:${table}`,
            `layout.${running}({ stretch: true }) cannot resize rows of "${table}": the mark drawing them binds no ` +
            `${axis === 'x' ? 'width (or x1 and x2)' : 'height (or y1 and y2)'} to a column, so they keep their size. ` +
            `Bind one, e.g. ${axis === 'x' ? 'width' : 'height'}: { field: "${axis === 'x' ? 'w' : 'h'}" }.`
        );
        return false;
    };

    /** Mid-drag, where the row in flight will land: a fitted container is fitted round its slot.
     *  @type {Map<number, { cx: number, cy: number, hw: number, hh: number }>} */
    const inSlot = new Map();

    /**
     * A fitted container that just lost its last child takes its size columns'
     * schema `default`, keeping its top-left. With no default it shrinks to its padding.
     * @param {number} i
     * @param {typeof containOf} contain the container geometry: a hierarchy's or the sets'
     */
    const restore = (i, contain) => {
        const at = drawn(i);
        if (!at) return;
        const fields = (spec.tables[table] || {}).fields || {};
        const cSpec = contain ? contain(work[i], i, work) : null;
        const pad = paddingOf(cSpec ? cSpec.padding : undefined);
        const fitAxes = cSpec ? cSpec.fit : { x: false, y: false };
        /** @type {Record<string, any>} */
        const patch = {};
        for (const name of fitChannelsOf(at.host.channels, fitAxes)) {
            if (!(name in EXTENT_AXIS)) continue;
            const io = channelIO(scales, at.host.channels, name);
            if (!io) continue;
            const declared = fields[io.field] && fields[io.field].default;
            if (declared !== undefined && declared !== null) {
                patch[io.field] = declared;
                continue;
            }
            warn(
                'schema-incomplete', `fit:${io.field}:default`,
                `column "${io.field}" is fitted but declares no \`default\`, so a ` +
                'container that loses its last child has no size to return to; it shrinks to its ' +
                `padding. Declare one in the schema: ${io.field}: { type: "quantitative", default: … }.`
            );
            patch[io.field] = io.invert(FIT_OF[name]({ cx: at.box.cx, cy: at.box.cy, hw: 0, hh: 0 }, pad));
        }
        if (!Object.keys(patch).length) return;
        write(i, patch);
        // A round shape keeps its centre; a box keeps its top-left.
        const now = drawn(i);
        if (!now || at.box.round) return;
        shift(i, (at.box.cx - at.box.hw) - (now.box.cx - now.box.hw), (at.box.cy - at.box.hh) - (now.box.cy - now.box.hh));
    };

    // ── SPACE + FIT (hierarchy containers, bottom-up) ────────────────────────
    // Children before parents, each reading the rows as settled so far: a
    // container's contents are spaced, then it is fitted round them, and only then
    // is it spaced against its own siblings one level up.
    const containers = () => {
        if (!isHierarchy) return;
        for (const i of tree.bottomUp) {
            if (frozen && frozen.has(i)) continue;
            if (!tree.hasChildren(i)) {
                if (emptied && emptied.has(i)) restore(i, containOf);
                continue;
            }
            const at = drawn(i);
            const host = at ? at.host : hosts[0];
            const cSpec = containOf ? containOf(work[i], i, work) : null;
            const pad = paddingOf(cSpec ? cSpec.padding : undefined);
            const fitAxes = cSpec ? cSpec.fit : { x: false, y: false };
            const names = fitChannelsOf(host.channels, fitAxes);
            const fits = {
                x: FITS_AXIS.x.some((n) => names.includes(n)),
                y: FITS_AXIS.y.some((n) => names.includes(n)),
            };
            const arr = arrangeOf ? arrangeOf(i, work) : null;
            // A container that sizes itself needs no wall: it grows. One that does not
            // keeps its contents inside its padding, along each axis it does not fit.
            const still = !!(keepSize && keepSize.has(i));
            const walled = !!(at && cSpec && (still || !(fits.x && fits.y)));
            // A pack waits for the release: mid-drag nothing in it moves, and a pack
            // the row in flight is over keeps its size, so it holds still under the pointer.
            if (passing && arr && arr.arrange === 'pack') {
                if (yields && tree.childrenOf(i).some((c) => yields.has(c))) continue;
            } else if (spacing && at && arr && SLOTTED.includes(arr.arrange)) {
                during(arr.arrange, () => slot(tree.childrenOf(i), at.box, pad, { x: fits.x && !still, y: fits.y && !still }, arr));
            } else {
                // Walls alone are the container's; pushing apart is a dodge.
                during(spacing && dodges ? 'dodge' : 'hierarchy.contain', () => space(tree.childrenOf(i), walled ? {
                    x: still || !fits.x, y: still || !fits.y,
                    x0: at.box.cx - at.box.hw + pad.left, x1: at.box.cx + at.box.hw - pad.right,
                    y0: at.box.cy - at.box.hh + pad.top, y1: at.box.cy + at.box.hh - pad.bottom,
                } : null, i));
            }
            if (!names.length || still) continue;
            // A row, column or grid lays every item out from its top-left. It keeps
            // that corner and fits only its size, and only in a pass that laid the
            // items out: a commit mid-stroke or a render leaves it as it is.
            const corner = !!(at && arr && LAID_FROM_CORNER.includes(arr.arrange)
                && (!arr.where || tree.childrenOf(i).every((c) => !work[c] || /** @type {Function} */ (arr.where)(work[c], c, work))));
            if (corner && !spacing) continue;

            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const c of tree.childrenOf(i)) {
                const kid = inSlot.get(c) || extentOf(c);
                if (!kid) continue;
                x0 = Math.min(x0, kid.cx - kid.hw);
                x1 = Math.max(x1, kid.cx + kid.hw);
                y0 = Math.min(y0, kid.cy - kid.hh);
                y1 = Math.max(y1, kid.cy + kid.hh);
            }
            if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue; // no child draws
            const inner = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
            if (corner && at) {
                inner.cx = at.box.cx - at.box.hw + pad.left + inner.hw;
                inner.cy = at.box.cy - at.box.hh + pad.top + inner.hh;
            }

            /** @type {Record<string, any>} */
            const patch = {};
            for (const name of names) {
                const io = channelIO(scales, host.channels, name);
                if (!io) continue;
                const target = FIT_OF[name](inner, pad);
                const current = io.encode(work[i][io.field]);
                if (Number.isFinite(current) && Math.abs(current - target) < EPSILON) continue;
                patch[io.field] = io.invert(target);
            }
            if (Object.keys(patch).length) write(i, patch);
        }
    };

    // ── GRAPH ────────────────────────────────────────────────────────────────
    // On a commit or a release, never mid-stroke: a layout that owns every
    // position would pull the row back from under the pointer.
    if (graph && graph.layouts.length && spacing && !passing) {
        const lockedRows = new Set();
        rows.forEach((_row, i) => { if (pinned(i)) lockedRows.add(i); });
        /** Move row `i` (and what it holds) so its box is centred on `p`. @param {number} i @param {{ x: number, y: number }} p */
        const moveTo = (i, p) => {
            const box = extentOf(i);
            if (box) shiftTree(i, p.x - box.cx, p.y - box.cy);
        };
        let fitted = false;
        for (const l of graph.layouts) during(l.type, () => {
            if (l.pass === 'tidy') {
                tidyRows(l, lockedRows, moveTo);
                return;
            }
            // Only the rows `where` picks take part; the others stay where they are.
            // In a chart that draws containers, no `where` picks the top-level rows,
            // each placed as one block with what it holds.
            const where = l.options && typeof l.options.where === 'function' ? l.options.where : null;
            const takesPart = (/** @type {number} */ i) => !!work[i]
                && (where ? !!where(work[i], i, work) : (!isHierarchy || tree.parentOf(i) === null));
            // A row with no position yet starts mid-plot, so its mark can size it.
            const xs = channelIO(scales, hosts[0].channels, 'x');
            const ys = channelIO(scales, hosts[0].channels, 'y');
            /** @type {Set<number>} */
            const unplaced = new Set();
            work.forEach((row, i) => {
                if (!takesPart(i)) return;
                if (arrivedUnplaced.has(i) || !drawn(i) || (xs && missingValue(row[xs.field])) || (ys && missingValue(row[ys.field]))) unplaced.add(i);
            });
            /** @type {Set<number>} */
            const floating = new Set();
            if (unplaced.size) {
                if (!xs || !ys) {
                    warn(
                        'scale-mismatch', `layout:${l.type}:position`,
                        `layout.${l.type}(): the node mark's x and y are not columns with an invertible scale, ` +
                        `so rows with no position can't be placed. Bind x and y to fields.`
                    );
                } else {
                    for (const i of unplaced) {
                        if (!drawn(i) || missingValue(work[i][xs.field]) || missingValue(work[i][ys.field])) {
                            write(i, { [xs.field]: xs.invert(width / 2), [ys.field]: ys.invert(height / 2) });
                            floating.add(i);
                        }
                    }
                }
            }
            // A container placed as a block is placed at its fitted size, round
            // contents that have a place in it.
            if (isHierarchy && !fitted && work.some((_, i) => tree.hasChildren(i) && takesPart(i))) {
                fitted = true;
                if (floating.size) placeNested();
                containers();
            }
            // A row its mark can't size (an empty size column) can't be placed: say so.
            const unsized = work.map((_, i) => i).filter((i) => takesPart(i) && !extentOf(i));
            if (unsized.length) {
                warn(
                    'seed-rows', `layout:${l.type}:unsized`,
                    `layout.${l.type}(): ${unsized.length} node${unsized.length > 1 ? 's have' : ' has'} no box to place ` +
                    `(row${unsized.length > 1 ? 's' : ''} ${unsized.slice(0, 5).join(', ')}${unsized.length > 5 ? ', …' : ''}), ` +
                    'so the layout leaves them out. A schema `default` fills a column only for rows made later: give the seed rows their sizes.'
                );
            }
            // A link to a row inside a placed row counts as a link to that row.
            const edges = graph.edgesOf ? graph.edgesOf(l, tables, work, takesPart) : [];
            const places = placeNetwork(l, {
                boxes: work.map((_, i) => (takesPart(i) ? extentOf(i) : null)),
                edges,
                labels: graph.labelOf && (l.algorithm === 'layered' || l.algorithm === 'force') ? edges.map((e) => /** @type {any} */ (graph).labelOf(l, e[2], tables)) : null,
                unplaced,
                floating,
                locked: lockedRows,
                held,
                width,
                height,
            });
            // Outermost first, so a placed row inside another placed row ends where it was put.
            const order = [...places].sort((a, b) => tree.depthOf(a[0]) - tree.depthOf(b[0]));
            for (const [i, p] of order) moveTo(i, p);
        });
    }

    containers();

    // ── SETS ARRANGE & FIT ───────────────────────────────────────────────────
    const fitSets = () => {
        if (!isSets || !setsContained) return;
        // Fit deepest first, then fewest members first (inner subsets and earlier
        // equal-member sets fit before enclosing / concentric outer sets).
        const fitOrder = [...setGraph.bottomUp].sort((a, b) => {
            const da = setGraph.depthOf(a), db = setGraph.depthOf(b);
            if (da !== db) return db - da;
            const la = setGraph.membersOf(a).length, lb = setGraph.membersOf(b).length;
            if (la !== lb) return la - lb;
            return a - b;
        });
        /** @type {Set<number>} */
        const fittedSets = new Set();
        for (const i of fitOrder) {
            if (frozen && frozen.has(i)) continue;
            if (!setGraph.hasMembers(i)) {
                if (emptied && emptied.has(i)) restore(i, setsContainOf);
                continue;
            }
            const at = drawn(i);
            const host = at ? at.host : hosts[0];
            const cSpec = setsContainOf ? setsContainOf(work[i], i, work) : null;
            const pad = paddingOf(cSpec ? cSpec.padding : undefined);
            const fitAxes = cSpec ? cSpec.fit : { x: false, y: false };
            const names = fitChannelsOf(host.channels, fitAxes);
            const fits = {
                x: FITS_AXIS.x.some((n) => names.includes(n)),
                y: FITS_AXIS.y.some((n) => names.includes(n)),
            };
            const still = !!(keepSize && keepSize.has(i));
            // Unfitted sets keep their members inside padding walls.
            if (at && cSpec && (still || !(fits.x && fits.y))) {
                const wall = {
                    x: still || !fits.x, y: still || !fits.y,
                    x0: at.box.cx - at.box.hw + pad.left, x1: at.box.cx + at.box.hw - pad.right,
                    y0: at.box.cy - at.box.hh + pad.top, y1: at.box.cy + at.box.hh - pad.bottom,
                };
                for (const m of setGraph.membersOf(i)) {
                    if (yields && yields.has(m)) continue;
                    const mb = extentOf(m);
                    if (!mb) continue;
                    let dx = 0, dy = 0;
                    if (at.box.round && Math.abs(at.box.hw - at.box.hh) < EPSILON) {
                        const maxR = Math.max(0, at.box.hw - Math.min(pad.top, pad.right, pad.bottom, pad.left) - Math.hypot(mb.hw, mb.hh));
                        const vx = mb.cx - at.box.cx, vy = mb.cy - at.box.cy;
                        const d = Math.hypot(vx, vy);
                        if (d > maxR && d > EPSILON) {
                            dx = at.box.cx + (vx / d) * maxR - mb.cx;
                            dy = at.box.cy + (vy / d) * maxR - mb.cy;
                        }
                    } else {
                        if (wall.x) {
                            const lo = wall.x0 + mb.hw, hi = wall.x1 - mb.hw;
                            const tx = lo > hi ? (wall.x0 + wall.x1) / 2 : clamp(mb.cx, lo, hi);
                            dx = tx - mb.cx;
                        }
                        if (wall.y) {
                            const lo = wall.y0 + mb.hh, hi = wall.y1 - mb.hh;
                            const ty = lo > hi ? (wall.y0 + wall.y1) / 2 : clamp(mb.cy, lo, hi);
                            dy = ty - mb.cy;
                        }
                    }
                    if (Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON) shift(m, dx, dy);
                }
            }
            if (!names.length || still) continue;

            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            const myMembers = new Set(setGraph.membersOf(i));
            for (const c of myMembers) {
                const kid = extentOf(c);
                if (!kid) continue;
                x0 = Math.min(x0, kid.cx - kid.hw);
                x1 = Math.max(x1, kid.cx + kid.hw);
                y0 = Math.min(y0, kid.cy - kid.hh);
                y1 = Math.max(y1, kid.cy + kid.hh);
            }
            // Wrap outside any already-fitted set whose members are a subset of (or equal to)
            // ours, so coincident or nested sets form distinct concentric rings instead of
            // burying each other's borders and titles.
            for (const j of fittedSets) {
                const jm = setGraph.membersOf(j);
                if (!jm.length || !jm.every((m) => myMembers.has(m))) continue;
                const jb = extentOf(j);
                if (!jb) continue;
                x0 = Math.min(x0, jb.cx - jb.hw);
                x1 = Math.max(x1, jb.cx + jb.hw);
                y0 = Math.min(y0, jb.cy - jb.hh);
                y1 = Math.max(y1, jb.cy + jb.hh);
            }
            if (!Number.isFinite(x0) || !Number.isFinite(y0)) continue;
            const inner = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
            /** @type {Record<string, any>} */
            const patch = {};
            for (const name of names) {
                const io = channelIO(scales, host.channels, name);
                if (!io) continue;
                const target = FIT_OF[name](inner, pad);
                const current = io.encode(work[i][io.field]);
                if (Number.isFinite(current) && Math.abs(current - target) < EPSILON) continue;
                patch[io.field] = io.invert(target);
            }
            if (Object.keys(patch).length) write(i, patch);
            fittedSets.add(i);
        }
    };

    if (isSets && setsArrange && setsArrange.length && spacing && !passing) {
        // When a commit only dragged a set container (no membership change), leave
        // the user's carried positions alone; arrange on membership or item commits.
        const movedSetOnly = !!(before && before.length === rows.length && rows.some((r, i) => r !== before[i] && setGraph.hasMembers(i))
            && !rows.some((r, i) => r !== before[i] && !setGraph.hasMembers(i)));
        if (!movedSetOnly) {
            for (const l of setsArrange) during(l.type, () => {
                const opt = l.options || {};
                const gap = typeof opt.gap === 'number' ? opt.gap : DEFAULT_GAP;
                const margin = typeof opt.margin === 'number' ? opt.margin : 12;
                const onlyNew = opt.place === 'new';
                const where = typeof opt.where === 'function' ? opt.where : null;

                // Identify sets (rows with members, or eligible holders) and member items.
                /** @type {number[]} */
                const setIds = [];
                /** @type {number[]} */
                const itemIds = [];
                work.forEach((row, i) => {
                    if (!row) return;
                    const isHolder = setGraph.hasMembers(i) || !!(holds && holds(row, i, work));
                    if (isHolder) {
                        setIds.push(i);
                    } else if (!where || where(row, i, work)) {
                        itemIds.push(i);
                    }
                });
                if (!itemIds.length) return;

                // Snapshot current centres and half-extents for items.
                /** @type {Map<number, { cx: number, cy: number, hw: number, hh: number, round: boolean, fixed: boolean }>} */
                const state = new Map();
                for (const i of itemIds) {
                    const b = extentOf(i);
                    if (!b) continue;
                    const isFixed = pinned(i) || (onlyNew && !arrivedUnplaced.has(i));
                    state.set(i, { cx: b.cx, cy: b.cy, hw: b.hw, hh: b.hh, round: !!b.round && Math.abs(b.hw - b.hh) < EPSILON, fixed: isFixed });
                }
                const activeItems = itemIds.filter((i) => state.has(i));
                if (!activeItems.length) return;

                // Set anchor centres from current member centroids (or current box centre).
                /** @type {Map<number, { cx: number, cy: number, round: boolean, pad: Sides }>} */
                const setMeta = new Map();
                for (const s of setIds) {
                    const ms = setGraph.membersOf(s).filter((m) => state.has(m));
                    const at = drawn(s);
                    const cSpec = setsContainOf ? setsContainOf(work[s], s, work) : null;
                    const pad = paddingOf(cSpec ? cSpec.padding : undefined);
                    const round = !!(at && at.box.round && Math.abs(at.box.hw - at.box.hh) < EPSILON);
                    if (ms.length) {
                        let cx = 0, cy = 0;
                        for (const m of ms) { const st = /** @type {any} */ (state.get(m)); cx += st.cx; cy += st.cy; }
                        setMeta.set(s, { cx: cx / ms.length, cy: cy / ms.length, round, pad });
                    } else if (at) {
                        setMeta.set(s, { cx: at.box.cx, cy: at.box.cy, round, pad });
                    }
                }

                // Group items by exact membership signature.
                /** @type {Map<string, number[]>} */
                const sigGroups = new Map();
                for (const i of activeItems) {
                    const key = setGraph.setsOf(i).slice().sort((a, b) => a - b).join(',');
                    let g = sigGroups.get(key);
                    if (!g) sigGroups.set(key, (g = []));
                    g.push(i);
                }

                for (let iter = 0; iter < 32; iter++) {
                    // 1. Pull members toward the mean centre of their own sets, gently away from non-member sets.
                    for (const i of activeItems) {
                        const st = /** @type {any} */ (state.get(i));
                        if (st.fixed) continue;
                        const own = setGraph.setsOf(i).filter((s) => setMeta.has(s));
                        if (own.length) {
                            let tx = 0, ty = 0;
                            for (const s of own) { const sm = /** @type {any} */ (setMeta.get(s)); tx += sm.cx; ty += sm.cy; }
                            tx /= own.length; ty /= own.length;
                            st.cx += (tx - st.cx) * 0.12;
                            st.cy += (ty - st.cy) * 0.12;
                        }
                    }

                    // 2. Keep items sharing the exact same membership signature compact.
                    for (const group of sigGroups.values()) {
                        if (group.length < 2) continue;
                        let gx = 0, gy = 0;
                        for (const i of group) { const st = /** @type {any} */ (state.get(i)); gx += st.cx; gy += st.cy; }
                        gx /= group.length; gy /= group.length;
                        for (const i of group) {
                            const st = /** @type {any} */ (state.get(i));
                            if (st.fixed) continue;
                            st.cx += (gx - st.cx) * 0.08;
                            st.cy += (gy - st.cy) * 0.08;
                        }
                    }

                    // 3. Dodge overlapping items.
                    for (let a = 0; a < activeItems.length; a++) {
                        for (let b = a + 1; b < activeItems.length; b++) {
                            const sa = /** @type {any} */ (state.get(activeItems[a]));
                            const sb = /** @type {any} */ (state.get(activeItems[b]));
                            if (sa.fixed && sb.fixed) continue;
                            const dx = sb.cx - sa.cx, dy = sb.cy - sa.cy;
                            if (sa.round && sb.round) {
                                const minD = sa.hw + sb.hw + gap;
                                const d = Math.hypot(dx, dy);
                                if (d < minD - EPSILON) {
                                    const push = minD - d;
                                    const ux = d > EPSILON ? dx / d : 1, uy = d > EPSILON ? dy / d : 0;
                                    if (sa.fixed) { sb.cx += ux * push; sb.cy += uy * push; }
                                    else if (sb.fixed) { sa.cx -= ux * push; sa.cy -= uy * push; }
                                    else { sa.cx -= ux * push * 0.5; sa.cy -= uy * push * 0.5; sb.cx += ux * push * 0.5; sb.cy += uy * push * 0.5; }
                                }
                            } else {
                                const ox = sa.hw + sb.hw + gap - Math.abs(dx);
                                const oy = sa.hh + sb.hh + gap - Math.abs(dy);
                                if (ox > EPSILON && oy > EPSILON) {
                                    if (oy <= ox) {
                                        const sgn = dy >= 0 ? 1 : -1;
                                        if (sa.fixed) sb.cy += sgn * oy;
                                        else if (sb.fixed) sa.cy -= sgn * oy;
                                        else { sa.cy -= sgn * oy * 0.5; sb.cy += sgn * oy * 0.5; }
                                    } else {
                                        const sgn = dx >= 0 ? 1 : -1;
                                        if (sa.fixed) sb.cx += sgn * ox;
                                        else if (sb.fixed) sa.cx -= sgn * ox;
                                        else { sa.cx -= sgn * ox * 0.5; sb.cx += sgn * ox * 0.5; }
                                    }
                                }
                            }
                        }
                    }

                    // 4. Push non-members outside fitted set shapes (circle-aware via `round`).
                    for (const s of setIds) {
                        const ms = setGraph.membersOf(s).filter((m) => state.has(m));
                        if (!ms.length) continue;
                        const sm = /** @type {any} */ (setMeta.get(s));
                        if (!sm) continue;
                        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
                        for (const m of ms) {
                            const st = /** @type {any} */ (state.get(m));
                            x0 = Math.min(x0, st.cx - st.hw); x1 = Math.max(x1, st.cx + st.hw);
                            y0 = Math.min(y0, st.cy - st.hh); y1 = Math.max(y1, st.cy + st.hh);
                        }
                        const pad = sm.pad;
                        const bx = (x0 + x1) / 2, by = (y0 + y1) / 2;
                        const bhw = (x1 - x0) / 2, bhh = (y1 - y0) / 2;
                        const rad = sm.round ? FIT_OF.size({ cx: bx, cy: by, hw: bhw, hh: bhh }, pad) : 0;
                        const left = x0 - pad.left, right = x1 + pad.right;
                        const top = y0 - pad.top, bottom = y1 + pad.bottom;

                        for (const i of activeItems) {
                            if (setGraph.inSet(i, s)) continue;
                            const st = /** @type {any} */ (state.get(i));
                            if (st.fixed) continue;
                            if (sm.round) {
                                const minD = rad + Math.max(st.hw, st.hh) + margin;
                                const dx = st.cx - bx, dy = st.cy - by;
                                const d = Math.hypot(dx, dy);
                                if (d < minD - EPSILON) {
                                    const ux = d > EPSILON ? dx / d : 1, uy = d > EPSILON ? dy / d : 0;
                                    const push = (minD - d) * 0.55;
                                    st.cx += ux * push;
                                    st.cy += uy * push;
                                }
                            } else {
                                const l = left - st.hw - margin, r = right + st.hw + margin;
                                const t = top - st.hh - margin, b = bottom + st.hh + margin;
                                if (st.cx > l && st.cx < r && st.cy > t && st.cy < b) {
                                    const dL = st.cx - l, dR = r - st.cx, dT = st.cy - t, dB = b - st.cy;
                                    const min = Math.min(dL, dR, dT, dB);
                                    if (min === dL) st.cx -= dL * 0.55;
                                    else if (min === dR) st.cx += dR * 0.55;
                                    else if (min === dT) st.cy -= dT * 0.55;
                                    else st.cy += dB * 0.55;
                                }
                            }
                        }
                    }

                    // 5. Keep inside plot bounds.
                    for (const i of activeItems) {
                        const st = /** @type {any} */ (state.get(i));
                        if (st.fixed) continue;
                        const mx = st.hw + 16, my = st.hh + 16;
                        st.cx = mx < width - mx ? clamp(st.cx, mx, width - mx) : width / 2;
                        st.cy = my < height - my ? clamp(st.cy, my, height - my) : height / 2;
                    }
                }

                // Write final deltas via `shift`.
                for (const i of activeItems) {
                    const st = /** @type {any} */ (state.get(i));
                    if (st.fixed) continue;
                    const cur = extentOf(i);
                    if (!cur) continue;
                    shift(i, st.cx - cur.cx, st.cy - cur.cy);
                }
            });
        }
    }

    fitSets();

    // ── TOP LEVEL (hierarchy roots, or every row of a flat table / network) ──
    /** @type {number[]} */
    const roots = [];
    work.forEach((_, i) => { if (!isHierarchy || tree.parentOf(i) === null) roots.push(i); });
    const rootArr = arrangeOf ? arrangeOf(null, work) : null;
    if (passing && rootArr && rootArr.arrange === 'pack') {
        // A root pack waits for release, like a container pack.
    } else if (spacing && rootArr && SLOTTED.includes(rootArr.arrange)) {
        during(rootArr.arrange, () => slot(
            roots,
            { cx: width / 2, cy: height / 2, hw: width / 2, hh: height / 2 },
            { top: 0, right: 0, bottom: 0, left: 0 },
            { x: false, y: false },
            rootArr
        ));
    } else if (spacing && dodges && roots.some((k) => dodges(work[k], k, work, null) != null)) {
        during('dodge', () => space(roots, { x: true, y: true, x0: 0, x1: width, y0: 0, y1: height }, null));
    }

    // ── CUSTOM LAYOUTS ───────────────────────────────────────────────────────
    if (custom && custom.length) {
        const nodeBox = (/** @type {number} */ i) => { const d = drawn(i); return d ? d.box : null; };
        for (const { fn, where } of custom) {
            const start = work;
            // The rows as they stand, to go back to if the author's function throws.
            const saved = start === rows ? rows : start.slice();
            gate = where ? (i) => !!start[i] && !!where(start[i], i, start) : null;
            let res;
            running = 'custom';
            try {
                res = fn({
                    rows: work,
                    tables: work === tables[table] ? tables : { ...tables, [table]: work },
                    tree,
                    nodeBox,
                    extentOf,
                    scales,
                    width,
                    height,
                    locked,
                    anchors: held,
                    yields,
                    preview: passing,
                    shift,
                    shiftTree,
                    write,
                });
            } catch (err) {
                warn(
                    'function-threw', `layout:custom:throw:${table}`,
                    `layout.custom(): the layout function threw (${err instanceof Error ? err.message : String(err)}), ` +
                    `so its pass over "${table}" is skipped and the rows stay as they were.`
                );
                work = saved;
                res = undefined;
            }
            running = null;
            // A layout places rows; it never replaces them. What `write` and
            // `shift` did stands, and a returned array is refused.
            if (Array.isArray(res)) {
                warn(
                    'write-refused', `layout:custom:array:${table}`,
                    `layout.custom(): the layout function returned an array of rows for "${table}", which is ignored. ` +
                    'A layout cannot add, remove or replace rows.',
                    { hint: 'Change a row with write(i, patch) or shift(i, dx, dy), and return nothing.' }
                );
            }
            gate = null;
        }
    }

    return work;
}
