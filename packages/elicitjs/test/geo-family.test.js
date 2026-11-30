// @vitest-environment jsdom
// Longitude and latitude are a paired axis: they place through the projection
// together, and the map edits are the universal edits with those channels named.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { createPairedScale } from '../src/core/scales.js';
import { createProjection } from '../src/core/projection.js';
import { pairOf, axisOf, screenAxisOf } from '../src/core/encoding.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
setWarnings(false);

const dims = { width: 400, height: 300 };
const frame = { width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 } };
const box = { type: 'LineString', coordinates: [[-10, -10], [10, 10]] };
const lonLat = {
    lon: { type: 'quantitative', domain: [-10, 10] },
    lat: { type: 'quantitative', domain: [-10, 10] },
};

async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    document.body.appendChild(el.dom());
    await tick();
    return el;
}
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
/** The `[elicit]` warnings logged while `fn` runs. */
async function warningsOf(fn) {
    setWarnings(true);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { await fn(); return spy.mock.calls.map((c) => String(c[0])); } finally { spy.mockRestore(); setWarnings(false); }
}
/** Press at one point and release at another, on a node or on the plane. */
function drag(el, from, to, node) {
    el.emit({ type: 'dragstart', node, x: from.x, y: from.y });
    el.emit({ type: 'drag', node, x: to.x, y: to.y });
    el.emit({ type: 'dragend', node, x: to.x, y: to.y });
}

describe('the lon/lat axes', () => {
    it('are positional, paired with each other, and run along the screen', () => {
        expect(axisOf('west')).toBe('lon');
        expect(axisOf('north')).toBe('lat');
        expect(pairOf('lon')).toEqual({ partner: 'lat', component: 0 });
        expect(pairOf('south')).toEqual({ partner: 'lon', component: 1 });
        expect(pairOf('x')).toBeUndefined();
        expect([screenAxisOf('east'), screenAxisOf('lat'), screenAxisOf('x2'), screenAxisOf('fill')]).toEqual(['x', 'y', 'x', undefined]);
    });
});

describe('a paired scale', () => {
    for (const type of ['mercator', 'albers', 'conic-conformal', 'equal-earth']) {
        it(`round-trips a position under ${type}`, () => {
            const projection = createProjection({ type, domain: box }, dims);
            const lon = createPairedScale(projection, pairOf('lon'), null, dims);
            const lat = createPairedScale(projection, pairOf('lat'), null, dims);
            const pointer = { x: lon.encode(3, undefined, -4), y: lat.encode(-4, undefined, 3) };
            expect(lon.invertPointer(pointer)).toBeCloseTo(3, 6);
            expect(lat.invertPointer(pointer)).toBeCloseTo(-4, 6);
        });
    }
    it('carries the capability flags and has no pixel alone', () => {
        const projection = createProjection({ type: 'mercator', domain: box }, dims);
        const lon = createPairedScale(projection, pairOf('lon'), null, dims);
        expect([lon.kind, lon.invertible, lon.temporal, lon.paired]).toEqual(['continuous', true, false, 'lat']);
        expect(lon.encode(3, 'none')).toBe('none');
        expect(lon.invertValue(120)).toBeUndefined();
    });
    it('clamps into a declared domain and not otherwise', () => {
        const projection = createProjection({ type: 'mercator', domain: box }, dims);
        const free = createPairedScale(projection, pairOf('lon'), null, dims);
        const held = createPairedScale(projection, pairOf('lon'), [-2, 2], dims);
        const pointer = { x: free.encode(8, undefined, 0), y: 150 };
        expect(free.invertPointer(pointer)).toBeCloseTo(8, 6);
        expect(held.invertPointer(pointer)).toBe(2);
    });
    it('answers nothing where the projection has no position', () => {
        const nowhere = { apply: () => null, invert: () => null, path: () => null, invertible: true, raw: null };
        const lon = createPairedScale(nowhere, pairOf('lon'), null, dims);
        expect(lon.invertPointer({ x: 10, y: 10 })).toBeUndefined();
        expect(lon.encode(3, 'none', 4)).toBe('none');
    });
});

