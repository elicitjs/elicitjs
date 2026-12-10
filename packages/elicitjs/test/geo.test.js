// @vitest-environment jsdom
// The geo marks: geoPoint, geoLine, geoPolygon, geoRect and geoTile, their options, vertex handles and picking.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tileUrl } from '../src/core/tiles.js';
import { hitTest, hitTestAny } from '../src/edit/pick.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };
// 15 px to a degree, (0, 0) at the middle of the plot.
const map = { ...frame, projection: { type: 'equirectangular', domain: { type: 'LineString', coordinates: [[-10, -10], [10, 10]] } } };
const sides = (domain) => Object.fromEntries(['west', 'east', 'south', 'north'].map((k) => [k, { type: 'quantitative', ...(domain ? { domain } : {}) }]));
const sideChannels = { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } };

// A Mercator map in a 320 x 220 chart, mounted and drawn.
const small = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const geoFrame = {
    projection: { type: 'mercator', domain: { type: 'LineString', coordinates: [[-10, -10], [10, 10]] } },
    schema: { coordinates: { type: 'categorical' }, lon: { type: 'quantitative' }, lat: { type: 'quantitative' } },
};
const route = [{ coordinates: [[-5, -5], [0, 5], [5, -5]] }];
/** Mount a chart and wait for its first render. */
async function mountDrawn(spec) {
    const el = Elicit({ ...small, ...spec });
    attach(el);
    await tick();
    return el;
}

describe('geo coordinates read raw', () => {
    it('geoPoint projects a constant `{ value }` latitude', async () => {
        const el = Elicit({
            width: 300, height: 200, projection: 'mercator',
            schema: { lon: { type: 'quantitative', domain: [-180, 180] }, name: { type: 'categorical' } },
            data: [{ lon: 10, name: 'x' }],
            marks: [plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { value: 49 } } })],
        });
        attach(el);
        await tick();
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(1);
    });
});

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
        const paths = nodesOf(el, 'path');
        expect(paths.length).toBe(1);
        expect(paths.every((n) => n.curve === undefined)).toBe(true);
    });
    it('closed on the coordinates form warns', async () => {
        const seen = await captureWarnings(async () => { plot.geoLine({ closed: true, channels: { coordinates: { field: 'coordinates' } } }); });
        expect(seen.some((m) => /closed.*applies to the lon\/lat form/.test(m))).toBe(true);
    });
});

describe('geoLine vertices', () => {
    const mount = mountDrawn;
    const vertices = (el) => nodesOf(el, 'circle');
    it('draw none under handles: false', async () => {
        const el = await mount({ ...geoFrame, data: route, marks: [plot.geoLine({ handles: false, channels: { coordinates: { field: 'coordinates', scale: null } } })] });
        expect(vertices(el).length).toBe(0);
    });
    it('stay grabbable but unpainted under handles: "hit"', async () => {
        const el = await mount({ ...geoFrame, data: route, marks: [plot.geoLine({ handles: 'hit', channels: { coordinates: { field: 'coordinates', scale: null } } })] });
        const vs = vertices(el);
        expect(vs.length).toBe(3);
        expect(vs.every((n) => n.fill === 'transparent' && n.stroke === 'none')).toBe(true);
    });
    it('ring with the theme handle stroke', async () => {
        const el = await mount({ ...geoFrame, theme: { handleStroke: '#123456' }, data: route, marks: [plot.geoLine({ handles: true, channels: { coordinates: { field: 'coordinates', scale: null } } })] });
        const vs = vertices(el);
        expect(vs.length).toBe(3);
        expect(vs.every((n) => n.stroke === '#123456')).toBe(true);
    });
    it('follow the same contract when connecting rows', async () => {
        const rows = [{ lon: -5, lat: -5 }, { lon: 5, lat: 5 }];
        const spec = (o) => ({ ...geoFrame, theme: { handleStroke: '#123456' }, data: rows, marks: [plot.geoLine({ handles: true, ...o, channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } })] });
        const vs = nodesOf(await mount(spec({})), 'circle');
        expect(vs.length).toBe(2);
        expect(vs.every((n) => n.stroke === '#123456')).toBe(true);
        expect(nodesOf(await mount(spec({ handles: false })), 'circle').length).toBe(0);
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

describe('a derived channel on a geo mark gets (d, i, data)', () => {
    const mount = mountDrawn;
    /** A fill fn that records its arguments. */
    const spy = () => {
        const calls = [];
        return { calls, fn: (d, i, data) => { calls.push([i, data]); return '#abcdef'; } };
    };
    const complete = (calls) => calls.length > 0 && calls.every(([i, data]) => typeof i === 'number' && Array.isArray(data));
    const square = { type: 'Polygon', coordinates: [[[-5, -5], [-5, 5], [5, 5], [5, -5], [-5, -5]]] };

    it('geoPolygon', async () => {
        const s = spy();
        await mount({ ...geoFrame, schema: { geometry: { type: 'categorical' } }, data: [{ geometry: square }], marks: [plot.geoPolygon({ fill: s.fn, channels: { geometry: { field: 'geometry', scale: null } } })] });
        expect(complete(s.calls)).toBe(true);
    });
    it('geoLine, per row and connecting rows', async () => {
        const a = spy();
        await mount({ ...geoFrame, data: route, marks: [plot.geoLine({ stroke: a.fn, channels: { coordinates: { field: 'coordinates', scale: null } } })] });
        expect(complete(a.calls)).toBe(true);
        const b = spy();
        await mount({ ...geoFrame, data: [{ lon: -5, lat: -5 }, { lon: 5, lat: 5 }], marks: [plot.geoLine({ stroke: b.fn, channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } })] });
        expect(complete(b.calls)).toBe(true);
    });
    it('geoRect', async () => {
        const s = spy();
        await mount({
            ...geoFrame, schema: { west: { type: 'quantitative' }, south: { type: 'quantitative' }, east: { type: 'quantitative' }, north: { type: 'quantitative' } },
            data: [{ west: -5, south: -5, east: 5, north: 5 }],
            marks: [plot.geoRect({ fill: s.fn, channels: { west: { field: 'west', scale: null }, south: { field: 'south', scale: null }, east: { field: 'east', scale: null }, north: { field: 'north', scale: null } } })],
        });
        expect(complete(s.calls)).toBe(true);
    });
});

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

describe('a planar projection', () => {
    it('a planar (identity) projection is not checked for ring winding', async () => {
        const square = { type: 'Polygon', coordinates: [[[0, 0], [0, 100], [100, 100], [100, 0], [0, 0]]] };
        const seen = await captureWarnings(async () => {
            const el = Elicit({
                width: 300, height: 200,
                projection: { type: 'identity', domain: square },
                schema: { geometry: { type: 'categorical' } },
                data: [{ geometry: square }],
                marks: [plot.geoPolygon({ channels: { geometry: { field: 'geometry', scale: null } } })],
            });
            attach(el);
            await tick();
        });
        expect(seen).toEqual([]);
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
