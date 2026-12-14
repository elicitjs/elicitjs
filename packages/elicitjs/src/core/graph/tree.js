// @ts-check
// tree.js: a tidy tree (Reingold–Tilford, in linear time as Buchheim–Walker) over
// a network's links, through d3.tree. A root is a node no link points to. A graph
// that is not a tree is drawn by its breadth-first spanning tree, and several roots
// sit side by side.

import { hierarchy, tree as d3tree } from 'd3';
import { frameOf } from './shared.js';

/**
 * @typedef {{ v: number, children: TreeNode[] }} TreeNode
 */

/**
 * Lay out a tree.
 * @param {import('./shared.js').Box[]} boxes every node's box (its centre orders siblings)
 * @param {[number, number][]} edges parent → child, by node index
 * @param {{ direction?: string, gap?: number, rankGap?: number }} [options]
 * @returns {{ points: import('./shared.js').Point[], spanning: boolean }} centres
 *   relative to an arbitrary origin; `spanning` when some links were left out
 */
export function tidyTree(boxes, edges, options = {}) {
    const { direction = 'down', gap = 12, rankGap = 40 } = options;
    const N = boxes.length;
    if (!N) return { points: [], spanning: false };
    const radial = direction === 'radial';
    const frame = frameOf(radial ? 'down' : direction);
    const local = boxes.map(frame.box);

    /** @type {number[][]} */
    const kids = boxes.map(() => []);
    const hasParent = new Array(N).fill(false);
    let used = 0;
    const pairs = new Set();
    for (const [s, t] of edges) {
        if (s === t || s < 0 || t < 0 || s >= N || t >= N || pairs.has(`${s}>${t}`)) continue;
        pairs.add(`${s}>${t}`);
        kids[s].push(t);
        hasParent[t] = true;
    }
    // How the drawing is read. Down the page: top to bottom, siblings left to right.
    // Radial: clockwise round the centre from the top, which is how it is drawn, so
    // a radial drawing read back gives the same order.
    const turn = radial ? turnsAbout(local, radialCentre(local, kids, hasParent)) : null;
    // Under a pixel apart is drawn in one place: rows that have not been placed
    // yet all start there, and their order is the rows'.
    const apart = (/** @type {number} */ d) => (Math.abs(d) < 1 ? 0 : d);
    const across = turn
        ? (/** @type {number} */ a, /** @type {number} */ b) => turn[a] - turn[b] || a - b
        : (/** @type {number} */ a, /** @type {number} */ b) => apart(local[a].cx - local[b].cx) || a - b;
    const byPos = [...Array(N).keys()].sort(turn ? across : (a, b) => apart(local[a].cy - local[b].cy) || apart(local[a].cx - local[b].cx) || a - b);
    const seen = new Set();
    /** @type {TreeNode[]} */
    const roots = [];
    /** @param {number} r */
    const grow = (r) => {
        /** @type {TreeNode} */
        const top = { v: r, children: [] };
        seen.add(r);
        const queue = [top];
        while (queue.length) {
            const cur = /** @type {TreeNode} */ (queue.shift());
            const next = kids[cur.v].filter((k) => !seen.has(k));
            // Siblings keep the order they are drawn in.
            next.sort(across);
            for (const k of next) {
                if (seen.has(k)) continue;
                seen.add(k);
                used++;
                /** @type {TreeNode} */
                const node = { v: k, children: [] };
                cur.children.push(node);
                queue.push(node);
            }
        }
        roots.push(top);
    };
    for (const v of byPos) if (!hasParent[v] && !seen.has(v)) grow(v);
    // What is left hangs on a cycle: start from the first one drawn.
    for (const v of byPos) if (!seen.has(v)) grow(v);
    roots.sort((a, b) => across(a.v, b.v));

    // One hidden root holds the forest, so the trees sit side by side.
    const top = hierarchy(/** @type {any} */ ({ v: -1, children: roots }), (d) => (d.children.length ? d.children : null));
    const breadth = Math.max(...local.map((b) => 2 * b.hw)) + gap;
    const layout = d3tree().nodeSize([breadth, 1]).separation((a, b) => (a.parent === b.parent ? 1 : 1.25));
    layout(top);

    // Depth lines: each depth as deep as its deepest node, `rankGap` between depths.
    /** @type {number[]} */
    const deep = [];
    top.each((d) => { if (d.data.v >= 0) deep[d.depth] = Math.max(deep[d.depth] || 0, local[d.data.v].hh); });
    /** @type {number[]} */
    const lineAt = [0, deep[1] || 0];
    for (let k = 2; k < deep.length; k++) lineAt[k] = lineAt[k - 1] + deep[k - 1] + rankGap + deep[k];

    /** @type {import('./shared.js').Point[]} */
    const points = new Array(N);
    if (radial) {
        // Wrap the breadth around the circle, one ring per depth.
        let lo = Infinity, hi = -Infinity;
        top.each((d) => { if (d.data.v >= 0) { lo = Math.min(lo, /** @type {number} */ (d.x)); hi = Math.max(hi, /** @type {number} */ (d.x)); } });
        const span = Math.max(hi - lo + breadth, 1);
        const ring = Math.max(...local.map((b) => Math.max(b.hw, b.hh) * 2)) + rankGap;
        // Each ring's nodes and their angles. One root sits in the middle (ring 0).
        /** @type {{ v: number, a: number }[][]} */
        const rings = [];
        top.each((d) => {
            if (d.data.v < 0) return;
            const k = roots.length === 1 ? d.depth - 1 : d.depth;
            const a = ((/** @type {number} */ (d.x) - lo) / span) * 2 * Math.PI - Math.PI / 2;
            (rings[k] || (rings[k] = [])).push({ v: d.data.v, a });
        });
        // A ring is `ring` px out from the one inside it, and further when its
        // nodes would sit closer than `gap`.
        let r = 0;
        rings.forEach((nodes, k) => {
            if (!nodes) return;
            if (k > 0) r = Math.max(r + ring, clearRadius(nodes, local, gap));
            for (const n of nodes) points[n.v] = { x: r * Math.cos(n.a), y: r * Math.sin(n.a) };
        });
    } else {
        top.each((d) => {
            if (d.data.v < 0) return;
            points[d.data.v] = frame.back({ x: /** @type {number} */ (d.x), y: lineAt[d.depth] });
        });
    }
    return { points, spanning: used < pairs.size };
}

