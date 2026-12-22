// @ts-check
// linkRoutes.js — orthogonal routes for the links of a diagram, spread apart where
// they share a line. Boxes and points in, polylines out; nothing here knows marks,
// scales or rows.
//
// One pipeline for every link, no mode switch:
//   0. line up two facing ends a little out of line, within their slack (`straighten`)
//   1. search  A* from stub to stub on a small grid of the link's own: lines at its
//              two end boxes (± stub), the walls of the containers it may cross
//              (± margin), and the boxes that got in the way of an earlier try. A turn
//              costs BEND px, so the simplest clear shape wins: straight, L, Z, U.
//   2. settle  each inner leg moves to the middle of its free channel (a Z's middle
//              leg to the middle of the gap between the two boxes), or as close to its
//              turns as it may (a U's far leg). The route then depends on where the
//              boxes are, not on which grid line the search took.
//   3. spread  legs of different links on one line are set `gap` apart, in the order
//              that lets them part without crossing (`routeLinks` only).
//
// A route depends only on its anchors and the boxes near it: a box joins a link's
// search only once a path hit it. Grid lines snap to 1/1024 px, so two routes of
// equal cost tie exactly, and a tie goes the same way each time (see `search`).

/**
 * Where a link meets its node. `side` is the edge it leaves by: the first leg runs
 * along that side's outward normal. null is a free end (the pointer): any direction.
 * `slack`: how far the end may slide along its side, as [lo, hi] px added to its y on
 * a left or right side, to its x on a top or bottom one. Two facing ends use it to
 * meet in a straight line instead of a small jog.
 * @typedef {{ x: number, y: number, side: 'top' | 'right' | 'bottom' | 'left' | null,
 *             slack?: [number, number] | null }} RouteAnchor
 */
/**
 * Upright bounds. `holds`: a container. A link that holds neither end in it may still
 * cross it where no way round costs less, and then avoids what it holds.
 * @typedef {{ id: number, cx: number, cy: number, hw: number, hh: number, holds?: boolean }} RouteBox
 */
/**
 * One link to route. `through`: ids of the boxes it may enter (its two end nodes and
 * their containers). `sourceGap`/`targetGap`: the clearance already applied to a/b.
 * `key`: a stable identity for tie-breaks.
 * @typedef {{ a: RouteAnchor, b: RouteAnchor, through?: number[], sourceGap?: number,
 *             targetGap?: number, key?: string }} RouteRequest
 */
/**
 * Axis-aligned and simplified, a → b (an end with slack may have moved along its
 * side). `crossings`: legs still through a box the link may not enter (a box not in
 * `through`, or one of its own end nodes). `capped`: the search stopped taking in the
 * boxes in its way after ROUNDS tries, so a crossing may be one it could have avoided.
 * @typedef {{ points: [number, number][], crossings: number, capped: boolean }} Route
 */
/** `bounds`: the plot; a step outside it costs OUTSIDE. @typedef {{ gap?: number, stub?: number, margin?: number, bounds?: { x0: number, y0: number, x1: number, y1: number } | null }} RouteOptions */

/** A turn costs as much as this many px of travel. */
const BEND = 40;
/** Crossing the wall of a container the link may cross. */
const WALL = 120;
/** Extra cost per px inside a container that holds only one end: leave it promptly. */
const INSIDE = 0.25;
/** Extra cost per px of a step inside a box's margin. */
const NEAR = 4;
/** A step through a box the link may not enter. */
const HIT = 100000;
/** A step across the wall of a container that holds neither end: a detour up to twice this goes round it. */
const CROSS = 200;
/** A step outside the plot: a way round that leaves it costs more than crossing a container. */
const OUTSIDE = 1000;
/** How many times a search may take in the boxes its last path hit. */
const ROUNDS = 6;
/** A step between two legs heading the same way shorter than this is taken out. */
const JOG = 6;
const EPS = 1e-6;

/** @type {Record<string, [number, number]>} outward normal per side */
const NORMALS = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
// Heading index → step, in the order top, right, bottom, left.
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
/** @param {number} x @param {number} y */
const headingOf = (x, y) => (y < 0 ? 0 : x > 0 ? 1 : y > 0 ? 2 : 3);
/** Snapped to 1/1024 px, so lengths and their sums are exact and equal routes tie exactly. @param {number} v */
const q = (v) => Math.round(v * 1024) / 1024;

// ── A grid index over the boxes ─────────────────────────────────────────────

/** A uniform grid over boxes padded by `pad`, for rectangle queries. */
export class BoxIndex {
    /** @param {RouteBox[]} boxes @param {number} pad */
    constructor(boxes, pad) {
        this.boxes = boxes;
        this.pad = pad;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, size = 0;
        for (const b of boxes) {
            x0 = Math.min(x0, b.cx - b.hw - pad);
            y0 = Math.min(y0, b.cy - b.hh - pad);
            x1 = Math.max(x1, b.cx + b.hw + pad);
            y1 = Math.max(y1, b.cy + b.hh + pad);
            size += b.hw + b.hh;
        }
        if (!boxes.length) { x0 = y0 = 0; x1 = y1 = 1; }
        let cell = Math.max(24, (boxes.length ? size / boxes.length : 32) + 2 * pad);
        while (((x1 - x0) / cell) * ((y1 - y0) / cell) > 16384) cell *= 2;
        this.x0 = x0;
        this.y0 = y0;
        this.cell = cell;
        this.cols = Math.max(1, Math.ceil((x1 - x0) / cell));
        this.rows = Math.max(1, Math.ceil((y1 - y0) / cell));
        /** @type {number[][]} */
        this.cells = Array.from({ length: this.cols * this.rows }, () => []);
        boxes.forEach((b, i) => {
            this.cellsOf(b.cx - b.hw - pad, b.cy - b.hh - pad, b.cx + b.hw + pad, b.cy + b.hh + pad,
                (c) => { this.cells[c].push(i); });
        });
        this.stamp = new Int32Array(boxes.length);
        this.tick = 0;
        /** @type {number[] | null} Each rectangle asked about, four numbers apiece, while set (see `routeLinks`). */
        this.log = null;
    }

    /**
     * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
     * @param {(cell: number) => void} fn
     */
    cellsOf(x0, y0, x1, y1, fn) {
        const c0 = Math.max(0, Math.floor((x0 - this.x0) / this.cell));
        const c1 = Math.min(this.cols - 1, Math.floor((x1 - this.x0) / this.cell));
        const r0 = Math.max(0, Math.floor((y0 - this.y0) / this.cell));
        const r1 = Math.min(this.rows - 1, Math.floor((y1 - this.y0) / this.cell));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r * this.cols + c);
    }

    /**
     * Each box whose padded rectangle may overlap [x0, x1] × [y0, y1], once.
     * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
     * @param {(box: RouteBox, i: number) => void} fn
     */
    query(x0, y0, x1, y1, fn) {
        if (this.log) this.log.push(x0, y0, x1, y1);
        if (!this.boxes.length) return;
        if (++this.tick > 1e9) { this.tick = 1; this.stamp.fill(0); }
        const tick = this.tick;
        this.cellsOf(x0, y0, x1, y1, (c) => {
            for (const i of this.cells[c]) {
                if (this.stamp[i] === tick) continue;
                this.stamp[i] = tick;
                fn(this.boxes[i], i);
            }
        });
    }
}

// ── One link ────────────────────────────────────────────────────────────────

/**
 * A request resolved against the boxes.
 * @typedef {object} Link
 * @property {RouteAnchor} a @property {RouteAnchor} b
 * @property {[number, number] | null} nA @property {[number, number] | null} nB side normals
 * @property {number} stubA @property {number} stubB
 * @property {number} gapA @property {number} gapB
 * @property {Set<number>} soft ids of the containers it may cross: through boxes holding an end
 * @property {RouteBox[]} walls those boxes
 * @property {RouteBox[]} leave those of them that hold only one end
 * @property {RouteBox[]} ends the other through boxes: its end nodes
 * @property {string} key
 * @property {number} index
 * @property {[number, number][]} pts
 * @property {boolean} capped
 */

