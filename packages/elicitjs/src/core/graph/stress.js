// @ts-check
// stress.js: stress majorization (SMACOF, as in Gansner, Koren and North). Each
// pair of nodes is drawn as far apart as `length` times the number of links between
// them, by weighted least squares. Deterministic, and fixed nodes stay where they are.
//
// The engine runs a layout again on every commit, so a drawing this returns must
// count as settled when it comes back: the solver starts from the drawing it is
// given and first asks whether that drawing is already settled, by the same test
// that ended the run which made it. A settled drawing comes back unchanged.

import { removeOverlaps, middleOf } from './shared.js';
import { clamp } from '../util.js';

/** Most rounds of the free solve (nodes may overlap). */
const ROUNDS = 300;
/** Most rounds once nodes are kept clear of each other. */
const APART_ROUNDS = 60;
/** How many rounds a drawing is judged over. */
const WINDOW = 5;
/** A drawing has settled when its stress falls by less than this share per round... */
const GAIN = 1e-4;
/** ...and no node moves further than this in a round, in px: free, and kept apart. */
const STILL = 0.5;
const STILL_APART = 3;
/** A drawing handed in is judged with this much more room, so one this function
 *  returned passes again after its round trip through the data. */
const SLACK = 2;
/** Most passes of overlap removal in a round. */
const APART_PASSES = 100;
/** The golden angle, which spreads new nodes evenly around a start. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Hops between every pair of nodes, links taken both ways. Pairs in different
 * parts of the graph count as one hop more than the longest path.
 * @param {number} N
 * @param {[number, number][]} edges
 * @returns {number[][]}
 */
function hops(N, edges) {
    /** @type {number[][]} */
    const adj = Array.from({ length: N }, () => []);
    for (const [s, t] of edges) {
        if (s === t || s < 0 || t < 0 || s >= N || t >= N) continue;
        adj[s].push(t); adj[t].push(s);
    }
    /** @type {number[][]} */
    const D = [];
    let longest = 1;
    for (let s = 0; s < N; s++) {
        const d = new Array(N).fill(Infinity);
        d[s] = 0;
        const queue = [s];
        for (let q = 0; q < queue.length; q++) {
            const u = queue[q];
            for (const w of adj[u]) if (d[w] === Infinity) { d[w] = d[u] + 1; queue.push(w); }
        }
        for (const x of d) if (x < Infinity) longest = Math.max(longest, x);
        D.push(d);
    }
    for (const row of D) for (let j = 0; j < N; j++) if (row[j] === Infinity) row[j] = longest + 1;
    return D;
}

/**
 * The shortest path in px between every pair of nodes, links taken both ways,
 * each link as long as `lengths` says. Pairs in different parts of the graph
 * count as one `length` more than the longest path.
 * @param {number} N
 * @param {[number, number][]} edges
 * @param {number[]} lengths by edge
 * @param {number} length
 * @returns {number[][]}
 */
function paths(N, edges, lengths, length) {
    /** @type {[number, number][][]} */
    const adj = Array.from({ length: N }, () => []);
    edges.forEach(([s, t], k) => {
        if (s === t || s < 0 || t < 0 || s >= N || t >= N) return;
        adj[s].push([t, lengths[k]]); adj[t].push([s, lengths[k]]);
    });
    /** @type {number[][]} */
    const D = [];
    let longest = length;
    for (let s = 0; s < N; s++) {
        // Dijkstra, picking the nearest open node by a scan: N is small.
        const d = new Array(N).fill(Infinity);
        const done = new Uint8Array(N);
        d[s] = 0;
        for (;;) {
            let u = -1;
            for (let v = 0; v < N; v++) if (!done[v] && d[v] < Infinity && (u < 0 || d[v] < d[u])) u = v;
            if (u < 0) break;
            done[u] = 1;
            for (const [w, l] of adj[u]) if (d[u] + l < d[w]) d[w] = d[u] + l;
        }
        for (const x of d) if (x < Infinity) longest = Math.max(longest, x);
        D.push(d);
    }
    for (const row of D) for (let j = 0; j < N; j++) if (row[j] === Infinity) row[j] = longest + length;
    return D;
}

/**
 * Classical MDS by power iteration: a deterministic start for nodes that have
 * nowhere better to begin.
 * @param {number[][]} D hops
 * @param {number} length px per hop
 * @returns {import('./shared.js').Point[]}
 */
