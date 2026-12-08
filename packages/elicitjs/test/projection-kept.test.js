// @vitest-environment jsdom
// A declared projection is made once per plot size and map window, and the
// basemap projects its shapes once per projection, not on every frame.
import { describe, it, expect, afterEach } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, edit } from '../src/index.js';
import { createViewProjection } from '../src/core/projection.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); });

const square = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]].reverse()] } };
const dims = { width: 300, height: 200 };

describe('a declared projection is kept between frames', () => {
    it('the same option, size and window give the same projection', () => {
        const opt = { type: 'mercator', domain: square };
        const a = createViewProjection(opt, dims, null);
        expect(createViewProjection(opt, { ...dims }, null)).toBe(a);
        expect(createViewProjection('mercator', dims, null)).toBe(createViewProjection('mercator', dims, null));
    });

    it('a new size or window gives a new one', () => {
        const opt = { type: 'mercator', domain: square };
        const a = createViewProjection(opt, dims, null);
        const wide = createViewProjection(opt, { width: 600, height: 200 }, null);
        expect(wide).not.toBe(a);
        expect(wide.apply([10, 5])[0]).not.toBeCloseTo(a.apply([10, 5])[0], 3);
        const win = { lon: [2, 6], lat: [2, 6] };
        const zoomed = createViewProjection(opt, dims, win);
        expect(zoomed).not.toBe(a);
        expect(createViewProjection(opt, dims, { lon: [2, 6], lat: [2, 6] })).toBe(zoomed);
        expect(createViewProjection(opt, dims, { lon: [3, 6], lat: [2, 6] })).not.toBe(zoomed);
        // The first is still right when asked again.
        expect(createViewProjection(opt, dims, null).apply([10, 5])).toEqual(a.apply([10, 5]));
    });

    it('a live d3 projection is read every time', () => {
        const live = d3.geoMercator().fitSize([300, 200], square);
        const before = createViewProjection(live, dims, null).apply([5, 5]);
        live.translate([0, 0]);
        const after = createViewProjection(live, dims, null).apply([5, 5]);
        expect(after[0]).not.toBeCloseTo(before[0], 3);
    });
});

describe('the basemap projects once per projection', () => {
    async function map(projection) {
        let calls = 0;
        // Count how often the geometry is read: d3 streams its coordinates.
        const coordinates = square.geometry.coordinates;
        const geometry = { type: 'Polygon', get coordinates() { calls++; return coordinates; } };
        const el = Elicit({
            width: 300, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 }, motion: false, projection,
            schema: { lon: { type: 'quantitative' }, lat: { type: 'quantitative' } },
            data: [{ lon: 5, lat: 5 }],
            marks: [
                plot.geoBasemap({ geojson: { type: 'Feature', properties: {}, geometry } }),
                plot.geoPoint({ channels: { lon: { field: 'lon' }, lat: { field: 'lat' } }, edits: [edit.geo.move()] }),
            ],
        });
        document.body.appendChild(el.dom());
        mounted.push(el);
        await tick();
        return { el, calls: () => calls };
    }

    it('a redraw of the same map reads the shapes no more', async () => {
        const { el, calls } = await map({ type: 'mercator', domain: square });
        const d = el.dom().querySelector('path').getAttribute('d');
        const drawn = calls();
        expect(drawn).toBeGreaterThan(0);
        el.setData([{ lon: 6, lat: 6 }]);
        el.setData([{ lon: 7, lat: 7 }]);
        await tick();
        expect(calls()).toBe(drawn);
        expect(el.dom().querySelector('path').getAttribute('d')).toBe(d);
    });

    it('a live d3 projection is drawn again each frame', async () => {
        const live = d3.geoMercator().fitSize([300, 200], square);
        const { el, calls } = await map(live);
        const d = el.dom().querySelector('path').getAttribute('d');
        const drawn = calls();
        live.translate([20, 20]);
        el.setData([{ lon: 6, lat: 6 }]);
        await tick();
        expect(calls()).toBeGreaterThan(drawn);
        expect(el.dom().querySelector('path').getAttribute('d')).not.toBe(d);
    });
});