/**
 * @typedef {object} Ctx
 * @property {RouteBox[]} boxes
 * @property {BoxIndex} index
 * @property {Map<number, number>} byId id → index in boxes
 * @property {number} gap @property {number} stub @property {number} margin
 * @property {RouteOptions['bounds']} bounds
 */

/** @param {{ x: number, y: number }} p @param {RouteBox} b */
const holds = (p, b) => Math.abs(p.x - b.cx) < b.hw - 0.5 && Math.abs(p.y - b.cy) < b.hh - 0.5;

/**
 * @param {RouteRequest} req @param {number} i @param {Ctx} ctx
 * @returns {Link}
 */
function resolve(req, i, ctx) {
    const { a, b } = req;
    const nA = (a.side && NORMALS[a.side]) || null;
    const nB = (b.side && NORMALS[b.side]) || null;
    /** @type {Set<number>} */
    const soft = new Set();
    /** @type {RouteBox[]} */
    const walls = [];
    /** @type {RouteBox[]} */
    const ends = [];
    /** @type {RouteBox[]} */
    const leave = [];
    /** @type {Set<number>} */
    const seen = new Set();
    for (const id of req.through || []) {
        const k = ctx.byId.get(id);
        if (k === undefined || seen.has(id)) continue;
        seen.add(id);
        const box = ctx.boxes[k];
        const ha = holds(a, box);
        const hb = holds(b, box);
        if (ha || hb) {
            soft.add(id);
            walls.push(box);
            if (ha !== hb) leave.push(box);
        } else ends.push(box);
    }
    const L = {
        a, b, nA, nB,
        stubA: nA ? ctx.stub : 0,
        stubB: nB ? ctx.stub : 0,
        gapA: +(req.sourceGap || 0),
        gapB: +(req.targetGap || 0),
        soft, walls, leave, ends,
        key: req.key == null ? '' : String(req.key),
        index: i,
        /** @type {[number, number][]} */
        pts: [],
        capped: false,
    };
    fitStubs(L);
    if (nA) L.stubA = Math.min(L.stubA, roomAhead(L, a, nA, ctx) / 2);
    if (nB) L.stubB = Math.min(L.stubB, roomAhead(L, b, nB, ctx) / 2);
    return L;
}

/**
 * How far an end can go along its normal before it meets a box it may not enter
 * (within `margin` either side of its line), up to twice the stub. A stub takes half
 * of that, so it stops in the middle of a narrow gap, not inside the next box.
 * @param {Link} L @param {RouteAnchor} p @param {[number, number]} n @param {Ctx} ctx
 */
function roomAhead(L, p, n, ctx) {
    const reach = 2 * ctx.stub;
    const m = ctx.margin;
    let d = reach;
    const ex = p.x + n[0] * reach;
    const ey = p.y + n[1] * reach;
    ctx.index.query(Math.min(p.x, ex) - m, Math.min(p.y, ey) - m, Math.max(p.x, ex) + m, Math.max(p.y, ey) + m, (o) => {
        if (!blocks(L, o) || L.ends.includes(o)) return;
        // Beside the line, within the margin?
        const lat = n[0] ? Math.abs(o.cy - p.y) - o.hh : Math.abs(o.cx - p.x) - o.hw;
        if (lat >= m) return;
        // The near face, ahead of the end.
        const face = n[0] ? (o.cx - p.x) * n[0] - o.hw : (o.cy - p.y) * n[1] - o.hh;
        if (face >= 0 && face < d) d = face;
    });
    return d;
}

/**
 * Shorten the stubs where the simple shape has less room than two stubs: two facing
 * ends closer than that meet in a Z at the middle, and an L whose corner is closer
 * than a stub to an end still turns once. Full length again at the threshold, so it
 * is continuous.
 * @param {Link} L
 */
function fitStubs(L) {
    const { a, b, nA, nB } = L;
    if (!nA || !nB) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (nA[0] === -nB[0] && nA[1] === -nB[1]) {
        const d = dx * nA[0] + dy * nA[1];
        if (d > 0 && d < L.stubA + L.stubB) L.stubA = L.stubB = d / 2;
        return;
    }
    if (nA[0] * nB[0] + nA[1] * nB[1] !== 0) return;
    // Perpendicular: the corner lies `ahead` of each end.
    const aheadA = dx * nA[0] + dy * nA[1];
    const aheadB = -(dx * nB[0] + dy * nB[1]);
    if (aheadA > 0 && aheadB > 0) {
        L.stubA = Math.min(L.stubA, aheadA);
        L.stubB = Math.min(L.stubB, aheadB);
    }
}

/**
 * Drop coincident points, line up legs that are off the axis by less than 0.01 px
 * (the ends stay exact), then drop interior points that don't turn. A reversal is kept.
 * @param {[number, number][]} points
 * @returns {[number, number][]}
 */
function simplify(points) {
    /** @type {[number, number][]} */
    const out = [];
    points.forEach((p, i) => {
        const last = out[out.length - 1];
        if (last && Math.abs(last[0] - p[0]) < 0.01 && Math.abs(last[1] - p[1]) < 0.01) {
            // Keep the end exact.
            if (i === points.length - 1) out[out.length - 1] = [p[0], p[1]];
            return;
        }
        out.push([p[0], p[1]]);
    });
    const n = out.length;
    for (let i = 1; i < n - 1; i++) {
        for (const k of [0, 1]) if (Math.abs(out[i][k] - out[i - 1][k]) < 0.01) out[i][k] = out[i - 1][k];
    }
    for (const k of [0, 1]) {
        // Not the point after the start: two ends off by less than 0.01 keep that jog.
        for (let i = n - 2; i >= 2 && Math.abs(out[i][k] - out[i + 1][k]) < 0.01; i--) out[i][k] = out[i + 1][k];
    }
    for (let i = out.length - 2; i >= 1; i--) {
        const a = out[i - 1];
        const v = out[i];
        const b = out[i + 1];
        const cross = (v[0] - a[0]) * (b[1] - a[1]) - (v[1] - a[1]) * (b[0] - a[0]);
        const dot = (v[0] - a[0]) * (b[0] - v[0]) + (v[1] - a[1]) * (b[1] - v[1]);
        if (Math.abs(cross) < 0.01 && dot > 0) out.splice(i, 1);
    }
    return out;
}

/**
 * Snapped, sorted, with duplicates dropped.
 * @param {number[]} v
 */
function lines(v) {
    const sorted = Float64Array.from(v, q).sort();
    /** @type {number[]} */
    const out = [];
    for (let i = 0; i < sorted.length; i++) {
        if (!out.length || sorted[i] - out[out.length - 1] > EPS) out.push(sorted[i]);
    }
    return out;
}

/** @param {number[]} lines @param {number} v */
function lineAt(lines, v) {
    let lo = 0;
    let hi = lines.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (lines[mid] < v - EPS) lo = mid + 1; else hi = mid;
    }
    return lo;
}

// Search buffers, reused across links and grown as needed.
let G = new Float64Array(0);
let BIAS = new Float64Array(0);
let PARENT = new Int32Array(0);
let STAMP = new Int32Array(0);
let gen = 0;
/** @param {number} n */
function buffers(n) {
    if (n > G.length) {
        const size = Math.max(n, G.length * 2, 4096);
        G = new Float64Array(size);
        BIAS = new Float64Array(size);
        PARENT = new Int32Array(size);
        STAMP = new Int32Array(size);
    }
    // Tags only ever grow, so a stale stamp or step cost never matches.
    if (++gen > 1e9) { STAMP.fill(0); STEP_TAG.fill(0); gen = 1; }
    return gen;
}

/**
 * A binary min-heap of states on reused typed arrays. A key is f (a multiple of
 * 1/1024) plus the tie-break t scaled below that step, so one number orders both.
 */
