// @vitest-environment jsdom
// Regressions from the network / geo / layout audit pass. One test per fix.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, layout, constraints, setWarnings } from '../src/index.js';
import { scopeTakes } from '../src/core/fit.js';
import { tidyTree } from '../src/core/graph/tree.js';
import { stress } from '../src/core/graph/stress.js';
import { tileUrl } from '../src/core/tiles.js';
import { LINK_SHAPES } from '../src/plot/linkGeometry.js';
import { hitTest, hitTestAny } from '../src/edit/pick.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

/** The `[elicit]` warnings logged while `fn` runs. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

// ── networks ─────────────────────────────────────────────────────────────────
// Identity scales: a row's x and y are its pixel centre, in a 60 x 30 box.
const networkSchema = (facts = { directed: true }) => ({
    structure: 'network',
    tables: {
        nodes: { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        links: { ...facts, fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});
const boxMark = () => plot.rect({
    id: 'nodes',
    channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } },
});
const network = (nodes, links, layouts, extra = {}) => ({
    ...frame, schema: networkSchema(), data: { nodes, links }, marks: [plot.link({ id: 'links' }), boxMark()], layout: layouts, ...extra,
});
const pairs = (list) => list.map(([source, target]) => ({ source, target }));
const overlapping = (rows, hw = 30, hh = 15) => {
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
            if (Math.abs(rows[i].x - rows[j].x) < 2 * hw - 0.01 && Math.abs(rows[i].y - rows[j].y) < 2 * hh - 0.01) n++;
        }
    }
    return n;
};
const scattered = (ids) => ids.map((id, i) => ({ id, x: 60 + (i * 97) % 500, y: 40 + (i * 53) % 400 }));

describe('layout.network.force', () => {
    it('leaves a lone node where it is, and places one with no position', () => {
        expect(stress([{ x: 3, y: 4 }], [], {}).points).toEqual([{ x: 3, y: 4 }]);
        const placed = mount(network([{ id: 'a', x: 100, y: 100 }], [], [layout.network.force({ place: 'all' })]));
        expect(placed.getData().nodes).toEqual([{ id: 'a', x: 100, y: 100 }]);
        const fresh = mount(network([{ id: 'a', x: null, y: null }], [], [layout.network.force()])).getData().nodes[0];
        expect(Number.isFinite(fresh.x) && Number.isFinite(fresh.y)).toBe(true);
    });

    it('starts an unlinked new node from the middle of the placed ones, whichever rows they are', () => {
        const a = { x: 0, y: 0 }, b = { x: 0, y: 40 };
        const one = stress([null, a, b], [[1, 2]], { fixed: new Set([1, 2]) }).points[0];
        const two = stress([null, b, a], [[1, 2]], { fixed: new Set([1, 2]) }).points[0];
        expect(one.x).toBeCloseTo(two.x, 6);
        expect(one.y).toBeCloseTo(two.y, 6);
    });

    it('run on its own output writes nothing', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        const links = pairs([['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'e'], ['c', 'f'], ['e', 'a'], ['f', 'g']]);
        const big = { width: 900, height: 700 };
        const first = mount({ ...network(scattered(ids), links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        const second = mount({ ...network(first, links, [layout.network.force({ place: 'all' })]), ...big }).getData().nodes;
        expect(second).toEqual(first);
    });
});

describe('layout.network.tree, radial', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    const links = pairs([['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'e'], ['b', 'f'], ['c', 'g'], ['d', 'h'], ['d', 'i']]);
    const radial = () => [layout.network.tree({ direction: 'radial', place: 'all' })];
    // The tree layout runs on a links table declared a tree.
    const big = { width: 900, height: 700, schema: networkSchema({ tree: true }) };

    it('run on its own output moves nothing', () => {
        const first = mount({ ...network(scattered(ids), links, radial()), ...big }).getData().nodes;
        const second = mount({ ...network(first, links, radial()), ...big }).getData().nodes;
        second.forEach((row, i) => {
            expect(row.x).toBeCloseTo(first[i].x, 6);
            expect(row.y).toBeCloseTo(first[i].y, 6);
        });
    });

    it('is a fixed point with several roots too', () => {
        const boxes = scattered(ids).map((d) => ({ cx: d.x, cy: d.y, hw: 30, hh: 15 }));
        const edges = [[0, 1], [0, 2], [0, 3], [4, 5], [4, 6], [7, 8]];
        const first = tidyTree(boxes, edges, { direction: 'radial' }).points;
        // Read back from somewhere else on the page, as the engine places it.
        const moved = boxes.map((b, i) => ({ ...b, cx: first[i].x + 311, cy: first[i].y + 207 }));
        const second = tidyTree(moved, edges, { direction: 'radial' }).points;
        second.forEach((p, i) => {
            expect(p.x).toBeCloseTo(first[i].x, 6);
            expect(p.y).toBeCloseTo(first[i].y, 6);
        });
    });

    it('grows a ring until its nodes clear each other', () => {
        const star = Array.from({ length: 31 }, (_, i) => `n${i}`);
        const rows = mount({
            ...network(star.map((id) => ({ id, x: null, y: null })), star.slice(1).map((id) => ({ source: 'n0', target: id })), radial()),
            width: 1600, height: 1600, schema: networkSchema({ tree: true }),
        }).getData().nodes;
        expect(overlapping(rows)).toBe(0);
        // A ring with room keeps its radius: 30 + 40 (the widest box, plus rankGap).
        const few = tidyTree(Array.from({ length: 4 }, (_, i) => ({ cx: i * 10, cy: i * 7, hw: 15, hh: 15 })), [[0, 1], [0, 2], [0, 3]], { direction: 'radial' }).points;
        expect(Math.hypot(few[1].x - few[0].x, few[1].y - few[0].y)).toBeCloseTo(70, 6);
    });
});

describe('layout.custom', () => {
    it('a function that throws warns and leaves the rows alone', async () => {
        const data = [{ x: 10, y: 10 }, { x: 60, y: 60 }];
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({
                ...frame,
                schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
                data,
                marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
                layout: [layout.custom(({ write, boxes }) => {
                    write(0, { x: 99 });
                    for (const box of boxes) box.cx = 0;
                })],
            });
            await tick();
        });
        expect(el.getData()).toEqual(data);
        expect(seen.some((m) => /layout\.custom\(\).*threw/.test(m))).toBe(true);
    });
});

describe('a layout on a category axis', () => {
    const chart = (schema, data) => mount({
        ...frame, schema, data,
        marks: [plot.point({ size: 10, channels: { x: { field: 'g' }, y: { field: 'k' } } })],
        layout: [layout.dodge()],
    });

    it('says it cannot move the rows', async () => {
        const seen = await captureWarnings(async () => {
            chart({ g: { type: 'categorical', domain: ['a', 'b'] }, k: { type: 'categorical', domain: ['p', 'q'] } }, [{ g: 'a', k: 'p' }, { g: 'a', k: 'p' }]);
            await tick();
        });
        expect(seen.some((m) => /layout\.dodge\(\).*cannot take a pixel move/.test(m))).toBe(true);
    });

    it('says nothing on quantitative axes', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = chart({ g: { type: 'quantitative', domain: [0, 100] }, k: { type: 'quantitative', domain: [0, 100] } }, [{ g: 50, k: 50 }, { g: 50, k: 50 }]);
            await tick();
        });
        expect(seen).toEqual([]);
        const [a, b] = el.getData();
        expect(a.g !== b.g || a.k !== b.k).toBe(true);
    });
});

describe('edit.network.reverse', () => {
    const chart = (facts, links) => mount({
        ...frame, schema: networkSchema(facts),
        data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }], links },
        marks: [plot.link({ id: 'links', edits: [edit.network.reverse({ name: 'rev' })] }), boxMark()],
    });

    it('does not double a link that already runs the other way', async () => {
        const links = pairs([['a', 'b'], ['b', 'a']]);
        const el = chart({ directed: true }, links);
        await tick();
        el.control('rev', 0).fire();
        expect(el.getData().links).toEqual(links);
    });

    it('still reverses a lone link, and a doubled one where the table allows it', async () => {
        const lone = chart({ directed: true }, pairs([['a', 'b']]));
        await tick();
        lone.control('rev', 0).fire();
        expect(lone.getData().links).toEqual(pairs([['b', 'a']]));
        const multi = chart({ directed: true, multi: true }, pairs([['a', 'b'], ['b', 'a']]));
        await tick();
        multi.control('rev', 0).fire();
        expect(multi.getData().links).toEqual(pairs([['b', 'a'], ['b', 'a']]));
    });
});

describe('link shapes', () => {
    /** Distance from a point to a polyline. */
    const off = (points, p) => {
        let best = Infinity;
        for (let i = 1; i < points.length; i++) {
            const [ax, ay] = points[i - 1], [bx, by] = points[i];
            const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
            const t = len2 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2)) : 0;
            best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)));
        }
        return best;
    };

    it('a step puts its label on the line', () => {
        const seg = { x1: 0, y1: 0, x2: 100, y2: 60 };
        for (const [kind, bow] of [['stepAfter', 0], ['stepBefore', 0], ['step', 0.2], ['step', 0]]) {
            const shape = LINK_SHAPES[kind].build(seg, bow, {});
            expect(off(shape.points, shape.mid)).toBeCloseTo(0, 6);
        }
        // An unbowed step keeps its label in the middle of the jog.
        expect(LINK_SHAPES.step.build(seg, 0, {}).mid).toEqual({ x: 50, y: 30 });
    });

    it('a bezier bows to the side an arc does, as far, so a → b and b → a part', () => {
        const seg = { x1: 0, y1: 0, x2: 100, y2: 0 };
        for (const bow of [0.2, -0.2]) {
            const arc = LINK_SHAPES.arc.build(seg, bow, {}).mid;
            const bez = LINK_SHAPES.bezier.build(seg, bow, {}).mid;
            expect(bez.y).toBeCloseTo(arc.y, 6);
            expect(Math.sign(bez.y)).toBe(Math.sign(bow));
        }
        // The pair: the same chord each way, its own bow, on opposite sides.
        const there = LINK_SHAPES.bezier.build(seg, 0.2, {}).mid;
        const back = LINK_SHAPES.bezier.build({ x1: 100, y1: 0, x2: 0, y2: 0 }, 0.2, {}).mid;
        expect(Math.abs(there.y - back.y)).toBeGreaterThan(15);
        // A lone link (bow 0) is still the S-curve, unmoved.
        expect(LINK_SHAPES.bezier.build({ x1: 0, y1: 0, x2: 100, y2: 60 }, 0, {}).mid).toEqual({ x: 50, y: 30 });
    });

    it('curve: "loop" on a link between two nodes warns and draws a line', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({
                ...frame, schema: networkSchema(),
                data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 200 }], links: pairs([['a', 'b']]) },
                marks: [plot.link({ id: 'links', curve: 'loop', arrow: 'none' }), boxMark()],
            });
            await tick();
        });
        expect(seen.some((m) => /curve: "loop"/.test(m))).toBe(true);
        const body = nodesOf(el, 'path').find((n) => n.index === 0 && !n.hit);
        expect(body.d).toBeUndefined();
        expect(body.points).toHaveLength(2);
    });

    it('loops on a node with no box take different sides, then nest', async () => {
        for (const directed of [true, false]) {
            const el = mount({
                ...frame,
                schema: {
                    structure: 'network',
                    tables: {
                        nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
                        links: { directed, multi: true, selfLoops: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
                    },
                },
                data: { nodes: [{ id: 'a', x: 200, y: 150 }], links: pairs([['a', 'a'], ['a', 'a'], ['a', 'a'], ['a', 'a']]) },
                marks: [plot.link({ id: 'links', arrow: 'none' })],
            });
            await tick();
            const loops = nodesOf(el, 'path').filter((n) => n.d && !n.hit && n.index != null).map((n) => n.d);
            expect(loops).toHaveLength(4);
            expect(new Set(loops).size).toBe(4);
        }
    });
});

