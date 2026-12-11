// @ts-check
// graph/: the layouts that place nodes by their links (`layout.network.*`) and the
// tidy pass (`layout.tidy`). Pure: every function takes boxes in pixels and returns
// centres. `core/fit.js` reads the boxes off the marks and writes the result back
// into the rows through the channels' scales.

import { layered } from './layered.js';
import { tidyTree } from './tree.js';
import { force, linkLengths } from './force.js';
import { removeOverlaps, middleOf, roomFor, components, freeSpot, boundsOf } from './shared.js';
import { warn } from '../dev.js';

export { tidy } from './tidy.js';
export { DIRECTIONS } from './shared.js';

/** The ways a network layout treats rows that already have a position. */
export const PLACES = ['new', 'all'];

/**
 * @typedef {import('./shared.js').Box} Box
 * @typedef {import('./shared.js').Point} Point
 * @typedef {{
 *   boxes: (Box | null)[],
 *   edges: ([number, number] | [number, number, number])[],
 *   labels?: ({ w: number, h: number } | null)[] | null,
 *   unplaced: Set<number>,
 *   floating?: Set<number>,
 *   locked: Set<number>,
 *   held: Set<number>,
 *   width: number,
 *   height: number,
 * }} GraphInput
 */

/**
 * Where one network layout puts each node. Rows it leaves alone are absent.
 * @param {import('../../types').LayoutSpec} layout
 * @param {GraphInput} input
 * @returns {Map<number, Point>}
 */
