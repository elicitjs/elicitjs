// readable.ts: a network drawing found by search. Ranks decide where a node goes
// before anything is known about its links, and some graphs then cross whatever the
// order: two nodes that both lead to the same two others are the smallest. Here a
// drawing is a grid (`grid.ts`) any node may stand anywhere on, its links are sketched
// (`sketch.ts`) and it has a price (`price.ts`). The search moves nodes about and keeps
// what costs less, and early on now and then what costs more: simulated annealing
// (S. Kirkpatrick, C. D. Gelatt, M. P. Vecchi, Science 220, 1983,
// doi:10.1126/science.220.4598.671), as R. Davidson and D. Harel drew graphs
// (ACM Trans. Graphics 15(4), 1996, doi:10.1145/234535.234538).
//
// The same network gives the same drawing on any machine: the dice are seeded and the
// work is counted in moves, not in milliseconds. The search never sees where the nodes
// are now. `readable` compares what it finds with that afterwards, so a layout of its
// own output moves nothing.
import { layered } from './layered.ts';
import { tidyTree } from './tree.ts';
import { turnOf, closeUp, sound, gridOf, setOut, boxesAt } from './grid.ts';
import { turnRule } from './sketch.ts';
import { TASTES, graphOf, placePrice, priceLinks } from './price.ts';
import type { Cells, LabelSize, Space } from './grid.ts';
import type { SideRule } from './sketch.ts';
import type { Graph, Taste } from './price.ts';
import type { Box, Point } from './shared.ts';

/** What a readable drawing goes for first (`prefer`). */
export const PREFERS = ['flow', 'untangled', 'compact', 'hub'] as const;
export type Prefer = typeof PREFERS[number];

export type ReadableOptions = {
    direction?: string,
    prefer?: Prefer,
    /** between neighbours in a column, in px */
    gap?: number,
    /** between columns, in px */
    rankGap?: number,
    /** each edge's label size, or null */
    labels?: ({ w: number, h: number } | null)[] | null,
};

/**
 * How many moves the search makes. More than `most` finds little more. Pricing a
 * drawing takes nodes × links, so past some 45 nodes `work` sets the count and the
 * time stops growing.
 */
const MOVES = { most: 4000, least: 10, work: 9e6 };
/** Moves that lead nowhere drawable are not counted, up to this many tries for each that is. */
const TRIES = 8;
/** The share of single-node moves aimed at a link that crosses, while any does. */
const TIED = 0.5;
/** How much worse than the last drawing a kept one may be, and the share of it left at the end. */
const HEAT = { start: 6, end: 0.06 };
/** The drawing on screen stays unless the best found is cheaper by this much, and by this share of its price. */
const MARGIN = { least: 10, share: 0.1 };
/** Sizes are read in steps of 1/1024 px, so noise in a stored position is not a new network. */
const STEP = 1024;
/** How many networks' drawings are remembered. */
const REMEMBERED = 16;

/** The same numbers from 0 to 1 each time (mulberry32, Tommy Ettinger's public-domain generator). */
const dice = (seed: number) => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The eight cells round one. */
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const copyOf = (g: Cells): Cells => ({ col: g.col.slice(), row: g.row.slice() });

/** A priced grid; `knots` are the links that cross or run over a node. */
type Priced = { cells: Cells, cost: number, knots: number[] };

/** A network to draw, in the frame that runs right. */
type Problem = {
    sizes: Box[],
    graph: Graph,
    taste: Taste,
    rule: SideRule,
    space: Space,
    /** `flow`: a link that closes no cycle always runs to a later column */
    onward: boolean,
};

/** Whether every link that closes no cycle runs to a later column. */
const runsOn = ({ col }: Cells, graph: Graph) => graph.links.every(([s, t], k) => graph.closes[k] || col[t] > col[s]);

/** What a grid costs, or some price above `most` once it is known to cost more. */
function priceOf(cells: Cells, { sizes, graph, taste, rule, space }: Problem, most: number = Infinity) {
    const drawing = setOut(cells, sizes, graph.links, graph.labels, [], space);
    const cost = placePrice(cells, drawing, graph, taste);
    return cost > most ? { cost, knots: [] } : priceLinks(boxesAt(drawing, sizes), graph, taste, rule, { cost, most });
}