class Heap {
    constructor() {
        this.k = new Float64Array(1024);
        this.s = new Int32Array(1024);
        this.size = 0;
    }
    clear() { this.size = 0; }
    /** @param {number} f @param {number} t @param {number} state */
    push(f, t, state) {
        if (this.size === this.k.length) {
            const k = new Float64Array(this.size * 2); k.set(this.k); this.k = k;
            const s = new Int32Array(this.size * 2); s.set(this.s); this.s = s;
        }
        const key = f + Math.min(t, 16383) * TIE;
        const { k, s } = this;
        let i = this.size++;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (k[p] <= key) break;
            k[i] = k[p]; s[i] = s[p];
            i = p;
        }
        k[i] = key; s[i] = state;
    }
    /** The smallest entry's f; then `pop` takes it. */
    top() { return Math.floor(this.k[0] * 1024) / 1024; }
    /** @returns {number} the state */
    pop() {
        const { k, s } = this;
        const state = s[0];
        const n = --this.size;
        if (n > 0) {
            const key = k[n];
            const v = s[n];
            let i = 0;
            for (;;) {
                let c = 2 * i + 1;
                if (c >= n) break;
                if (c + 1 < n && k[c + 1] < k[c]) c++;
                if (k[c] >= key) break;
                k[i] = k[c]; s[i] = s[c];
                i = c;
            }
            k[i] = key; s[i] = v;
        }
        return state;
    }
}
// Scales a tie-break below the 1/1024 step of a cost: t < 2^14, so t * TIE < 2^-10.
const TIE = 2 ** -24;
const HEAP = new Heap();
// Step costs per grid point, reused: cost, and the search that wrote it.
let STEPS = new Float64Array(0);
let STEP_TAG = new Int32Array(0);

/**
 * What the grid lines on one axis run through, so a step is priced against the few
 * boxes its own line meets: `at[k]` to `at[k + 1]` are line k's entries in `lo`/`hi`
 * (the box's extent along the line) and `kind`. Reused across searches.
 */
class LineBoxes {
    constructor() {
        this.at = new Int32Array(0);
        /** @type {number[]} */
        this.lo = [];
        /** @type {number[]} */
        this.hi = [];
        /** @type {number[]} */
        this.kind = [];
        /** @type {boolean[]} the line runs outside the plot */
        this.out = [];
    }

    /**
     * @param {number[]} lines where the lines sit
     * @param {0 | 1} ax 0 for vertical lines (sit at x), 1 for horizontal ones
     * @param {Link} L @param {RouteBox[]} obstacles @param {number} mm
     * @param {RouteOptions['bounds']} bounds
     */
    fill(lines, ax, L, obstacles, mm, bounds) {
        if (this.at.length <= lines.length) this.at = new Int32Array(lines.length * 2 + 1);
        const { at, lo, hi, kind, out } = this;
        let n = 0;
        const add = (/** @type {RouteBox} */ o, /** @type {number} */ k) => {
            lo[n] = ax ? o.cx - o.hw : o.cy - o.hh;
            hi[n] = ax ? o.cx + o.hw : o.cy + o.hh;
            kind[n++] = k;
        };
        for (let k = 0; k < lines.length; k++) {
            const v = lines[k];
            at[k] = n;
            out[k] = !!bounds && (ax ? v < bounds.y0 - 0.5 || v > bounds.y1 + 0.5 : v < bounds.x0 - 0.5 || v > bounds.x1 + 0.5);
            for (const o of obstacles) {
                const c = ax ? o.cy : o.cx, h = ax ? o.hh : o.hw;
                const inside = v < c + h && v > c - h;
                if (o.holds && !L.soft.has(o.id)) {
                    if (inside) add(o, CROSSED);
                } else if (inside) add(o, L.ends.includes(o) ? END : BODY);
                else if (v < c + h + mm && v > c - h - mm && !L.ends.includes(o)) add(o, MARGIN);
            }
            for (const w of L.leave) if (ax ? v < w.cy + w.hh && v > w.cy - w.hh : v < w.cx + w.hw && v > w.cx - w.hw) add(w, LEFT);
            for (const w of L.walls) if (ax ? v < w.cy + w.hh && v > w.cy - w.hh : v < w.cx + w.hw && v > w.cx - w.hw) add(w, WALLED);
        }
        at[lines.length] = n;
    }

    /**
     * What a step along line `k` costs beyond its length: through a box, within the
     * margin of a box other than its own ends, inside a container it is leaving,
     * across a wall.
     * @param {number} k @param {number} s0 @param {number} s1 its span, s0 < s1
     * @param {number} mm @param {number} b0 @param {number} b1 the plot's extent along the line
     */
    penalty(k, s0, s1, mm, b0, b1) {
        const { at, lo, hi, kind } = this;
        let pen = this.out[k] || s0 < b0 || s1 > b1 ? OUTSIDE : 0;
        for (let e = at[k]; e < at[k + 1]; e++) {
            const l = lo[e], r = hi[e], what = kind[e];
            if (what <= MARGIN) {
                if (what !== MARGIN && s0 < r && s1 > l) pen += HIT;
                // By the length run inside the margin, so a short unavoidable step costs little.
                else if (what !== END && s0 < r + mm && s1 > l - mm) pen += NEAR * (Math.min(s1, r + mm) - Math.max(s0, l - mm));
            } else if (what === LEFT) {
                if (s0 < r && s1 > l) pen += INSIDE * (Math.min(s1, r) - Math.max(s0, l));
            } else {
                const each = what === CROSSED ? CROSS : WALL;
                if (l > s0 && l < s1) pen += each;
                if (r > s0 && r < s1) pen += each;
            }
        }
        return pen;
    }
}
// What a line meets: a box it runs through, one of the link's own end boxes, the margin
// beside a box, a container that holds neither end, one the link is leaving, its wall.
const BODY = 0, END = 1, MARGIN = 2, CROSSED = 3, LEFT = 4, WALLED = 5;
const ALONG_X = new LineBoxes();
const ALONG_Y = new LineBoxes();

/**
 * The fewest turns from heading `h` to a goal (dx, dy) away, arriving with heading
 * `goal` (-1: any). Never more than the true count, so the search stays exact.
 * @param {number} dx @param {number} dy @param {number} h @param {number} goal
 */
function turnsLeft(dx, dy, h, goal) {
    if (goal < 0) {
        const ahead = dx * DX[h] + dy * DY[h];
        const side = dx * DY[h] - dy * DX[h];
        if (ahead < -EPS) return 2;
        return Math.abs(side) < EPS ? 0 : 1;
    }
    // Turn the frame so the goal heading is +x: (u, v) along and across it.
    const gx = DX[goal], gy = DY[goal];
    const u = dx * gx + dy * gy;
    const v = dy * gx - dx * gy;
    const hu = DX[h] * gx + DY[h] * gy;
    // A turn may come at the goal itself, so level (u = 0) counts as ahead.
    if (hu === 1) return Math.abs(v) < EPS && u > -EPS ? 0 : u > -EPS ? 2 : 4;
    if (hu === -1) return Math.abs(v) < EPS ? 4 : 2;
    // Across: one turn if the goal is ahead on that axis and ahead along the goal heading.
    const hv = DY[h] * gx - DX[h] * gy;
    return v * hv > -EPS && u > -EPS ? 1 : 3;
}

/** BEND × `turnsLeft`, by goal heading (+1), heading, and where the goal lies on x and y (before, level, after). */
const TURNS = new Float64Array(5 * 4 * 9);
for (let goal = -1; goal < 4; goal++) for (let h = 0; h < 4; h++) for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) {
    TURNS[((goal + 1) * 4 + h) * 9 + x * 3 + y] = BEND * turnsLeft(x - 1, y - 1, h, goal);
}
/** How far each line is from the goal's, and on which side the goal lies (0 before, 1 level, 2 after). @param {number[]} lines @param {number} g */
const toGoal = (lines, g) => ({
    far: Float64Array.from(lines, (v) => Math.abs(v - g)),
    way: Uint8Array.from(lines, (v) => (g - v < -EPS ? 0 : g - v > EPS ? 2 : 1)),
});

/**
 * A* from p1 (leaving along the source normal) to p3 (arriving so the last leg runs
 * into the target), on the grid of this link's own lines.
 * @param {Link} L @param {[number, number]} p1 @param {[number, number]} p3
 * @param {RouteBox[]} obstacles @param {Ctx} ctx
 * @returns {[number, number][]}
 */