// ── maps ─────────────────────────────────────────────────────────────────────
// 15 px to a degree, (0, 0) at the middle of the plot.
const map = { ...frame, projection: { type: 'equirectangular', domain: { type: 'LineString', coordinates: [[-10, -10], [10, 10]] } } };
const sides = (domain) => Object.fromEntries(['west', 'east', 'south', 'north'].map((k) => [k, { type: 'quantitative', ...(domain ? { domain } : {}) }]));
const sideChannels = { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } };

describe('map regions and lines can be picked', () => {
    // A square with a square hole, and an island to its right.
    const region = {
        type: 'MultiPolygon',
        coordinates: [
            [[[-6, -4], [-6, 4], [2, 4], [2, -4], [-6, -4]], [[-4, -2], [0, -2], [0, 2], [-4, 2], [-4, -2]]],
            [[[5, -1], [5, 1], [7, 1], [7, -1], [5, -1]]],
        ],
    };
    const at = (lon, lat) => ({ x: 200 + lon * 15, y: 150 - lat * 15 });

    it('a geoPolygon drawn from GeoJSON: the inside, an island, not a hole', async () => {
        const el = mount({
            ...map,
            schema: { g: { type: 'categorical' }, k: { type: 'categorical', domain: ['a', 'b'] } },
            data: [{ g: region, k: 'a' }],
            marks: [plot.geoPolygon({ id: 'areas', channels: { geometry: { field: 'g' }, fill: { field: 'k', edit: edit.cycle() } } })],
        });
        await tick();
        const nodes = nodesOf(el, 'path');
        const inside = at(-5, 0), island = at(6, 0), hole = at(-2, 0), away = at(8, 8);
        expect(hitTest(nodes, inside.x, inside.y)).toBeTruthy();
        expect(hitTestAny(nodes, island.x, island.y)).toBeTruthy();
        expect(hitTest(nodes, hole.x, hole.y)).toBeNull();
        expect(hitTest(nodes, away.x, away.y)).toBeNull();
        expect(el.hit(inside)).toMatchObject({ mark: 'areas', index: 0 });
        expect(el.hit(hole)).toBeNull();
    });

    it('a geoLine drawn from a coordinates list', async () => {
        const el = mount({
            ...map,
            schema: { coordinates: { type: 'categorical' } },
            data: [{ coordinates: [[-5, -5], [0, 5], [5, -5]] }],
            marks: [plot.geoLine({ id: 'route', channels: { coordinates: { field: 'coordinates' } } })],
        });
        await tick();
        expect(el.hit(at(-2.5, 0))).toMatchObject({ mark: 'route', index: 0 });
        expect(el.hit(at(0, -4))).toBeNull();
    });

    it('a MultiLineString keeps its parts apart', async () => {
        const el = mount({
            ...map,
            schema: { g: { type: 'categorical' } },
            data: [{ g: { type: 'MultiLineString', coordinates: [[[-8, -8], [-8, 8]], [[8, -8], [8, 8]]] } }],
            marks: [plot.geoLine({ id: 'route', channels: { geometry: { field: 'g' } } })],
        });
        await tick();
        const parts = nodesOf(el, 'path').filter((n) => n.index === 0);
        expect(parts.map((n) => n.d)).toEqual(['M80,270L80,30', 'M320,270L320,30']);
        // Nothing joins the end of one part to the start of the next.
        expect(el.hit(at(0, 0))).toBeNull();
        expect(el.hit(at(8, 0))).toMatchObject({ mark: 'route', index: 0 });
    });
});

