// @vitest-environment jsdom
// The map edits: edit.geo.createRect places and guards its box, edit.geo.draw takes its defaults.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };
// 15 px to a degree, (0, 0) at the middle of the plot.
const map = { ...frame, projection: { type: 'equirectangular', domain: { type: 'LineString', coordinates: [[-10, -10], [10, 10]] } } };
const sides = (domain) => Object.fromEntries(['west', 'east', 'south', 'north'].map((k) => [k, { type: 'quantitative', ...(domain ? { domain } : {}) }]));
const sideChannels = { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } };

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

describe('edit.geo.createRect keeps its structural guard on `accepts` and leaves `when` to the caller', () => {
    const yes = () => true;
    it('geo.createRect', () => {
        const over = { pointer: { x: 5, y: 5 }, marks: [{ type: 'rect', index: 0, x: 0, y: 0, width: 10, height: 10 }] };
        const e = edit.geo.createRect({ when: yes });
        expect(e.when).toBe(yes);
        expect(e.accepts(over)).toBe(false);
        expect(e.accepts({ pointer: { x: 50, y: 50 }, marks: over.marks })).toBe(true);
        expect(edit.geo.createRect().when).toBeNull();
    });
});

describe('edit.geo.draw takes the edit\'s defaults', () => {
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
});

// A world map at 2 px to a degree: lon -180 at x 0, lat 90 at y 0.
const world = { ...frame, width: 720, height: 360, projection: 'equirectangular' };
const drag = (el, from, to) => {
    el.emit({ type: 'dragstart', x: from.x, y: from.y });
    el.emit({ type: 'drag', x: to.x, y: to.y });
    el.emit({ type: 'dragend', x: to.x, y: to.y });
};
// The box from 170 to 190 is drawn as two pieces: x 0 to 20 (east of the
// antimeridian) and x 700 to 720 (west of it).
const across = (edits, domain) => mount({
    ...world,
    schema: { ...sides(domain), south: { type: 'quantitative' }, north: { type: 'quantitative' } },
    data: [{ west: 170, east: 190, south: -10, north: 10 }],
    marks: [plot.geoRect({ channels: sideChannels, edits })],
});

describe('edit.geo.brush on a box cut at the antimeridian', () => {
    it('a press on the second piece takes that piece\'s edge', async () => {
        const el = across([edit.geo.brush()]);
        await tick();
        drag(el, { x: 701, y: 180 }, { x: 690, y: 180 });
        const row = el.getData()[0];
        expect(row.west).toBeCloseTo(165, 6);
        expect(row.east).toBe(190);
    });

    it('a press on the first piece\'s east edge moves east, still past 180', async () => {
        const el = across([edit.geo.brush()]);
        await tick();
        drag(el, { x: 19, y: 180 }, { x: 30, y: 180 });
        const row = el.getData()[0];
        expect(row.west).toBe(170);
        expect(row.east).toBeCloseTo(195, 6);
    });

    it('the side on the cut is no edge: a press there moves the box', async () => {
        const el = across([edit.geo.brush()]);
        await tick();
        drag(el, { x: 1, y: 180 }, { x: 11, y: 180 });
        const row = el.getData()[0];
        expect(row.west).toBeCloseTo(175, 6);
        expect(row.east).toBeCloseTo(195, 6);
    });
});

describe('a box across the antimeridian on a lon domain of the whole globe', () => {
    const globe = [-180, 180];

    it('moves across it instead of being pushed back', async () => {
        const el = across([edit.geo.brush()], globe);
        await tick();
        drag(el, { x: 710, y: 180 }, { x: 714, y: 180 });
        expect(el.getData()[0]).toMatchObject({ west: 172, east: 192 });
    });

    it('moved wholly past it, west comes back inside the domain', async () => {
        const el = across([edit.geo.brush()], globe);
        await tick();
        drag(el, { x: 10, y: 180 }, { x: 40, y: 180 });
        const row = el.getData()[0];
        expect(row.west).toBeCloseTo(-175, 6);
        expect(row.east).toBeCloseTo(-155, 6);
    });

    it('a new box at the antimeridian crosses it', async () => {
        const el = mount({
            ...world, schema: { ...sides(globe), south: { type: 'quantitative' }, north: { type: 'quantitative' } }, data: [],
            marks: [plot.geoRect({ channels: sideChannels, edits: [edit.geo.createRect()] })],
        });
        await tick();
        el.emit({ type: 'click', x: 716, y: 180 }); // lon 178
        expect(el.getData()[0]).toMatchObject({ west: 173, east: 183 });
        el.emit({ type: 'click', x: 4, y: 100 }); // lon -178
        expect(el.getData()[1]).toMatchObject({ west: 177, east: 187 });
    });

    it('latitude, and a narrower longitude domain, still clamp', async () => {
        const el = mount({
            ...world, schema: sides([-20, 20]), data: [],
            marks: [plot.geoRect({ channels: sideChannels, edits: [edit.geo.createRect()] })],
        });
        await tick();
        el.emit({ type: 'click', x: 2 * (180 + 18), y: 2 * (90 - 19) }); // lon 18, lat 19
        expect(el.getData()[0]).toMatchObject({ west: 10, east: 20, south: 14, north: 20 });
    });
});