function search(L, p1, p3, obstacles, ctx) {
    const m = ctx.margin;
    const s = ctx.stub;
    const xv = [p1[0], p3[0]];
    const yv = [p1[1], p3[1]];
    for (const e of L.ends) {
        xv.push(e.cx - e.hw - s, e.cx + e.hw + s);
        yv.push(e.cy - e.hh - s, e.cy + e.hh + s);
    }
    // The middle of the gap between the two end boxes, on each axis they are apart.
    for (let i = 0; i < L.ends.length; i++) {
        for (let k = i + 1; k < L.ends.length; k++) {
            const A = L.ends[i];
            const B = L.ends[k];
            const gx = Math.abs(A.cx - B.cx) - A.hw - B.hw;
            const gy = Math.abs(A.cy - B.cy) - A.hh - B.hh;
            if (gx > 0) xv.push(A.cx < B.cx ? (A.cx + A.hw + B.cx - B.hw) / 2 : (B.cx + B.hw + A.cx - A.hw) / 2);
            if (gy > 0) yv.push(A.cy < B.cy ? (A.cy + A.hh + B.cy - B.hh) / 2 : (B.cy + B.hh + A.cy - A.hh) / 2);
        }
    }
    for (const o of obstacles) {
        if (L.ends.includes(o)) continue;
        xv.push(o.cx - o.hw - m, o.cx + o.hw + m);
        yv.push(o.cy - o.hh - m, o.cy + o.hh + m);
        // Inside a container it may cross, along its walls.
        if (o.holds) {
            xv.push(o.cx - o.hw + m, o.cx + o.hw - m);
            yv.push(o.cy - o.hh + m, o.cy + o.hh - m);
        }
    }
    for (const w of L.walls) {
        xv.push(w.cx - w.hw - m, w.cx - w.hw + m, w.cx + w.hw - m, w.cx + w.hw + m);
        yv.push(w.cy - w.hh - m, w.cy - w.hh + m, w.cy + w.hh - m, w.cy + w.hh + m);
    }
    const xs = lines(xv);
    const ys = lines(yv);
    const nx = xs.length;
    const ny = ys.length;
    const si = lineAt(xs, q(p1[0])), sj = lineAt(ys, q(p1[1]));
    const gi = lineAt(xs, q(p3[0])), gj = lineAt(ys, q(p3[1]));
    const tag = buffers(nx * ny * 4);
    // Step costs, cached: [node] for the step right, [nx * ny + node] for the step down.
    if (STEPS.length < nx * ny * 2) {
        STEPS = new Float64Array(Math.max(nx * ny * 2, STEPS.length * 2));
        STEP_TAG = new Int32Array(STEPS.length);
    }
    const mm = m - 0.5;
    ALONG_X.fill(ys, 1, L, obstacles, mm, ctx.bounds);
    ALONG_Y.fill(xs, 0, L, obstacles, mm, ctx.bounds);
    const B = ctx.bounds;
    const bx0 = B ? B.x0 - 0.5 : -Infinity, bx1 = B ? B.x1 + 0.5 : Infinity;
    const by0 = B ? B.y0 - 0.5 : -Infinity, by1 = B ? B.y1 + 0.5 : Infinity;
    const down = nx * ny;
    const goalIn = L.nB ? headingOf(-L.nB[0], -L.nB[1]) : -1;
    const goalBad = L.nB ? headingOf(L.nB[0], L.nB[1]) : -1;
    const { far: farX, way: wayX } = toGoal(xs, xs[gi]);
    const { far: farY, way: wayY } = toGoal(ys, ys[gj]);
    const turns = (goalIn + 1) * 36;
    // Distance plus the fewest turns still needed: what a state can't do better than.
    const dist = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ h) =>
        farX[i] + farY[j] + TURNS[turns + h * 9 + wayX[i] * 3 + wayY[j]];

    const heap = HEAP;
    heap.clear();
    const seed = (/** @type {number} */ h) => {
        const k = (sj * nx + si) * 4 + h;
        STAMP[k] = tag; G[k] = 0; BIAS[k] = 0; PARENT[k] = -1;
        const d = dist(si, sj, h);
        heap.push(q(d), d, k);
    };
    if (L.nA) seed(headingOf(L.nA[0], L.nA[1]));
    else for (let h = 0; h < 4; h++) seed(h);

    // Equal costs tie exactly. A state keeps the first path that reached it at its cost
    // (the heap's order, the same every time); among the paths that reach the goal at
    // the best cost, the one whose legs lie further up and left wins (BIAS: each step's
    // length times where it runs, from the grid's top left). BIAS only grows, so a tie
    // that already loses stops there. Comparing BIAS at every state too would be exact,
    // but costs a third of the search for about one more flip in an orbit.
    let best = Infinity;
    let bestBias = Infinity;
    let bestK = -1;
    while (heap.size) {
        const f = heap.top();
        const k = heap.pop();
        if (f > best) break;
        const gk = G[k];
        const bk = BIAS[k];
        const h = k & 3;
        const node = k >> 2;
        const i = node % nx;
        const j = (node - i) / nx;
        if (f > gk + dist(i, j, h) + EPS) continue; // stale
        if (f === best && bk >= bestBias) continue; // can only tie, and loses the tie
        if (i === gi && j === gj && h !== goalBad) {
            const total = gk + (goalIn < 0 || h === goalIn ? 0 : BEND);
            if (total < best || (total === best && bk < bestBias)) { best = total; bestBias = bk; bestK = k; }
        }
        for (let d = 0; d < 4; d++) {
            if (d === ((h + 2) & 3)) continue;
            const ni = i + DX[d];
            const nj = j + DY[d];
            if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
            // The step right or down from the lower of its two points.
            const across = d === 1 || d === 3;
            const ri = d === 3 ? ni : i;
            const rj = d === 0 ? nj : j;
            const slot = (across ? 0 : down) + rj * nx + ri;
            const len = across ? xs[ri + 1] - xs[ri] : ys[rj + 1] - ys[rj];
            if (STEP_TAG[slot] !== tag) {
                STEP_TAG[slot] = tag;
                STEPS[slot] = len + q(across
                    ? ALONG_X.penalty(rj, xs[ri], xs[ri + 1], mm, bx0, bx1)
                    : ALONG_Y.penalty(ri, ys[rj], ys[rj + 1], mm, by0, by1));
            }
            const cost = gk + STEPS[slot] + (d === h ? 0 : BEND);
            const bias = bk + len * (across ? ys[j] - ys[0] : xs[i] - xs[0]);
            const nk = (nj * nx + ni) * 4 + d;
            if (STAMP[nk] !== tag || cost < G[nk]) {
                STAMP[nk] = tag; G[nk] = cost; BIAS[nk] = bias; PARENT[nk] = k;
                const hd = dist(ni, nj, d);
                heap.push(q(cost + hd), hd, nk);
            }
        }
    }
    if (bestK < 0) return [p1, [p3[0], p1[1]], p3];
    /** @type {[number, number][]} */
    const out = [];
    for (let k = bestK; k >= 0; k = PARENT[k]) {
        const node = k >> 2;
        const i = node % nx;
        out.push([xs[i], ys[(node - i) / nx]]);
    }
    out.reverse();
    // The grid holds p1 and p3 exactly; keep the ends exact.
    out[0] = [p1[0], p1[1]];
    out[out.length - 1] = [p3[0], p3[1]];
    return out;
}

/**
 * Whether box `o` blocks link L: every box but the containers it may cross.
 * @param {Link} L @param {RouteBox} o
 */
const blocks = (L, o) => !L.soft.has(o.id);

/**
 * Route one link: search, taking in the boxes each path hits, then settle.
 * @param {Link} L @param {Ctx} ctx
 * @returns {[number, number][]}
 */