describe('geoRect', () => {
    it('says when it reads its sides off undeclared channels', async () => {
        const seen = await captureWarnings(async () => {
            mount({ ...map, schema: sides(), data: [{ west: -5, east: 5, south: -5, north: 5 }], marks: [plot.geoRect({ edits: [edit.geo.brush()] })] });
            await tick();
        });
        for (const side of ['west', 'east', 'south', 'north']) {
            expect(seen.some((m) => m.includes(`geoRect places rows by "${side}"`))).toBe(true);
        }
    });

    it('says nothing with its channels declared, and takes a constant side', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({
                ...map, schema: sides(), data: [{ west: -5, east: 5, south: -5 }],
                marks: [plot.geoRect({ channels: { ...sideChannels, north: { datum: 5 } } })],
            });
            await tick();
        });
        expect(seen).toEqual([]);
        expect(nodesOf(el, 'rect').find((n) => n.index === 0)).toMatchObject({ x: 125, y: 75, width: 150, height: 150 });
    });
});

describe('edit.geo.createRect', () => {
    const chart = (domain) => mount({
        ...map, schema: sides(domain), data: [],
        marks: [plot.geoRect({ channels: sideChannels, edits: [edit.geo.createRect()] })],
    });

    it('keeps the new box inside a declared domain, at its stated size', async () => {
        const el = chart([-10, 10]);
        await tick();
        el.emit({ type: 'click', x: 320, y: 285 }); // lon 8, lat -9
        const [row] = el.getData();
        expect(row.east).toBeCloseTo(10, 9);
        expect(row.west).toBeCloseTo(0, 9);
        expect(row.south).toBeCloseTo(-10, 9);
        expect(row.north).toBeCloseTo(-4, 9);
    });

    it('centres it on the pointer where no domain is declared', async () => {
        const el = chart(null);
        await tick();
        el.emit({ type: 'click', x: 320, y: 150 });
        expect(el.getData()[0]).toMatchObject({ west: 3, east: 13 });
    });
});

