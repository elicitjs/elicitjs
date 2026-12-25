// layered.ts: a layered (Sugiyama) drawing for directed diagrams. Every link runs
// one way down the ranks.
//   1. break cycles: a greedy order (Eades, Lin and Smyth); links against it reverse
//   2. ranks: longest path, then sources pulled down next to their children
//   3. a dummy item for each rank a long link passes through
//   4. order each rank to cut crossings: barycenter sweeps, then neighbour swaps
//   5. coordinates (Brandes and Köpf): each item lines up with its median neighbour
//      where no other line crosses, in four sweeps; each item takes their middle
// The current drawing seeds every choice, so a layout of its own output is stable.
// With link labels, a label rank sits between every two ranks: each labelled link
// has an item there as big as its label, so the gap fits the label and labels of
// links side by side keep `gap` apart.

import { placeInOrder, frameOf } from './shared.ts';
import type { Box, Point } from './shared.ts';

/** Width given to a long link's dummy item, in px. */
const DUMMY_WIDTH = 4;
/** Sweeps of the crossing reduction. */
const SWEEPS = 12;
/** Clear line between a box and a label in its rank gap, each side, in px. */
export const LABEL_ARM = 8;

/**
 * Lay out a directed graph in ranks.
 * @param boxes0 every node's box (its centre seeds the order)
 * @param edges source → target, by node index
 * @param options
 *   `labels`: each edge's label size in px (by edge), or null for none
 * @returns centres, relative to an arbitrary origin
 */
