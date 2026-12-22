// @vitest-environment jsdom
// Zoom and pan on a map: `edit.view.zoom()` / `edit.view.pan()` write the lon and
// lat domains, and the projection moves to show that window.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

setWarnings(false);

const W = 400, H = 300;
const box = {
    type: 'Polygon',
    coordinates: [[[-123.3, 49.2], [-123.3, 49.35], [-123.0, 49.35], [-123.0, 49.2], [-123.3, 49.2]]],
};
function map(extra = {}, zoom = {}, schema = {}) {
    const el = Elicit({
        width: W, height: H, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        projection: { type: 'mercator', domain: box },
        schema: { lon: { type: 'quantitative', ...schema.lon }, lat: { type: 'quantitative', ...schema.lat } },
        data: [{ lon: -123.12, lat: 49.28 }, { lon: -123.2, lat: 49.25 }],
        view: { edits: [edit.view.zoom({ factor: 2, ...zoom }), edit.view.pan()] },
        marks: [plot.geoPoint({ size: 6, channels: { lon: { field: 'lon' }, lat: { field: 'lat' } }, edits: [edit.geo.move()] })],
        ...extra,
    });
    attach(el);
    return el;
}
const pins = (el) => [...el.dom().querySelectorAll('circle.mark')].map((n) => n.__data__);
const zoomIn = (el, x, y) => el.emit({ type: 'wheel', x, y, deltaY: -100, rawEvent: {} });
const zoomOut = (el, x, y) => el.emit({ type: 'wheel', x, y, deltaY: 100, rawEvent: {} });

describe('view zoom on a map', () => {
    it('zooms about the pointer and writes the lon and lat domains', async () => {
        const el = map();
        await tick();
        const [a0, b0] = pins(el);
        expect(el.getSchema().lon.domain).toBeUndefined();
        zoomIn(el, a0.cx, a0.cy);
        const [a1, b1] = pins(el);
        // The pin under the pointer stays; the other is twice as far.
        expect(a1.cx).toBeCloseTo(a0.cx, 3);
        expect(a1.cy).toBeCloseTo(a0.cy, 3);
        expect(b1.cx - a1.cx).toBeCloseTo((b0.cx - a0.cx) * 2, 3);
        expect(b1.cy - a1.cy).toBeCloseTo((b0.cy - a0.cy) * 2, 3);
        const { lon, lat } = el.getSchema();
        expect(lon.domain[1] - lon.domain[0]).toBeGreaterThan(0);
        expect(lat.domain[1] - lat.domain[0]).toBeGreaterThan(0);
        // Sizes stay.
        expect(a1.r).toBeCloseTo(a0.r, 6);
    });

    it('undo takes the view back, and setDomain(null) resets it', async () => {
        const el = map();
        await tick();
        const [a0] = pins(el);
        zoomIn(el, 100, 100);
        expect(pins(el)[0].cx).not.toBeCloseTo(a0.cx, 1);
        el.undo();
        expect(pins(el)[0].cx).toBeCloseTo(a0.cx, 6);
        expect(el.getSchema().lon.domain).toBeUndefined();

        zoomIn(el, 100, 100);
        expect(el.setDomain('lon', null)).toBe(true);
        expect(el.setDomain('lat', null)).toBe(true);
        expect(pins(el)[0].cx).toBeCloseTo(a0.cx, 6);
    });

    it('pans with the pointer', async () => {
        const el = map();
        await tick();
        const [a0] = pins(el);
        el.emit({ type: 'dragstart', x: 20, y: 20, rawEvent: {} });
        el.emit({ type: 'drag', x: 50, y: 35, rawEvent: {} });
        el.emit({ type: 'dragend', x: 50, y: 35, rawEvent: {} });
        const [a1] = pins(el);
        expect(a1.cx - a0.cx).toBeCloseTo(30, 2);
        expect(a1.cy - a0.cy).toBeCloseTo(15, 2);
    });

    it('stops at max and min', async () => {
        const el = map({}, { max: 4, min: 0.5 });
        await tick();
        const [a0, b0] = pins(el);
        for (let i = 0; i < 5; i++) zoomIn(el, a0.cx, a0.cy);
        let [a, b] = pins(el);
        expect((b.cx - a.cx) / (b0.cx - a0.cx)).toBeCloseTo(4, 3);
        for (let i = 0; i < 8; i++) zoomOut(el, a0.cx, a0.cy);
        [a, b] = pins(el);
        expect((b.cx - a.cx) / (b0.cx - a0.cx)).toBeCloseTo(0.5, 3);
    });

    it('a declared domain is the widest view, and still limits a pin before any zoom', async () => {
        const el = map({}, {}, { lon: { domain: [-123.3, -123.0] }, lat: { domain: [49.2, 49.35] } });
        await tick();
        const [a0] = pins(el);
        zoomOut(el, 200, 150);
        // Nothing wider than the declared window.
        expect(pins(el)[0].cx).toBeCloseTo(a0.cx, 3);
        expect(el.getSchema().lon.domain).toEqual([-123.3, -123.0]);
    });

    it('a pin drag at zoom lands under the pointer', async () => {
        const el = map();
        await tick();
        const [a0] = pins(el);
        zoomIn(el, a0.cx, a0.cy);
        const node = pins(el)[0];
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy, rawEvent: {} });
        el.emit({ type: 'drag', node, x: node.cx + 20, y: node.cy + 10, rawEvent: {} });
        el.emit({ type: 'dragend', node, x: node.cx + 20, y: node.cy + 10, rawEvent: {} });
        const moved = pins(el)[0];
        expect(moved.cx).toBeCloseTo(node.cx + 20, 3);
        expect(moved.cy).toBeCloseTo(node.cy + 10, 3);
    });
});

