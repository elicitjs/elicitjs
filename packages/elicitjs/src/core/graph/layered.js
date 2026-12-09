// @ts-check
// layered.js: a layered (Sugiyama) drawing for directed diagrams. Every link runs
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

import { placeInOrder, frameOf } from './shared.js';

/** Width given to a long link's dummy item, in px. */
const DUMMY_WIDTH = 4;
/** Sweeps of the crossing reduction. */
const SWEEPS = 12;
/** Clear line between a box and a label in its rank gap, each side, in px. */
const LABEL_ARM = 8;

/**
 * Lay out a directed graph in ranks.
 * @param {import('./shared.js').Box[]} boxes0 every node's box (its centre seeds the order)
 * @param {[number, number][]} edges source → target, by node index
 * @param {{ direction?: string, gap?: number, rankGap?: number, labels?: ({ w: number, h: number } | null)[] }} [options]
 *   `labels`: each edge's label size in px (by edge), or null for none
 * @returns {import('./shared.js').Point[]} centres, relative to an arbitrary origin
 */
export function layered(boxes0, edges, options = {}) {
    const { direction = 'down', gap = 24, rankGap = 48 } = options;
    const frame = frameOf(direction);
    const boxes = boxes0.map(frame.box);
    const N = boxes.length;
    if (!N) return [];
    // A label's size across the ranks and along them, in the frame.
    const swap = direction === 'right' || direction === 'left';
    const labelOf = (/** @type {number} */ k) => {
        const l = options.labels ? options.labels[k] : null;
        if (!l || !(l.w > 0) || !(l.h > 0)) return null;
        return swap ? { across: l.h, along: l.w } : { across: l.w, along: l.h };
    };

    // Seed order: top to bottom, then left to right, as drawn.
    const seed = [...Array(N).keys()].sort((a, b) => boxes[a].cy - boxes[b].cy || boxes[a].cx - boxes[b].cx);
    /** @type {[number, number][]} */
    const proper = [];
    /** @type {({ across: number, along: number } | null)[]} */
    const label = [];
    edges.forEach(([s, t], k) => {
        if (s === t || !(s >= 0 && t >= 0 && s < N && t < N)) return;
        proper.push([s, t]);
        label.push(labelOf(k));
    });
    const labelled = label.some(Boolean);

    // 1. Break cycles.
    /** @type {number[][]} */
    const outs = boxes.map(() => []);
    /** @type {number[][]} */
    const ins = boxes.map(() => []);
    for (const [s, t] of proper) { outs[s].push(t); ins[t].push(s); }
    const alive = new Set(seed);
    const outD = (/** @type {number} */ v) => outs[v].filter((w) => alive.has(w)).length;
    const inD = (/** @type {number} */ v) => ins[v].filter((w) => alive.has(w)).length;
    /** @type {number[]} */
    const left = [];
    /** @type {number[]} */
    const right = [];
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
    const dag = proper.map(([s, t]) => (/** @type {number} */ (at.get(s)) < /** @type {number} */ (at.get(t)) ? [s, t] : [t, s]));

    // 2. Ranks.
    const rank = new Array(N).fill(0);
    /** @type {number[][]} */
    const kids = boxes.map(() => []);
    /** @type {number[][]} */
    const parents = boxes.map(() => []);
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
    /** @type {{ w: number, x0: number, rank: number, dummy: boolean, label: number }[]} */
    const items = boxes.map((b, v) => ({ w: 2 * b.hw, x0: b.cx, rank: rank[v], dummy: false, label: 0 }));
    /** @type {[number, number][]} */
    const links = [];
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
    /** @type {number[][]} */
    const L = Array.from({ length: R + 1 }, () => []);
    items.forEach((it, id) => L[it.rank].push(id));
    for (const layer of L) layer.sort((a, b) => items[a].x0 - items[b].x0 || a - b);
    /** @type {number[][]} */
    const up = items.map(() => []);
    /** @type {number[][]} */
    const down = items.map(() => []);
    for (const [a, b] of links) { down[a].push(b); up[b].push(a); }
    /** @type {[number, number][][]} links leaving each rank */
    const between = Array.from({ length: R }, () => /** @type {[number, number][]} */ ([]));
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
    /** Crossings among the links of u and v when u is left of v. @param {number} u @param {number} v */
    const pairCost = (u, v) => {
        let c = 0;
        for (const nb of [up, down]) for (const a of nb[u]) for (const b of nb[v]) if (pos[a] > pos[b]) c++;
        return c;
    };
    /** @param {number[]} layer @param {number[][]} nb */
    const sortBy = (layer, nb) => {
        const key = new Map(layer.map((id, k) => [id, nb[id].length ? nb[id].reduce((s, n) => s + pos[n], 0) / nb[id].length : k]));
        layer.sort((a, b) => /** @type {number} */ (key.get(a)) - /** @type {number} */ (key.get(b)) || pos[a] - pos[b]);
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
    const bare = (/** @type {number} */ a) => items[a].dummy && !items[a].label;
    const sep = (/** @type {number} */ a, /** @type {number} */ b) => (items[a].w + items[b].w) / 2 + (bare(a) || bare(b) ? gap / 2 : gap);
    const order0 = L.map((l) => l.slice());
    /** @type {Record<number, number>[]} */
    const runs = [];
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
 * @param {number[][]} layers items of each rank, in order
 * @param {number[][]} nb each item's neighbours in the rank before
 * @param {boolean} downward sweep the ranks top to bottom
 * @param {boolean} rightward take the items right to left (the result is mirrored back)
 * @param {(a: number, b: number) => number} sep least distance between two side by side
 * @param {(id: number) => boolean} bend is the item a long link's bend
 * @param {(id: number) => number} seed the item's place across the ranks as drawn
 * @returns {Record<number, number>} x by item
 */
function alignAndCompact(layers, nb, downward, rightward, sep, bend, seed) {
    const ranks = downward ? layers : layers.slice().reverse();
    const rows = ranks.map((l) => (rightward ? l.slice().reverse() : l));
    /** @type {Map<number, number>} */
    const pos = new Map();
    rows.forEach((l) => l.forEach((id, k) => pos.set(id, k)));
    /** @type {Map<number, number>} */
    const pred = new Map();
    rows.forEach((l) => l.forEach((id, k) => { if (k) pred.set(id, l[k - 1]); }));
    const P = (/** @type {number} */ id) => /** @type {number} */ (pos.get(id));
    // Links that cross a link between two bends give way.
    /** @type {Set<string>} */
    const blocked = new Set();
    const inner = (/** @type {number} */ a, /** @type {number} */ b) => bend(a) && bend(b);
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
    /** @type {Map<number, number>} */
    const root = new Map();
    /** @type {Map<number, number>} */
    const align = new Map();
    for (const l of rows) for (const id of l) { root.set(id, id); align.set(id, id); }
    // In each rank a line already drawn straight chooses first, then a node before
    // a bend, then left to right; of two medians, one drawn straight goes first.
    // Two lines up never cross.
    for (let r = 1; r < rows.length; r++) {
        /** @type {[number, number][]} */
        const taken = [];
        const free = (/** @type {number} */ u, /** @type {number} */ v) => !blocked.has(u + ':' + v)
            && taken.every(([a, b]) => a !== u && (P(a) - P(u)) * (P(b) - P(v)) > 0);
        const claims = rows[r].map((v) => {
            const ups = nb[v].filter((u) => pos.has(u)).sort((a, b) => P(a) - P(b));
            const d = ups.length;
            if (!d) return null;
            const lo = ups[Math.floor((d - 1) / 2)], hi = ups[Math.ceil((d - 1) / 2)];
            // Only a line drawn straight (within a pixel) counts, so a drawing with
            // no places yet keeps the plain alternation of the four sweeps.
            const off = (/** @type {number} */ u) => (Math.abs(seed(u) - seed(v)) <= 1 ? 0 : 1);
            return { v, near: off(hi) < off(lo) ? [hi, lo] : [lo, hi], off: Math.min(off(lo), off(hi)) };
        }).filter((c) => c !== null);
        claims.sort((a, b) => a.off - b.off || +bend(a.v) - +bend(b.v) || P(a.v) - P(b.v));
        for (const { v, near } of claims) {
            const u = near.find((w) => free(w, v));
            if (u == null) continue;
            align.set(u, v);
            root.set(v, /** @type {number} */ (root.get(u)));
            align.set(v, /** @type {number} */ (root.get(v)));
            taken.push([u, v]);
        }
    }
    /** @type {Map<number, number>} */
    const sink = new Map();
    /** @type {Map<number, number>} */
    const shift = new Map();
    /** @type {Map<number, number>} */
    const x = new Map();
    for (const id of pos.keys()) { sink.set(id, id); shift.set(id, Infinity); }
    const place = (/** @type {number} */ v) => {
        if (x.has(v)) return;
        x.set(v, 0);
        let w = v;
        do {
            const p = pred.get(w);
            if (p != null) {
                const u = /** @type {number} */ (root.get(p));
                place(u);
                if (sink.get(v) === v) sink.set(v, /** @type {number} */ (sink.get(u)));
                const s = rightward ? sep(w, p) : sep(p, w);
                if (sink.get(v) !== sink.get(u)) {
                    const su = /** @type {number} */ (sink.get(u));
                    shift.set(su, Math.min(/** @type {number} */ (shift.get(su)), /** @type {number} */ (x.get(v)) - /** @type {number} */ (x.get(u)) - s));
                } else {
                    x.set(v, Math.max(/** @type {number} */ (x.get(v)), /** @type {number} */ (x.get(u)) + s));
                }
            }
            w = /** @type {number} */ (align.get(w));
        } while (w !== v);
    };
    for (const id of pos.keys()) if (root.get(id) === id) place(id);
    /** @type {Record<number, number>} */
    const out = {};
    for (const id of pos.keys()) {
        const r = /** @type {number} */ (root.get(id));
        let v = /** @type {number} */ (x.get(r));
        const s = /** @type {number} */ (shift.get(/** @type {number} */ (sink.get(r))));
        if (s < Infinity) v += s;
        out[id] = rightward ? -v : v;
    }
    return out;
}
