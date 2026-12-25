// @vitest-environment jsdom
// The layouts found by search, `flow`, `untangled`, `compact`, `hub` and `readable`: the
// search on its own (core/graph/readable.ts), what it does with the drawing on screen,
// and the layouts in a chart.
import { describe, it, expect } from 'vitest';
import { plot, edit, layout } from '../src/index.ts';
import { compile } from '../src/json/index.ts';
import { readable, searched, STYLES } from '../src/core/graph/readable.ts';
import { layered } from '../src/core/graph/layered.ts';
import { placeNetwork } from '../src/core/graph/index.ts';
import { sketch, crossingsOf } from '../src/core/graph/sketch.ts';
import { graphOf } from '../src/core/graph/price.ts';
import { DIRECTIONS } from '../src/core/graph/shared.ts';
import { linkSides } from '../src/plot/linkEnds.ts';
import { mount, tick, captureWarnings } from './helpers.js';

// ── helpers ──────────────────────────────────────────────────────────────────
const box = (hw = 60, hh = 25) => ({ cx: 0, cy: 0, hw, hh });
const same = (n) => Array.from({ length: n }, () => box());
const at = (boxes, points) => boxes.map((b, i) => ({ ...b, cx: points[i].x, cy: points[i].y }));
const crossings = (boxes, links) => {
    const { draw } = sketch(boxes, links, linkSides);
    return crossingsOf(links.map((_, i) => draw(i)), links).crossings;
};
const overlaps = (boxes, gap = 0) => boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => Math.abs(a.cx - b.cx) < a.hw + b.hw + gap - 0.01
    && Math.abs(a.cy - b.cy) < a.hh + b.hh + gap - 0.01)).length;
/** How far a link runs along a direction, from the end of its source to the start of its target. */
const ahead = (a, b, direction) => ({
    right: b.cx - b.hw - a.cx - a.hw, left: a.cx - a.hw - b.cx - b.hw,
    down: b.cy - b.hh - a.cy - a.hh, up: a.cy - a.hh - b.cy - b.hh,
})[direction];

/** Seeded numbers from 0 to 1. */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** A connected graph with about 1.35 links a node; `acyclic` runs every link to a later row. */
function randomGraph(n, random, acyclic = false) {
    const links = Array.from({ length: n - 1 }, (_, i) => [Math.floor(random() * (i + 1)), i + 1]);
    while (links.length < 1.35 * n) {
        let a = Math.floor(random() * n), b = Math.floor(random() * n);
        if (acyclic && a > b) [a, b] = [b, a];
        if (a !== b && !links.some(([s, t]) => s === a && t === b)) links.push([a, b]);
    }
    return links;
}
/** Two sources that share both their targets: no ranks draw it without a crossing. */
const SHARED = [[0, 2], [0, 3], [1, 2], [1, 3]];