describe('magnify on a map', () => {
    it('scales a pin with the view and keeps it under the pointer', async () => {
        const el = map({}, { mode: 'magnify' });
        await tick();
        const [a0, b0] = pins(el);
        zoomIn(el, a0.cx, a0.cy);
        const [a1, b1] = pins(el);
        expect(a1.r).toBeCloseTo(a0.r * 2, 4);
        expect(a1.cx).toBeCloseTo(a0.cx, 3);
        expect(b1.cx - a1.cx).toBeCloseTo((b0.cx - a0.cx) * 2, 3);
        expect(b1.cy - a1.cy).toBeCloseTo((b0.cy - a0.cy) * 2, 3);
        el.undo();
        expect(pins(el)[0].r).toBeCloseTo(a0.r, 6);
    });

    it('a pin drag at zoom lands under the pointer', async () => {
        const el = map({}, { mode: 'magnify' });
        await tick();
        const [a0] = pins(el);
        zoomIn(el, a0.cx, a0.cy);
        const node = pins(el)[0];
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy, rawEvent: {} });
        el.emit({ type: 'drag', node, x: node.cx + 20, y: node.cy + 10, rawEvent: {} });
        el.emit({ type: 'dragend', node, x: node.cx + 20, y: node.cy + 10, rawEvent: {} });
        const moved = pins(el)[0];
        expect(moved.cx).toBeCloseTo(node.cx + 20, 3);
        expect(moved.cy).toBeCloseTo(node.cy + 10, 3);
    });

    it('a pan alone keeps sizes', async () => {
        const el = map({}, { mode: 'magnify' });
        await tick();
        const [a0] = pins(el);
        el.emit({ type: 'dragstart', x: 20, y: 20, rawEvent: {} });
        el.emit({ type: 'drag', x: 50, y: 35, rawEvent: {} });
        el.emit({ type: 'dragend', x: 50, y: 35, rawEvent: {} });
        const [a1] = pins(el);
        expect(a1.r).toBeCloseTo(a0.r, 6);
        expect(a1.cx - a0.cx).toBeCloseTo(30, 2);
    });
});

describe('chart.view on a map', () => {
    it('zooms, pans, reads level and resets a projected map in single undo steps', async () => {
        const el = map({}, { max: 4 });
        await tick();
        const [a0] = pins(el);
        expect(el.view.get().level).toBeCloseTo(1, 5);
        expect(el.view.get().zoomed).toBe(false);

        expect(el.view.zoomBy(2, { x: a0.cx, y: a0.cy })).toBe(true);
        const afterZoom = el.view.get();
        expect(afterZoom.level).toBeCloseTo(2, 2);
        expect(afterZoom.zoomed).toBe(true);
        expect(pins(el)[0].cx).toBeCloseTo(a0.cx, 2);
        expect(pins(el)[0].cy).toBeCloseTo(a0.cy, 2);

        const [a1] = pins(el);
        expect(el.view.panBy(30, 15)).toBe(true);
        expect(pins(el)[0].cx - a1.cx).toBeCloseTo(30, 1);
        expect(pins(el)[0].cy - a1.cy).toBeCloseTo(15, 1);

        expect(el.view.reset()).toBe(true);
        expect(el.view.get().level).toBeCloseTo(1, 5);
        expect(el.view.get().zoomed).toBe(false);
        expect(el.view.reset()).toBe(false);
    });
});
