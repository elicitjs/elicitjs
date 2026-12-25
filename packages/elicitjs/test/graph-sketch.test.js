// What the searching layouts judge a drawing by (core/graph/): the grid it stands on,
// the links sketched as the router would run them, and the price. All pure. The sketch
// is held to the real router here, so the two cannot drift apart.
import { describe, it, expect } from 'vitest';
import { turnOf, framesOf, closeUp, sound, gridOf, setOut, boxesAt } from '../src/core/graph/grid.ts';
import { sketch, crossingsOf, turnRule } from '../src/core/graph/sketch.ts';
import { TASTES, PAGE, graphOf, pagePrice, wayPrice, placePrice, priceLinks } from '../src/core/graph/price.ts';
import { layered } from '../src/core/graph/layered.ts';
import { DIRECTIONS } from '../src/core/graph/shared.ts';
import { resolveLinkEnds, linkSides } from '../src/plot/linkEnds.ts';
import { routeLinks } from '../src/plot/linkRoutes.ts';

// ── helpers ──────────────────────────────────────────────────────────────────
const box = (cx, cy, hw = 60, hh = 25) => ({ cx, cy, hw, hh });
const cells = (...at) => ({ col: Int16Array.from(at, (c) => c[0]), row: Int16Array.from(at, (c) => c[1]) });
const lines = ({ col, row }) => [[...col], [...row]];
const SPACE = { gap: 40, rankGap: 56 };
/** An arrowhead's room at the target. */
const ARROW = 8;
const rule = (boxes, links) => linkSides(boxes, links, ARROW);
const wiresOf = (boxes, links, by = rule) => { const { draw } = sketch(boxes, links, by); return links.map((_, i) => draw(i)); };

/** Seeded numbers from 0 to 1. */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** A connected graph with about 1.35 links a node. */
function randomGraph(n, random) {
    const links = Array.from({ length: n - 1 }, (_, i) => [Math.floor(random() * (i + 1)), i + 1]);
    while (links.length < 1.35 * n) {
        const a = Math.floor(random() * n), b = Math.floor(random() * n);
        if (a !== b && !links.some(([s, t]) => s === a && t === b)) links.push([a, b]);
    }
    return links;
}

/** Cells drawn at random, no two alike. */
function randomCells(n, random) {
    const side = Math.ceil(Math.sqrt(n * 1.6)), taken = new Set();
    while (taken.size < n) taken.add(Math.floor(random() * side * side));
    return closeUp(cells(...[...taken].map((v) => [v % side, Math.floor(v / side)])));
}

/** Drawings of three kinds: ranks, a grid, and boxes of many sizes set down by hand. */
function drawings() {
    const random = dice(11), out = [];
    for (let k = 0; k < 30; k++) {
        const n = 6 + (k % 10) * 2, links = randomGraph(n, random);
        const same = Array.from({ length: n }, (_, i) => box(i, i));
        const ranks = layered(same, links, { direction: DIRECTIONS[k % 4], ...SPACE });
        out.push({ kind: 'ranks', links, boxes: ranks.map((p) => box(p.x, p.y)) });
        const sizes = same.map(() => box(0, 0, 30 + random() * 50, 15 + random() * 25));
        out.push({ kind: 'grid', links, boxes: boxesAt(setOut(randomCells(n, random), sizes, links, [], [], SPACE), sizes) });
        const hand = [];
        while (hand.length < n) {
            const b = box(random() * n * 90, random() * n * 50, 30 + random() * 50, 15 + random() * 25);
            if (hand.every((o) => Math.abs(o.cx - b.cx) > o.hw + b.hw + 20 || Math.abs(o.cy - b.cy) > o.hh + b.hh + 20)) hand.push(b);
        }
        out.push({ kind: 'hand', links, boxes: hand });
    }
    return out;
}

/** The links as `link` draws them with `curve: 'orthogonal'`: the ends pass, then the router. */
function routed(boxes, links) {
    const ends = resolveLinkEnds(links.map(([s, t]) => ({
        source: { box: boxes[s], node: s, dock: 'side' }, target: { box: boxes[t], node: t, dock: 'side' }, align: true, room: ARROW,
    })));
    const from = (e, gap) => ({ x: e.x + e.normal.x * gap, y: e.y + e.normal.y * gap, side: e.side, slack: e.slack });
    return routeLinks(links.map((l, i) => ({
        a: from(ends[i].a, 0), b: from(ends[i].b, ARROW), through: l, targetGap: ARROW, key: String(i),
    })), boxes.map((b, id) => ({ id, ...b })), { gap: 10, stub: 16 }).map((r) => r.points);
}