describe('map edits are the universal edits', () => {
    const pins = () => [{ lon: -5, lat: -5 }, { lon: 5, lat: 5 }];
    const chart = (edits, projection = { type: 'mercator', domain: box }) => mount({
        projection, schema: lonLat, data: pins(),
        marks: [plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { field: 'lat' } }, edits })],
    });
    const circle = (el, i) => nodesOf(el, 'circle').find((n) => n.index === i);

    it('geo.move writes what move on lon and lat writes', async () => {
        const rows = [];
        for (const e of [edit.geo.move(), edit.move({ channels: ['lon', 'lat'] })]) {
            const el = await chart([e]);
            const node = circle(el, 0);
            drag(el, { x: node.cx, y: node.cy }, { x: node.cx + 40, y: node.cy - 25 }, node);
            rows.push(el.getData());
        }
        expect(rows[0]).toEqual(rows[1]);
        expect(rows[0][0].lon).toBeGreaterThan(-5);
        expect(rows[0][0].lat).toBeGreaterThan(-5);
        expect(rows[0][1]).toEqual({ lon: 5, lat: 5 });
    });

    it('geo.create writes what create on lon and lat writes', async () => {
        const rows = [];
        for (const e of [edit.geo.create(), edit.create({ channels: ['lon', 'lat'] })]) {
            const el = await chart([e]);
            el.emit({ type: 'click', x: 100, y: 220 });
            rows.push(el.getData());
        }
        expect(rows[0]).toEqual(rows[1]);
        expect(rows[0].length).toBe(3);
        expect(rows[0][2].lon).toBeLessThan(0);
        expect(rows[0][2].lat).toBeLessThan(0);
    });

    it('a dragged pin stops at the declared domain', async () => {
        const el = await mount({
            projection: { type: 'mercator', domain: box },
            schema: { lon: { type: 'quantitative', domain: [-6, 6] }, lat: { type: 'quantitative', domain: [-6, 6] } },
            data: pins(),
            marks: [plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { field: 'lat' } }, edits: [edit.geo.move()] })],
        });
        const node = circle(el, 1);
        drag(el, { x: node.cx, y: node.cy }, { x: 399, y: 1 }, node);
        expect(el.getData()[1]).toEqual({ lon: 6, lat: 6 });
    });

    it('external control places a pin by lon and lat, under a conic projection', async () => {
        const el = await chart([edit.geo.move({ name: 'pin' })], { type: 'conic-conformal', domain: box });
        el.control('pin', 0).set({ lon: 2, lat: 3 });
        const row = el.getData()[0];
        expect(row.lon).toBeCloseTo(2, 4);
        expect(row.lat).toBeCloseTo(3, 4);
        // One of the pair alone: the other comes from the row.
        el.control('pin', 1).set({ lon: -1 });
        expect(el.getData()[1].lon).toBeCloseTo(-1, 4);
        expect(el.getData()[1].lat).toBeCloseTo(5, 4);
    });

    it('the chart reports the columns a map edit writes', async () => {
        const el = await chart([edit.geo.move({ name: 'pin' })]);
        const info = el.edits().find((e) => e.name === 'pin');
        expect(info.type).toBe('geo.move');
        expect(info.channels).toEqual(['lon', 'lat']);
        expect(info.fields).toEqual(['lon', 'lat']);
    });

    it('the chart reads a longitude as a paired scale', async () => {
        const el = await chart([]);
        const lon = el.scale('lon'), lat = el.scale('lat');
        expect([lon.field, lon.paired, lon.kind, lon.invertible]).toEqual(['lon', 'lat', 'continuous', true]);
        const at = { x: lon.encode(3, -4), y: lat.encode(-4, 3) };
        expect(lon.invert(at)).toBeCloseTo(3, 6);
        expect(lat.invert(at)).toBeCloseTo(-4, 6);
        expect(el.scale('fill')).toBeNull();
    });

    it('a map edit keeps the geo scope', () => {
        for (const e of [edit.geo.move(), edit.geo.create(), edit.geo.draw(), edit.geo.brush(), edit.geo.createRect()]) {
            expect(e.scope).toBe('geo');
            expect(e.type.startsWith('geo.')).toBe(true);
            expect(e.channels.length).toBeGreaterThan(0);
        }
    });

    it('geo.move warns about relative mode and stays absolute', async () => {
        const seen = await warningsOf(() => { expect(edit.geo.move({ mode: 'relative' }).mode).toBe('absolute'); });
        expect(seen.some((m) => /geo\.move.*relative/.test(m))).toBe(true);
    });
});