function routePath(L, ctx) {
    const { a, b, nA, nB } = L;
    /** @type {[number, number]} */
    const p1 = nA ? [a.x + nA[0] * L.stubA, a.y + nA[1] * L.stubA] : [a.x, a.y];
    /** @type {[number, number]} */
    const p3 = nB ? [b.x + nB[0] * L.stubB, b.y + nB[1] * L.stubB] : [b.x, b.y];
    const m = ctx.margin;
    const mm = m - 0.5;
    /** @type {RouteBox[]} */
    const obstacles = [...L.ends];
    /** @type {Set<RouteBox>} */
    const taken = new Set(obstacles);
    /** @type {[number, number][]} */
    let path = [];
    let added = false;
    for (let round = 0; round < ROUNDS; round++) {
        path = search(L, p1, p3, obstacles, ctx);
        added = false;
        for (let i = 0; i < path.length - 1; i++) {
            const x0 = Math.min(path[i][0], path[i + 1][0]), x1 = Math.max(path[i][0], path[i + 1][0]);
            const y0 = Math.min(path[i][1], path[i + 1][1]), y1 = Math.max(path[i][1], path[i + 1][1]);
            ctx.index.query(x0 - m, y0 - m, x1 + m, y1 + m, (o) => {
                if (taken.has(o) || !blocks(L, o)) return;
                if (x0 < o.cx + o.hw + mm && x1 > o.cx - o.hw - mm && y0 < o.cy + o.hh + mm && y1 > o.cy - o.hh - mm) {
                    taken.add(o);
                    obstacles.push(o);
                    added = true;
                }
            });
        }
        if (!added) break;
    }
    // The last path still met a box it had not taken in.
    L.capped = added;
    // A container the path crosses is one of its own from here: settling may move a leg
    // inside it, never out through what it holds.
    for (const o of obstacles) {
        if (!o.holds || L.soft.has(o.id)) continue;
        for (let i = 0; i < path.length - 1; i++) {
            const x0 = Math.min(path[i][0], path[i + 1][0]), x1 = Math.max(path[i][0], path[i + 1][0]);
            const y0 = Math.min(path[i][1], path[i + 1][1]), y1 = Math.max(path[i][1], path[i + 1][1]);
            if (x0 < o.cx + o.hw && x1 > o.cx - o.hw && y0 < o.cy + o.hh && y1 > o.cy - o.hh) {
                L.soft.add(o.id);
                L.walls.push(o);
                break;
            }
        }
    }
    // Take out the search's small jogs first, so settling moves whole legs.
    const pts = dejog(L, simplify([[a.x, a.y], ...path, [b.x, b.y]]), ctx);
    for (let j = 1; j < pts.length - 2; j++) settleLeg(L, pts, j, ctx);
    return dejog(L, simplify(pts), ctx);
}

/**
 * Take out a step shorter than JOG between two legs heading the same way (one leg
 * kept off a box by its margin, the next lined up with a stub): one of the two moves
 * onto the other's line, if that crosses nothing new. Stubs never move.
 * @param {Link} L @param {[number, number][]} pts @param {Ctx} ctx
 * @returns {[number, number][]}
 */
function dejog(L, pts, ctx) {
    for (let j = 1; j < pts.length - 2; j++) {
        const P = pts[j];
        const Q = pts[j + 1];
        // The step's axis: 0 when it runs along x (the legs either side are vertical).
        const k = Math.abs(P[1] - Q[1]) < EPS ? 0 : 1;
        const o = 1 - k;
        const len = Math.abs(P[k] - Q[k]);
        if (len < EPS || len >= JOG) continue;
        const prev = pts[j - 1];
        const next = pts[j + 2];
        if (Math.abs(prev[k] - P[k]) > EPS || Math.abs(next[k] - Q[k]) > EPS) continue;
        if (Math.sign(P[o] - prev[o]) !== Math.sign(next[o] - Q[o])) continue;
        const before = countCrossings(L, pts, ctx);
        const close = countNear(L, pts, ctx);
        // Move the leg before the step onto the leg after it, or the other way.
        /** @type {[number, number, number][]} [first point, last point, line] */
        const moves = [];
        if (j - 1 >= 1) moves.push([j - 1, j, Q[k]]);
        if (j + 1 <= pts.length - 3) moves.push([j + 1, j + 2, P[k]]);
        for (const [m0, m1, line] of moves) {
            /** @type {[number, number][]} */
            const tried = pts.map((p) => [p[0], p[1]]);
            tried[m0][k] = line;
            tried[m1][k] = line;
            if (countCrossings(L, tried, ctx) > before || countNear(L, tried, ctx) > close) continue;
            return dejog(L, simplify(tried), ctx);
        }
    }
    return pts;
}

/**
 * The free channel around inner leg j along the axis it sits at, between the nearest
 * boxes on either side (and inside the walls of a container it is in).
 * @param {Link} L @param {Ctx} ctx @param {0 | 1} ax 0 for a vertical leg (sits at x)
 * @param {number} X where it sits @param {number} s0 @param {number} s1 its span on the other axis
 * @param {number} w0 @param {number} w1 the window to look in
 * @returns {{ lo: number, hi: number, loRaw: number, hiRaw: number } | null} null when
 *   the leg is already within a box's margin
 */
function channel(L, ctx, ax, X, s0, s1, w0, w1) {
    const m = ctx.margin;
    const mm = m - 0.5;
    let lo = -Infinity, hi = Infinity, loRaw = -Infinity, hiRaw = Infinity;
    let stuck = false;
    const look = ax === 0
        ? [w0 - m, s0 - m, w1 + m, s1 + m]
        : [s0 - m, w0 - m, s1 + m, w1 + m];
    ctx.index.query(look[0], look[1], look[2], look[3], (o) => {
        if (stuck) return;
        const bl = ax === 0 ? o.cx - o.hw : o.cy - o.hh;
        const br = ax === 0 ? o.cx + o.hw : o.cy + o.hh;
        const ol = ax === 0 ? o.cy - o.hh : o.cx - o.hw;
        const or = ax === 0 ? o.cy + o.hh : o.cx + o.hw;
        if (!(ol - mm < s1 && or + mm > s0)) return;
        if (br + m < w0 || bl - m > w1) return;
        if (!blocks(L, o)) {
            // A wall it may cross: keep to its side of each wall.
            if (X > bl && X < br) {
                if (bl + m > lo) { lo = bl + m; loRaw = bl; }
                if (br - m < hi) { hi = br - m; hiRaw = br; }
            } else if (X <= bl) {
                if (bl - m < hi) { hi = bl - m; hiRaw = bl; }
            } else if (br + m > lo) { lo = br + m; loRaw = br; }
            return;
        }
        if (X > bl - mm && X < br + mm) { stuck = true; return; }
        // A box beside the span only through its margin limits the room, but the
        // channel's middle is measured between boxes beside the span itself.
        const beside = ol < s1 && or > s0;
        if (X <= bl - mm) {
            hi = Math.min(hi, bl - m);
            if (beside) hiRaw = Math.min(hiRaw, bl);
        } else {
            lo = Math.max(lo, br + m);
            if (beside) loRaw = Math.max(loRaw, br);
        }
    });
    return stuck ? null : { lo, hi, loRaw, hiRaw };
}

/**
 * Where inner leg j may sit, and where it would like to. A leg whose two neighbours
 * leave to opposite sides (a Z's middle) wants the middle of its channel; one whose
 * neighbours leave to the same side (a U's far leg) wants to stay as close as it may,
 * but a stub off the boxes beside it.
 * @param {Link} L @param {[number, number][]} pts @param {number} j @param {Ctx} ctx
 * @param {number} reach how far past its own turns to look, for a U's far leg
 * @returns {{ ax: 0 | 1, X: number, lo: number, hi: number, want: number } | null}
 */