describe('the search (pure)', () => {
    it('draws two sources of the same two targets with no crossing, which ranks cannot', () => {
        for (const direction of DIRECTIONS) {
            const ranks = at(same(4), layered(same(4), SHARED, { direction }));
            expect(crossings(ranks, SHARED), direction).toBeGreaterThan(0);
            for (const style of STYLES) {
                const found = at(same(4), searched(same(4), SHARED, style, { direction }, linkSides));
                expect(crossings(found, SHARED), `${direction} ${style}`).toBe(0);
            }
        }
    });

    it('crosses fewer links than ranks do, in every style', () => {
        const random = dice(41);
        const sum = Object.fromEntries(['ranks', ...STYLES].map((k) => [k, 0]));
        for (let k = 0; k < 2; k++) {
            const links = randomGraph(14, random);
            sum.ranks += crossings(at(same(14), layered(same(14), links, { direction: 'right', gap: 40, rankGap: 56 })), links);
            for (const style of STYLES) sum[style] += crossings(at(same(14), searched(same(14), links, style, { direction: 'right' }, linkSides)), links);
        }
        for (const style of STYLES) expect(sum[style], style).toBeLessThan(sum.ranks / 2);
    }, 20000);

    it('takes less room in compact than in the others, small networks included', () => {
        const random = dice(11), room = Object.fromEntries(STYLES.map((k) => [k, 0]));
        for (let k = 0; k < 6; k++) {
            const n = 6 + k, links = randomGraph(n, random);
            for (const style of STYLES) {
                const b = at(same(n), searched(same(n), links, style, { direction: 'right' }, linkSides));
                room[style] += (Math.max(...b.map((q) => q.cx)) - Math.min(...b.map((q) => q.cx)) + 120) * (Math.max(...b.map((q) => q.cy)) - Math.min(...b.map((q) => q.cy)) + 50);
            }
        }
        for (const style of ['flow', 'untangled', 'hub']) expect(room.compact, style).toBeLessThan(room[style] * 0.9);
    });

    it('gives the same drawing for the same input, wherever the nodes are now', () => {
        const links = randomGraph(12, dice(5)), scattered = same(12).map((b, i) => ({ ...b, cx: (i * 97) % 500, cy: (i * 53) % 400 }));
        // Another rule object clears what is remembered, so each of these is a new search.
        const run = (boxes) => searched(boxes, links, 'flow', { direction: 'right' }, (b, l) => linkSides(b, l));
        const first = run(same(12));
        expect(run(same(12))).toEqual(first);
        expect(run(scattered)).toEqual(first);
    });

    it('runs every link of an acyclic graph on in flow, in every direction', () => {
        const random = dice(9);
        for (let k = 0; k < 8; k++) {
            const n = 6 + k, direction = DIRECTIONS[k % 4], links = randomGraph(n, random, true);
            const sizes = same(n).map(() => box(20 + random() * 60, 10 + random() * 40));
            const found = at(sizes, searched(sizes, links, 'flow', { direction }, linkSides));
            for (const [s, t] of links) expect(ahead(found[s], found[t], direction), `${direction}: ${s} to ${t}`).toBeGreaterThan(50);
        }
    });

    it('sends back only the link that closes a cycle', () => {
        for (const links of [[[0, 1], [1, 0]], [[1, 0], [0, 1]]]) {
            const [x, y] = at(same(2), searched(same(2), links, 'flow', { direction: 'right' }, linkSides));
            expect(ahead(x, y, 'right')).toBeGreaterThan(0);
        }
        const links = randomGraph(14, dice(77)), { closes } = graphOf(14, links);
        expect(closes.filter(Boolean).length).toBeGreaterThan(0);
        const found = at(same(14), searched(same(14), links, 'flow', { direction: 'right' }, linkSides));
        links.forEach(([s, t], k) => { if (!closes[k]) expect(ahead(found[s], found[t], 'right')).toBeGreaterThan(0); });
    });

    it('keeps every two nodes the gap apart, big ones and small, over 50 random graphs', () => {
        const random = dice(13);
        for (let k = 0; k < 50; k++) {
            const n = 4 + (k % 5), links = randomGraph(n, random);
            // One in five is as big as a container with a few nodes in it.
            const sizes = same(n).map(() => (random() < 0.2 ? box(150, 110) : box(15 + random() * 60, 10 + random() * 30)));
            const found = at(sizes, searched(sizes, links, STYLES[(k >> 2) % 4], { direction: DIRECTIONS[k % 4], gap: 30, rankGap: 40 }, linkSides));
            expect(overlaps(found, 30), `graph ${k}`).toBe(0);
        }
    }, 20000);

    it('leaves room for a label between two neighbours', () => {
        const label = { w: 150, h: 20 };
        const [a, b] = at(same(2), searched(same(2), [[0, 1]], 'flow', { direction: 'right', labels: [label] }, linkSides));
        expect(ahead(a, b, 'right')).toBeGreaterThanOrEqual(150);
        const [c, d] = at(same(2), searched(same(2), [[0, 1]], 'flow', { direction: 'down', labels: [{ w: 20, h: 90 }] }, linkSides));
        expect(ahead(c, d, 'down')).toBeGreaterThanOrEqual(90);
    });

    it('takes no nodes, one node, and nodes with no links but their own', () => {
        expect(searched([], [], 'flow', {}, linkSides)).toEqual([]);
        expect(searched(same(1), [[0, 0]], 'flow', {}, linkSides)).toHaveLength(1);
        expect(overlaps(at(same(5), searched(same(5), [[2, 2]], 'flow', {}, linkSides)))).toBe(0);
    });

    it('ends in time on 160 nodes', () => {
        const links = randomGraph(160, dice(7)), from = performance.now();
        const found = at(same(160), searched(same(160), links, 'flow', { direction: 'right' }, linkSides));
        // It takes about a second. Without a budget it is most of a minute.
        expect(performance.now() - from).toBeLessThan(8000);
        expect(overlaps(found)).toBe(0);
    }, 20000);
});