/** Drawings other layouts make of the links that close no cycle, as grids: ranks and a tree, along and across. */
function startsOf(n: number, graph: Graph): Cells[] {
    // One size for all, so a rank is one column. The search knows the real sizes.
    const same = Array.from({ length: n }, () => ({ cx: 0, cy: 0, hw: 60, hh: 25 }));
    const onward = graph.links.filter((_, k) => !graph.closes[k]);
    return ['right', 'down'].flatMap((direction) => [
        layered(same, onward, { direction, gap: 40, rankGap: 56 }),
        tidyTree(same, onward, { direction, gap: 40, rankGap: 56 }).points,
    ]).map((points) => gridOf(points.map((p) => ({ cx: p.x, cy: p.y, hw: 60, hh: 25 }))));
}

/** The cheapest grid the search finds. */
function search(problem: Problem): Priced {
    const { sizes, graph, onward } = problem;
    const { links } = graph;
    const n = sizes.length;

    /** Every grid priced so far; `exact` is false for a floor, a grid given up on. */
    const known: Map<string, { cost: number, knots: number[], exact: boolean }> = new Map();
    const price = (g: Cells, most: number = Infinity) => {
        const key = String.fromCharCode(...g.col, ...g.row);
        const was = known.get(key);
        if (was && (was.exact || was.cost > most)) return was;
        const found = priceOf(g, problem, most);
        const now = { ...found, exact: found.cost <= most };
        known.set(key, now);
        return now;
    };

    const chain = onward ? inOrder(n, links.filter((_, k) => !graph.closes[k])) : [];
    /** A grid as it can be drawn: with `onward`, the nodes a move left behind their source pushed on past it. Changes it in place. */
    const settled = (g: Cells): Cells | null => {
        for (const [s, t] of chain) if (g.col[t] <= g.col[s]) g.col[t] = g.col[s] + 1;
        return sound(g) ? closeUp(g) : null;
    };
    const random = dice(n * 7919 + links.length);
    const pick = (k: number) => Math.floor(random() * k);
    const near: number[][] = Array.from({ length: n }, () => []);
    for (const [s, t] of links) { near[s].push(t); near[t].push(s); }

    /** One move from a grid, or null where it cannot be made. */
    const moved = (from: Cells, knots: number[]): Cells | null => {
        const one = () => (knots.length && random() < TIED ? links[knots[pick(knots.length)]][pick(2)] : pick(n));
        const g = copyOf(from), { col, row } = g;
        const cols = Math.max(...col) + 1, rows = Math.max(...row) + 1;
        const kind = random();
        if (kind < 0.3) {
            // To a cell beside a node it is linked to.
            const i = one(), by = near[i].length ? near[i][pick(near[i].length)] : pick(n), [dc, dr] = AROUND[pick(8)];
            col[i] = col[by] + dc; row[i] = row[by] + dr;
        } else if (kind < 0.45) {
            // To any cell, one past each edge included.
            const i = one();
            col[i] = pick(cols + 2) - 1; row[i] = pick(rows + 2) - 1;
        } else if (kind < 0.6) {
            // Two nodes change places.
            const i = one(), j = pick(n);
            [col[i], col[j]] = [col[j], col[i]]; [row[i], row[j]] = [row[j], row[i]];
        } else if (kind < 0.85) {
            // Into a column, a row or both, opened for it.
            const i = one(), which = pick(3);
            if (which !== 1) open(col, i, pick(cols + 1));
            if (which !== 0) open(row, i, pick(rows + 1));
        } else if (kind < 0.92) {
            // Slid up to two cells.
            const i = one();
            col[i] += pick(5) - 2; row[i] += pick(5) - 2;
        } else {
            const [line, count] = random() < 0.5 ? [col, cols] : [row, rows];
            const a = pick(count);
            if (kind < 0.96) {
                // Two columns or rows change places.
                const b = pick(count);
                for (let i = 0; i < n; i++) line[i] = line[i] === a ? b : line[i] === b ? a : line[i];
            } else {
                // Two neighbouring columns or rows become one.
                for (let i = 0; i < n; i++) if (line[i] > a) line[i]--;
            }
        }
        return settled(g);
    };

    const moves = Math.round(Math.max(MOVES.least, Math.min(MOVES.most, MOVES.work / (n * (links.length + 1)))));
    // Two ways in, so that a bad beginning does not decide the end.
    const ways = startsOf(n, graph).filter((g) => (!onward || runsOn(g, graph)) && sound(g))
        .map((cells): Priced => ({ cells, ...price(cells) }))
        .sort((a, b) => a.cost - b.cost)
        .filter((s, k, all) => !k || s.cost > all[k - 1].cost)
        .slice(0, 2);
    if (!ways.length) {
        const cells = { col: new Int16Array(n), row: Int16Array.from(sizes, (_, i) => i) };
        ways.push({ cells, ...price(cells) });
    }
    let best = ways[0];
    for (const start of ways) {
        let at = start;
        const run = Math.round(moves / ways.length);
        for (let k = 0, tries = TRIES * run; k < run && tries > 0; tries--) {
            const g = moved(at.cells, at.knots);
            if (!g) continue;
            k++;
            // What it may cost is settled first, so a bad drawing is given up as soon as it shows.
            const most = at.cost - HEAT.start * HEAT.end ** (k / run) * Math.log(random() || 1e-9);
            const { cost, knots } = price(g, most);
            if (cost <= most) at = { cells: g, cost, knots };
            if (cost < best.cost) best = { cells: g, cost, knots };
        }
    }
    // Then each node to each cell near it, while that helps and there is work left.
    let left = moves;
    for (let round = 0, again = true; again && round < 3; round++) {
        again = false;
        for (let i = 0; i < n; i++) for (let dc = -2; dc <= 2; dc++) for (let dr = -2; dr <= 2; dr++) {
            if ((!dc && !dr) || left-- <= 0) continue;
            const to = copyOf(best.cells);
            to.col[i] += dc; to.row[i] += dr;
            const g = settled(to);
            if (!g) continue;
            const { cost, knots } = price(g, best.cost);
            if (cost < best.cost - 1e-6) { best = { cells: g, cost, knots }; again = true; }
        }
    }
    return best;
}

