// fitNode.ts: one node put where it reads best in a drawing that stays as it is.
//
// Laying a whole network out again for one node gives the better drawing and loses the
// one the reader knows: people find their way by where things were (K. Misue, P. Eades,
// W. Lai, K. Sugiyama, Layout Adjustment and the Mental Map, 1995,
// doi:10.1006/jvlc.1995.1010). So only the new node is placed. The places in line with
// what is there, beside it and between are priced as `price.ts` prices a drawing, with
// the links as they would run, and the node takes the cheapest.
//   fitNodes   a place for each new node
//   tidyDrop   a dropped node, set on a line it nearly stands on, or off a node it covers
//
// Boxes and points are as on screen; inside, everything runs right (`turnOf`).
import { LABEL_ARM } from './layered.ts';
import { framesOf, turnOf } from './grid.ts';
import { turnRule } from './sketch.ts';
import { TASTES, graphOf, pagePrice, wayPrice, priceLinks } from './price.ts';
import type { Frame, Pad } from './grid.ts';
import type { Graph, Taste } from './price.ts';
import type { SideRule } from './sketch.ts';
import type { Box, Point, Rect } from './shared.ts';

export type FitOptions = {
    /** which sides the links take, on screen (`linkSides`) */
    rule: SideRule,
    /** what a drawing is judged by */
    taste?: Taste,
    direction?: string,
    /** the space between neighbours across the links, and the least a new node keeps off the others */
    gap?: number,
    /** the space between neighbours along the links */
    rankGap?: number,
    /** each edge's label size, or null */
    labels?: ({ w: number, h: number } | null)[] | null,
    /** the nodes each container holds, at any depth */
    holds?: number[][],
    /** the room a container keeps round what it holds */
    pad?: Pad,
    /** where a node may stand; anywhere when left out */
    within?: Rect | null,
};

/** What a place in the wrong container, or outside the walls, costs: more than any drawing. */
const NEVER = 1e4;
/** What a place on another node costs. */
const ON = 1e7;
/** The least room between two containers, or a container and a node outside it. */
const APART = 24;
/** The most places priced with their links, of those cheapest without. */
const TRIED = 150;
/**
 * How many of the nodes nearest to it a node's links are sketched among. Pricing one
 * place looks at every link against every node, so this bounds the time in a big drawing.
 */
const AROUND = 40;
/** The work for all the new nodes together, as links × nodes for each place priced. */
const LOOKS = 120000;
/** The least places priced for each. */
const LEAST = 8;
/** The lines each way that places are looked for on, nearest first. */
const LINES = 48;
/** What a loose node pays to stand among the links. */
const AMONG = 20;
/** How far a dropped node goes to a line. */
const REACH = 14;
/** What a dropped node pays for each axis on which it is in line with nothing. */
const ALONE = 2;
/** What a dropped node pays for each px it is moved. */
const MOVED = 0.1;

const NO_PAD: Pad = { left: 0, right: 0, top: 0, bottom: 0 };

const rectAt = (b: Box, p: Point, room = 0): Rect => ({ x0: p.x - b.hw - room, y0: p.y - b.hh - room, x1: p.x + b.hw + room, y1: p.y + b.hh + room });
const rectOf = (b: Box): Rect => rectAt(b, { x: b.cx, y: b.cy });
/** Whether two rectangles overlap; edges that only touch do not. */
const meet = (a: Rect, b: Rect) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.y0 < b.y1 - 0.01 && b.y0 < a.y1 - 0.01;
const grow = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by });
const round = (rects: Rect[], pad: Pad = NO_PAD): Rect => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const r of rects) { x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
    return { x0: x0 - pad.left, y0: y0 - pad.top, x1: x1 + pad.right, y1: y1 + pad.bottom };
};

/** A drawing in the frame that runs right. */
type Scene = {
    boxes: Box[],
    /** which boxes have a place */
    placed: boolean[],
    graph: Graph,
    frames: Frame[],
    rule: SideRule,
    taste: Taste,
    gap: number,
    rankGap: number,
    pad: Pad,
    within: Rect | null,
    /** the work each node gets, of `LOOKS` */
    looks: number,
};