/** Run the layout as the engine does: which nodes it moves, and where to. */
const place = (boxes, edges, { style = 'flow', ...options } = {}, input = {}) => placeNetwork(
    { type: `network.${style}`, algorithm: style, options: { direction: 'right', gap: 40, rankGap: 56, place: 'all', ...options } },
    { boxes, edges, unplaced: new Set(), locked: new Set(), held: new Set(), width: 1600, height: 900, sides: linkSides, ...input },
);
const moveBy = (boxes, out) => boxes.map((b, i) => (out.has(i) ? { ...b, cx: out.get(i).x, cy: out.get(i).y } : b));

describe('the search and the drawing on screen (pure)', () => {
    const drawings = Array.from({ length: 10 }, (_, k) => {
        const n = 5 + (k % 8), links = randomGraph(n, dice(100 + k));
        const options = { direction: DIRECTIONS[k % 4], style: [...STYLES, 'readable'][k % 5] };
        const sizes = same(n).map((b, i) => box(30 + ((i * 7.3) % 40), 12 + ((i * 3.1) % 20)));
        return { n, links, options, drawn: moveBy(sizes, place(sizes, links, options, { unplaced: new Set(sizes.map((_, i) => i)) })) };
    });

    it('moves nothing in its own output, moved whole or saved with two decimals', () => {
        for (const { links, options, drawn } of drawings) {
            const said = `${options.direction} ${options.style}`;
            expect(place(drawn, links, options).size, said).toBe(0);
            const saved = drawn.map((b) => ({ ...b, cx: +(b.cx / 7.3 + 11).toFixed(2) * 7.3, cy: +(b.cy / 3.1).toFixed(2) * 3.1 }));
            expect(place(saved, links, options).size, `${said}, saved`).toBe(0);
        }
    });

    it('settles in one go wherever a node is dropped', () => {
        const random = dice(3);
        let kept = 0, moved = 0;
        for (const { n, links, options, drawn } of drawings) for (let k = 0; k < 12; k++) {
            const i = Math.floor(random() * n);
            const dropped = drawn.map((b, j) => (j === i ? { ...b, cx: b.cx + (random() - 0.5) * 300, cy: b.cy + (random() - 0.5) * 200 } : b));
            const out = place(dropped, links, options, { held: new Set([i]) });
            if (out.size) moved++; else kept++;
            expect(place(moveBy(dropped, out), links, options).size, `${options.direction} ${options.style}`).toBe(0);
        }
        // Some drops do no harm and stand, and some are laid out again.
        expect(kept).toBeGreaterThan(10);
        expect(moved).toBeGreaterThan(10);
    });

    it('leaves a node where it is dropped when it does no harm, and holds it there when the rest moves', () => {
        // a → b → c in a row.
        const sizes = same(3), links = [[0, 1], [1, 2]];
        const row = moveBy(sizes, place(sizes, links, {}, { unplaced: new Set([0, 1, 2]) }));
        const drop = (i, dx, dy) => row.map((b, j) => (j === i ? { ...b, cx: b.cx + dx, cy: b.cy + dy } : b));
        expect(place(drop(2, 30, 60), links, {}, { held: new Set([2]) }).size).toBe(0);
        // c dropped before a: the link b → c would run back, so a and b go before it again.
        const back = drop(2, -500, 0), out = moveBy(back, place(back, links, {}, { held: new Set([2]) }));
        expect(out[2].cx).toBeCloseTo(back[2].cx, 6);
        expect(ahead(out[1], out[2], 'right')).toBeCloseTo(56, 6);
        // Dropped so near the edge that the others would leave the plot, it gives way as far as it must.
        const edge = drop(2, -row[2].cx + 60, 0), kept = moveBy(edge, place(edge, links, {}, { held: new Set([2]) }));
        expect(kept[0].cx - kept[0].hw).toBeCloseTo(0, 6);
    });

    it('lays a changed network out again only when the drawing is clearly worse for it', () => {
        const sizes = same(4), chain = [[0, 1], [1, 2], [2, 3]];
        const row = moveBy(sizes, place(sizes, chain, {}, { unplaced: new Set([0, 1, 2, 3]) }));
        // A link along the row does no harm; one that runs back in flow does.
        expect(place(row, [...chain, [0, 2]]).size).toBe(0);
        expect(place(row, [[1, 0], [1, 2], [2, 3]]).size).toBeGreaterThan(0);
        // A node that grew over its neighbour makes room and keeps its place in the order.
        const grown = row.map((b, i) => (i === 1 ? { ...b, hw: 140 } : b));
        const out = moveBy(grown, place(grown, chain, {}, { held: new Set([1]) }));
        expect(out[1].cx).toBeCloseTo(row[1].cx, 6);
        for (const [s, t] of chain) expect(ahead(out[s], out[t], 'right')).toBeGreaterThanOrEqual(55.9);
    });

    it('never moves a locked node, and settles in one go round it', () => {
        const { links, options, drawn } = drawings[3], locked = new Set([0, 4]);
        const apart = drawn.map((b, i) => (i === 4 ? { ...b, cx: b.cx + 260, cy: b.cy + 190 } : b));
        const out = place(apart, links, options, { locked });
        expect(out.size).toBeGreaterThan(0);
        expect([...locked].some((i) => out.has(i))).toBe(false);
        const again = moveBy(apart, out), twice = moveBy(again, place(again, links, options, { locked }));
        again.forEach((b, i) => { expect(twice[i].cx).toBeCloseTo(b.cx, 6); expect(twice[i].cy).toBeCloseTo(b.cy, 6); });
    });
});

