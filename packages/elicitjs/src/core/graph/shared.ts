// shared.ts: geometry the graph layouts have in common. Everything here works in
// pixels on node boxes `{ cx, cy, hw, hh }` (centre and half sizes).

import { clamp } from '../util.ts';

export type Box = { cx: number, cy: number, hw: number, hh: number };

export type Point = { x: number, y: number };

export type Rect = { x0: number, y0: number, x1: number, y1: number };

/**
 * Push overlapping boxes apart along the axis of least overlap, until each pair
 * keeps `gap` px clear or the passes run out. `weight(i)` is how readily box `i`
 * moves: 0 holds it still. With `walls`, a box that moves stays inside them:
 * what one box cannot take of a push against a wall the other takes, and what
 * neither can goes along the other axis. Each pass sweeps the boxes in order of
 * `x`, so it only compares boxes whose columns meet. Changes `pos` in place.
 * @param boxes the sizes
 * @param pos the centres to move
 */
export function removeOverlaps(
    boxes: Box[],
    pos: Point[],
    gap: number,
    weight: (i: number) => number = () => 1,
    walls: { width: number, height: number } | null = null,
    passes: number = 200,
) {
    const n = boxes.length;
    const inside = (i: number) => {
        if (!walls || !weight(i)) return;
        const p = pos[i], b = boxes[i];
        p.x = clamp(p.x, b.hw, Math.max(b.hw, walls.width - b.hw));
        p.y = clamp(p.y, b.hh, Math.max(b.hh, walls.height - b.hh));
    };
    /** How far box `i` can move along `axis` (forward when `s` is 1) before a wall. */
    const room = (i: number, axis: 'x' | 'y', s: number) => {
        if (!weight(i)) return 0;
        if (!walls) return Infinity;
        const h = axis === 'x' ? boxes[i].hw : boxes[i].hh;
        const hi = Math.max(h, (axis === 'x' ? walls.width : walls.height) - h);
        return Math.max(0, s > 0 ? hi - pos[i][axis] : pos[i][axis] - h);
    };
    /**
     * Push `i` back and `j` forward along `axis` by `o` in all, shared by weight,
     * within the walls. Returns what neither could take.
     */
    const push = (i: number, j: number, axis: 'x' | 'y', s: number, o: number) => {
        const wa = weight(i), wb = weight(j);
        const ra = room(i, axis, -s), rb = room(j, axis, s);
        let da = Math.min((o * wa) / (wa + wb), ra), db = Math.min((o * wb) / (wa + wb), rb);
        db += Math.min(o - da - db, rb - db);
        da += Math.min(o - da - db, ra - da);
        pos[i][axis] -= s * da;
        pos[j][axis] += s * db;
        return o - da - db;
    };
    const order: number[] = [];
    let widest = 0;
    for (let i = 0; i < n; i++) {
        if (!pos[i]) continue;
        inside(i);
        order.push(i);
        widest = Math.max(widest, boxes[i].hw);
    }
    for (let pass = 0; pass < passes; pass++) {
        // Sort by x. Between passes the order barely changes, so insertion sort is quick.
        for (let k = 1; k < order.length; k++) {
            const v = order[k], x = pos[v].x;
            let m = k - 1;
            while (m >= 0 && pos[order[m]].x > x) { order[m + 1] = order[m]; m--; }
            order[m + 1] = v;
        }
        let moved = false;
        for (let p = 0; p < order.length; p++) {
            for (let q = p + 1; q < order.length; q++) {
                if (pos[order[q]].x - pos[order[p]].x >= boxes[order[p]].hw + widest + gap) break;
                const i = Math.min(order[p], order[q]), j = Math.max(order[p], order[q]);
                const a = pos[i], b = pos[j];
                const dx = b.x - a.x, dy = b.y - a.y;
                const ox = boxes[i].hw + boxes[j].hw + gap - Math.abs(dx);
                const oy = boxes[i].hh + boxes[j].hh + gap - Math.abs(dy);
                if (ox <= 0.01 || oy <= 0.01) continue;
                if (weight(i) + weight(j) <= 0) continue;
                const sx = dx === 0 ? 1 : Math.sign(dx), sy = dy === 0 ? 1 : Math.sign(dy);
                // The walls hold back part of the push: the rest goes along the other axis.
                if (ox < oy) {
                    if (push(i, j, 'x', sx, ox) > 0.01) push(i, j, 'y', sy, oy);
                } else if (push(i, j, 'y', sy, oy) > 0.01) {
                    push(i, j, 'x', sx, ox);
                }
                inside(i);
                inside(j);
                moved = true;
            }
        }
        if (!moved) return;
    }
}

/**
 * The top left of the first free spot for a `w` x `h` box, `step` px apart,
 * clear of each box in `taken` by `gap`. With no `near` it reads left to right,
 * then down, within `width` (and `height`); with `near` it is the spot inside
 * `width` x `height` whose middle is closest to that point. Null when none is free.
 */