function sceneOf(boxes: Box[], edges: [number, number][], options: FitOptions): Scene {
    const { rule, taste = TASTES.flow, direction = 'right', gap = 40, rankGap = 56, labels = null, holds = [], pad = NO_PAD, within = null } = options;
    const turn = turnOf(direction);
    const turned = (r: Rect) => rectOf(turn.box({ cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, hw: (r.x1 - r.x0) / 2, hh: (r.y1 - r.y0) / 2 }));
    const padded = turned({ x0: -pad.left, y0: -pad.top, x1: pad.right, y1: pad.bottom });
    const frames = framesOf(boxes.length, holds);
    return {
        boxes: boxes.map(turn.box),
        placed: boxes.map(() => true),
        graph: graphOf(boxes.length, edges, labels && labels.map((l) => l && turn.label(l)), frames),
        frames,
        rule: turnRule(rule, direction),
        taste, gap, rankGap,
        pad: { left: -padded.x0, top: -padded.y0, right: padded.x1, bottom: padded.y1 },
        within: within && turned(within),
        looks: LOOKS,
    };
}

/** What it costs to stand one node somewhere, all else where it is. */
function pricing(scene: Scene, self: number) {
    const { boxes, placed, graph, frames, rule, taste, pad, within } = scene;
    const others = boxes.map((_, i) => i).filter((i) => i !== self && placed[i]);
    const fixed = new Map(others.map((i) => [i, rectOf(boxes[i])]));
    const drawn = round([...fixed.values()]);

    const own = graph.links.map((_, k) => k).filter((k) => {
        const [s, t] = graph.links[k];
        return (s === self && fixed.has(t)) || (t === self && fixed.has(s));
    });
    const joined = own.map((k) => {
        const out = graph.links[k][0] === self;
        return { out, to: graph.links[k][out ? 1 : 0], closes: graph.closes[k], label: graph.labels[k] };
    });
    // The containers that do not hold it stand still; the others grow to take it in.
    const mine = frames.map((_, f) => f).filter((f) => frames[f].in.includes(self));
    /** The nodes in its innermost container: what it stands by when it has no links. */
    const beside = mine.length ? frames[mine[mine.length - 1]].in.filter((i) => fixed.has(i)) : [];
    /** The middle of what it belongs with: places are looked for from there. */
    const heart = { x: 0, y: 0 };
    const near = joined.length ? joined.map((j) => j.to) : beside.length ? beside : others;
    for (const i of near) { heart.x += boxes[i].cx / near.length; heart.y += boxes[i].cy / near.length; }

    // The drawing round it: the nearest nodes, then this one, and the links between them.
    const away = (i: number) => (joined.some((j) => j.to === i) ? -1 : Math.abs(boxes[i].cx - heart.x) + Math.abs(boxes[i].cy - heart.y));
    const around = others.length <= AROUND ? others : others.map((i) => ({ i, d: away(i) })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, AROUND).map((o) => o.i);
    const me = around.length;
    const at = new Map([...around, self].map((i, k) => [i, k]));
    const kept = graph.links.map((_, k) => k).filter((k) => at.has(graph.links[k][0]) && at.has(graph.links[k][1]));
    const part = (ks: number[]): Graph => ({
        ...graph,
        links: ks.map((k): [number, number] => [at.get(graph.links[k][0]) as number, at.get(graph.links[k][1]) as number]),
        labels: ks.map((k) => graph.labels[k]),
        closes: ks.map((k) => graph.closes[k]),
        strange: ks.map((k) => graph.strange[k]),
    });
    const whole = part(kept);
    const blocks: Rect[] = [];
    const block = (f: number, extra: Rect[]) => {
        const rects = [...extra, ...frames[f].in.flatMap((i) => fixed.get(i) || []), ...frames[f].inner.flatMap((g) => blocks[frames.indexOf(g)] || [])];
        if (rects.length) blocks[f] = round(rects, pad); else delete blocks[f];
    };
    for (let f = frames.length - 1; f >= 0; f--) if (!mine.includes(f)) block(f, []);
    const theirs = frames.map((_, f) => f).filter((f) => blocks[f] && !mine.includes(f));

    /** What the links that stay cost. They hardly get cheaper for one node more, so no place costs less than this. */
    const before = priceLinks(around.map((i) => boxes[i]), part(kept.filter((k) => !own.includes(k))), taste, rule, { blocks }).cost;

    /** Whether it can stand there at all, 0 when it can. @param room how clear of the others it has to be */
    const blocked = (p: Point, room: number) => {
        const r = rectAt(boxes[self], p), wide = rectAt(boxes[self], p, room);
        let cost = 0;
        for (const f of fixed.values()) if (meet(wide, f)) cost += ON;
        for (const f of theirs) if (meet(grow(r, APART / 2), blocks[f])) cost += NEVER;
        for (let m = mine.length - 1; m >= 0; m--) {
            const f = mine[m];
            block(f, [r]);
            const wall = grow(blocks[f], APART / 2);
            for (const i of frames[f].out) { const o = fixed.get(i); if (o && meet(wall, o)) cost += NEVER; }
            for (const g of theirs) if (!frames[f].in.includes(frames[g].in[0]) && !frames[g].in.includes(frames[f].in[0]) && meet(wall, blocks[g])) cost += NEVER;
        }
        const all = mine.length ? blocks[mine[0]] : r;
        if (within && (all.x0 < within.x0 - 0.01 || all.y0 < within.y0 - 0.01 || all.x1 > within.x1 + 0.01 || all.y1 > within.y1 + 0.01)) cost += NEVER;
        return cost;
    };

    /** The least a place costs, before its links are sketched. */
    const plain = (p: Point) => {
        const r = rectAt(boxes[self], p);
        let cost = 0;
        for (const { out, to, closes } of joined) {
            const o = fixed.get(to) as Rect, [from, into] = out ? [r, o] : [o, r];
            const way = into.x0 >= from.x1 ? 1 : into.x1 <= from.x0 ? -1 : 0;
            // It stands after what leads to it where there is a choice: a reader looks for it there.
            cost += wayPrice(way === 0 && !out ? -1 : way, closes, taste);
            // Side by side and a little out of line, the link may still run straight, but the two look out of line.
            const off = way ? (r.y0 < o.y1 && o.y0 < r.y1 ? Math.abs(p.y - boxes[to].cy) : 0) : Math.min(Math.abs(p.x - boxes[to].cx), Math.abs(r.x0 - o.x0));
            if (off > 1) cost += taste.turn / 2;
        }
        const now = round([r, drawn, ...mine.map((f) => blocks[f])]);
        cost += pagePrice(now.x1 - now.x0, now.y1 - now.y0, taste);
        if (!joined.length) {
            // Linked to nothing, it stands by what shares its container; in none, beside the drawing and not among its links.
            const by = beside.length ? beside.map((i) => ({ x: boxes[i].cx, y: boxes[i].cy })) : [{ x: drawn.x0, y: drawn.y1 }];
            cost += (Math.min(...by.map((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y))) / 100) * (taste.far + 1);
            if (!beside.length && whole.links.length && r.y0 < drawn.y1) cost += AMONG;
        }
        return cost;
    };
    /** The least its own links add: the gap each has to cross, and a turn where the two boxes are apart both ways. */
    const reach = (p: Point) => {
        const r = rectAt(boxes[self], p);
        let cost = 0;
        for (const { to } of joined) {
            const o = fixed.get(to) as Rect;
            const dx = Math.max(0, o.x0 - r.x1, r.x0 - o.x1), dy = Math.max(0, o.y0 - r.y1, r.y0 - o.y1);
            cost += ((dx + dy) / 100) * taste.far + (dx && dy ? taste.turn : 0);
        }
        return cost;
    };
    /** With all the links: it may push one of the others round. */
    const wired = (p: Point, cost: number, most: number) => {
        for (let m = mine.length - 1; m >= 0; m--) block(mine[m], [rectAt(boxes[self], p)]);
        const stand = around.map((i) => boxes[i]);
        stand[me] = { ...boxes[self], cx: p.x, cy: p.y };
        return priceLinks(stand, whole, taste, rule, { cost, most, blocks }).cost;
    };

    const tries = Math.max(LEAST, Math.min(TRIED, Math.floor(scene.looks / ((me + 1) * (whole.links.length + 1)))));
    /**
     * The cheapest of some places. `clear` is false where it stands on a node, over a
     * container's wall or outside the walls.
     * @param extra what a place costs on top
     */
    const best = (places: Point[], room: number, extra: (p: Point) => number = () => 0) => {
        let found = { p: places[0], cost: Infinity, clear: false };
        const all = places.map((p) => {
            const stop = blocked(p, room), cost = stop + plain(p) + extra(p);
            return { p, cost, least: cost + before + reach(p), clear: !stop };
        }).sort((a, b) => a.least - b.least).slice(0, tries);
        for (const { p, cost, least, clear } of all) {
            if (least >= found.cost) break;
            const price = wired(p, cost, found.cost);
            if (price < found.cost - 1e-6) found = { p, cost: price, clear };
        }
        return found;
    };
    return { others, fixed, joined, heart, theirs: theirs.map((f) => blocks[f]), depth: mine.length, drawn, best };
}