// ── in a chart ───────────────────────────────────────────────────────────────
const schema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            label: { type: 'categorical', open: true },
            tone: { type: 'categorical', domain: ['calm', 'loud'] },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 50] },
        },
        links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' }, label: { type: 'categorical', open: true } } },
    },
};
const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const wired = [['a', 'c'], ['a', 'd'], ['b', 'c'], ['b', 'd'], ['c', 'e'], ['d', 'e'], ['e', 'f'], ['b', 'g'], ['g', 'f']].map(([source, target]) => ({ source, target }));
const chartSpec = (nodes, links = wired, options = {}, extra = {}) => ({
    width: 1100, height: 700, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false, motion: false,
    schema, data: { nodes, links },
    marks: [plot.link({ id: 'links', curve: 'orthogonal', arrow: true }), plot.rect({
        id: 'nodes', width: 90, height: 36,
        channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { field: 'tone' } },
        edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })],
    })],
    layout: [layout.network.flow({ direction: 'right', place: 'all', ...options })],
    ...extra,
});
const fresh = () => ids.map((id) => ({ id, label: id, tone: 'calm', x: null, y: null }));
const spots = (el) => el.getData().nodes.map(({ x, y }) => [x, y]);
const centre = (el, index) => el.scene({ mark: 'nodes', index }).find((v) => v.box).center;