describe('a map line is a row per vertex', () => {
    const trail = (edits, data = []) => mount({
        projection: { type: 'mercator', domain: box },
        schema: { route: { type: 'categorical' }, ...lonLat },
        data,
        marks: [plot.geoLine({ channels: { series: { field: 'route' }, lon: { field: 'lon' }, lat: { field: 'lat' } }, edits })],
    });

    it('geo.draw adds a row per sample and a series per stroke', async () => {
        const el = await trail([edit.geo.draw()]);
        const stroke = (y) => {
            el.emit({ type: 'dragstart', x: 60, y });
            for (let x = 80; x <= 300; x += 20) el.emit({ type: 'drag', x, y });
            el.emit({ type: 'dragend', x: 300, y });
        };
        stroke(100);
        const first = el.getData();
        expect(first.length).toBeGreaterThan(5);
        expect(new Set(first.map((d) => d.route)).size).toBe(1);
        expect(first[first.length - 1].lon).toBeGreaterThan(first[0].lon);
        stroke(200);
        expect(new Set(el.getData().map((d) => d.route)).size).toBe(2);
    });

    it('geo.draw writes what line.draw on lon and lat writes', async () => {
        const rows = [];
        for (const e of [edit.geo.draw(), edit.line.draw({ along: 'lon', value: 'lat', into: 'new', threshold: 24 })]) {
            const el = await trail([e]);
            el.emit({ type: 'dragstart', x: 60, y: 100 });
            for (let x = 80; x <= 300; x += 20) el.emit({ type: 'drag', x, y: 100 + x / 10 });
            el.emit({ type: 'dragend', x: 300, y: 130 });
            rows.push(el.getData());
        }
        expect(rows[0].length).toBeGreaterThan(5);
        expect(rows[0]).toEqual(rows[1]);
    });

    it('a vertex drags with geo.move and shows a handle only when an edit reaches it', async () => {
        const data = [{ route: 'a', lon: -5, lat: -5 }, { route: 'a', lon: 0, lat: 5 }, { route: 'a', lon: 5, lat: -5 }];
        expect(nodesOf(await trail([], data), 'circle').length).toBe(0);
        const el = await trail([edit.geo.move()], data);
        const handles = nodesOf(el, 'circle');
        expect(handles.length).toBe(3);
        const node = handles.find((n) => n.index === 1);
        drag(el, { x: node.cx, y: node.cy }, { x: node.cx, y: node.cy + 40 }, node);
        const after = el.getData();
        expect(after[1].lat).toBeLessThan(5);
        expect(after[0]).toEqual(data[0]);
        expect(after[2]).toEqual(data[2]);
    });

    it('a line drawn from a coordinates cell has no vertex handles', async () => {
        const el = await mount({
            projection: { type: 'mercator', domain: box },
            schema: { coordinates: { type: 'categorical' } },
            data: [{ coordinates: [[-5, -5], [0, 5], [5, -5]] }],
            marks: [plot.geoLine({ channels: { coordinates: { field: 'coordinates', scale: null } }, edits: [edit.cycle({ channels: ['stroke'] })] })],
        });
        expect(nodesOf(el, 'circle').length).toBe(0);
        expect(nodesOf(el, 'path').length).toBe(1);
    });
});

