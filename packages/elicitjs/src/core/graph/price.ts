// price.ts: what a drawing of a network costs to read, for the layouts that try many
// and keep the cheapest. A taste says what weighs most. Crossings come first in all
// of them: they are what readers mind by far the most, and turns less (H. C. Purchase,
// Which Aesthetic Has the Greatest Effect on Human Understanding?, GD '97,
// doi:10.1007/3-540-63938-1_67). The weights are tuned by eye.
//
// The price comes in two parts, cheap before dear, so a caller can stop early:
//   placePrice   the page, the direction and the starts, from the cells alone
//   priceLinks   then the links, sketched (`sketch.ts`), giving up once past `most`
//
// Everything runs to the right, as in `grid.ts`.
import { LABEL_ARM } from './layered.ts';
import { sketch, crossingsOf } from './sketch.ts';
import type { Cells, Drawing, Frame, LabelSize } from './grid.ts';
import type { SideRule, Wire } from './sketch.ts';
import type { Box, Rect } from './shared.ts';

/** What a drawing is judged by. */
export type Taste = {
    /** a link over another */
    cross: number,
    /** a link's turn */
    turn: number,
    /** 100 px of link */
    far: number,
    /** a link that runs against the direction */
    back: number,
    /** a link that runs neither on nor back */
    beside: number,
    /** a start, for each column it stands past the first */
    first: number,
    /** 100 px between the node with the most links and the middle */
    centre?: number,
    /** each page the drawing is longer or taller than one */
    page: number,
    /** a page's worth of room */
    room: number,
};

/**
 * `flow` sends every link on: `back` weighs more than `cross`, so it would rather
 * cross two links than run one back. `untangled` has the fewest crossings on one
 * page, `compact` is the smallest and `hub` puts the busiest node in the middle.
 * Two are not layouts. `web` is what one node is fitted into a `force` drawing by, and
 * `reader` is what `readable` compares the others by: crossings before turns, as in
 * Purchase, and a link run back is worse than a turn and better than a crossing.
 */
export const TASTES: Record<'flow' | 'untangled' | 'compact' | 'hub' | 'web' | 'reader', Taste> = {
    flow: { cross: 28, turn: 1.5, far: 0.5, back: 40, beside: 10, first: 3, page: 15, room: 2 },
    untangled: { cross: 32, turn: 1.5, far: 0.6, back: 6, beside: 1, first: 2, page: 25, room: 2 },
    compact: { cross: 18, turn: 1.2, far: 1, back: 3, beside: 0.5, first: 1, page: 60, room: 120 },
    hub: { cross: 16, turn: 1.5, far: 2, back: 0, beside: 0, first: 0, centre: 40, page: 25, room: 4 },
    web: { cross: 28, turn: 1.5, far: 2, back: 0, beside: 0, first: 0, page: 15, room: 2 },
    reader: { cross: 28, turn: 1.5, far: 0.5, back: 10, beside: 3, first: 1, page: 15, room: 2 },
};

/** What `readable` judges a drawing by. Without `directed`, no way a link runs is better. */
export const readerOf = (directed: boolean): Taste => (directed ? TASTES.reader : { ...TASTES.reader, back: 0, beside: 0, first: 0 });

/**
 * The page a drawing should fit, along the links and across them. Fixed, not the
 * plot's size, so resizing a chart moves nothing.
 */
export const PAGE = { along: 1240, across: 720 };

/** A link over a node. */
const OVER = 60;
/** A link over a container it has no end in: it looks as if it stops there. */
const STRANGE = 5;
/** A label with no straight run long enough to sit on. */
const CRAMPED = 4;
/** Two links with no end in common on one line. */
const ONE_LINE = 4;

/** A network, and what its links alone say about how it should be drawn. */
export type Graph = {
    /** source and target, by box; no self-loops */
    links: [number, number][],
    /** each link's label size, or null */
    labels: (LabelSize | null)[],
    /** each link: does it close a cycle? Such a link runs back whatever is done */
    closes: boolean[],
    /** the nodes the drawing starts from: links lead out, and none in but those that close a cycle */
    starts: number[],
    /** the node with the most links */
    hub: number,
    /** each link's containers with neither of its ends in them, by frame */
    strange: number[][],
};

/**
 * Read a network: its drawable links, the ones that close a cycle (found depth first,
 * in row order), its starts and its hub. Self-loops and links to a missing node are
 * left out, so use `links` and `labels` from the result.
 * @param n how many boxes there are
 * @param labels each edge's label size, in the frame that runs right
 */
export function graphOf(
    n: number,
    edges: [number, number][],
    labels: (LabelSize | null)[] | null = null,
    frames: Frame[] = [],
): Graph {
    const kept = edges.map((_, k) => k).filter((k) => {
        const [s, t] = edges[k];
        return s !== t && s >= 0 && t >= 0 && s < n && t < n;
    });
    const links = kept.map((k): [number, number] => [edges[k][0], edges[k][1]]);
    const outs: number[][] = Array.from({ length: n }, () => []);
    const degree = new Array(n).fill(0);
    links.forEach(([s, t], k) => { outs[s].push(k); degree[s]++; degree[t]++; });

    // Depth first, without recursion: a link to a node still on the path closes a cycle.
    const closes = links.map(() => false);
    const state = new Uint8Array(n);
    const NEW = 0, OPEN = 1, DONE = 2;
    for (let root = 0; root < n; root++) {
        if (state[root] !== NEW) continue;
        const path = [{ node: root, next: 0 }];
        state[root] = OPEN;
        while (path.length) {
            const top = path[path.length - 1];
            if (top.next >= outs[top.node].length) { state[top.node] = DONE; path.pop(); continue; }
            const k = outs[top.node][top.next++], to = links[k][1];
            if (state[to] === OPEN) closes[k] = true;
            else if (state[to] === NEW) { state[to] = OPEN; path.push({ node: to, next: 0 }); }
        }
    }
    const led = new Set(links.filter((_, k) => !closes[k]).map(([, t]) => t));
    const inside = frames.map((f) => new Set(f.in));
    return {
        links,
        labels: kept.map((k) => labels?.[k] || null),
        closes,
        starts: outs.map((_, i) => i).filter((i) => outs[i].length && !led.has(i)),
        hub: degree.indexOf(Math.max(...degree)),
        strange: links.map(([s, t]) => inside.map((_, f) => f).filter((f) => !inside[f].has(s) && !inside[f].has(t))),
    };
}