/**
 * The smallest radius at which the boxes of one ring keep `gap` px clear of each
 * other, standing upright at their angles.
 * @param {{ v: number, a: number }[]} nodes
 * @param {import('./shared.js').Box[]} boxes
 * @param {number} gap
 * @returns {number}
 */
function clearRadius(nodes, boxes, gap) {
    let need = 0;
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            const p = nodes[i], q = nodes[j];
            const ux = Math.abs(Math.cos(p.a) - Math.cos(q.a));
            const uy = Math.abs(Math.sin(p.a) - Math.sin(q.a));
            // Clear along x or along y, whichever needs the smaller ring.
            const rx = ux > 1e-9 ? (boxes[p.v].hw + boxes[q.v].hw + gap) / ux : Infinity;
            const ry = uy > 1e-9 ? (boxes[p.v].hh + boxes[q.v].hh + gap) / uy : Infinity;
            const least = Math.min(rx, ry);
            if (Number.isFinite(least)) need = Math.max(need, least);
        }
    }
    return need;
}

/** A full turn. */
const TAU = 2 * Math.PI;
/** An angle this close to a full turn reads as the top again, in radians. */
const TURN_SLACK = 1e-4;

/**
 * Each box's angle about `centre`, clockwise from the top: the way a radial
 * drawing lays its nodes out.
 * @param {import('./shared.js').Box[]} boxes
 * @param {import('./shared.js').Point} centre
 * @returns {number[]}
 */
