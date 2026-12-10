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

describe('edit.geo.createRect keeps its own guard under a caller\'s `when`', () => {
    const yes = () => true;
    it('geo.createRect', () => {
        const over = { pointer: { x: 5, y: 5 }, marks: [{ type: 'rect', index: 0, x: 0, y: 0, width: 10, height: 10 }] };
        expect(edit.geo.createRect({ when: yes }).when(over)).toBe(false);
        expect(edit.geo.createRect({ when: yes }).when({ pointer: { x: 50, y: 50 }, marks: over.marks })).toBe(true);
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