describe('a map box takes brushRect', () => {
    const sides = { west: { type: 'quantitative', domain: [-10, 10] }, east: { type: 'quantitative', domain: [-10, 10] }, south: { type: 'quantitative', domain: [-10, 10] }, north: { type: 'quantitative', domain: [-10, 10] } };
    const boxes = (edits) => mount({
        projection: { type: 'mercator', domain: box },
        schema: sides,
        data: [{ west: -4, east: 2, south: -3, north: 3 }],
        marks: [plot.geoRect({ channels: { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } }, edits })],
    });
    const hit = (el) => nodesOf(el, 'rect').find((n) => n.index === 0);

    it('an edge drag moves that edge, a body drag keeps the size', async () => {
        const el = await boxes([edit.geo.brush()]);
        let r = hit(el);
        drag(el, { x: r.x + r.width - 1, y: r.y + r.height / 2 }, { x: r.x + r.width + 30, y: r.y + r.height / 2 });
        let row = el.getData()[0];
        expect(row.east).toBeGreaterThan(2);
        expect([row.west, row.south, row.north]).toEqual([-4, -3, 3]);
        const width = row.east - row.west;
        r = hit(el);
        drag(el, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: r.x + r.width / 2 - 20, y: r.y + r.height / 2 - 10 });
        row = el.getData()[0];
        expect(row.west).toBeLessThan(-4);
        expect(row.north).toBeGreaterThan(3);
        expect(row.east - row.west).toBeCloseTo(width, 9);
        expect(row.north - row.south).toBeCloseTo(6, 9);
    });

    it('geo.brush writes what brushRect on the four sides writes', async () => {
        const rows = [];
        for (const e of [edit.geo.brush(), edit.brushRect({ channels: ['west', 'east', 'south', 'north'] })]) {
            const el = await boxes([e]);
            const r = hit(el);
            drag(el, { x: r.x + 1, y: r.y + 1 }, { x: r.x - 20, y: r.y - 15 });
            rows.push(el.getData());
        }
        expect(rows[0]).toEqual(rows[1]);
        expect(rows[0][0].west).toBeLessThan(-4);
        expect(rows[0][0].north).toBeGreaterThan(3);
    });

    it('geo.createRect mints a box of the stated size at the pointer', async () => {
        const el = await boxes([edit.geo.createRect({ width: 2, height: 1 })]);
        el.emit({ type: 'click', x: 350, y: 40 });
        const made = el.getData()[1];
        expect(made.east - made.west).toBeCloseTo(2, 9);
        expect(made.north - made.south).toBeCloseTo(1, 9);
        expect(made.west).toBeGreaterThan(2);
    });
});

describe('what a geographic channel accepts', () => {
    const base = { projection: 'mercator', schema: { lon: { type: 'quantitative', domain: [-180, 180] }, lat: { type: 'quantitative', domain: [-80, 80] } }, data: [{ lon: 10, lat: 20 }] };

    it('a { datum } constant places in degrees, without a warning', async () => {
        let el;
        const seen = await warningsOf(async () => {
            el = await mount({ ...base, marks: [plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { datum: 49 } } })] });
        });
        expect(nodesOf(el, 'circle').length).toBe(1);
        expect(seen.filter((m) => /geoPoint/.test(m))).toEqual([]);
    });

    it('a { value } constant still places, and says to write { datum }', async () => {
        let el;
        const seen = await warningsOf(async () => {
            el = await mount({ ...base, marks: [plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { value: 49 } } })] });
        });
        expect(nodesOf(el, 'circle').length).toBe(1);
        expect(seen.some((m) => /\{ datum: 49 \}/.test(m))).toBe(true);
    });

    it('an undeclared channel reads the column of its name, says so, and no edit writes it', async () => {
        let el;
        const seen = await warningsOf(async () => {
            el = await mount({ ...base, marks: [plot.geoPoint({ channels: { lat: { field: 'lat' } }, edits: [edit.geo.move()] })] });
        });
        expect(seen.some((m) => /declares no lon channel/.test(m))).toBe(true);
        const node = nodesOf(el, 'circle')[0];
        drag(el, { x: node.cx, y: node.cy }, { x: node.cx + 30, y: node.cy + 30 }, node);
        const row = el.getData()[0];
        expect(row.lon).toBe(10);
        expect(row.lat).toBeLessThan(20);
        expect(Object.keys(row)).toEqual(['lon', 'lat']);
    });
});