function legRoom(L, pts, j, ctx, reach) {
    const P = pts[j];
    const Q = pts[j + 1];
    const vertical = Math.abs(P[0] - Q[0]) < EPS;
    // A leg shrunk to nothing by an earlier move has no axis.
    if (vertical === Math.abs(P[1] - Q[1]) < EPS) return null;
    /** @type {0 | 1} */
    const ax = vertical ? 0 : 1;
    const o = ax === 0 ? 1 : 0;
    const X = P[ax];
    const prev = pts[j - 1][ax];
    const next = pts[j + 2][ax];
    const sp = Math.sign(X - prev);
    const sn = Math.sign(next - X);
    if (!sp || !sn) return null;
    // A stub keeps its length; a neighbour never turns back.
    const first = j === 1;
    const last = j === pts.length - 3;
    const cp = first ? L.stubA : 0;
    const cn = last ? L.stubB : 0;
    // The raw bound of a stub is the box edge, not the anchor: the gap is the box's.
    const rp = first ? prev - sp * L.gapA : prev;
    const rn = last ? next + sn * L.gapB : next;
    let lo = -Infinity, hi = Infinity, loRaw = -Infinity, hiRaw = Infinity;
    if (sp > 0) { lo = prev + cp; loRaw = rp; } else { hi = prev - cp; hiRaw = rp; }
    if (sn > 0) { hi = Math.min(hi, next - cn); hiRaw = Math.min(hiRaw, rn); } else { lo = Math.max(lo, next + cn); loRaw = Math.max(loRaw, rn); }
    const s0 = Math.min(P[o], Q[o]);
    const s1 = Math.max(P[o], Q[o]);
    const pad = ctx.margin + ctx.stub + Math.max(L.gapA, L.gapB) + 1;
    const w0 = Number.isFinite(lo) ? Math.min(lo, X) : X - reach;
    const w1 = Number.isFinite(hi) ? Math.max(hi, X) : X + reach;
    const free = channel(L, ctx, ax, X, s0, s1, w0 - pad, w1 + pad);
    if (!free) return null;
    const flo = Math.max(lo, free.lo);
    const fhi = Math.min(hi, free.hi);
    if (flo > fhi + EPS) return null;
    let want = X;
    if (sp === sn) {
        const l = Math.max(loRaw, free.loRaw);
        const h = Math.min(hiRaw, free.hiRaw);
        want = (l + h) / 2;
    } else if (sp > 0) {
        // A U's far leg passes the boxes it wraps a stub off, where it has room, so
        // where it crosses another link's stub it is clear of that link's marker.
        if (Number.isFinite(free.loRaw)) want = Math.max(X, free.loRaw + ctx.stub);
    } else if (Number.isFinite(free.hiRaw)) want = Math.min(X, free.hiRaw - ctx.stub);
    return { ax, X, lo: flo, hi: fhi, want: Math.min(fhi, Math.max(flo, want)) };
}

/**
 * Move inner leg j to where it wants to sit.
 * @param {Link} L @param {[number, number][]} pts @param {number} j @param {Ctx} ctx
 */
function settleLeg(L, pts, j, ctx) {
    const room = legRoom(L, pts, j, ctx, 0);
    if (!room || Math.abs(room.want - room.X) < EPS) return;
    pts[j][room.ax] = room.want;
    pts[j + 1][room.ax] = room.want;
}

/**
 * How many legs run through a box the link may not enter.
 * @param {Link} L @param {[number, number][]} pts @param {Ctx} ctx
 */
function countCrossings(L, pts, ctx) {
    let n = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        const x0 = Math.min(pts[i][0], pts[i + 1][0]), x1 = Math.max(pts[i][0], pts[i + 1][0]);
        const y0 = Math.min(pts[i][1], pts[i + 1][1]), y1 = Math.max(pts[i][1], pts[i + 1][1]);
        ctx.index.query(x0, y0, x1, y1, (o) => {
            if (!blocks(L, o)) return;
            if (x0 < o.cx + o.hw && x1 > o.cx - o.hw && y0 < o.cy + o.hh && y1 > o.cy - o.hh) n++;
        });
    }
    return n;
}

/**
 * How many legs pass within the margin of a box the link may not enter, its own end
 * nodes left out.
 * @param {Link} L @param {[number, number][]} pts @param {Ctx} ctx
 */
function countNear(L, pts, ctx) {
    const m = ctx.margin - 0.5;
    let n = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        const x0 = Math.min(pts[i][0], pts[i + 1][0]), x1 = Math.max(pts[i][0], pts[i + 1][0]);
        const y0 = Math.min(pts[i][1], pts[i + 1][1]), y1 = Math.max(pts[i][1], pts[i + 1][1]);
        ctx.index.query(x0 - m, y0 - m, x1 + m, y1 + m, (o) => {
            if (!blocks(L, o) || L.ends.includes(o)) return;
            if (x0 < o.cx + o.hw + m && x1 > o.cx - o.hw - m && y0 < o.cy + o.hh + m && y1 > o.cy - o.hh - m) n++;
        });
    }
    return n;
}

// ── Spreading legs that share a line ────────────────────────────────────────

/**
 * Which way two legs on one line should be ordered so the paths part without
 * crossing: walk both paths on from the shared leg until one turns off; the one that
 * turns left stays left. A turn both take together keeps the order, so walk on.
 * @param {[number, number][]} pp @param {number} jp
 * @param {[number, number][]} qp @param {number} jq
 * @param {0 | 1} ax the axis the legs sit at
 * @param {1 | -1} dir walk toward the larger (1) or smaller (-1) end
 * @returns {{ order: number, pinned: boolean, reach: number }} order 1 when P belongs at
 *   the larger coordinate, -1 the smaller, 0 unknown; pinned when a path turns off onto
 *   its first or last leg there, which spreading can't move; reach, that leg's length
 */
function walkOrder(pp, jp, qp, jq, ax, dir) {
    let hx = ax === 0 ? 0 : dir;
    let hy = ax === 0 ? dir : 0;
    const start = (/** @type {[number, number][]} */ pts, /** @type {number} */ j) => {
        const along = (pts[j + 1][0] - pts[j][0]) * hx + (pts[j + 1][1] - pts[j][1]) * hy;
        return along > 0 ? { k: j + 1, step: 1 } : { k: j, step: -1 };
    };
    const P = start(pp, jp);
    const Q = start(qp, jq);
    // 1 left, -1 right, 0 the path ends, relative to the heading.
    const turn = (/** @type {[number, number][]} */ pts, /** @type {{ k: number, step: number }} */ w) => {
        const nk = w.k + w.step;
        if (nk < 0 || nk >= pts.length) return 0;
        const dx = pts[nk][0] - pts[w.k][0];
        const dy = pts[nk][1] - pts[w.k][1];
        // Left of heading (hx, hy) on screen (y down) is (hy, -hx).
        const s = dx * hy - dy * hx;
        return s > EPS ? 1 : s < -EPS ? -1 : 0;
    };
    // The length of the leg a walker turns onto when it is a first or last leg, else 0.
    const pinnedNext = (/** @type {[number, number][]} */ pts, /** @type {{ k: number, step: number }} */ w) => {
        const leg = w.step > 0 ? w.k : w.k - 1;
        if (leg !== 0 && leg !== pts.length - 2) return 0;
        return Math.hypot(pts[leg + 1][0] - pts[leg][0], pts[leg + 1][1] - pts[leg][1]) || EPS;
    };
    let left = 0;
    let reach = 0;
    for (let guard = 0; guard < 64; guard++) {
        const eP = pp[P.k][0] * hx + pp[P.k][1] * hy;
        const eQ = qp[Q.k][0] * hx + qp[Q.k][1] * hy;
        const tP = turn(pp, P);
        const tQ = turn(qp, Q);
        if (Math.abs(eP - eQ) > 0.5) {
            // The one that ends its leg first turns off there.
            left = eP < eQ ? tP : -tQ;
            reach = eP < eQ ? pinnedNext(pp, P) : pinnedNext(qp, Q);
            break;
        }
        if (tP !== tQ) {
            left = Math.sign(tP - tQ);
            const rp = pinnedNext(pp, P);
            const rq = pinnedNext(qp, Q);
            reach = rp && rq ? Math.min(rp, rq) : rp || rq;
            break;
        }
        if (!tP) break;
        // Both turn the same way together: walk on along the new heading.
        const nk = P.k + P.step;
        const nx = pp[nk][0] - pp[P.k][0];
        const ny = pp[nk][1] - pp[P.k][1];
        const len = Math.hypot(nx, ny) || 1;
        hx = Math.round(nx / len);
        hy = Math.round(ny / len);
        P.k = nk;
        Q.k += Q.step;
    }
    // Left of the starting heading, as a coordinate: for a vertical leg walked down
    // (dir 1) left is +x; for a horizontal leg walked right, left is -y.
    return { order: ax === 0 ? left * dir : -left * dir, pinned: reach > 0, reach };
}