export function layered(
    boxes0: Box[],
    edges: [number, number][],
    options: { direction?: string, gap?: number, rankGap?: number, labels?: ({ w: number, h: number } | null)[] } = {},
): Point[] {
    const { direction = 'down', gap = 24, rankGap = 48 } = options;
    const frame = frameOf(direction);
    const boxes = boxes0.map(frame.box);
    const N = boxes.length;
    if (!N) return [];
    // A label's size across the ranks and along them, in the frame.
    const swap = direction === 'right' || direction === 'left';
    const labelOf = (k: number) => {
        const l = options.labels ? options.labels[k] : null;
        if (!l || !(l.w > 0) || !(l.h > 0)) return null;
        return swap ? { across: l.h, along: l.w } : { across: l.w, along: l.h };
    };

    // Seed order: top to bottom, then left to right, as drawn.
    const seed = [...Array(N).keys()].sort((a, b) => boxes[a].cy - boxes[b].cy || boxes[a].cx - boxes[b].cx);
    const proper: [number, number][] = [];
    const label: ({ across: number, along: number } | null)[] = [];
    edges.forEach(([s, t], k) => {
        if (s === t || !(s >= 0 && t >= 0 && s < N && t < N)) return;
        proper.push([s, t]);
        label.push(labelOf(k));
    });
    const labelled = label.some(Boolean);

    // 1. Break cycles.
    const outs: number[][] = boxes.map(() => []);
    const ins: number[][] = boxes.map(() => []);
    for (const [s, t] of proper) { outs[s].push(t); ins[t].push(s); }
    const alive = new Set(seed);
    const outD = (v: number) => outs[v].filter((w) => alive.has(w)).length;
    const inD = (v: number) => ins[v].filter((w) => alive.has(w)).length;
    const left: number[] = [];
    const right: number[] = [];
    while (alive.size) {
        let changed = true;
        while (changed) {
            changed = false;
            for (const v of seed) if (alive.has(v) && outD(v) === 0) { right.unshift(v); alive.delete(v); changed = true; }
            for (const v of seed) if (alive.has(v) && inD(v) === 0) { left.push(v); alive.delete(v); changed = true; }
        }
        if (!alive.size) break;
        let best = -1, bestScore = -Infinity;
        for (const v of seed) {
            if (!alive.has(v)) continue;
            const score = outD(v) - inD(v);
            if (score > bestScore) { bestScore = score; best = v; }
        }
        left.push(best);
        alive.delete(best);
    }
    const order = left.concat(right);
    const at = new Map(order.map((v, k) => [v, k]));
    const dag = proper.map(([s, t]) => ((at.get(s) as number) < (at.get(t) as number) ? [s, t] : [t, s]));

    // 2. Ranks.
    const rank = new Array(N).fill(0);
    const kids: number[][] = boxes.map(() => []);
    const parents: number[][] = boxes.map(() => []);
    for (const [u, v] of dag) { kids[u].push(v); parents[v].push(u); }
    for (const v of order) for (const u of parents[v]) rank[v] = Math.max(rank[v], rank[u] + 1);
    for (const v of order.slice().reverse()) {
        if (parents[v].length || !kids[v].length) continue;
        rank[v] = Math.min(...kids[v].map((w) => rank[w])) - 1;
    }
    const r0 = Math.min(...rank);
    // With labels every rank is two apart, and the odd ranks hold the labels.
    for (let v = 0; v < N; v++) rank[v] = (rank[v] - r0) * (labelled ? 2 : 1);
    const R = Math.max(...rank);

    // 3. Items: the nodes, then a dummy for each rank a long link crosses.
    // A labelled link's label item is the one in the middle of it.
    const items: { w: number, x0: number, rank: number, dummy: boolean, label: number }[] = boxes.map((b, v) => ({ w: 2 * b.hw, x0: b.cx, rank: rank[v], dummy: false, label: 0 }));
    const links: [number, number][] = [];
    dag.forEach(([u, v], k) => {
        let prev = u;
        const mid = Math.floor((rank[u] + rank[v]) / 2);
        const l = label[k];
        for (let r = rank[u] + 1; r < rank[v]; r++) {
            const t = (r - rank[u]) / (rank[v] - rank[u]);
            const own = l && r === mid;
            items.push({
                w: own ? l.across : DUMMY_WIDTH, x0: boxes[u].cx + t * (boxes[v].cx - boxes[u].cx), rank: r, dummy: true,
                label: own ? l.along : 0,
            });
            links.push([prev, items.length - 1]);
            prev = items.length - 1;
        }
        links.push([prev, v]);
    });
    const L: number[][] = Array.from({ length: R + 1 }, () => []);
    items.forEach((it, id) => L[it.rank].push(id));
    for (const layer of L) layer.sort((a, b) => items[a].x0 - items[b].x0 || a - b);
    const up: number[][] = items.map(() => []);
    const down: number[][] = items.map(() => []);
    for (const [a, b] of links) { down[a].push(b); up[b].push(a); }
    /** links leaving each rank */
    const between: [number, number][][] = Array.from({ length: R }, () => ([] as [number, number][]));
    for (const l of links) between[items[l[0]].rank].push(l);

    // 4. Order each rank.
    const pos = new Array(items.length).fill(0);
    const index = () => { for (const layer of L) layer.forEach((id, k) => { pos[id] = k; }); };
    const crossings = () => {
        let c = 0;
        for (const es of between) {
            for (let i = 0; i < es.length; i++) {
                for (let j = i + 1; j < es.length; j++) {
                    if ((pos[es[i][0]] - pos[es[j][0]]) * (pos[es[i][1]] - pos[es[j][1]]) < 0) c++;
                }
            }
        }
        return c;
    };
    /** Crossings among the links of u and v when u is left of v. */
    const pairCost = (u: number, v: number) => {
        let c = 0;
        for (const nb of [up, down]) for (const a of nb[u]) for (const b of nb[v]) if (pos[a] > pos[b]) c++;
        return c;
    };
    const sortBy = (layer: number[], nb: number[][]) => {
        const key = new Map(layer.map((id, k) => [id, nb[id].length ? nb[id].reduce((s, n) => s + pos[n], 0) / nb[id].length : k]));
        layer.sort((a, b) => (key.get(a) as number) - (key.get(b) as number) || pos[a] - pos[b]);
        layer.forEach((id, k) => { pos[id] = k; });
    };
    const swaps = () => {
        for (let guard = 0; guard < 8; guard++) {
            let improved = false;
            for (const layer of L) {
                for (let k = 0; k < layer.length - 1; k++) {
                    const u = layer[k], v = layer[k + 1];
                    if (pairCost(v, u) < pairCost(u, v)) {
                        layer[k] = v; layer[k + 1] = u;
                        pos[u] = k + 1; pos[v] = k;
                        improved = true;
                    }
                }
            }
            if (!improved) return;
        }
    };
    index();
    let best = L.map((l) => l.slice());
    let bestCount = crossings();
    for (let sweep = 0; sweep < SWEEPS && bestCount > 0; sweep++) {
        if (sweep % 2 === 0) for (let r = 1; r <= R; r++) sortBy(L[r], up);
        else for (let r = R - 1; r >= 0; r--) sortBy(L[r], down);
        swaps();
        const c = crossings();
        if (c < bestCount) { bestCount = c; best = L.map((l) => l.slice()); }
    }
    for (let r = 0; r <= R; r++) L[r] = best[r];

    // 5. Coordinates.
    const X = new Array(items.length).fill(0);
    // A bare bend keeps half a gap; a node or a label the whole gap.
    const bare = (a: number) => items[a].dummy && !items[a].label;
    const sep = (a: number, b: number) => (items[a].w + items[b].w) / 2 + (bare(a) || bare(b) ? gap / 2 : gap);
    const order0 = L.map((l) => l.slice());
    const runs: Record<number, number>[] = [];
    for (const downward of [true, false]) {
        for (const rightward of [false, true]) runs.push(alignAndCompact(order0, downward ? up : down, downward, rightward, sep, (id) => items[id].dummy, (id) => items[id].x0));
    }
    // Line the four up: the narrowest stays, the leftward ones share its left
    // edge, the rightward ones its right edge. Each item takes the mean of the
    // two middle values.
    const span = runs.map((x) => { const v = Object.values(x); return [Math.min(...v), Math.max(...v)]; });
    let narrow = 0;
    span.forEach((s, k) => { if (s[1] - s[0] < span[narrow][1] - span[narrow][0]) narrow = k; });
    runs.forEach((x, k) => {
        const shift = k % 2 === 0 ? span[narrow][0] - span[k][0] : span[narrow][1] - span[k][1];
        for (const id in x) x[id] += shift;
    });
    for (const layer of L) {
        const targets = layer.map((id) => { const v = runs.map((x) => x[id]).sort((a, b) => a - b); return (v[1] + v[2]) / 2; });
        const seps = layer.slice(1).map((id, k) => sep(layer[k], id));
        placeInOrder(targets, layer.map(() => 1), seps).forEach((x, k) => { X[layer[k]] = x; });
    }

    // Rank lines: each rank as tall as its tallest node (or label), `rankGap`
    // between ranks. A gap with labels in it is the longest label and an arm
    // each side, if that is more; the labels sit in its middle.
    const tall = new Array(R + 1).fill(0);
    for (let v = 0; v < N; v++) tall[rank[v]] = Math.max(tall[rank[v]], boxes[v].hh);
    for (const it of items) if (it.label) tall[it.rank] = Math.max(tall[it.rank], it.label / 2);
    const Y = [tall[0]];
    if (!labelled) {
        for (let r = 1; r <= R; r++) Y[r] = Y[r - 1] + tall[r - 1] + rankGap + tall[r];
    } else {
        for (let r = 2; r <= R; r += 2) {
            const gapHere = Math.max(rankGap, 2 * tall[r - 1] + 2 * LABEL_ARM);
            Y[r - 1] = Y[r - 2] + tall[r - 2] + gapHere / 2;
            Y[r] = Y[r - 2] + tall[r - 2] + gapHere + tall[r];
        }
    }

    return boxes.map((_, v) => frame.back({ x: X[v], y: Y[rank[v]] }));
}