/** The sides a line leaves and arrives by, from its first and last legs. */
function sidesOf(points) {
    const way = ([x0, y0], [x1, y1]) => (Math.abs(x1 - x0) > Math.abs(y1 - y0) ? (x1 > x0 ? 'right' : 'left') : y1 > y0 ? 'bottom' : 'top');
    return [way(points[0], points[1]), way(points[points.length - 1], points[points.length - 2])];
}
const pointsOf = (wire) => Array.from({ length: wire.length / 2 }, (_, k) => [wire[2 * k], wire[2 * k + 1]]);

/** How often the routes cross, as drawn. */
function crossed(paths) {
    const legs = paths.flatMap((p, i) => p.slice(1).map((q, k) => ({ i, flat: Math.abs(q[1] - p[k][1]) < 0.01, x: [p[k][0], q[0]].sort((a, b) => a - b), y: [p[k][1], q[1]].sort((a, b) => a - b) })));
    let n = 0;
    for (const a of legs) for (const b of legs) {
        if (a.flat && !b.flat && a.i !== b.i && b.x[0] > a.x[0] + 0.01 && b.x[0] < a.x[1] - 0.01 && a.y[0] > b.y[0] + 0.01 && a.y[0] < b.y[1] - 0.01) n++;
    }
    return n;
}

describe('grid', () => {
    it('turns each direction into the frame that runs right, and back', () => {
        const ahead = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
        for (const direction of DIRECTIONS) {
            const { box: turn, back, label } = turnOf(direction);
            const [dx, dy] = ahead[direction];
            const a = turn(box(300, 200)), b = turn(box(300 + 100 * dx, 200 + 100 * dy));
            expect([b.cx - a.cx, b.cy - a.cy], direction).toEqual([100, 0]);
            expect(back({ x: a.cx, y: a.cy })).toEqual({ x: 300, y: 200 });
            const level = dy === 0;
            expect([a.hw, a.hh]).toEqual(level ? [60, 25] : [25, 60]);
            expect(label({ w: 50, h: 12 })).toEqual(level ? { along: 50, across: 12 } : { along: 12, across: 50 });
        }
    });

    it('closes up empty lines and starts at 0', () => {
        expect(lines(closeUp(cells([-1, 4], [3, 4], [3, 9])))).toEqual([[0, 1, 1], [0, 0, 1]]);
    });

    it('shares a start edge in a column and a middle in a row', () => {
        const sizes = [box(0, 0, 60, 25), box(0, 0, 30, 10), box(0, 0, 40, 40)];
        const d = setOut(cells([0, 0], [0, 1], [1, 0]), sizes, [], [], [], SPACE);
        expect(d.x[0] - 60).toBe(d.x[1] - 30);
        expect(d.y[0]).toBe(d.y[2]);
        expect([d.width, d.height]).toEqual([120 + 56 + 80, 80 + 40 + 20]);
    });

    it('widens a gap for a label between neighbours and for the links that turn there', () => {
        const three = [box(0, 0), box(0, 0), box(0, 0)];
        const gap = (links, labels, at) => { const d = setOut(at, three, links, labels, [], SPACE); return d.x[1] - d.x[0] - 120; };
        const row = cells([0, 0], [1, 0], [2, 0]);
        expect(gap([[0, 1]], [null], row)).toBe(56);
        expect(gap([[0, 1]], [{ along: 90, across: 14 }], row)).toBe(90 + 16);
        // Past a neighbour, the label has the whole way to sit on.
        expect(gap([[0, 2]], [{ along: 90, across: 14 }], row)).toBe(56);
        expect(gap([[0, 1], [2, 1]], [null, null], cells([0, 0], [1, 1], [0, 2]))).toBe(36 + 2 * 12);
        // A small gap the author asked for is kept where nothing turns.
        expect(setOut(row, three, [[0, 1]], [null], [], { gap: 8, rankGap: 10 }).x[1]).toBe(120 + 10 + 60);
    });

    it('pads containers, one inside the other', () => {
        const frames = framesOf(4, [[1, 2], [1, 2, 3], []]);
        expect(frames.map((f) => [f.in, f.out, f.inner.length])).toEqual([[[1, 2, 3], [0], 1], [[1, 2], [0, 3], 0]]);
        const sizes = [0, 1, 2, 3].map(() => box(0, 0));
        const pad = { left: 10, right: 12, top: 30, bottom: 14 };
        const at = cells([0, 0], [1, 0], [1, 1], [2, 1]);
        expect(sound(at, frames)).toBe(true);
        const d = setOut(at, sizes, [], [], frames, { ...SPACE, pad });
        const [outer, inner] = d.blocks;
        expect(inner.x0 - outer.x0).toBe(10);
        expect(inner.y0 - outer.y0).toBe(30);
        expect(outer.y1 - inner.y1).toBe(14);
        expect(outer.x0).toBe(120 + 56);
        expect(d.x[1] - 60 - inner.x0).toBe(10);
        expect(outer.x1).toBe(d.width);
        expect(outer.y1).toBe(d.height);
    });

    it('refuses two boxes in a cell, a stranger in a container and containers that overlap', () => {
        expect(sound(cells([0, 0], [0, 0]))).toBe(false);
        expect(sound(cells([0, 0], [1, 0]))).toBe(true);
        const pair = framesOf(3, [[0, 2]]);
        expect(sound(cells([0, 0], [1, 0], [2, 0]), pair)).toBe(false);
        expect(sound(cells([0, 0], [1, 1], [2, 0]), pair)).toBe(true);
        // Corner to corner: the two blocks meet where neither has a box.
        const two = framesOf(4, [[0, 1], [2, 3]]);
        expect(sound(cells([0, 1], [2, 1], [1, 0], [1, 2]), two)).toBe(false);
        expect(sound(cells([0, 0], [1, 1], [2, 0], [3, 1]), two)).toBe(true);
    });

    it('reads a drawing back into the cells it was set out from', () => {
        const random = dice(3);
        for (let k = 0; k < 20; k++) {
            const at = randomCells(12, random), links = randomGraph(12, random);
            // Boxes of one row share their middle whatever their size, so sizes may differ.
            const sizes = Array.from({ length: 12 }, () => box(0, 0, 30 + random() * 40, 15 + random() * 20));
            expect(lines(gridOf(boxesAt(setOut(at, sizes, links, [], [], SPACE), sizes)))).toEqual(lines(at));
        }
        // Nearly in line is in line.
        expect(lines(gridOf([box(100, 50), box(110, 150), box(300, 58)]))).toEqual([[0, 0, 1], [0, 1, 0]]);
    });
});