describe('a drawn line takes the edit\'s defaults', () => {
    const stroke = (el) => {
        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'drag', x: 90, y: 60 });
        el.emit({ type: 'drag', x: 140, y: 80 });
        el.emit({ type: 'dragend', x: 140, y: 80 });
    };
    const kind = { type: 'categorical', domain: ['road', 'trail'] };

    it('edit.geo.draw', async () => {
        const el = mount({
            ...map,
            schema: { lon: { type: 'quantitative' }, lat: { type: 'quantitative' }, s: { type: 'categorical', open: true, domain: ['a'] }, kind },
            data: [],
            marks: [plot.geoLine({ channels: { lon: { field: 'lon' }, lat: { field: 'lat' }, series: { field: 's' } }, edits: [edit.geo.draw({ defaults: { kind: 'trail' } })] })],
        });
        await tick();
        stroke(el);
        const rows = el.getData();
        expect(rows.length).toBeGreaterThan(1);
        expect(rows.every((d) => d.kind === 'trail' && d.s != null)).toBe(true);
    });

    it('edit.line.draw, on a line ordered along x', async () => {
        const el = mount({
            ...frame,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, kind },
            data: [],
            marks: [plot.line({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.line.draw({ defaults: { kind: 'trail' } })] })],
        });
        await tick();
        stroke(el);
        const rows = el.getData();
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((d) => d.kind === 'trail')).toBe(true);
    });
});