export function placeNetwork(layout, input) {
    const { boxes, edges, unplaced, locked, held, width, height } = input;
    // Rows whose current spot means nothing yet (dropped mid-plot to be sized).
    const floating = input.floating || unplaced;
    const opt = layout.options || {};
    const all = opt.place === 'all';
    /** @type {Map<number, Point>} */
    const out = new Map();
    // Only rows with a box take part; a row no mark can draw is left alone.
    const ids = boxes.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
    if (!ids.length || (!all && !ids.some((i) => unplaced.has(i)))) return out;
    const local = new Map(ids.map((i, k) => [i, k]));
    const sub = /** @type {Box[]} */ (ids.map((i) => boxes[i]));
    /** @type {[number, number][]} */
    const subEdges = [];
    /** Each kept edge's label size, when it has one. @type {({ w: number, h: number } | null)[]} */
    const subLabels = [];
    edges.forEach(([s, t], k) => {
        if (!local.has(s) || !local.has(t)) return;
        subEdges.push([/** @type {number} */ (local.get(s)), /** @type {number} */ (local.get(t))]);
        subLabels.push((input.labels && input.labels[k]) || null);
    });
    const middle = { x: width / 2, y: height / 2 };
    /** The rows that keep their place. */
    const keep = (/** @type {number} */ i) => locked.has(i) || (!all && !unplaced.has(i));

    if (layout.algorithm === 'force') {
        const fixed = new Set(ids.filter((i) => keep(i) || (all && held.has(i))).map((i) => /** @type {number} */ (local.get(i))));
        const start = ids.map((i) => (unplaced.has(i) ? null : { x: /** @type {Box} */ (boxes[i]).cx, y: /** @type {Box} */ (boxes[i]).cy }));
        // The nodes it moves stay inside the plot, and clear of each other when they fit.
        const walls = { width, height };
        const apart = roomFor(sub, opt.gap, walls, (k) => !fixed.has(k));
        if (!apart) {
            warn(
                'degraded-drawing', `layout:${layout.type}:room`,
                `layout.${layout.type}(): the nodes it places do not fit in the ${Math.round(width)} x ${Math.round(height)} px plot ` +
                'with `gap` between them, so some overlap.',
                { hint: 'Make the chart bigger, or lower `gap`.' }
            );
        }
        const length = opt.length ?? 100;
        const lengths = linkLengths(sub, subEdges, subLabels, length);
        const { points, stretch } = force(start, subEdges, { length, lengths, fixed, boxes: sub, gap: opt.gap ?? 0, walls, apart, middle });
        // Links held well short of their length by the walls: the plot is too small.
        if (stretch != null && stretch < SQUEEZED) {
            warn(
                'degraded-drawing', `layout:${layout.type}:squeezed`,
                `layout.${layout.type}(): a quarter of the links get ${Math.round(stretch * 100)}% or less of the length they want, ` +
                `because the ${Math.round(width)} x ${Math.round(height)} px plot holds the nodes in.`,
                { hint: 'Make the chart bigger, or lower `length`.' }
            );
        }
        points.forEach((p, k) => { if (!fixed.has(k)) out.set(ids[k], p); });
        return out;
    }

    /** @type {Point[]} */
    let points;
    if (layout.algorithm === 'tree') {
        const res = tidyTree(sub, subEdges, { direction: opt.direction, gap: opt.gap, rankGap: opt.rankGap });
        if (res.spanning) {
            warn(
                'degraded-drawing', 'layout:network.tree:spanning',
                'layout.network.tree(): the links do not form a tree (a node has two parents, or there is a cycle), ' +
                'so some links are left out of the layout. Use layout.network.layered() for a graph with shared children or cycles.'
            );
        }
        points = res.points;
    } else if (layout.algorithm === 'layered') {
        points = layered(sub, subEdges, { direction: opt.direction, gap: opt.gap, rankGap: opt.rankGap, labels: subLabels });
    } else {
        warn('invalid-value', `layout:${layout.type}:algorithm`, `layout.${layout.type}() names no network algorithm this engine has ("${layout.algorithm}"), so it places nothing.`);
        return out;
    }

    // A drawing bigger than the plot would be cut off: say so.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    points.forEach((p, k) => {
        x0 = Math.min(x0, p.x - sub[k].hw); x1 = Math.max(x1, p.x + sub[k].hw);
        y0 = Math.min(y0, p.y - sub[k].hh); y1 = Math.max(y1, p.y + sub[k].hh);
    });
    if (x1 - x0 > width + 1 || y1 - y0 > height + 1) {
        warn(
            'degraded-drawing', `layout:${layout.type}:size`,
            `layout.${layout.type}() draws ${Math.round(x1 - x0)} x ${Math.round(y1 - y0)} px, but the plot is ` +
            `${Math.round(width)} x ${Math.round(height)} px, so some nodes sit outside it. ` +
            'Make the chart bigger, or lower `gap` or `rankGap`.'
        );
    }

    // With rows that keep their place, each other node keeps its offset from
    // the nearest of them in the graph. Otherwise the drawing keeps the middle of
    // the rows it moves, so a group laid out inside a container stays there; a
    // drawing with no positions at all goes mid-plot.
    const anchors = ids.map((i, k) => (keep(i) ? k : -1)).filter((k) => k >= 0);
    if (anchors.length) {
        const moved = anchored(sub, subEdges, points, anchors, { gap: opt.gap ?? 0, width, height });
        moved.forEach((p, k) => { if (!anchors.includes(k)) out.set(ids[k], p); });
        return out;
    }
    const placed = ids.some((i) => !floating.has(i));
    const was = placed
        ? middleOf(sub, sub.map((b) => ({ x: b.cx, y: b.cy })), (k) => !floating.has(ids[k]))
        : null;
    const target = was || middle;
    const mid = /** @type {Point} */ (middleOf(sub, points));
    const dx = target.x - mid.x, dy = target.y - mid.y;
    points.forEach((p, k) => { out.set(ids[k], { x: p.x + dx, y: p.y + dy }); });
    return out;
}

/** A force drawing whose shortest quarter of links get less than this share of their length is squeezed. */
const SQUEEZED = 0.8;