export function freeSpot(
    w: number,
    h: number,
    taken: Rect[],
    { width, height = Infinity, gap = 0, step = 8, near = null }: { width: number, height?: number, gap?: number, step?: number, near?: Point | null },
): Point | null {
    const clear = (x0: number, y0: number) =>
        taken.every((b) => x0 + w + gap <= b.x0 || b.x1 + gap <= x0 || y0 + h + gap <= b.y0 || b.y1 + gap <= y0);
    if (!near) {
        for (let y0 = 0; y0 + h <= height + 0.5 && y0 < 20000; y0 += step) {
            for (let x0 = 0; x0 + w <= width + 0.5; x0 += step) if (clear(x0, y0)) return { x: x0, y: y0 };
        }
        return null;
    }
    // Spots `step` apart, lined up on the one centred on `near`, and the walls.
    const line = (ideal: number, max: number) => {
        if (max <= 0) return [max / 2];
        const out = [0, max];
        for (let v = ideal - Math.floor(ideal / step) * step; v < max; v += step) if (v > 0) out.push(v);
        return out;
    };
    const xs = line(near.x - w / 2, width - w), ys = line(near.y - h / 2, (Number.isFinite(height) ? height : near.y * 2) - h);
    const spots: [number, number, number][] = [];
    for (const y0 of ys) for (const x0 of xs) spots.push([(x0 + w / 2 - near.x) ** 2 + (y0 + h / 2 - near.y) ** 2, x0, y0]);
    spots.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
    for (const [, x0, y0] of spots) if (clear(x0, y0)) return { x: x0, y: y0 };
    return null;
}

/**
 * The connected parts of a graph, links taken both ways, each a list of nodes in
 * order, the parts in the order of their first node.
 */
export function components(n: number, edges: [number, number][]): number[][] {
    const up = Array.from({ length: n }, (_, i) => i);
    const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (const [s, t] of edges) if (s >= 0 && t >= 0 && s < n && t < n) up[root(s)] = root(t);
    const parts: Map<number, number[]> = new Map();
    for (let i = 0; i < n; i++) {
        const r = root(i);
        if (!parts.has(r)) parts.set(r, []);
        (parts.get(r) as number[]).push(i);
    }
    return [...parts.values()];
}

/** The box round some of the boxes at `pos`, as edges. */
export function boundsOf(boxes: Box[], pos: (Point | null)[], which: number[]): Rect {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of which) {
        const p = pos[i];
        if (!p) continue;
        x0 = Math.min(x0, p.x - boxes[i].hw); x1 = Math.max(x1, p.x + boxes[i].hw);
        y0 = Math.min(y0, p.y - boxes[i].hh); y1 = Math.max(y1, p.y + boxes[i].hh);
    }
    return { x0, y0, x1, y1 };
}

/**
 * Could these boxes sit clear of each other inside the walls at all? Each keeps
 * half the gap clear all round, so those areas cannot overlap and must add up to no
 * more than the room. False means they surely cannot.
 */
export function roomFor(
    boxes: Box[],
    gap: number,
    walls: { width: number, height: number },
    which: (i: number) => boolean = () => true,
) {
    const w = walls.width + gap, h = walls.height + gap;
    let area = 0;
    boxes.forEach((b, i) => {
        if (which(i)) area += Math.min(2 * b.hw + gap, w) * Math.min(2 * b.hh + gap, h);
    });
    return area <= w * h;
}

/**
 * The ordered positions closest to `targets` (weighted least squares) that keep
 * each neighbour pair at least `seps[k]` apart: isotonic regression by pooling
 * adjacent violators.
 * @param seps seps[k] is the least distance from item k to item k + 1
 */
export function placeInOrder(targets: number[], weights: number[], seps: number[]): number[] {
    const off: number[] = [0];
    for (let i = 1; i < targets.length; i++) off[i] = off[i - 1] + seps[i - 1];
    const blocks: { v: number, w: number, n: number }[] = [];
    targets.forEach((t, i) => {
        blocks.push({ v: t - off[i], w: weights[i], n: 1 });
        while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
            const b = blocks.pop() as any, a = blocks.pop() as any;
            blocks.push({ v: (a.v * a.w + b.v * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n });
        }
    });
    const out: number[] = [];
    for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.v + off[out.length]);
    return out;
}

/** The centre of the boxes at `pos` (the middle of their bounding box). */
export function middleOf(
    boxes: Box[],
    pos: (Point | null)[],
    which: (i: number) => boolean = () => true,
): Point | null {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    pos.forEach((p, i) => {
        if (!p || !which(i)) return;
        x0 = Math.min(x0, p.x - boxes[i].hw); x1 = Math.max(x1, p.x + boxes[i].hw);
        y0 = Math.min(y0, p.y - boxes[i].hh); y1 = Math.max(y1, p.y + boxes[i].hh);
    });
    return Number.isFinite(x0) ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : null;
}

/** The four ways a layered drawing can run. */
export const DIRECTIONS = ['down', 'right', 'up', 'left'];

/**
 * Turn boxes and points into the frame where the drawing runs down the page, and
 * back. `right` swaps the axes, `up` flips y, `left` does both.
 */
export function frameOf(direction: string) {
    const swap = direction === 'right' || direction === 'left';
    const flip = direction === 'up' || direction === 'left';
    return {
        box: (b: Box): Box => (swap ? { cx: b.cy, cy: flip ? -b.cx : b.cx, hw: b.hh, hh: b.hw } : { cx: b.cx, cy: flip ? -b.cy : b.cy, hw: b.hw, hh: b.hh }),
        back: (p: Point): Point => (swap ? { x: flip ? -p.y : p.y, y: p.x } : { x: p.x, y: flip ? -p.y : p.y }),
    };
}