describe('geoTile', () => {
    it('says when a {s} url has no subdomains', async () => {
        const tile = { z: 1, x: 0, y: 0 };
        const seen = await captureWarnings(() => { tileUrl('https://{s}.tile.example/{z}/{x}/{y}.png', tile, []); });
        expect(seen.some((m) => /\{s\}.*subdomains/.test(m))).toBe(true);
        const quiet = await captureWarnings(() => {
            expect(tileUrl('https://{s}.tile.example/{z}/{x}/{y}.png', tile, ['a'])).toBe('https://a.tile.example/1/0/0.png');
            expect(tileUrl('https://tile.example/{z}/{x}/{y}.png', tile, [])).toBe('https://tile.example/1/0/0.png');
        });
        expect(quiet).toEqual([]);
    });
});

// ── breaking round: network, geo, layout ────────────────────────────────────
describe('geoLine takes no connect or curve', () => {
    const trail = [{ lon: -5, lat: -5 }, { lon: 5, lat: 5 }];
    const lonLat = { lon: { field: 'lon' }, lat: { field: 'lat' } };
    const schema = { lon: { type: 'quantitative' }, lat: { type: 'quantitative' }, coordinates: { type: 'categorical' } };

    it('warns on connect and curve as unknown options', async () => {
        const seen = await captureWarnings(async () => { plot.geoLine({ connect: 'domain', curve: 'basis', channels: lonLat }); });
        expect(seen.some((m) => /geoLine\(\{ connect: … \}\) is not an option/.test(m))).toBe(true);
        expect(seen.some((m) => /geoLine\(\{ curve: … \}\) is not an option/.test(m))).toBe(true);
    });
    it('warns on a curve channel and draws a plain path', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({ ...map, schema, data: trail, marks: [plot.geoLine({ channels: { ...lonLat, curve: { value: 'basis' } } })] });
            await tick();
        });
        expect(seen.some((m) => /a `curve` channel does not apply/.test(m))).toBe(true);
        expect(nodesOf(el, 'path').every((n) => n.curve === undefined)).toBe(true);
    });
    it('closed on the coordinates form warns', async () => {
        const seen = await captureWarnings(async () => { plot.geoLine({ closed: true, channels: { coordinates: { field: 'coordinates' } } }); });
        expect(seen.some((m) => /closed.*applies to the lon\/lat form/.test(m))).toBe(true);
    });
});

