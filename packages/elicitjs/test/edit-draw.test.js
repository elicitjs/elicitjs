// @vitest-environment jsdom
// A draw edit beside other edits on one mark: a press on what the mark draws goes to
// the other edit, a press on open space draws.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

const box = { type: 'LineString', coordinates: [[-10, -10], [10, 10]] };
const lonLat = { lon: { type: 'quantitative', domain: [-10, 10] }, lat: { type: 'quantitative', domain: [-10, 10] } };
const geo = (key) => ({ series: { field: key }, lon: { field: 'lon' }, lat: { field: 'lat' } });
const handles = (el) => [...el.dom().querySelectorAll('circle')].map((c) => c.__data__).filter((d) => d && d.index != null);
// A plane stroke: the pointer path only, as the raised plane reports it.
const stroke = (el, from, to, steps = 12) => {
    el.emit({ type: 'dragstart', ...from });
    for (let i = 1; i <= steps; i++) el.emit({ type: 'drag', x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
    el.emit({ type: 'dragend', ...to });
};

describe('geo.draw beside geo.move on a map line', () => {
    it('a press on a vertex of a drawn line moves that vertex and adds no row', async () => {
        const el = mount({
            projection: { type: 'mercator', domain: box }, motion: false,
            schema: { route: { type: 'categorical' }, ...lonLat },
            data: [],
            marks: [plot.geoLine({ handleSize: 4, channels: geo('route'), edits: [edit.geo.draw(), edit.geo.move()] })],
        });
        await tick();
        stroke(el, { x: 60, y: 120 }, { x: 320, y: 180 });
        await tick();
        const drawn = el.getData();
        expect(drawn.length).toBeGreaterThanOrEqual(4);
        const knot = handles(el).find((h) => h.index === 1);
        stroke(el, { x: knot.cx, y: knot.cy }, { x: knot.cx, y: knot.cy - 25 }, 8);
        const moved = el.getData();
        expect(moved.length).toBe(drawn.length);
        expect(moved[1].lat).toBeGreaterThan(drawn[1].lat + 0.001);
    });
});

describe('geo.draw({ when: when.far }) beside geo.moveSeries on a map region', () => {
    it('a drag on open map, away from the region, draws a second region', async () => {
        const el = mount({
            projection: { type: 'mercator', domain: box }, motion: false,
            schema: { area: { type: 'categorical', domain: ['a'], open: true }, ...lonLat },
            data: [{ area: 'a', lon: 2, lat: 2 }, { area: 'a', lon: 6, lat: 2 }, { area: 'a', lon: 6, lat: 6 }, { area: 'a', lon: 2, lat: 6 }],
            marks: [plot.geoPolygon({ handleSize: 5, channels: geo('area'), edits: [edit.geo.move(), edit.geo.moveSeries(), edit.geo.draw({ when: edit.when.far })] })],
        });
        await tick();
        const before = el.getData();
        stroke(el, { x: 30, y: 260 }, { x: 120, y: 230 }, 24);
        const after = el.getData();
        expect(after.length).toBeGreaterThanOrEqual(before.length + 6);
        expect(new Set(after.map((d) => d.area)).size).toBe(2);
        expect(after.slice(0, 4)).toEqual(before);
    });
});