/** Links that form no cycle, each after every link into its source. */
function inOrder(n: number, links: [number, number][]): [number, number][] {
    const into = new Array(n).fill(0), outs: [number, number][][] = Array.from({ length: n }, () => []);
    for (const l of links) { outs[l[0]].push(l); into[l[1]]++; }
    const ready = into.flatMap((k, i) => (k ? [] : [i])), out: [number, number][] = [];
    for (let q = 0; q < ready.length; q++) for (const l of outs[ready[q]]) { out.push(l); if (!--into[l[1]]) ready.push(l[1]); }
    return out;
}

/** Open a line before line `p` and stand box `i` in it. */
function open(line: Int16Array, i: number, p: number) {
    for (let k = 0; k < line.length; k++) if (line[k] >= p) line[k]++;
    line[i] = p;
}

/** The drawings found last, by network and options: a commit that changes neither costs no search. */
const remembered: Map<string, Priced> = new Map();
let ruled: SideRule | null = null;

/** What `search` finds, from memory when this network was drawn before. */
function found(problem: Problem, direction: string): Priced {
    const { sizes, graph, rule, taste, space } = problem;
    if (rule !== ruled) { remembered.clear(); ruled = rule; }
    const key = JSON.stringify([direction, taste, space, sizes.map((b) => [b.hw, b.hh]), graph.links, graph.labels]);
    const best = remembered.get(key) || search({ ...problem, rule: turnRule(rule, direction) });
    // Read last, forgotten last.
    remembered.delete(key);
    remembered.set(key, best);
    if (remembered.size > REMEMBERED) remembered.delete(remembered.keys().next().value as string);
    return best;
}

/**
 * Lay a network out so its links cross as little as `prefer` allows.
 * @param boxes every node's box
 * @param edges source → target, by node index
 * @param rule the sides the links take, on screen (`linkSides`)
 * @param now what the boxes' places mean: `placed` when all have one worth keeping,
 *   `pinned` when some of them may not move
 * @returns centres, relative to an arbitrary origin, or null to leave the drawing as
 *   it is: it reads about as well as the best one found
 */