describe('geoLine and geoPolygon vertex handles follow line', () => {
    const trail = [{ lon: -5, lat: -5 }, { lon: 5, lat: 5 }, { lon: 5, lat: -5 }];
    const schema = { lon: { type: 'quantitative' }, lat: { type: 'quantitative' } };
    const lonLat = { lon: { field: 'lon' }, lat: { field: 'lat' } };
    const circles = async (spec) => { const el = mount(spec); await tick(); return nodesOf(el, 'circle'); };

    it('draw none with no edit, and row handles where an edit reaches the row', async () => {
        expect((await circles({ ...map, schema, data: trail, marks: [plot.geoLine({ channels: lonLat })] })).length).toBe(0);
        const edited = await circles({ ...map, schema, data: trail, marks: [plot.geoLine({ channels: lonLat, edits: [edit.geo.move()] })] });
        expect(edited.length).toBe(3);
        expect(edited.every((n) => n.rowHandle === true)).toBe(true);
    });
    it('handles: true draws them as ink on an uneditable mark; false and "hit" as on line', async () => {
        const ink = await circles({ ...map, schema, data: trail, marks: [plot.geoPolygon({ handles: true, channels: lonLat })] });
        expect(ink.length).toBe(3);
        expect(ink.every((n) => !n.rowHandle && n.fill !== 'transparent')).toBe(true);
        expect((await circles({ ...map, schema, data: trail, marks: [plot.geoLine({ handles: false, channels: lonLat, edits: [edit.geo.move()] })] })).length).toBe(0);
        const hit = await circles({ ...map, schema, data: trail, marks: [plot.geoLine({ handles: 'hit', channels: lonLat, edits: [edit.geo.move()] })] });
        expect(hit.length).toBe(3);
        expect(hit.every((n) => n.fill === 'transparent')).toBe(true);
    });
    it('showVertices is gone, and handle options on a geometry geoPolygon warn', async () => {
        const seen = await captureWarnings(async () => {
            plot.geoLine({ showVertices: true, channels: lonLat });
            plot.geoPolygon({ handles: true, handleSize: 4, channels: { geometry: { field: 'g' } } });
        });
        expect(seen.some((m) => /geoLine\(\{ showVertices: … \}\) is not an option/.test(m))).toBe(true);
        expect(seen.some((m) => /geoPolygon\(\{ handles, handleSize \}\).*no vertex rows/.test(m))).toBe(true);
    });
});