describe('sketch', () => {
    const all = drawings();

    it('leaves and arrives by the sides the router does', () => {
        let looked = 0;
        for (const { kind, boxes, links } of all) {
            const paths = routed(boxes, links), wires = wiresOf(boxes, links);
            wires.forEach((w, i) => { looked++; expect(sidesOf(pointsOf(w)), `${kind}: link ${links[i]}`).toEqual(sidesOf(paths[i])); });
        }
        expect(looked).toBeGreaterThan(1500);
    });

    it('agrees with the router in the turned frame of every direction', () => {
        for (const [k, { boxes, links }] of all.entries()) {
            const direction = DIRECTIONS[k % 4], { box: turn, back } = turnOf(direction);
            const wires = wiresOf(boxes.map(turn), links, turnRule(rule, direction));
            const want = linkSides(boxes, links, ARROW);
            wires.forEach((w, i) => {
                const onScreen = pointsOf(w).map(([x, y]) => { const p = back({ x, y }); return [p.x, p.y]; });
                expect(sidesOf(onScreen), direction).toEqual(want[i]);
            });
        }
    });

    it('counts about as many crossings as the router draws', () => {
        for (const kind of ['ranks', 'grid', 'hand']) {
            const of = all.filter((d) => d.kind === kind);
            const drawn = of.map((d) => crossed(routed(d.boxes, d.links)));
            const guess = of.map((d) => crossingsOf(wiresOf(d.boxes, d.links), d.links).crossings);
            const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
            const a = mean(drawn), b = mean(guess);
            const spread = (v, m) => Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
            const r = mean(drawn.map((x, i) => (x - a) * (guess[i] - b))) / (spread(drawn, a) * spread(guess, b));
            expect(r, `${kind}: correlation`).toBeGreaterThan(0.9);
            // It counts high on a random grid of mixed sizes (about 18%), where links in
            // neighbouring gaps are set apart by the router and not by the sketch.
            expect(Math.abs(b - a) / a, `${kind}: ${b} for ${a}`).toBeLessThan(0.2);
        }
    });

    it('draws level and upright legs, clear of the other boxes on a grid', () => {
        for (const { kind, boxes, links } of all) {
            const { draw, run } = sketch(boxes, links, rule);
            links.forEach((_, i) => {
                const w = draw(i);
                for (let k = 2; k < w.length; k += 2) expect(w[k] === w[k - 2] || w[k + 1] === w[k - 1]).toBe(true);
                if (kind === 'grid') expect(run(i, w).over).toBe(0);
            });
        }
    });

    it('takes the plainest shape the sides allow', () => {
        const turns = (a, b, sides, others = []) => { const { draw, run } = sketch([a, b, ...others], [[0, 1]], () => [sides]); return run(0, draw(0)).turns; };
        const a = box(0, 0);
        expect(turns(a, box(300, 0), ['right', 'left'])).toBe(0);
        expect(turns(a, box(300, 200), ['right', 'left'])).toBe(2);
        expect(turns(a, box(300, 200), ['right', 'top'])).toBe(1);
        expect(turns(a, box(300, 200), ['bottom', 'left'])).toBe(1);
        expect(turns(a, box(300, 0), ['bottom', 'bottom'])).toBe(2);
        expect(turns(a, box(600, 0), ['right', 'left'], [box(300, 0)])).toBe(4);
        expect(turns(a, box(0, 300), ['bottom', 'top'])).toBe(0);
        // Slightly out of line, two lone ends slide together.
        expect(turns(a, box(300, 14), ['right', 'left'])).toBe(0);
    });

    it('draws nothing for a link the rule gives no sides', () => {
        expect(linkSides([box(0, 0), box(0, 0)], [[0, 0], [0, 1]])).toEqual([null, null]);
        expect(wiresOf([box(0, 0), box(0, 0)], [[0, 0], [0, 1]])).toEqual([null, null]);
        expect(crossingsOf([null, null], [[0, 0], [0, 1]]).crossings).toBe(0);
    });

    it('counts crossings, names the links and stops when it has enough', () => {
        const flat = [0, 50, 200, 50], up = (x) => [x, 0, x, 100];
        const wires = [flat, up(40), up(80), up(120)], links = [[0, 1], [2, 3], [4, 5], [6, 7]];
        expect(crossingsOf(wires, links)).toEqual({ crossings: 3, shared: 0, knots: [0, 1, 0, 2, 0, 3] });
        const more = [...wires, [0, 60, 200, 60], [0, 70, 200, 70]], many = [...links, [8, 9], [10, 11]];
        expect(crossingsOf(more, many).crossings).toBe(9);
        const some = crossingsOf(more, many, 2).crossings;
        expect(some).toBeGreaterThan(2);
        expect(some).toBeLessThan(9);
        // Touching is not crossing.
        expect(crossingsOf([flat, [100, 50, 100, 100]], links).crossings).toBe(0);
    });

    it('sets two links on one line side by side before it counts', () => {
        // Both turn in one gap: apart in the same order they need not cross, changing places they must.
        const z = (from, to) => [0, from, 100, from, 100, to, 200, to];
        const links = [[0, 1], [2, 3]];
        expect(crossingsOf([z(0, 100), z(50, 150)], links)).toMatchObject({ crossings: 0, shared: 1 });
        expect(crossingsOf([z(0, 150), z(50, 100)], links).crossings).toBe(1);
        expect(crossingsOf([z(0, 100), z(50, 150)], [[0, 1], [0, 2]]).shared).toBe(0);
    });
});

