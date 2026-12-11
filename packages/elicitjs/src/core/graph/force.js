// @ts-check
// force.js: `layout.network.force`. Each connected part of the graph is drawn by
// stress on its own. A part with a fixed node stays where that node holds it, a
// part already drawn stays where it is when it is clear of the others, and the
// rest are packed round the middle of the plot, biggest first, `gap` apart.

import { stress } from './stress.js';
import { components, freeSpot, boundsOf, middleOf, removeOverlaps } from './shared.js';

/**
 * @typedef {import('./shared.js').Box} Box
 * @typedef {import('./shared.js').Point} Point
 * @typedef {import('./shared.js').Rect} Rect
 */

/** Room each side of a link's label, for an arrowhead and a bit of line, in px. */
const ARM = 16;

/**
 * Each link's wanted length in px: `length`, or more when its label needs room
 * between its two boxes. Labels read across, so the room is measured across.
 * @param {Box[]} boxes
 * @param {[number, number][]} edges
 * @param {({ w: number, h: number } | null)[] | null | undefined} labels by edge
 * @param {number} length
 * @returns {number[]}
 */
export function linkLengths(boxes, edges, labels, length) {
    return edges.map(([s, t], k) => {
        const l = labels && labels[k];
        if (!l) return length;
        const a = boxes[s], b = boxes[t];
        return Math.max(length, a.hw + b.hw + l.w + 2 * ARM, a.hh + b.hh + l.h + 2 * ARM);
    });
}

/**
 * Lay out a graph by stress, a connected part at a time.
 * @param {(Point | null)[]} start each node's centre, or null for none yet
 * @param {[number, number][]} edges
 * @param {{ length: number, lengths: number[], fixed: Set<number>, boxes: Box[], gap: number,
 *   walls: { width: number, height: number }, apart: boolean, middle: Point }} options
 * @returns {{ points: Point[], stretch: number | null }} the centres, and, when a
 *   node that moved sits against a wall, the share of its wanted length the
 *   shortest quarter of the links that moved get
 */
export function force(start, edges, options) {
    const { length, lengths, fixed, boxes, gap, walls, apart, middle } = options;
    const N = start.length;
    const parts = components(N, edges);
    /** @type {Point[]} */
    let points;
    if (parts.length <= 1) {
        points = stress(start, edges, options).points;
    } else {
        points = new Array(N);
        const drawn = parts.map((part) => {
            const local = new Map(part.map((i, k) => [i, k]));
            /** @type {[number, number][]} */
            const subEdges = [];
            /** @type {number[]} */
            const subLengths = [];
            edges.forEach(([s, t], k) => {
                if (!local.has(s)) return;
                subEdges.push([/** @type {number} */ (local.get(s)), /** @type {number} */ (local.get(t))]);
                subLengths.push(lengths[k]);
            });
            const subStart = part.map((i) => start[i]);
            const subBoxes = part.map((i) => boxes[i]);
            const subFixed = new Set(part.filter((i) => fixed.has(i)).map((i) => /** @type {number} */ (local.get(i))));
            const placed = subStart.some(Boolean);
            // A part that has a place keeps it; a new one is packed below.
            const at = placed ? middleOf(subBoxes, subStart) : middle;
            const res = stress(subStart, subEdges, { length, lengths: subLengths, fixed: subFixed, boxes: subBoxes, gap, walls, apart, middle: at });
            res.points.forEach((p, k) => { points[part[k]] = p; });
            return { part, anchored: subFixed.size > 0, placed };
        });
        pack(drawn, points, options);
    }
    return { points, stretch: stretchOf(points, edges, options) };
}

/**
 * Leave the parts that keep their place, and pack the others clear of them.
 * @param {{ part: number[], anchored: boolean, placed: boolean }[]} drawn
 * @param {Point[]} points changed in place
 * @param {{ fixed: Set<number>, boxes: Box[], gap: number, walls: { width: number, height: number }, apart: boolean, middle: Point }} options
 */