describe('link curve names', () => {
    it('"smooth" is gone: it meets the unknown-curve warning', async () => {
        const seen = await captureWarnings(async () => {
            mount(network([{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 250, y: 150 }], pairs([['a', 'b']]), [], {
                marks: [plot.link({ id: 'links', curve: 'smooth' }), boxMark()],
            }));
            await tick();
        });
        expect(seen.some((m) => /curve: "smooth", which it doesn't know/.test(m))).toBe(true);
        expect(LINK_SHAPES.smooth).toBeUndefined();
        expect(LINK_SHAPES.loop).toBeDefined();
    });
});

describe('layout `in`, `where` and `gap`', () => {
    const flat = (layouts) => ({
        ...frame,
        schema: { x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        data: [{ x: 100, y: 100 }, { x: 110, y: 100 }],
        marks: [plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } } })],
        layout: layouts,
    });

    it('takes "all" on every layout that has `in`, and warns on any other word the same way', async () => {
        const seen = await captureWarnings(async () => {
            for (const f of [layout.row, layout.column, layout.grid, layout.pack, layout.dodge, layout.tidy]) f({ in: 'all' });
        });
        expect(seen).toEqual([]);
        const bad = await captureWarnings(async () => { layout.row({ in: 'lanes' }); layout.tidy({ in: 'lanes' }); });
        expect(bad.filter((m) => /is not a valid scope/.test(m)).length).toBe(2);
    });
    it('on a flat table, "containers" and a predicate warn the same way for every layout and do nothing', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount(flat([layout.dodge({ in: 'containers' }), layout.tidy({ in: () => true }), layout.row({ in: 'containers' })]));
            await tick();
        });
        const said = seen.filter((m) => /where this chart draws no containers, so the layout does nothing/.test(m));
        expect(said.length).toBe(3);
        expect(el.getData()).toEqual([{ x: 100, y: 100 }, { x: 110, y: 100 }]);
    });
    it('reads one rule for which sibling group a layout takes', () => {
        const rows = [{ id: 'g' }, { id: 'a' }];
        expect(scopeTakes(layout.row({ in: 'all' }), null, rows, true)).toBe(true);
        expect(scopeTakes(layout.row({ in: 'all' }), 0, rows, true)).toBe(true);
        expect(scopeTakes(layout.row(), null, rows, true)).toBe(false);
        expect(scopeTakes(layout.dodge(), null, rows, true)).toBe(true);
        expect(scopeTakes(layout.tidy({ in: (d) => d.id === 'g' }), 0, rows, true)).toBe(true);
        expect(scopeTakes(layout.tidy({ in: (d) => d.id === 'g' }), 1, rows, true)).toBe(false);
        expect(scopeTakes(layout.row(), null, rows, false)).toBe(true);
    });
    it('validates `where` on dodge and hierarchy.contain', async () => {
        const seen = await captureWarnings(async () => { layout.dodge({ where: 'big' }); layout.hierarchy.contain({ where: 3 }); });
        expect(seen.filter((m) => /takes a function \(d, i, rows\) => boolean/.test(m)).length).toBe(2);
        expect(layout.dodge({ where: 'big' }).options.where).toBeUndefined();
    });
    it('coerces `gap` in one place, with a warning', async () => {
        let made;
        const seen = await captureWarnings(async () => { made = [layout.dodge({ gap: -4 }), layout.row({ gap: '6' }), layout.network.force({ gap: NaN })]; });
        expect(made.map((l) => l.options.gap)).toEqual([8, 8, 8]);
        expect(seen.filter((m) => /takes a number of px/.test(m)).length).toBe(3);
    });
});