export function readable(
    boxes: Box[],
    edges: [number, number][],
    { direction = 'down', prefer = 'flow', gap = 40, rankGap = 56, labels = null }: ReadableOptions,
    rule: SideRule,
    { placed = false, pinned = false }: { placed?: boolean, pinned?: boolean } = {},
): Point[] | null {
    const n = boxes.length;
    if (!n) return [];
    const turn = turnOf(direction);
    const px = (v: number) => Math.round(v * STEP) / STEP;
    const here = boxes.map(turn.box);
    const sizes = here.map((b) => ({ cx: 0, cy: 0, hw: px(b.hw), hh: px(b.hh) }));
    const sized = edges.map((_, k) => {
        const l = labels && labels[k] && turn.label(labels[k]);
        return l ? { along: px(l.along), across: px(l.across) } : null;
    });
    const problem: Problem = {
        sizes,
        graph: graphOf(n, edges, sized),
        taste: TASTES[prefer],
        rule,
        space: { gap: px(gap), rankGap: px(rankGap) },
        onward: prefer === 'flow',
    };
    const best = found(problem, direction);
    const drawn = (cells: Cells) => {
        const { x, y } = setOut(cells, sizes, problem.graph.links, problem.graph.labels, [], problem.space);
        return here.map((_, i) => turn.back({ x: x[i], y: y[i] }));
    };
    if (!placed) return drawn(best.cells);

    // The drawing on screen stays while it reads about as well: whatever this returned
    // last, and a node set down where it does no harm.
    const turned = { ...problem, rule: turnRule(rule, direction) };
    const most = best.cost + Math.max(MARGIN.least, MARGIN.share * best.cost);
    const x0 = Math.min(...here.map((b) => b.cx - b.hw)), y0 = Math.min(...here.map((b) => b.cy - b.hh));
    const now = here.map((b, i) => ({ ...sizes[i], cx: px(b.cx - x0), cy: px(b.cy - y0) }));
    const cells = closeUp(gridOf(now, Math.max(0.5, Math.min(12, gap / 2, rankGap / 2))));
    const drawable = sound(cells) && (!problem.onward || runsOn(cells, problem.graph));
    if (standsAt(cells, now, turned, drawable) <= most) return null;
    // Read as a grid and set out again, it may: a node dropped too near another keeps its place in the order.
    if (!pinned && drawable && priceOf(cells, turned, most).cost <= most) return drawn(cells);
    return drawn(best.cells);
}

/** What the drawing on screen costs as it stands, Infinity where it breaks what the layout promises. */
function standsAt(cells: Cells, now: Box[], problem: Problem, drawable: boolean): number {
    const { graph, taste, rule, space, sizes, onward } = problem;
    if (drawable) {
        // Set out from this very grid, give or take the rounding of a saved position.
        const { x, y } = setOut(cells, sizes, graph.links, graph.labels, [], space);
        if (now.every((b, i) => Math.abs(b.cx - x[i]) < 0.5 && Math.abs(b.cy - y[i]) < 0.5)) return priceOf(cells, problem).cost;
    }
    // Any other must keep half the space asked for, and in `flow` run every link on.
    for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
        const a = now[i], b = now[j];
        if (Math.abs(a.cx - b.cx) < a.hw + b.hw + space.rankGap / 2 && Math.abs(a.cy - b.cy) < a.hh + b.hh + space.gap / 2) return Infinity;
    }
    if (onward && graph.links.some(([s, t], k) => !graph.closes[k] && now[t].cx - now[t].hw < now[s].cx + now[s].hw)) return Infinity;
    const drawing = {
        x: Float64Array.from(now, (b) => b.cx),
        y: Float64Array.from(now, (b) => b.cy),
        width: Math.max(...now.map((b) => b.cx + b.hw)),
        height: Math.max(...now.map((b) => b.cy + b.hh)),
        blocks: [],
    };
    return priceLinks(now, graph, taste, rule, { cost: placePrice(cells, drawing, graph, taste) }).cost;
}
