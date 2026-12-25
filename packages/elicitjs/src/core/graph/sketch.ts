// sketch.ts: roughly where a drawing's links would run, to price a layout before
// the links are drawn. The router (`plot/linkRoutes.ts`) searches; this tries a few
// plain shapes and keeps the cheapest, by the router's own measures of a stub and a
// turn. A layout that prices thousands of drawings can afford it.
//
// The sketch predicts, it never decides: which side a link leaves by is the link's own
// rule, handed in as a `SideRule` (`linkSides` in `plot/linkEnds.ts`), so nothing here
// knows about marks.
import { turnOf } from './grid.ts';
import type { Box } from './shared.ts';

export type Side = 'top' | 'right' | 'bottom' | 'left';

/** The sides each link leaves and arrives by; null for a link that is not drawn. */
export type SideRule = (boxes: Box[], links: [number, number][]) => ([Side, Side] | null)[];

/** A link's corners, end to end: x, y, x, y, … Every leg is level or upright. */
export type Wire = number[];

/** What a wire is like to read: how often it runs over a node that is not its own, its length and its turns. */
export type Run = { over: number, length: number, turns: number };

/** How far a link goes from a box before it turns, as the router's `stub`. */
const STUB = 16;
/** How near a box a link may pass, as half the router's `margin`. */
const CLEAR = 4;
/** A turn costs as much as this many px of travel, as the router's `BEND`. */
const TURN = 40;
/** Two ways this close in cost are equal, and the first one offered stays. */
const TIE = 1e-6;
/** A leg through a box. */
const THROUGH = 100000;
/** Between two ends on one side, as the ends pass's `gap`. */
const SPREAD = 10;
/** The part of a side ends use, from its middle, as `spreadReach`. */
const REACH = 0.4;
/** Two legs this close, for longer than `ALONG`, are on one line: the router sets them side by side. */
const ONE_LINE = 6;
const ALONG = 12;

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
const level = (side: Side) => side === 'left' || side === 'right';
const outward = (side: Side) => (side === 'right' || side === 'bottom' ? 1 : -1);