describe('layout.hierarchy.contain({ where }) picks padding and fit only', () => {
    const schema = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] }, w: { type: 'quantitative' }, h: { type: 'quantitative' } },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        },
    };
    const chart = (extra = {}) => mount({
        ...frame, schema,
        data: { nodes: [{ id: 'a', x: 100, y: 150, w: 40, h: 20 }, { id: 'b', x: 300, y: 150, w: 80, h: 60 }], nesting: [] },
        marks: [plot.rect({
            id: 'boxes',
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()],
        })],
        layout: [layout.hierarchy.contain({ where: (d) => d.id === 'g', fit: true })],
        ...extra,
    });
    const dropAOnB = (el) => {
        const node = { index: 0, featureId: 'boxes' };
        el.emit({ type: 'dragstart', node, x: 100, y: 150 });
        el.emit({ type: 'drag', node, x: 300, y: 150 });
        el.emit({ type: 'dragend', node, x: 300, y: 150 });
    };

    it('a node it does not pick still takes a drop', () => {
        const el = chart();
        dropAOnB(el);
        expect(el.getData().nesting).toContainEqual({ child: 'a', parent: 'b' });
    });
    it('constraints.contain declares `holds` from `parent`', () => {
        const parent = (d) => d.id === 'g';
        expect(constraints.contain({ parent }).holds).toBe(parent);
        expect(constraints.contain({ maxDepth: 2 }).holds).toBeUndefined();
    });
    it('constraints.contain decides who may hold others', () => {
        const el = chart({ constraints: [constraints.contain({ parent: (d) => d.id === 'g' })] });
        dropAOnB(el);
        expect(el.getData().nesting).toEqual([]);
    });
});

describe('a layout keeps the dataset\'s constraints', () => {
    const spec = (rules) => ({
        ...frame,
        schema: { x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        data: [{ x: 200, y: 110 }, { x: 200, y: 110 }],
        constraints: rules,
        marks: [plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } } })],
        layout: [layout.dodge()],
    });

    it('a clamp holds over the rows a dodge settled', async () => {
        const el = mount(spec([constraints.clamp({ field: 'y', min: 100, max: 120 })]));
        await tick();
        const ys = el.getData().map((d) => d.y);
        expect(ys.every((y) => y >= 100 && y <= 120)).toBe(true);
        expect(ys[0]).not.toBe(ys[1]);
    });
    it('a rule that rejects them leaves the layout\'s rows, with one warning', async () => {
        let el;
        const seen = await captureWarnings(async () => {
            el = mount(spec([constraints.custom((ctx) => (ctx.data.some((d, i) => d !== ctx.oldData[i]) ? false : undefined))]));
            await tick();
        });
        expect(seen.filter((m) => /constraints reject, so the layout's rows/.test(m)).length).toBe(1);
        const [a, b] = el.getData();
        expect(a.y !== b.y || a.x !== b.x).toBe(true);
    });
});

describe('layouts declare their pass', () => {
    it('the engine reads `pass`, `arrange` and `algorithm`, never the type', () => {
        expect(layout.dodge().pass).toBe('dodge');
        expect(layout.tidy().pass).toBe('tidy');
        expect(layout.custom(() => {}).pass).toBe('custom');
        expect(layout.hierarchy.contain().pass).toBe('contain');
        expect(layout.grid()).toMatchObject({ pass: 'slot', arrange: 'grid' });
        expect(layout.network.tree()).toMatchObject({ pass: 'network', algorithm: 'tree' });
        expect(layout.network.layered()).toMatchObject({ pass: 'network', algorithm: 'layered' });
        expect(layout.network.force()).toMatchObject({ pass: 'network', algorithm: 'force' });
    });
});