/** The best place for one node. */
function placeOf(scene: Scene, self: number): { p: Point, clear: boolean } {
    const { boxes, gap, rankGap, pad, within } = scene;
    const { hw, hh } = boxes[self];
    const how = pricing(scene, self);
    if (!how.others.length) return { p: within ? { x: (within.x0 + within.x1) / 2, y: (within.y0 + within.y1) / 2 } : { x: hw, y: hh }, clear: true };
    const { heart } = how;
    // Lines, not a raster, so whatever it takes is in line with something.
    const xs = [heart.x], ys = [heart.y];
    const deep = { left: how.depth * pad.left, right: how.depth * pad.right, top: how.depth * pad.top, bottom: how.depth * pad.bottom };
    /** Past a wall, with room for the walls it brings along. */
    const past = (r: Rect) => {
        xs.push(r.x1 + APART + deep.left + hw, r.x0 - APART - deep.right - hw);
        ys.push(r.y1 + APART + deep.top + hh, r.y0 - APART - deep.bottom - hh);
    };
    for (const [i, r] of how.fixed) {
        const label = how.joined.find((j) => j.to === i)?.label;
        const gx = Math.max(rankGap, label ? label.along + 2 * LABEL_ARM : 0), gy = Math.max(gap, label ? label.across + 2 * LABEL_ARM : 0);
        xs.push(boxes[i].cx, r.x0 + hw, r.x1 + gx + hw, r.x0 - gx - hw);
        ys.push(boxes[i].cy, r.y1 + gy + hh, r.y0 - gy - hh);
        if (how.depth) past(r);
    }
    for (const r of how.theirs) past(r);
    if (within) {
        xs.push(within.x0 + deep.left + hw, within.x1 - deep.right - hw);
        ys.push(within.y0 + deep.top + hh, within.y1 - deep.bottom - hh);
    }
    const nearest = (v: number[], to: number, lo: number, hi: number) => {
        const sorted = v.filter((n) => n >= lo - 0.01 && n <= hi + 0.01).sort((a, b) => Math.abs(a - to) - Math.abs(b - to) || a - b);
        // The same line twice, or as good as.
        const seen: Set<number> = new Set();
        return sorted.filter((n) => { const key = Math.round(n * 10); return !seen.has(key) && seen.add(key); }).slice(0, LINES);
    };
    const rows = nearest(ys, heart.y, within ? within.y0 + hh : -Infinity, within ? within.y1 - hh : Infinity);
    const places = nearest(xs, heart.x, within ? within.x0 + hw : -Infinity, within ? within.x1 - hw : Infinity).flatMap((x) => rows.map((y) => ({ x, y })));
    // Under everything is free, whatever the lines give.
    places.push({ x: how.drawn.x0 + deep.left + hw, y: how.drawn.y1 + pad.bottom + APART + deep.top + gap + hh });
    return how.best(places, gap);
}