function classicalMDS(D, length) {
    const N = D.length;
    const D2 = D.map((r) => r.map((d) => (d * length) ** 2));
    const rowMean = D2.map((r) => r.reduce((a, b) => a + b, 0) / N);
    const all = rowMean.reduce((a, b) => a + b, 0) / N;
    const B = D2.map((r, i) => r.map((d, j) => -0.5 * (d - rowMean[i] - rowMean[j] + all)));
    /** @type {{ v: number[], lambda: number }[]} */
    const found = [];
    for (let k = 0; k < 2; k++) {
        let v = Array.from({ length: N }, (_, i) => Math.cos(i * (k + 1) * 1.7) + 0.1 * i);
        let lambda = 0;
        for (let it = 0; it < 100; it++) {
            let w = B.map((r) => r.reduce((s, b, j) => s + b * v[j], 0));
            for (const u of found) {
                const p = w.reduce((s, x, i) => s + x * u.v[i], 0);
                w = w.map((x, i) => x - p * u.v[i]);
            }
            const norm = Math.hypot(...w) || 1;
            lambda = norm;
            v = w.map((x) => x / norm);
        }
        found.push({ v, lambda });
    }
    return found[0].v.map((_, i) => ({
        x: found[0].v[i] * Math.sqrt(found[0].lambda),
        y: found[1].v[i] * Math.sqrt(found[1].lambda),
    }));
}

/**
 * Lay out a graph by stress. `start` gives each node's current centre, or null for
 * a node with none yet. With `boxes`, nodes stay inside `walls` and, when `apart`,
 * clear of each other by `gap`; a drawing that starts from nothing is centred on
 * `middle`. `lengths` gives a link its own length in px, in place of `length`
 * (a path is then as long as its links).
 * @param {(import('./shared.js').Point | null)[]} start
 * @param {[number, number][]} edges
 * @param {{ length?: number, lengths?: number[] | null, fixed?: Set<number>, boxes?: import('./shared.js').Box[], gap?: number,
 *   walls?: { width: number, height: number } | null, apart?: boolean, middle?: import('./shared.js').Point | null }} [options]
 * @returns {{ points: import('./shared.js').Point[], fresh: boolean }} the centres;
 *   `fresh` when the drawing started from nothing (so it may go anywhere)
 */