function turnsAbout(boxes, centre) {
    return boxes.map((b) => {
        const dx = b.cx - centre.x, dy = b.cy - centre.y;
        if (Math.hypot(dx, dy) < 1e-6) return 0;
        const t = (((Math.atan2(dy, dx) + Math.PI / 2) % TAU) + TAU) % TAU;
        return t > TAU - TURN_SLACK ? t - TAU : t;
    });
}

/**
 * The middle of a radial drawing. One root is the middle itself. Several roots
 * sit on a ring round it: the point every depth's nodes are equally far from,
 * when the drawing has one (a radial drawing read back). Otherwise the middle of
 * the boxes.
 * @param {import('./shared.js').Box[]} boxes
 * @param {number[][]} kids
 * @param {boolean[]} hasParent
 * @returns {import('./shared.js').Point}
 */
function radialCentre(boxes, kids, hasParent) {
    const N = boxes.length;
    const roots = [...Array(N).keys()].filter((v) => !hasParent[v]);
    if (roots.length === 1) return { x: boxes[roots[0]].cx, y: boxes[roots[0]].cy };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const b of boxes) {
        x0 = Math.min(x0, b.cx - b.hw); x1 = Math.max(x1, b.cx + b.hw);
        y0 = Math.min(y0, b.cy - b.hh); y1 = Math.max(y1, b.cy + b.hh);
    }
    const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    if (!roots.length) return mid;

    // Depth of each node from the nearest root.
    const depth = new Array(N).fill(-1);
    const queue = roots.slice();
    for (const v of roots) depth[v] = 0;
    for (let q = 0; q < queue.length; q++) {
        for (const w of kids[queue[q]]) if (depth[w] < 0) { depth[w] = depth[queue[q]] + 1; queue.push(w); }
    }
    /** @type {number[][]} */
    const levels = [];
    depth.forEach((d, v) => { if (d >= 0) (levels[d] || (levels[d] = [])).push(v); });

    // Two nodes of one depth are equally far from the middle c: 2 (p - q) . c = |p|^2 - |q|^2.
    // Least squares over every depth, in coordinates about `mid`.
    let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
    for (const level of levels) {
        if (!level || level.length < 2) continue;
        const qx = boxes[level[0]].cx - mid.x, qy = boxes[level[0]].cy - mid.y;
        for (let k = 1; k < level.length; k++) {
            const px = boxes[level[k]].cx - mid.x, py = boxes[level[k]].cy - mid.y;
            const ex = 2 * (px - qx), ey = 2 * (py - qy), rhs = px * px + py * py - qx * qx - qy * qy;
            a11 += ex * ex; a12 += ex * ey; a22 += ey * ey; b1 += ex * rhs; b2 += ey * rhs;
        }
    }
    const trace = a11 + a22;
    if (!(trace > 0)) return mid;
    const det = a11 * a22 - a12 * a12;
    let cx, cy;
    if (det > 1e-9 * trace * trace) {
        cx = (b1 * a22 - b2 * a12) / det;
        cy = (b2 * a11 - b1 * a12) / det;
    } else {
        // Every chord runs one way: the middle lies on a line. Take its point nearest `mid`.
        const vx = a11 >= a22 ? a11 : a12, vy = a11 >= a22 ? a12 : a22;
        const len = Math.hypot(vx, vy);
        const ux = vx / len, uy = vy / len;
        const t = (b1 * ux + b2 * uy) / trace;
        cx = t * ux;
        cy = t * uy;
    }
    // Trust it only when every depth does sit on a ring round it.
    for (const level of levels) {
        if (!level) continue;
        const radii = level.map((v) => Math.hypot(boxes[v].cx - mid.x - cx, boxes[v].cy - mid.y - cy));
        if (Math.max(...radii) - Math.min(...radii) > 0.5) return mid;
    }
    return { x: mid.x + cx, y: mid.y + cy };
}