/**
 * Give the new nodes a place and leave the others where they are. What leads to a node
 * is placed first; then, knowing where the rest went, each is looked at once more.
 * @param boxes every node's box; a new one's centre is not read
 * @param edges source → target, by node
 * @param fresh the new nodes
 * @returns each new node's centre; `clear` is false when one had to stand on a node, in
 *   the wrong container or outside `within`
 */
export function fitNodes(boxes: Box[], edges: [number, number][], fresh: Iterable<number>, options: FitOptions): { places: Map<number, Point>, clear: boolean } {
    const scene = sceneOf(boxes, edges, options);
    const { links } = scene.graph;
    const left = new Set(fresh);
    for (const i of left) scene.placed[i] = false;
    scene.looks = LOOKS / Math.max(1, left.size);
    const clear: Map<number, boolean> = new Map();
    const put = (i: number) => {
        const spot = placeOf(scene, i);
        scene.boxes[i] = { ...scene.boxes[i], cx: spot.p.x, cy: spot.p.y };
        scene.placed[i] = true;
        clear.set(i, spot.clear);
    };
    const ready = (i: number) => links.every(([s, t]) => t !== i || !left.has(s));
    const known = (i: number) => links.some(([s, t]) => (s === i && scene.placed[t]) || (t === i && scene.placed[s]));
    while (left.size) {
        const rest = [...left];
        const next = rest.find((i) => ready(i) && known(i)) ?? rest.find(known) ?? rest.find(ready) ?? rest[0];
        left.delete(next);
        put(next);
    }
    if (clear.size > 1) for (const i of [...clear.keys()]) put(i);
    const { back } = turnOf(options.direction ?? 'right');
    return {
        places: new Map([...clear.keys()].map((i) => [i, back({ x: scene.boxes[i].cx, y: scene.boxes[i].cy })])),
        clear: [...clear.values()].every(Boolean),
    };
}