/**
 * Place a layered or tree drawing round the nodes that keep their place. Each
 * other node takes its offset in the drawing from its nearest anchor in the
 * graph (fewest links, links taken both ways; ties go to the anchor nearest in
 * the drawing). A part with no anchor is packed into free room beside them.
 * Moved nodes stay inside the plot, clear of each other.
 * @param {Box[]} boxes where each node is now
 * @param {[number, number][]} edges
 * @param {Point[]} points the drawing
 * @param {number[]} anchors
 * @param {{ gap: number, width: number, height: number }} room
 * @returns {Point[]}
 */
function anchored(boxes, edges, points, anchors, { gap, width, height }) {
    const N = boxes.length;
    /** @type {number[][]} */
    const adj = Array.from({ length: N }, () => []);
    for (const [s, t] of edges) if (s !== t) { adj[s].push(t); adj[t].push(s); }
    /** Each node's nearest anchor and its hops from it. */
    const near = new Array(N).fill(-1), hops = new Array(N).fill(Infinity);
    for (const a of anchors) {
        const d = new Array(N).fill(Infinity);
        d[a] = 0;
        const queue = [a];
        for (let q = 0; q < queue.length; q++) {
            const u = queue[q];
            for (const w of adj[u]) if (d[w] === Infinity) { d[w] = d[u] + 1; queue.push(w); }
        }
        for (let k = 0; k < N; k++) {
            if (d[k] === Infinity) continue;
            const was = near[k];
            const closer = was < 0 || d[k] < hops[k] || (d[k] === hops[k]
                && Math.hypot(points[k].x - points[a].x, points[k].y - points[a].y) < Math.hypot(points[k].x - points[was].x, points[k].y - points[was].y) - 1e-9);
            if (closer) { near[k] = a; hops[k] = d[k]; }
        }
    }
    const isAnchor = new Set(anchors);
    /** @type {(Point | null)[]} */
    const pos = points.map((p, k) => {
        if (isAnchor.has(k)) return { x: boxes[k].cx, y: boxes[k].cy };
        const a = near[k];
        return a < 0 ? null : { x: boxes[a].cx + p.x - points[a].x, y: boxes[a].cy + p.y - points[a].y };
    });
    const walls = { width, height };
    const weight = (/** @type {number} */ k) => (isAnchor.has(k) ? 0 : 1);
    removeOverlaps(boxes, /** @type {Point[]} */ (pos), gap, weight, walls);

    // The parts with no anchor go into free room nearest the middle of the rest, biggest first.
    const loose = components(N, edges).filter((part) => near[part[0]] < 0);
    if (loose.length) {
        const placedIds = pos.map((p, k) => (p ? k : -1)).filter((k) => k >= 0);
        const taken = placedIds.map((k) => boundsOf(boxes, pos, [k]));
        const around = middleOf(boxes, pos) || { x: width / 2, y: height / 2 };
        const sized = loose.map((part) => ({ part, r: boundsOf(boxes, points, part) }));
        sized.sort((a, b) => (b.r.x1 - b.r.x0) * (b.r.y1 - b.r.y0) - (a.r.x1 - a.r.x0) * (a.r.y1 - a.r.y0) || a.part[0] - b.part[0]);
        let stuck = false;
        for (const { part, r } of sized) {
            const w = r.x1 - r.x0, h = r.y1 - r.y0;
            const spot = freeSpot(w, h, taken, { width, height, gap, near: around });
            if (!spot) stuck = true;
            const to = spot || { x: around.x - w / 2, y: around.y - h / 2 };
            for (const k of part) pos[k] = { x: points[k].x + to.x - r.x0, y: points[k].y + to.y - r.y0 };
            taken.push({ x0: to.x, y0: to.y, x1: to.x + w, y1: to.y + h });
        }
        if (stuck) removeOverlaps(boxes, /** @type {Point[]} */ (pos), gap, weight, walls);
    }
    return /** @type {Point[]} */ (pos);
}