/** A side rule for boxes turned by `turnOf(direction)`: it is asked about the boxes as they are on screen. */
export function turnRule(rule: SideRule, direction: string): SideRule {
    if (direction === 'right') return rule;
    const { box, back } = turnOf(direction);
    const middle = { cx: 0, cy: 0, hw: 0, hh: 0 };
    const facing: Record<Side, [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
    /** Each side on screen, by the side it is in the turned frame. */
    const to = {} as Record<Side, Side>;
    for (const side of SIDES) {
        const at = box({ ...middle, cx: facing[side][0], cy: facing[side][1] });
        to[side] = SIDES.find((s) => facing[s][0] === Math.round(at.cx) && facing[s][1] === Math.round(at.cy)) as Side;
    }
    const upright = direction === 'down' || direction === 'up';
    return (boxes, links) => rule(boxes.map((b) => {
        const p = back({ x: b.cx, y: b.cy });
        return { cx: p.x, cy: p.y, hw: upright ? b.hh : b.hw, hh: upright ? b.hw : b.hh };
    }), links).map((s) => s && [to[s[0]], to[s[1]]]);
}

/** Every box's left, right, top and bottom, one box after another. */
function edgesOf(boxes: Box[]): Float64Array {
    const at = new Float64Array(boxes.length * 4);
    for (let i = 0, p = 0; i < boxes.length; i++, p += 4) {
        const b = boxes[i];
        at[p] = b.cx - b.hw; at[p + 1] = b.cx + b.hw; at[p + 2] = b.cy - b.hh; at[p + 3] = b.cy + b.hh;
    }
    return at;
}

/** The same with x and y changed over. */
function turnedEdges(at: Float64Array): Float64Array {
    const out = new Float64Array(at.length);
    for (let p = 0; p < at.length; p += 4) { out[p] = at[p + 2]; out[p + 1] = at[p + 3]; out[p + 2] = at[p]; out[p + 3] = at[p + 1]; }
    return out;
}

/** The boxes that reach into a stretch of the drawing. */
function within(at: Float64Array, x0: number, y0: number, x1: number, y1: number): number[] {
    const out: number[] = [];
    for (let o = 0, p = 0; p < at.length; o++, p += 4) if (x1 > at[p] && x0 < at[p + 1] && y1 > at[p + 2] && y0 < at[p + 3]) out.push(o);
    return out;
}

/**
 * Where each end meets its side: px from the middle, right or down. Ends that share
 * a side stand side by side in the order of where they go, and two lone ends that
 * face each other a little out of line slide together, as the ends pass and the
 * router's `straighten` do.
 */
function doorsOf(boxes: Box[], links: [number, number][], sides: ([Side, Side] | null)[]): [number, number][] {
    const at: [number, number][] = links.map(() => [0, 0]);
    const groups: Map<number, { i: number, end: 0 | 1, key: number }[]> = new Map();
    const place = (i: number, end: 0 | 1) => links[i][end] * 4 + SIDES.indexOf((sides[i] as [Side, Side])[end]);
    const half = (b: Box, side: Side) => (level(side) ? b.hh : b.hw);
    links.forEach((l, i) => {
        const s = sides[i];
        if (!s) return;
        for (const end of [0, 1] as const) {
            const self = boxes[l[end]], other = boxes[l[1 - end]];
            const dx = other.cx - self.cx, dy = other.cy - self.cy, out = outward(s[end]);
            const door = { i, end, key: level(s[end]) ? Math.atan2(dy, dx * out) : Math.atan2(dx, dy * out) };
            const which = place(i, end), group = groups.get(which);
            if (group) group.push(door); else groups.set(which, [door]);
        }
    });
    for (const [which, group] of groups) {
        if (group.length < 2) continue;
        group.sort((p, q) => p.key - q.key || p.i - q.i || p.end - q.end);
        const window = 4 * REACH * half(boxes[which >> 2], SIDES[which % 4]);
        const step = Math.min(SPREAD, window / (group.length - 1));
        group.forEach((d, k) => { at[d.i][d.end] = (k - (group.length - 1) / 2) * step; });
    }
    links.forEach((l, i) => {
        const s = sides[i];
        if (!s || s[0] === s[1] || level(s[0]) !== level(s[1])) return;
        const a = boxes[l[0]], b = boxes[l[1]];
        const off = level(s[0]) ? b.cy + at[i][1] - a.cy - at[i][0] : b.cx + at[i][1] - a.cx - at[i][0];
        if (Math.abs(off) < 0.01) return;
        const room = ([0, 1] as const).map((end) => ((groups.get(place(i, end)) || []).length > 1 ? 0
            : Math.min(STUB, 2 * REACH * half(boxes[l[end]], s[end]))));
        const total = Math.min(Math.abs(off), room[0] + room[1]);
        if (!total) return;
        const slide = (Math.sign(off) * total) / (room[0] + room[1]);
        at[i][0] += slide * room[0];
        at[i][1] -= slide * room[1];
    });
    return at;
}

/**
 * What a way costs: its length, its turns and the boxes it runs through, or no less
 * than `most` once it is known to be. Length and turns come first: they take a few
 * additions, and most shapes lose on them before a box is looked at.
 * @param some the boxes that may be in its way
 */
function costOf(w: Wire, a: number, b: number, at: Float64Array, some: number[], most: number): number {
    let cost = (w.length / 2 - 2) * TURN;
    for (let k = 2; k < w.length; k += 2) cost += Math.abs(w[k] - w[k - 2]) + Math.abs(w[k + 1] - w[k - 1]);
    for (let k = 2; k < w.length && cost < most; k += 2) {
        const x0 = Math.min(w[k - 2], w[k]), x1 = Math.max(w[k - 2], w[k]);
        const y0 = Math.min(w[k - 1], w[k + 1]), y1 = Math.max(w[k - 1], w[k + 1]);
        for (const o of some) {
            // Its own two boxes as well, except where a leg only touches them.
            const m = o === a || o === b ? -1 : CLEAR, p = o * 4;
            if (x1 > at[p] - m && x0 < at[p + 1] + m && y1 > at[p + 2] - m && y0 < at[p + 3] + m) cost += THROUGH;
        }
    }
    return cost;
}

/**
 * The plainest way between two ends that is clear of every box, for a link that
 * leaves by a left or right side. In order: straight, one turn, two turns (near
 * either end, then in the middle), and round the outside past some box.
 * @param at every box's edges
 */
function wayOf(x0: number, y0: number, x1: number, y1: number, out: Side, into: Side, a: number, b: number, at: Float64Array): Wire {
    const so = outward(out), si = outward(into);
    const u = x0 + so * STUB;
    let best: Wire = [], least = Infinity;
    // The plain shapes stay in the stretch between the two ends, give or take a stub, so only the boxes there can be in the way.
    const m = STUB + CLEAR + 1;
    let some = within(at, Math.min(x0, x1) - m, Math.min(y0, y1) - m, Math.max(x0, x1) + m, Math.max(y0, y1) + m);
    /** Take a way if it is the cheapest so far. True when it is clear. */
    const offer = (w: Wire) => {
        const cost = costOf(w, a, b, at, some, least);
        if (cost < least - TIE) { least = cost; best = w; }
        return cost < THROUGH;
    };
    const everything = () => { some = Array.from({ length: at.length / 4 }, (_, o) => o); };

    if (!level(into)) {
        const v = y1 + si * STUB;
        if ((x1 - x0) * so > 0 && (y0 - y1) * si > 0 && offer([x0, y0, x1, y0, x1, y1])) return best;
        if (offer([x0, y0, u, y0, u, v, x1, v, x1, y1])) return best;
        everything();
        for (let p = 0; p < at.length; p += 4) for (const x of [at[p] - STUB, at[p + 1] + STUB]) if ((x - u) * so > 0) offer([x0, y0, x, y0, x, v, x1, v, x1, y1]);
        return best;
    }
    if (so === si) {
        // Both ends on one side: out, along and back in, as far out as it takes.
        const x = so > 0 ? Math.max(x0, x1) + STUB : Math.min(x0, x1) - STUB;
        if (offer([x0, y0, x, y0, x, y1, x1, y1])) return best;
        everything();
        for (let p = 0; p < at.length; p += 4) {
            const past = at[so > 0 ? p + 1 : p] + so * STUB;
            if ((past - x) * so > 0) offer([x0, y0, past, y0, past, y1, x1, y1]);
        }
    } else if ((x1 - x0) * so > 0) {
        if (Math.abs(y1 - y0) < 0.01 && offer([x0, y1, x1, y1])) return best;
        // These cost the same. The router's search breaks the tie up and to the left, which
        // turns near the target, or near the source for a link that runs right and up.
        const room = Math.abs(x1 - x0), mid = (x0 + x1) / 2, near = x1 - so * STUB;
        const turns = room <= 2 * STUB ? [mid] : so > 0 && y1 < y0 ? [u, near, mid] : [near, u, mid];
        for (const x of turns) if (offer([x0, y0, x, y0, x, y1, x1, y1])) return best;
    }
    if (least < THROUGH) return best;
    everything();
    const v = x1 + si * STUB, lo = Math.min(u, v), hi = Math.max(u, v);
    const lines: number[] = [];
    for (let p = 0; p < at.length; p += 4) if (at[p + 1] >= lo && at[p] <= hi) lines.push(at[p + 2] - STUB, at[p + 3] + STUB);
    // Every line between the two ends is as long as the next: the router's tie again.
    const down = (v - u) * (y1 - y0) > 0;
    lines.sort((p, q) => (down ? q - p : p - q));
    for (const y of lines) offer([x0, y0, u, y0, u, y, v, y, v, y1, x1, y1]);
    return best;
}

/**
 * Move each leg between two turns that go the same way (a Z's middle) to the middle
 * of the free room beside it, where the router's settling puts it. Links that turn in
 * one gap then share a line, and `crossingsOf` counts what is left when they are set
 * side by side. Changes the wire in place.
 */
function settle(w: Wire, at: Float64Array) {
    for (let k = 2; k + 5 < w.length; k += 2) {
        // The leg from corner k to the next one; `on` is the axis it moves along.
        const on = w[k] === w[k + 2] ? 0 : 1, by = 1 - on;
        const x = w[k + on], from = w[k - 2 + on], to = w[k + 4 + on];
        if ((x - from) * (to - x) <= 0) continue;
        let lo = Math.min(from, to), hi = Math.max(from, to);
        const s0 = Math.min(w[k + by], w[k + 2 + by]), s1 = Math.max(w[k + by], w[k + 2 + by]);
        for (let p = 0; p < at.length; p += 4) {
            if (at[p + 2 * by] >= s1 || at[p + 2 * by + 1] <= s0) continue;
            const near = at[p + 2 * on], far = at[p + 2 * on + 1];
            if (far <= x) lo = Math.max(lo, far); else if (near >= x) hi = Math.min(hi, near);
        }
        w[k + on] = w[k + 2 + on] = (lo + hi) / 2;
    }
}

/**
 * Sketch a drawing's links, one at a time, so a caller that has seen enough can stop.
 * @returns `draw` gives a link's wire (null where the rule gives no sides), `run` what a wire is like to read
 */
export function sketch(boxes: Box[], links: [number, number][], rule: SideRule): {
    draw: (i: number) => Wire | null,
    run: (i: number, wire: Wire) => Run,
} {
    const sides = rule(boxes, links);
    const doors = doorsOf(boxes, links, sides);
    const at = edgesOf(boxes);
    let turned: Float64Array | null = null;
    const draw = (i: number): Wire | null => {
        const s = sides[i];
        if (!s) return null;
        const [a, b] = links[i];
        const end = (box: Box, side: Side, off: number): [number, number] => (level(side)
            ? [box.cx + outward(side) * box.hw, box.cy + off] : [box.cx + off, box.cy + outward(side) * box.hh]);
        const [x0, y0] = end(boxes[a], s[0], doors[i][0]), [x1, y1] = end(boxes[b], s[1], doors[i][1]);
        if (level(s[0])) {
            const w = wayOf(x0, y0, x1, y1, s[0], s[1], a, b, at);
            settle(w, at);
            return w;
        }
        // Out of the top or bottom: the same shapes with x and y changed over.
        turned = turned || turnedEdges(at);
        const flip = (side: Side): Side => (({ top: 'left', left: 'top', bottom: 'right', right: 'bottom' } as const)[side]);
        const w = wayOf(y0, x0, y1, x1, flip(s[0]), flip(s[1]), a, b, turned);
        settle(w, turned);
        for (let k = 0; k < w.length; k += 2) { const x = w[k]; w[k] = w[k + 1]; w[k + 1] = x; }
        return w;
    };
    const run = (i: number, w: Wire): Run => {
        const [a, b] = links[i];
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, over = 0, length = 0;
        for (let k = 0; k < w.length; k += 2) {
            x0 = Math.min(x0, w[k]); x1 = Math.max(x1, w[k]);
            y0 = Math.min(y0, w[k + 1]); y1 = Math.max(y1, w[k + 1]);
        }
        const some = within(at, x0, y0, x1, y1).filter((o) => o !== a && o !== b);
        for (let k = 2; k < w.length; k += 2) {
            const l = Math.min(w[k - 2], w[k]), r = Math.max(w[k - 2], w[k]);
            const t = Math.min(w[k - 1], w[k + 1]), d = Math.max(w[k - 1], w[k + 1]);
            length += r - l + d - t;
            for (const o of some) if (r > at[o * 4] && l < at[o * 4 + 1] && d > at[o * 4 + 2] && t < at[o * 4 + 3]) over++;
        }
        return { over, length, turns: w.length / 2 - 2 };
    };
    return { draw, run };
}

/** A leg: its link, the index of its last corner in the wire, the line it is on, and from where to where. */
type Leg = { i: number, k: number, on: number, lo: number, hi: number };

/**
 * How often two links cross, and how many pairs with no end in common run along one
 * line. Two legs on one line count the crossings the better of their two orders
 * leaves, since the router sets them side by side.
 * @param enough stop counting past this many crossings: the count is then only "more than enough"
 * @returns `knots`: the two links of each crossing, one after the other
 */
export function crossingsOf(
    wires: (Wire | null)[],
    links: [number, number][],
    enough: number = Infinity,
): { crossings: number, shared: number, knots: number[] } {
    const knots: number[] = [];
    let crossings = 0, shared = 0;
    const flat: Leg[] = [], upright: Leg[] = [];
    wires.forEach((w, i) => {
        if (!w) return;
        for (let k = 2; k < w.length; k += 2) {
            const [x0, y0, x1, y1] = [w[k - 2], w[k - 1], w[k], w[k + 1]];
            if (y0 === y1) flat.push({ i, k, on: y1, lo: Math.min(x0, x1), hi: Math.max(x0, x1) });
            else upright.push({ i, k, on: x1, lo: Math.min(y0, y1), hi: Math.max(y0, y1) });
        }
    });
    flat.sort((a, b) => a.on - b.on);
    upright.sort((a, b) => a.on - b.on);
    for (const a of flat) {
        // The first upright leg past this one's start.
        let k = 0;
        for (let end = upright.length; k < end;) { const mid = (k + end) >> 1; if (upright[mid].on <= a.lo) k = mid + 1; else end = mid; }
        for (; k < upright.length && upright[k].on < a.hi; k++) {
            const b = upright[k];
            if (a.i !== b.i && b.lo < a.on && a.on < b.hi) { crossings++; knots.push(a.i, b.i); }
        }
        if (crossings > enough) return { crossings, shared, knots };
    }
    for (const legs of [flat, upright]) {
        for (let p = 0; p < legs.length; p++) for (let q = p + 1; q < legs.length && legs[q].on - legs[p].on < ONE_LINE; q++) {
            const a = legs[p], b = legs[q];
            if (a.i === b.i || Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) <= ALONG) continue;
            const n = passing(wires[a.i] as Wire, a.k, wires[b.i] as Wire, b.k, legs === flat ? 0 : 1);
            if (n) { crossings += n; knots.push(a.i, b.i); }
            const [s, t] = links[a.i], [u, v] = links[b.i];
            if (s !== u && s !== v && t !== u && t !== v) shared++;
        }
    }
    return { crossings, shared, knots };
}

/**
 * How often two links on one line cross when they are set side by side, in the order
 * that crosses less: each corner where one turns off between the other's ends lies to
 * one side or the other.
 * @param k @param n the leg's last corner in each wire
 * @param along 0 for level legs, 1 for upright ones
 */
function passing(w: Wire, k: number, v: Wire, n: number, along: 0 | 1): number {
    const across = 1 - along;
    let less = 0, more = 0;
    const look = (p: Wire, i: number, q: Wire, j: number, first: boolean) => {
        const lo = Math.min(q[j - 2 + along], q[j + along]), hi = Math.max(q[j - 2 + along], q[j + along]);
        for (const [at, next] of [[i - 2, i - 4], [i, i + 2]]) {
            const here = p[at + along];
            if (next < 0 || next >= p.length || here < lo - 0.5 || here > hi + 0.5) continue;
            // Level with the other's own corner, the two share the crossing: links that change places in one gap cross once.
            const count = here > lo + 0.5 && here < hi - 0.5 ? 1 : 0.5;
            if ((p[next + across] > p[at + across]) === first) more += count; else less += count;
        }
    };
    look(w, k, v, n, true);
    look(v, n, w, k, false);
    return Math.min(less, more);
}