/**
 * Where a node that was dropped comes to rest: where it is, or on a line of the others
 * within a few px, or beside a node it was dropped on.
 * @param boxes every node's box, the dropped one where it was let go
 * @returns its centre, or null when it is best left alone
 */
export function tidyDrop(boxes: Box[], edges: [number, number][], node: number, options: FitOptions): Point | null {
    const scene = sceneOf(boxes, edges, options);
    const how = pricing(scene, node);
    if (!how.others.length) return null;
    const { cx, cy, hw, hh } = scene.boxes[node];
    const here = rectOf(scene.boxes[node]);
    const xs = [cx], ys = [cy];
    /** The lines the others stand on: middles both ways, and the edge a column shares. */
    const lines = { x: how.others.flatMap((i) => [scene.boxes[i].cx, scene.boxes[i].cx - scene.boxes[i].hw + hw]), y: how.others.map((i) => scene.boxes[i].cy) };
    xs.push(...lines.x.filter((x) => Math.abs(x - cx) <= REACH));
    ys.push(...lines.y.filter((y) => Math.abs(y - cy) <= REACH));
    for (const r of how.fixed.values()) {
        if (!meet(here, r)) continue;
        xs.push(r.x0 - APART - hw, r.x1 + APART + hw);
        ys.push(r.y0 - APART - hh, r.y1 + APART + hh);
    }
    const once = (v: number[]) => v.filter((n, k) => v.findIndex((m) => Math.abs(m - n) < 0.01) === k);
    const rows = once(ys), places = once(xs).flatMap((x) => rows.map((y) => ({ x, y })));
    const alone = (v: number[], at: number) => (v.some((n) => Math.abs(n - at) < 1) ? 0 : ALONE);
    const { p } = how.best(places, 0, (q) => alone(lines.x, q.x) + alone(lines.y, q.y) + MOVED * (Math.abs(q.x - cx) + Math.abs(q.y - cy)));
    return p.x === cx && p.y === cy ? null : turnOf(options.direction ?? 'right').back(p);
}