function pack(drawn, points, { fixed, boxes, gap, walls, apart, middle }) {
    /** @type {Map<number[], number>} */
    const areas = new Map(drawn.map(({ part }) => {
        const r = boundsOf(boxes, points, part);
        return [part, (r.x1 - r.x0) * (r.y1 - r.y0)];
    }));
    const biggestFirst = (/** @type {{ part: number[] }} */ a, /** @type {{ part: number[] }} */ b) =>
        /** @type {number} */ (areas.get(b.part)) - /** @type {number} */ (areas.get(a.part)) || a.part[0] - b.part[0];
    const boxAt = (/** @type {number} */ i) => ({
        x0: points[i].x - boxes[i].hw, y0: points[i].y - boxes[i].hh, x1: points[i].x + boxes[i].hw, y1: points[i].y + boxes[i].hh,
    });
    /** @type {Rect[]} */
    const taken = [];
    const hits = (/** @type {number[]} */ part) => part.some((i) => {
        const a = boxAt(i);
        return taken.some((b) => a.x0 < b.x1 + gap - 0.5 && b.x0 < a.x1 + gap - 0.5 && a.y0 < b.y1 + gap - 0.5 && b.y0 < a.y1 + gap - 0.5);
    });
    /** @type {{ part: number[] }[]} */
    const loose = [];
    for (const d of drawn.filter((x) => x.anchored)) for (const i of d.part) taken.push(boxAt(i));
    for (const d of drawn.filter((x) => !x.anchored && x.placed).sort(biggestFirst)) {
        if (hits(d.part)) loose.push(d);
        else for (const i of d.part) taken.push(boxAt(i));
    }
    const alone = !taken.length;
    loose.push(...drawn.filter((x) => !x.anchored && !x.placed));
    loose.sort(biggestFirst);
    let stuck = false;
    /** @type {number[]} */
    const moved = [];
    for (const { part } of loose) {
        const r = boundsOf(boxes, points, part);
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        const spot = freeSpot(w, h, taken, { width: walls.width, height: walls.height, gap, near: middle });
        if (!spot) stuck = true;
        const to = spot || { x: middle.x - w / 2, y: middle.y - h / 2 };
        for (const i of part) points[i] = { x: points[i].x + to.x - r.x0, y: points[i].y + to.y - r.y0 };
        taken.push({ x0: to.x, y0: to.y, x1: to.x + w, y1: to.y + h });
        moved.push(...part);
    }
    // Nothing else on the plot: the parts sit round its middle together.
    if (alone && moved.length) {
        const mid = /** @type {Point} */ (middleOf(boxes, points, (i) => moved.includes(i)));
        for (const i of moved) points[i] = { x: points[i].x + middle.x - mid.x, y: points[i].y + middle.y - mid.y };
    }
    if (stuck && apart) removeOverlaps(boxes, points, gap, (i) => (fixed.has(i) ? 0 : 1), walls);
}

/**
 * The share of its wanted length that a link at the lower quarter gets, when the walls hold a node.
 * @param {Point[]} points
 * @param {[number, number][]} edges
 * @param {{ lengths: number[], fixed: Set<number>, boxes: Box[], walls: { width: number, height: number } }} options
 * @returns {number | null}
 */
function stretchOf(points, edges, { lengths, fixed, boxes, walls }) {
    const against = points.some((p, i) => {
        if (fixed.has(i)) return false;
        const b = boxes[i];
        return p.x - b.hw < 0.5 || walls.width - b.hw - p.x < 0.5 || p.y - b.hh < 0.5 || walls.height - b.hh - p.y < 0.5;
    });
    if (!against) return null;
    /** @type {number[]} */
    const shares = [];
    edges.forEach(([s, t], k) => {
        if (s === t || (fixed.has(s) && fixed.has(t))) return;
        shares.push(Math.hypot(points[s].x - points[t].x, points[s].y - points[t].y) / lengths[k]);
    });
    if (!shares.length) return null;
    shares.sort((a, b) => a - b);
    return shares[Math.floor((shares.length - 1) / 4)];
}