export function stress(start, edges, options = {}) {
    const { length = 100, fixed = new Set(), boxes = null, gap = 0, walls = null, middle = null } = options;
    const apart = !!(boxes && options.apart);
    const N = start.length;
    if (!N) return { points: [], fresh: false };
    // Hops, or with `lengths` the paths in px over `length`.
    const lengths = options.lengths && options.lengths.some((l) => l !== length) ? options.lengths : null;
    const D = lengths ? paths(N, edges, lengths, length).map((r) => r.map((d) => d / length)) : hops(N, edges);
    /** @type {(import('./shared.js').Point | null)[]} */
    const P = start.map((p) => (p ? { x: p.x, y: p.y } : null));
    const known = P.filter(Boolean).length;

    // A drawing piled up in one spot (or with nothing placed) starts from MDS.
    const placed = /** @type {import('./shared.js').Point[]} */ (P.filter(Boolean));
    const mx = placed.reduce((s, p) => s + p.x, 0) / (placed.length || 1);
    const my = placed.reduce((s, p) => s + p.y, 0) / (placed.length || 1);
    const spread = Math.sqrt(placed.reduce((s, p) => s + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / (placed.length || 1));
    const fresh = !fixed.size && (known === 0 || (N > 1 && spread < length * 0.5));
    if (fresh) {
        const M = classicalMDS(D, length);
        // Mirror it to read like the drawing it replaces.
        for (const axis of /** @type {('x' | 'y')[]} */ (['x', 'y'])) {
            const mid = axis === 'x' ? mx : my;
            const corr = M.reduce((s, m, i) => s + m[axis] * ((P[i] ? /** @type {any} */ (P[i])[axis] : mid) - mid), 0);
            if (corr < 0) for (const m of M) m[axis] = -m[axis];
        }
        M.forEach((m, i) => { if (!fixed.has(i)) P[i] = { x: mx + m.x, y: my + m.y }; });
        // It may go anywhere, so it goes to the middle.
        const mid = boxes && middle ? middleOf(boxes, P) : null;
        if (mid && middle) for (const p of P) if (p) { p.x += middle.x - mid.x; p.y += middle.y - mid.y; }
    } else {
        // A node with no position starts beside the placed nodes it links to.
        let k = 0;
        for (let i = 0; i < N; i++) {
            if (P[i]) continue;
            // With no placed neighbour, beside the middle of the placed nodes.
            const nb = edges.filter(([s, t]) => s === i || t === i).map(([s, t]) => (s === i ? t : s)).filter((j) => start[j]);
            const ax = nb.length ? nb.reduce((s, j) => s + /** @type {any} */ (start[j]).x, 0) / nb.length : mx;
            const ay = nb.length ? nb.reduce((s, j) => s + /** @type {any} */ (start[j]).y, 0) / nb.length : my;
            k++;
            P[i] = { x: ax + Math.cos(k * GOLDEN) * length * 0.6, y: ay + Math.sin(k * GOLDEN) * length * 0.6 };
        }
    }
    const pts = /** @type {import('./shared.js').Point[]} */ (P);
    // Two nodes on one spot have no direction to part in: nudge them apart.
    let nudged = false;
    for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
            if (fixed.has(j)) continue;
            if (Math.abs(pts[i].x - pts[j].x) < 0.5 && Math.abs(pts[i].y - pts[j].y) < 0.5) {
                pts[j] = { x: pts[j].x + Math.cos(j * GOLDEN) * 2, y: pts[j].y + Math.sin(j * GOLDEN) * 2 };
                nudged = true;
            }
        }
    }

    // The pair weights and wanted distances, flat.
    const W = new Float64Array(N * N), L = new Float64Array(N * N);
    for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
            if (i === j) continue;
            W[i * N + j] = 1 / (D[i][j] * D[i][j]);
            L[i * N + j] = D[i][j] * length;
        }
    }
    const still = (/** @type {number} */ i) => (fixed.has(i) ? 0 : 1);
    /**
     * @typedef {{ x: Float64Array, y: Float64Array, stress: number }} State
     * One round from `at`: each free node moves to where its pairs want it, inside
     * the walls, and, `apart`, the overlaps are pushed out. Notes the stress of `at`.
     * @param {State} at @param {boolean} clear
     * @returns {State}
     */
    const step = (at, clear) => {
        const X = Float64Array.from(at.x), Y = Float64Array.from(at.y);
        let total = 0;
        for (let i = 0; i < N; i++) {
            const fixedNode = fixed.has(i);
            let nx = 0, ny = 0, ws = 0;
            const xi = X[i], yi = Y[i], row = i * N;
            for (let j = 0; j < N; j++) {
                if (j === i) continue;
                const dx = xi - X[j], dy = yi - Y[j];
                const dist = Math.sqrt(dx * dx + dy * dy) || 1e-3;
                const w = W[row + j], want = L[row + j];
                total += w * (dist - want) * (dist - want);
                if (fixedNode) continue;
                nx += w * (X[j] + (want * dx) / dist);
                ny += w * (Y[j] + (want * dy) / dist);
                ws += w;
            }
            // A node alone has nothing to sit against: it stays where it is.
            if (fixedNode || !ws) continue;
            X[i] = nx / ws;
            Y[i] = ny / ws;
            if (walls && boxes) {
                const b = boxes[i];
                X[i] = clamp(X[i], b.hw, Math.max(b.hw, walls.width - b.hw));
                Y[i] = clamp(Y[i], b.hh, Math.max(b.hh, walls.height - b.hh));
            }
        }
        at.stress = total;
        const next = { x: X, y: Y, stress: NaN };
        if (clear) pushApart(next, APART_PASSES);
        return next;
    };
    /** Push the overlaps out of a state. @param {State} at @param {number} [passes] */
    const pushApart = (at, passes) => {
        if (!boxes) return;
        const p = Array.from(at.x, (x, i) => ({ x, y: at.y[i] }));
        removeOverlaps(boxes, p, gap, still, walls, passes);
        p.forEach((q, i) => { at.x[i] = q.x; at.y[i] = q.y; });
    };
    /**
     * Run rounds from `from` until a state has settled: over the next `WINDOW`
     * rounds its stress falls by less than `GAIN` a round and the first round moves
     * no node further than the still distance (`slack` times that for `from`
     * itself). Returns that state, or the last one when the rounds run out.
     * @param {State} from @param {boolean} clear @param {number} cap @param {number} slack
     */
    const settle = (from, clear, cap, slack) => {
        const room = clear ? STILL_APART : STILL;
        /** @type {State[]} */
        const run = [from];
        let n = 0;
        for (let k = 0; ; k++) {
            while (run.length < WINDOW + 2 && n < cap) { run.push(step(run[run.length - 1], clear)); n++; }
            if (run.length < WINDOW + 2) return { at: run[run.length - 1], settled: false, k };
            const a = run[0], b = run[WINDOW], h = k === 0 ? slack : 1;
            let moved = 0;
            for (let i = 0; i < N; i++) moved = Math.max(moved, Math.abs(run[1].x[i] - a.x[i]), Math.abs(run[1].y[i] - a.y[i]));
            if (a.stress - b.stress <= WINDOW * GAIN * h * b.stress && moved < room * h) return { at: a, settled: true, k };
            run.shift();
        }
    };
    const begin = { x: Float64Array.from(pts, (p) => p.x), y: Float64Array.from(pts, (p) => p.y), stress: NaN };
    /** @param {State} at */
    const done = (at) => ({ points: Array.from(at.x, (x, i) => ({ x, y: at.y[i] })), fresh });

    // A drawing that is already settled comes back as it was.
    if (known === N && !fresh && !nudged) {
        const quick = settle({ ...begin }, apart, WINDOW + 1, SLACK);
        if (quick.settled && quick.k === 0) return { points: start.map((p) => ({ x: /** @type {any} */ (p).x, y: /** @type {any} */ (p).y })), fresh };
    }
    // Free first, which is cheap; then with the nodes kept apart.
    const free = settle({ ...begin }, false, ROUNDS, 1).at;
    if (!apart) return done(free);
    const kept = { x: Float64Array.from(free.x), y: Float64Array.from(free.y), stress: NaN };
    pushApart(kept);
    return done(settle(kept, true, APART_ROUNDS, 1).at);
}