describe('a layout found by search in a chart', () => {
    it('moves nothing when the data is saved and loaded, or when a label or a colour changes', async () => {
        for (const direction of DIRECTIONS) {
            const el = mount(chartSpec(fresh(), wired, { direction }));
            await tick();
            const before = spots(el);
            expect(before.flat().every(Number.isFinite)).toBe(true);
            const saved = JSON.parse(JSON.stringify(el.getData()));
            expect(mount(chartSpec(saved.nodes, saved.links, { direction })).getData().nodes, direction).toEqual(saved.nodes);
            el.setData({ ...saved, nodes: saved.nodes.map((d) => (d.id === 'c' ? { ...d, label: 'renamed', tone: 'loud' } : d)) });
            await tick();
            expect(el.getData().nodes[2]).toMatchObject({ label: 'renamed', tone: 'loud' });
            expect(spots(el), direction).toEqual(before);
        }
    });

    it('waits for the release, and one undo takes back the drop and what it moved', async () => {
        const el = mount(chartSpec(fresh()));
        await tick();
        const before = spots(el), node = el.scene({ mark: 'nodes', index: 5 }).find((v) => v.box), from = node.center;
        el.emit({ type: 'dragstart', node, ...from });
        for (let k = 1; k <= 4; k++) el.emit({ type: 'drag', node, x: from.x - k * 180, y: from.y });
        // f is before all it follows now, which flow does not allow. Until the release nothing else moves.
        expect(spots(el).filter((_, i) => i !== 5)).toEqual(before.filter((_, i) => i !== 5));
        for (const i of [0, 1, 2, 3, 4, 6]) expect(centre(el, i).x, ids[i]).toBeCloseTo((before[i][0] / 100) * 1080, 3);
        el.emit({ type: 'dragend', node, x: from.x - 720, y: from.y });
        await tick();
        for (const { source, target } of wired) expect(centre(el, ids.indexOf(target)).x, `${source} to ${target}`).toBeGreaterThan(centre(el, ids.indexOf(source)).x + 90);
        const settled = spots(el);
        expect(mount(chartSpec(JSON.parse(JSON.stringify(el.getData().nodes)))).getData().nodes.map(({ x, y }) => [x, y])).toEqual(settled);
        el.undo();
        expect(spots(el)).toEqual(before);
    });

    it('never moves a locked row, and places only rows with no position by default', () => {
        const nodes = fresh().map((d, i) => (i === 0 ? { ...d, x: 80, y: 40 } : d));
        const locked = mount(chartSpec(nodes, wired, {}, { lock: (d, i, table) => table === 'nodes' && d.id === 'a' }));
        expect(locked.getData().nodes[0]).toEqual(nodes[0]);
        const placed = mount(chartSpec(nodes, wired, { place: 'new' })).getData().nodes;
        expect(placed[0]).toEqual(nodes[0]);
        expect(placed.every((d) => Number.isFinite(d.x) && Number.isFinite(d.y))).toBe(true);
    });

    it('leaves room for the labels a link mark draws', async () => {
        const pair = fresh().slice(0, 2), link = [{ source: 'a', target: 'b', label: 'a rather long linking phrase' }];
        const run = async (channels) => {
            const spec = chartSpec(pair, link);
            spec.marks[0] = plot.link({ id: 'links', curve: 'orthogonal', channels });
            const el = mount(spec);
            await tick();
            return centre(el, 1).x - centre(el, 0).x - 90;
        };
        expect(await run({})).toBeCloseTo(56, 3);
        expect(await run({ text: { field: 'label' } })).toBeGreaterThan(130);
    });

    it('places whole containers, and none holds a node that is not in it', () => {
        const fields = { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' }, w: { type: 'quantitative' }, h: { type: 'quantitative' } };
        const random = dice(21);
        for (let k = 0; k < 6; k++) {
            // Two containers of three, and five nodes beside them. The links run between any two.
            const names = ['P', 'Q', ...Array.from({ length: 11 }, (_, i) => `n${i}`)];
            const parentOf = (id) => ({ n0: 'P', n1: 'P', n2: 'P', n3: 'Q', n4: 'Q', n5: 'Q' })[id];
            const nodes = names.map((id, i) => ({ id, x: 100 + (i * 131) % 700, y: 80 + (i * 77) % 400, w: i < 2 ? 200 : 60, h: i < 2 ? 160 : 30 }));
            const links = randomGraph(11, random).map(([s, t]) => ({ source: `n${s}`, target: `n${t}` }));
            const el = mount({
                width: 1400, height: 900, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
                schema: { structure: 'network', tables: { nodes: fields, nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } }, links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } } } },
                data: { nodes, links, nesting: names.filter(parentOf).map((child) => ({ child, parent: parentOf(child) })) },
                marks: [plot.link({ table: 'links' }), plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } } })],
                layout: [layout.hierarchy.contain({ padding: 10, fit: true }), layout.dodge({ in: 'containers' }), layout.network.flow({ table: 'links', direction: 'right', place: 'all' })],
            });
            const rows = el.getData().nodes.map((d) => ({ id: d.id, cx: d.x, cy: d.y, hw: d.w / 2, hh: d.h / 2 }));
            for (const c of rows.slice(0, 2)) for (const d of rows) {
                if (d === c || parentOf(d.id) === c.id) continue;
                expect(overlaps([c, d]), `${d.id} in ${c.id}`).toBe(0);
            }
        }
    });

    it('compiles from JSON, with the same options for each but `hub`, which has no direction', () => {
        for (const style of ['readable', 'flow', 'untangled', 'compact']) {
            const spec = compile({ layout: [{ type: `network.${style}`, direction: 'right', place: 'all' }] });
            expect(spec.layout).toEqual([layout.network[style]({ direction: 'right', place: 'all' })]);
            expect(layout.network[style]()).toMatchObject({ type: `network.${style}`, algorithm: style, options: { direction: 'down', gap: 40, rankGap: 56, place: 'new' } });
        }
        expect(compile({ layout: [{ type: 'network.hub', gap: 30 }] }).layout).toEqual([layout.network.hub({ gap: 30 })]);
        const lines = captureWarnings(() => { layout.network.hub({ direction: 'right' }); });
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('direction');
    });

    it('hub draws from a chart with the busiest node in the middle', async () => {
        const nodes = fresh(), links = ids.slice(1).map((id, i) => (i % 2 ? { source: 'a', target: id } : { source: id, target: 'a' }));
        const el = mount({ ...chartSpec(nodes, links), layout: [layout.network.hub()] });
        await tick();
        const at = ids.map((_, i) => centre(el, i)), xs = at.map((p) => p.x), ys = at.map((p) => p.y);
        // The boxes are 90 by 36, so this is within one box of the middle.
        expect(Math.abs(at[0].x - (Math.min(...xs) + Math.max(...xs)) / 2)).toBeLessThan(90);
        expect(Math.abs(at[0].y - (Math.min(...ys) + Math.max(...ys)) / 2)).toBeLessThan(60);
    });
});