/**
 * @typedef {object} Leg
 * @property {number} li which link @property {number} j which leg of it
 * @property {number} c the coordinate it sits at
 * @property {number} s0 @property {number} s1 its span
 * @property {boolean} fixed a first or last leg, which never moves
 * @property {number} lo @property {number} hi where it may sit
 */

/**
 * Set the legs of different links that share a line `gap` apart.
 * @param {Link[]} links @param {Ctx} ctx
 */
function spread(links, ctx) {
    const gap = ctx.gap;
    for (const ax of /** @type {(0 | 1)[]} */ ([0, 1])) {
        const o = ax === 0 ? 1 : 0;
        /** @type {Leg[]} */
        const legs = [];
        links.forEach((L, li) => {
            const pts = L.pts;
            if (!pts || pts.length < 2) return;
            const last = pts.length - 2;
            for (let j = 0; j <= last; j++) {
                const P = pts[j];
                const Q = pts[j + 1];
                if (Math.abs(P[ax] - Q[ax]) > EPS || Math.abs(P[o] - Q[o]) < EPS) continue;
                legs.push({
                    li, j, c: P[ax], s0: Math.min(P[o], Q[o]), s1: Math.max(P[o], Q[o]),
                    fixed: j === 0 || j === last, lo: P[ax], hi: P[ax],
                });
            }
        });
        legs.sort((p, r) => p.c - r.c || p.li - r.li || p.j - r.j);
        // Group legs within `gap` of each other whose spans overlap.
        const parent = legs.map((_, i) => i);
        const find = (/** @type {number} */ i) => {
            while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
            return i;
        };
        for (let i = 0; i < legs.length; i++) {
            for (let k = i + 1; k < legs.length && legs[k].c - legs[i].c < gap - 0.01; k++) {
                if (legs[i].li === legs[k].li) continue;
                const overlap = Math.min(legs[i].s1, legs[k].s1) - Math.max(legs[i].s0, legs[k].s0);
                if (overlap > 0.5) {
                    const a = find(i), b = find(k);
                    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
                }
            }
        }
        /** @type {Map<number, Leg[]>} */
        const groups = new Map();
        legs.forEach((leg, i) => {
            const r = find(i);
            const g = groups.get(r);
            if (g) g.push(leg); else groups.set(r, [leg]);
        });
        for (const group of groups.values()) {
            if (group.length < 2 || group.every((l) => l.fixed)) continue;
            spreadGroup(group, links, ctx, ax);
        }
    }
}

/**
 * Order one group and set its movable legs `gap` apart about the group's line,
 * closer together if their room is too narrow.
 * @param {Leg[]} group @param {Link[]} links @param {Ctx} ctx @param {0 | 1} ax
 */
function spreadGroup(group, links, ctx, ax) {
    const gap = ctx.gap;
    group.sort((P, Q) => {
        const pp = links[P.li].pts;
        const qp = links[Q.li].pts;
        // Where the two ends disagree the paths must cross; let them cross at the end
        // where neither turns onto a first or last leg, since that leg can't be spread.
        // Where both do, on the longer one, so the crossing is clear of the node and
        // its marker. Following `f` crosses at the backward end, `b` at the forward one.
        const f = walkOrder(pp, P.j, qp, Q.j, ax, 1);
        const b = walkOrder(pp, P.j, qp, Q.j, ax, -1);
        const crossFront = b.pinned && (!f.pinned || f.reach > b.reach + 0.5);
        const w = f.order && b.order && f.order !== b.order && crossFront ? b.order : f.order || b.order;
        if (w) return w;
        if (Math.abs(P.c - Q.c) > 0.01) return P.c - Q.c;
        const kp = links[P.li].key;
        const kq = links[Q.li].key;
        if (kp !== kq) return kp < kq ? -1 : 1;
        return P.li - Q.li;
    });
    for (const leg of group) {
        if (leg.fixed) continue;
        const L = links[leg.li];
        const room = legRoom(L, L.pts, leg.j, ctx, gap * group.length);
        if (room) { leg.lo = room.lo; leg.hi = room.hi; } else { leg.fixed = true; }
    }
    let members = group;
    let fit = solve(members, gap);
    if (!fit && members.some((l) => l.fixed)) {
        // Pinned legs that don't fit the spacing: spread the rest among themselves.
        members = group.filter((l) => !l.fixed);
        if (members.length < 2) return;
        fit = solve(members, gap);
    }
    if (!fit) return;
    const n = members.length;
    members.forEach((leg, k) => {
        if (leg.fixed) return;
        const v = fit.c + (k - (n - 1) / 2) * fit.g;
        const pts = links[leg.li].pts;
        pts[leg.j][ax] = v;
        pts[leg.j + 1][ax] = v;
        leg.c = v;
    });
}

/**
 * The widest spacing up to `gap`, and the centre nearest the legs' mean, that keep
 * every leg in its room. A fixed leg's room is its own line.
 * @param {Leg[]} members in order @param {number} gap
 * @returns {{ g: number, c: number } | null}
 */
function solve(members, gap) {
    const n = members.length;
    const range = (/** @type {number} */ g) => {
        let lo = -Infinity;
        let hi = Infinity;
        members.forEach((leg, k) => {
            const off = (k - (n - 1) / 2) * g;
            const l = leg.fixed ? leg.c : leg.lo;
            const h = leg.fixed ? leg.c : leg.hi;
            lo = Math.max(lo, l - off);
            hi = Math.min(hi, h - off);
        });
        return lo <= hi + 0.01 ? [lo, Math.max(lo, hi)] : null;
    };
    let g = gap;
    let r = range(g);
    if (!r) {
        if (!range(0)) return null;
        let a = 0;
        let b = gap;
        for (let i = 0; i < 12; i++) {
            const mid = (a + b) / 2;
            if (range(mid)) a = mid; else b = mid;
        }
        g = a;
        r = /** @type {number[]} */ (range(g));
    }
    let mean = 0;
    for (const leg of members) mean += leg.c;
    mean /= n;
    return { g, c: Math.min(r[1], Math.max(r[0], mean)) };
}

// ── Entry points ────────────────────────────────────────────────────────────

/**
 * @param {RouteBox[]} boxes @param {RouteOptions} [options]
 * @returns {Ctx}
 */
function contextOf(boxes, options = {}) {
    const margin = options.margin ?? 8;
    /** @type {Map<number, number>} */
    const byId = new Map();
    boxes.forEach((b, i) => { if (!byId.has(b.id)) byId.set(b.id, i); });
    return {
        boxes,
        index: new BoxIndex(boxes, margin),
        byId,
        gap: options.gap ?? 10,
        stub: options.stub ?? 16,
        margin,
        bounds: options.bounds || null,
    };
}

/**
 * @param {RouteRequest} req @param {number} i @param {Ctx} ctx
 * @returns {Link | null}
 */
function routeOne(req, i, ctx) {
    if (!req || !req.a || !req.b || !Number.isFinite(req.a.x + req.a.y + req.b.x + req.b.y)) return null;
    const { a, b } = straighten(req.a, req.b, ctx.stub);
    if (Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01) return null;
    const L = resolve({ ...req, a, b }, i, ctx);
    L.pts = routePath(L, ctx);
    return L;
}

/**
 * Two ends facing each other a little out of line slide toward each other along
 * their sides, each by up to `stub` within its slack, so they meet straight. Further
 * out of line, the jog shrinks by the same amount: no jump where it starts.
 * @param {RouteAnchor} a @param {RouteAnchor} b @param {number} stub
 * @returns {{ a: RouteAnchor, b: RouteAnchor }}
 */