/**
 * One sweep of Brandes and Köpf: line each item up with its median neighbour in
 * the rank before (`nb`), then pack the blocks as tight as the gaps allow.
 * A link between two bends wins over a link that would cross it.
 * @param layers items of each rank, in order
 * @param nb each item's neighbours in the rank before
 * @param downward sweep the ranks top to bottom
 * @param rightward take the items right to left (the result is mirrored back)
 * @param sep least distance between two side by side
 * @param bend is the item a long link's bend
 * @param seed the item's place across the ranks as drawn
 * @returns x by item
 */
function alignAndCompact(
    layers: number[][],
    nb: number[][],
    downward: boolean,
    rightward: boolean,
    sep: (a: number, b: number) => number,
    bend: (id: number) => boolean,
    seed: (id: number) => number,
): Record<number, number> {
    const ranks = downward ? layers : layers.slice().reverse();
    const rows = ranks.map((l) => (rightward ? l.slice().reverse() : l));
    const pos: Map<number, number> = new Map();
    rows.forEach((l) => l.forEach((id, k) => pos.set(id, k)));
    const pred: Map<number, number> = new Map();
    rows.forEach((l) => l.forEach((id, k) => { if (k) pred.set(id, l[k - 1]); }));
    const P = (id: number) => (pos.get(id) as number);
    // Links that cross a link between two bends give way.
    const blocked: Set<string> = new Set();
    const inner = (a: number, b: number) => bend(a) && bend(b);
    for (let r = 1; r < rows.length; r++) {
        const segs = [];
        for (const v of rows[r]) for (const u of nb[v]) segs.push([u, v]);
        for (const [u, v] of segs) {
            if (!inner(u, v)) continue;
            for (const [a, b] of segs) {
                if (inner(a, b)) continue;
                if ((P(a) - P(u)) * (P(b) - P(v)) < 0) blocked.add(a + ':' + b);
            }
        }
    }
    const root: Map<number, number> = new Map();
    const align: Map<number, number> = new Map();
    for (const l of rows) for (const id of l) { root.set(id, id); align.set(id, id); }
    // In each rank a line already drawn straight chooses first, then a node before
    // a bend, then left to right; of two medians, one drawn straight goes first.
    // Two lines up never cross.
    for (let r = 1; r < rows.length; r++) {
        const taken: [number, number][] = [];
        const free = (u: number, v: number) => !blocked.has(u + ':' + v)
            && taken.every(([a, b]) => a !== u && (P(a) - P(u)) * (P(b) - P(v)) > 0);
        const claims = rows[r].map((v) => {
            const ups = nb[v].filter((u) => pos.has(u)).sort((a, b) => P(a) - P(b));
            const d = ups.length;
            if (!d) return null;
            const lo = ups[Math.floor((d - 1) / 2)], hi = ups[Math.ceil((d - 1) / 2)];
            // Only a line drawn straight (within a pixel) counts, so a drawing with
            // no places yet keeps the plain alternation of the four sweeps.
            const off = (u: number) => (Math.abs(seed(u) - seed(v)) <= 1 ? 0 : 1);
            return { v, near: off(hi) < off(lo) ? [hi, lo] : [lo, hi], off: Math.min(off(lo), off(hi)) };
        }).filter((c) => c !== null);
        claims.sort((a, b) => a.off - b.off || +bend(a.v) - +bend(b.v) || P(a.v) - P(b.v));
        for (const { v, near } of claims) {
            const u = near.find((w) => free(w, v));
            if (u == null) continue;
            align.set(u, v);
            root.set(v, root.get(u) as number);
            align.set(v, root.get(v) as number);
            taken.push([u, v]);
        }
    }
    const sink: Map<number, number> = new Map();
    const shift: Map<number, number> = new Map();
    const x: Map<number, number> = new Map();
    for (const id of pos.keys()) { sink.set(id, id); shift.set(id, Infinity); }
    const place = (v: number) => {
        if (x.has(v)) return;
        x.set(v, 0);
        let w = v;
        do {
            const p = pred.get(w);
            if (p != null) {
                const u = root.get(p) as number;
                place(u);
                if (sink.get(v) === v) sink.set(v, sink.get(u) as number);
                const s = rightward ? sep(w, p) : sep(p, w);
                if (sink.get(v) !== sink.get(u)) {
                    const su = sink.get(u) as number;
                    shift.set(su, Math.min(shift.get(su) as number, (x.get(v) as number) - (x.get(u) as number) - s));
                } else {
                    x.set(v, Math.max(x.get(v) as number, (x.get(u) as number) + s));
                }
            }
            w = align.get(w) as number;
        } while (w !== v);
    };
    for (const id of pos.keys()) if (root.get(id) === id) place(id);
    const out: Record<number, number> = {};
    for (const id of pos.keys()) {
        const r = root.get(id) as number;
        let v = x.get(r) as number;
        const s = shift.get(sink.get(r) as number) as number;
        if (s < Infinity) v += s;
        out[id] = rightward ? -v : v;
    }
    return out;
}