describe('readable tries them all (pure)', () => {
    const options = { direction: 'right', gap: 40, rankGap: 56 };
    const drawnBy = (n, links, extra = {}) => {
        const got = readable(same(n), links, { ...options, ...extra }, linkSides);
        return STYLES.filter((style) => JSON.stringify(searched(same(n), links, style, options, linkSides)) === JSON.stringify(got));
    };

    it('returns the drawing one of them makes', () => {
        for (let k = 0; k < 5; k++) expect(drawnBy(6 + k, randomGraph(6 + k, dice(30 + k))).length, `graph ${k}`).toBeGreaterThan(0);
    });

    it('keeps to the direction when the links have one and it costs no crossing', () => {
        const chain = [[0, 1], [1, 2], [2, 3]];
        expect(drawnBy(4, chain)).toContain('flow');
        const found = at(same(4), readable(same(4), chain, options, linkSides));
        for (const [s, t] of chain) expect(ahead(found[s], found[t], 'right')).toBeGreaterThan(0);
    });

    it('takes a drawing that fits the plot over one that does not', () => {
        // Six in a row take 1000 px. The plot has 700.
        const chain = Array.from({ length: 5 }, (_, i) => [i, i + 1]), plot = { width: 700, height: 500 };
        const size = (boxes, lo, hi) => Math.max(...boxes.map(hi)) - Math.min(...boxes.map(lo));
        const wide = (boxes) => size(boxes, (b) => b.cx - b.hw, (b) => b.cx + b.hw);
        expect(wide(at(same(6), searched(same(6), chain, 'flow', options, linkSides)))).toBeGreaterThan(700);
        const found = at(same(6), readable(same(6), chain, { ...options, plot }, linkSides));
        expect(wide(found)).toBeLessThanOrEqual(700);
        expect(size(found, (b) => b.cy - b.hh, (b) => b.cy + b.hh)).toBeLessThanOrEqual(500);
    });
});

describe("place: 'new' beside placed nodes", () => {
    it.each([...STYLES, 'readable'])('fits the new node with no search, and leaves the others out (%s)', (style) => {
        const n = 20, links = randomGraph(n, dice(7), true);
        let asked = 0;
        const sides = (...args) => { asked++; return linkSides(...args); };
        const spec = layout.network[style](style === 'hub' ? {} : { direction: 'right' });
        const input = (boxes, unplaced) => ({ boxes, edges: links, unplaced: new Set(unplaced), locked: new Set(), held: new Set(), width: 3000, height: 3000, sides });
        const all = placeNetwork(spec, input(same(n), Array.from({ length: n }, (_, i) => i)));
        const searched = asked;
        const boxes = at(same(n), Array.from({ length: n }, (_, i) => all.get(i)));
        // One px narrower, so nothing is remembered from the search above.
        boxes[n - 1] = { ...box(59), cx: 0, cy: 0 };
        asked = 0;
        const one = placeNetwork(spec, input(boxes, [n - 1]));
        expect([...one.keys()]).toEqual([n - 1]);
        expect(asked).toBeLessThan(searched / 5);
        boxes[n - 1] = { ...boxes[n - 1], cx: one.get(n - 1).x, cy: one.get(n - 1).y };
        expect(overlaps(boxes)).toBe(0);
    });
});