function straighten(a, b, stub) {
    const nA = a.side && NORMALS[a.side];
    const nB = b.side && NORMALS[b.side];
    if (!nA || !nB || nA[0] !== -nB[0] || nA[1] !== -nB[1] || (!a.slack && !b.slack)) return { a, b };
    if ((b.x - a.x) * nA[0] + (b.y - a.y) * nA[1] <= 0) return { a, b };
    // The axis the ends slide along: y for left and right sides, x for top and bottom.
    const k = nA[0] ? 'y' : 'x';
    const off = b[k] - a[k];
    if (Math.abs(off) < 0.01) return { a, b };
    const s = Math.sign(off);
    const room = (/** @type {RouteAnchor} */ p, /** @type {number} */ dir) => {
        if (!p.slack) return 0;
        return Math.max(0, Math.min(stub, dir > 0 ? p.slack[1] : -p.slack[0]));
    };
    const ra = room(a, s);
    const rb = room(b, -s);
    const total = Math.min(Math.abs(off), ra + rb);
    if (!total) return { a, b };
    const da = (total * ra) / (ra + rb);
    return {
        a: { ...a, [k]: a[k] + s * da },
        b: { ...b, [k]: b[k] - s * (total - da) },
    };
}

/**
 * What `routeLinks` keeps between two calls, so the next one searches only the links
 * whose surroundings changed. Hand it the same object each time; a new one starts empty.
 * @typedef {object} RouteMemo
 * @property {string} [settings]
 * @property {Map<number, RouteBox>} [boxes] by id
 * @property {RouteRequest[]} [requests]
 * @property {(Found | null)[]} [found]
 * @property {(Route | null)[]} [routes]
 */
/**
 * A link as its own search left it, before spreading. `rects`: every rectangle the
 * search asked the boxes about, four numbers apiece; `hull`: the box round them all.
 * @typedef {{ link: Link, pts: [number, number][], rects: number[], hull: number[] }} Found
 */

/** @param {RouteAnchor} p @param {RouteAnchor} r */
const sameAnchor = (p, r) => p.x === r.x && p.y === r.y && p.side === r.side
    && (p.slack ? !!r.slack && p.slack[0] === r.slack[0] && p.slack[1] === r.slack[1] : !r.slack);

/** @param {RouteRequest} p @param {RouteRequest | undefined} r */
const sameRequest = (p, r) => {
    if (!r || !p.a || !p.b || !r.a || !r.b) return false;
    const pt = p.through || [], rt = r.through || [];
    return sameAnchor(p.a, r.a) && sameAnchor(p.b, r.b)
        && (p.sourceGap || 0) === (r.sourceGap || 0) && (p.targetGap || 0) === (r.targetGap || 0)
        && p.key === r.key && pt.length === rt.length && pt.every((id, i) => id === rt[i]);
};

/** @param {RouteBox} p @param {RouteBox} r */
export const sameBox = (p, r) => p.cx === r.cx && p.cy === r.cy && p.hw === r.hw && p.hh === r.hh && !p.holds === !r.holds;

/** @param {[number, number][]} pts @returns {[number, number][]} */
const copyPoints = (pts) => pts.map((p) => [p[0], p[1]]);

/** @param {[number, number][]} p @param {[number, number][]} r */
export const samePoints = (p, r) => p === r || (p.length === r.length && p.every((v, i) => v[0] === r[i][0] && v[1] === r[i][1]));

/**
 * Did the search that found `f` ask about a place one of these boxes is, or was?
 * Every query already reaches out by the margin its answer counts.
 * @param {Found} f @param {RouteBox[]} moved
 */
function near(f, moved) {
    const { rects, hull } = f;
    for (const o of moved) {
        const l = o.cx - o.hw, r = o.cx + o.hw, t = o.cy - o.hh, b = o.cy + o.hh;
        if (hull[0] > r || hull[2] < l || hull[1] > b || hull[3] < t) continue;
        for (let i = 0; i < rects.length; i += 4) {
            if (rects[i] <= r && rects[i + 2] >= l && rects[i + 1] <= b && rects[i + 3] >= t) return true;
        }
    }
    return false;
}

/**
 * Route every link, then spread the legs that share a line `gap` apart.
 * @param {RouteRequest[]} requests
 * @param {RouteBox[]} boxes the obstacles; a route enters one only if its id is in `through`
 * @param {RouteOptions} [options] gap (between legs, 0 = off), stub, margin (off a box)
 * @param {RouteMemo} [memo] kept by the caller: the routes come out the same with or without it
 * @returns {(Route | null)[]} null only where the two anchors coincide. Read only: `memo` holds them.
 */
export function routeLinks(requests, boxes, options = {}, memo = undefined) {
    const { bounds } = options;
    const settings = [options.gap, options.stub, options.margin, bounds && [bounds.x0, bounds.y0, bounds.x1, bounds.y1]].join();
    const kept = memo && memo.settings === settings && memo.boxes && memo.requests && memo.found ? memo : null;

    // The boxes that moved, came or went since the last call, where they were and are.
    /** @type {Map<number, RouteBox>} */
    const byId = new Map();
    if (memo) for (const b of boxes) if (!byId.has(b.id)) byId.set(b.id, b);
    /** @type {RouteBox[]} */
    const moved = [];
    /** @type {Set<number>} */
    const movedIds = new Set();
    if (kept) {
        const was = /** @type {Map<number, RouteBox>} */ (kept.boxes);
        for (const [id, b] of byId) {
            const old = was.get(id);
            if (old && sameBox(old, b)) continue;
            movedIds.add(id);
            moved.push(b);
            if (old) moved.push(old);
        }
        for (const [id, old] of was) if (!byId.has(id)) { movedIds.add(id); moved.push(old); }
    }

    const ctx = contextOf(boxes, options);
    let searched = 0;
    const found = requests.map((req, i) => {
        if (kept && sameRequest(req, /** @type {RouteRequest[]} */ (kept.requests)[i])) {
            const f = /** @type {(Found | null)[]} */ (kept.found)[i];
            if (!f || (!(req.through || []).some((id) => movedIds.has(id)) && !near(f, moved))) return f;
        }
        searched++;
        /** @type {number[]} */
        const rects = [];
        ctx.index.log = memo ? rects : null;
        const link = routeOne(req, i, ctx);
        ctx.index.log = null;
        if (!link) return null;
        const hull = [Infinity, Infinity, -Infinity, -Infinity];
        for (let k = 0; k < rects.length; k += 4) {
            hull[0] = Math.min(hull[0], rects[k]);
            hull[1] = Math.min(hull[1], rects[k + 1]);
            hull[2] = Math.max(hull[2], rects[k + 2]);
            hull[3] = Math.max(hull[3], rects[k + 3]);
        }
        return { link, pts: link.pts, rects, hull };
    });
    // Nothing moved and nothing was asked anew: the last answer stands.
    if (kept && kept.routes && !searched && !moved.length && requests.length === kept.routes.length) return kept.routes;

    const links = found.map((f) => {
        if (!f) return null;
        // Spreading moves points in place, so each call spreads a copy.
        f.link.pts = copyPoints(f.pts);
        return f.link;
    });
    const live = /** @type {Link[]} */ (links.filter(Boolean));
    if (ctx.gap > 0 && live.length > 1) {
        spread(live, ctx);
        for (const L of live) L.pts = simplify(L.pts);
    }
    const routes = links.map((L, i) => {
        if (!L) return null;
        // A route that came out the same is the same object, so its reader can tell.
        const was = kept && kept.routes ? kept.routes[i] : null;
        const crossings = countCrossings(L, L.pts, ctx);
        if (was && was.crossings === crossings && was.capped === L.capped && samePoints(was.points, L.pts)) return was;
        return { points: L.pts, crossings, capped: L.capped };
    });
    if (memo) Object.assign(memo, { settings, boxes: byId, requests, found, routes });
    return routes;
}

/**
 * Route one link, with no spreading.
 * @param {RouteRequest} request @param {RouteBox[]} boxes @param {RouteOptions} [options]
 * @returns {Route | null}
 */
export function routeLink(request, boxes, options = {}) {
    const ctx = contextOf(boxes, options);
    const L = routeOne(request, 0, ctx);
    return L ? { points: L.pts, crossings: countCrossings(L, L.pts, ctx), capped: L.capped } : null;
}