/** What the size of a drawing costs. */
export function pagePrice(width: number, height: number, taste: Taste): number {
    const over = Math.max(width / PAGE.along, height / PAGE.across);
    return Math.max(0, over - 1) * taste.page + (over + (width * height) / (PAGE.along * PAGE.across)) * taste.room;
}

/**
 * What the way a link runs costs.
 * @param way positive when it runs on, negative back, 0 neither
 * @param closes it closes a cycle, so running back costs a quarter
 */
export function wayPrice(way: number, closes: boolean, taste: Taste): number {
    if (way > 0) return 0;
    if (way === 0) return taste.beside;
    return closes ? taste.back / 4 : taste.back;
}

/** What a grid costs without its links' routes: the least it can cost. */
export function placePrice(cells: Cells, drawing: Drawing, graph: Graph, taste: Taste): number {
    const { col } = cells;
    let cost = pagePrice(drawing.width, drawing.height, taste);
    graph.links.forEach(([s, t], k) => { cost += wayPrice(col[t] - col[s], graph.closes[k], taste); });
    for (const i of graph.starts) cost += taste.first * col[i];
    if (taste.centre && graph.hub >= 0) {
        cost += (taste.centre * (Math.abs(drawing.x[graph.hub] - drawing.width / 2) + Math.abs(drawing.y[graph.hub] - drawing.height / 2))) / 100;
    }
    return cost;
}

/** Whether a wire runs through a rectangle. */
function enters(w: Wire, r: Rect): boolean {
    for (let k = 2; k < w.length; k += 2) {
        if (Math.max(w[k - 2], w[k]) > r.x0 && Math.min(w[k - 2], w[k]) < r.x1
            && Math.max(w[k - 1], w[k + 1]) > r.y0 && Math.min(w[k - 1], w[k + 1]) < r.y1) return true;
    }
    return false;
}

/** Whether a wire has a straight run a label fits on, with an arm each side. */
function carries(w: Wire, label: LabelSize): boolean {
    for (let k = 2; k < w.length; k += 2) {
        if (Math.abs(w[k] - w[k - 2]) >= label.along + 2 * LABEL_ARM || Math.abs(w[k + 1] - w[k - 1]) >= label.across + 2 * LABEL_ARM) return true;
    }
    return false;
}

/**
 * Add the links' price to a drawing's. In order: the gap each link has to cross at
 * least, link by link as it is sketched, then the crossings, and it stops as soon as
 * the sum passes `most`.
 * @param boxes the nodes where they stand
 * @param rule which sides the links take, in the same frame (`turnRule`)
 * @param options
 *   `cost`: the price so far (`placePrice`)
 *   `blocks`: each container's rectangle, in the order `graphOf` was given them
 * @returns the whole price, or some price above `most` when it costs no less than that;
 *   `knots`, complete only with the whole price: the links that cross or run over a
 *   node, once for each time
 */
export function priceLinks(
    boxes: Box[],
    graph: Graph,
    taste: Taste,
    rule: SideRule,
    { cost = 0, most = Infinity, blocks = [] }: { cost?: number, most?: number, blocks?: Rect[] } = {},
): { cost: number, knots: number[] } {
    const { links } = graph;
    const knots: number[] = [];
    if (cost > most || !links.length) return { cost, knots };
    // A link is at least as long as its boxes are apart, which is known before any is sketched.
    let least = cost;
    for (const [s, t] of links) {
        const a = boxes[s], b = boxes[t];
        const dx = Math.max(0, Math.abs(a.cx - b.cx) - a.hw - b.hw), dy = Math.max(0, Math.abs(a.cy - b.cy) - a.hh - b.hh);
        least += (Math.max(dx, dy) / 100) * taste.far;
    }
    if (least > most) return { cost: least, knots };

    const { draw, run } = sketch(boxes, links, rule);
    const wires: (Wire | null)[] = [];
    let sum = cost;
    for (let i = 0; i < links.length; i++) {
        const w = draw(i);
        wires.push(w);
        if (!w) continue;
        const { over, length, turns } = run(i, w);
        for (let k = 0; k < over; k++) knots.push(i);
        sum += turns * taste.turn + (length / 100) * taste.far + over * OVER;
        for (const f of graph.strange[i]) if (blocks[f] && enters(w, blocks[f])) sum += STRANGE;
        const label = graph.labels[i];
        if (label && !carries(w, label)) sum += CRAMPED;
        if (sum > most) return { cost: sum, knots };
    }
    const tangle = crossingsOf(wires, links, (most - sum) / taste.cross);
    for (const i of tangle.knots) knots.push(i);
    return { cost: sum + tangle.crossings * taste.cross + tangle.shared * ONE_LINE, knots };
}