describe('price', () => {
    it('finds the links that close a cycle depth first, in row order, and the starts', () => {
        const loop = graphOf(3, [[0, 1], [1, 2], [2, 0], [1, 1], [1, 7]]);
        expect(loop.links).toEqual([[0, 1], [1, 2], [2, 0]]);
        expect(loop.closes).toEqual([false, false, true]);
        expect(loop.starts).toEqual([0]);
        // x ⇄ y starts at x, the first row, whichever link comes first.
        expect(graphOf(2, [[1, 0], [0, 1]])).toMatchObject({ closes: [true, false], starts: [0] });
        // A node no link touches is no start.
        expect(graphOf(3, [[1, 2]]).starts).toEqual([1]);
        expect(graphOf(4, [[0, 2], [1, 2], [2, 3]]).hub).toBe(2);
        expect(graphOf(0, [])).toMatchObject({ links: [], starts: [], hub: -1 });
    });

    it('keeps each label with its link when a self-loop is left out', () => {
        const label = { along: 40, across: 12 };
        expect(graphOf(2, [[0, 0], [0, 1]], [null, label]).labels).toEqual([label]);
    });

    it('charges for a link back, less for one beside and a quarter for one that closes a cycle', () => {
        const { flow } = TASTES;
        expect([wayPrice(2, false, flow), wayPrice(0, false, flow), wayPrice(-1, false, flow), wayPrice(-1, true, flow)]).toEqual([0, 10, 40, 10]);
        expect(flow.back).toBeGreaterThan(flow.cross);
    });

    it('charges for room, and for running past a page', () => {
        const { flow } = TASTES;
        expect(pagePrice(PAGE.along, PAGE.across, flow)).toBe(4);
        expect(pagePrice(2 * PAGE.along, PAGE.across, flow)).toBe(15 + 8);
    });

    it('puts x before y in x ⇄ y', () => {
        const sizes = [box(0, 0), box(0, 0)], graph = graphOf(2, [[0, 1], [1, 0]]);
        const price = (at) => placePrice(at, setOut(at, sizes, graph.links, graph.labels, [], SPACE), graph, TASTES.flow);
        const before = price(cells([0, 0], [1, 0]));
        expect(before).toBeLessThan(price(cells([1, 0], [0, 0])));
        expect(before).toBeLessThan(price(cells([0, 0], [0, 1])));
    });

    /** A drawing's whole price. */
    const whole = (at, sizes, graph, taste, most, frames = []) => {
        const d = setOut(at, sizes, graph.links, graph.labels, frames, SPACE);
        return priceLinks(boxesAt(d, sizes), graph, taste, rule, { cost: placePrice(at, d, graph, taste), most, blocks: d.blocks });
    };

    it('prefers two sources on either side of their two targets, which no ranks can draw', () => {
        const links = [[0, 2], [0, 3], [1, 2], [1, 3]], sizes = links.map(() => box(0, 0)), graph = graphOf(4, links);
        const ranks = whole(cells([0, 0], [0, 1], [1, 0], [1, 1]), sizes, graph, TASTES.untangled);
        const apart = whole(cells([0, 0], [2, 0], [1, 0], [1, 1]), sizes, graph, TASTES.untangled);
        expect(ranks.knots.length).toBeGreaterThan(0);
        expect(apart.knots).toEqual([]);
        expect(apart.cost).toBeLessThan(ranks.cost);
    });

    it('gives up early only on drawings that do cost more', () => {
        const random = dice(23);
        for (let k = 0; k < 60; k++) {
            const n = 6 + (k % 12), links = randomGraph(n, random), at = randomCells(n, random);
            const sizes = links.slice(0, n).map(() => box(0, 0)), graph = graphOf(n, links, links.map(() => (random() < 0.3 ? { along: 60, across: 14 } : null)));
            for (const taste of Object.values(TASTES)) {
                const full = whole(at, sizes, graph, taste);
                for (const share of [0.1, 0.5, 0.9, 0.999, 1.001, 1.5]) {
                    const most = full.cost * share, found = whole(at, sizes, graph, taste, most);
                    if (share > 1) expect(found).toEqual(full);
                    else {
                        expect(found.cost).toBeGreaterThan(most);
                        // What it stopped at is no more than the whole price, so it can be remembered as a floor.
                        expect(found.cost).toBeLessThanOrEqual(full.cost + 1e-9);
                    }
                }
            }
        }
    });

    it('charges for a container a link passes through and has no end in', () => {
        const sizes = [box(0, 0), box(0, 0), box(0, 0)], links = [[0, 2]];
        const at = [box(0, 0), box(300, 200), box(600, 0)];
        const graph = graphOf(3, links, null, framesOf(3, [[1]]));
        expect(graph.strange).toEqual([[0]]);
        const price = (blocks) => priceLinks(at, graph, TASTES.flow, rule, { blocks }).cost;
        expect(price([{ x0: 200, y0: -40, x1: 400, y1: 240 }]) - price([{ x0: 200, y0: 160, x1: 400, y1: 240 }])).toBeCloseTo(5);
        expect(graphOf(sizes.length, links, null, framesOf(3, [[1, 2]])).strange).toEqual([[]]);
    });

    it('charges for a label with no straight run to sit on, and for a link over a node', () => {
        const near = [box(0, 0), box(170, 0)];
        const price = (label) => priceLinks(near, graphOf(2, [[0, 1]], [label]), TASTES.flow, rule).cost;
        expect(price({ along: 200, across: 90 }) - price(null)).toBeCloseTo(4);
        expect(price({ along: 30, across: 12 })).toBe(price(null));
        // A wall too long to go round: the link runs through it, and is named for it.
        const over = (wall) => priceLinks([box(0, 0), box(400, 0), wall], graphOf(3, [[0, 1]]), TASTES.flow, () => [['right', 'left']]);
        const clear = over(box(200, 900)), through = over(box(200, 0, 30, 60000));
        expect(clear.knots).toEqual([]);
        expect(through.knots).toEqual([0]);
        expect(through.cost - clear.cost).toBeCloseTo(60);
    });
});
