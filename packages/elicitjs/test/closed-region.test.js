// @vitest-environment jsdom
// A closed path: the last vertex joins the first, the inside fills and is the
// hit area. `polygon` is `path({ closed: true })`; on a map it is a geoPolygon
// with lon/lat channels. `line.moveSeries` drags the whole region.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { lineGenerator } from '../src/core/curves.js';
import { ringPolygon } from '../src/core/projection.js';
import { distanceToMark } from '../src/edit/pick.js';
import * as d3 from 'd3';

const tick = () => new Promise((r) => setTimeout(r, 0));
setWarnings(false);

const frame = { width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 } };
const xy = { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } };
const square = () => [{ x: 20, y: 20 }, { x: 60, y: 20 }, { x: 60, y: 60 }, { x: 20, y: 60 }];
const channels = { x: { field: 'x' }, y: { field: 'y' } };

async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    document.body.appendChild(el.dom());
    await tick();
    return el;
}
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
const region = (el) => nodesOf(el, 'path').find((n) => n.points);
async function warningsOf(fn) {
    setWarnings(true);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { await fn(); return spy.mock.calls.map((c) => String(c[0])); } finally { spy.mockRestore(); setWarnings(false); }
}
function stroke(el, from, to) {
    el.emit({ type: 'dragstart', x: from.x, y: from.y });
    el.emit({ type: 'drag', x: to.x, y: to.y });
    el.emit({ type: 'dragend', x: to.x, y: to.y });
}

describe('a closed path', () => {
    it('closes its curve', () => {
        const pts = [[0, 0], [10, 0], [10, 10]];
        expect(lineGenerator('linear', true)(pts).endsWith('Z')).toBe(true);
        expect(lineGenerator('linear')(pts).endsWith('Z')).toBe(false);
        expect(lineGenerator('catmullRom', true)(pts)).toMatch(/C/);
    });

    it('is a filled polygon whose inside is hit', async () => {
        const el = await mount({ schema: xy, data: square(), marks: [plot.path({ closed: true, stroke: '#123456', channels })] });
        const node = region(el);
        expect([node.closed, node.polygon, node.fill, node.fillOpacity]).toEqual([true, true, '#123456', 0.15]);
        // The square spans x 80..240, y 120..240 in a 400 x 300 plot.
        expect(distanceToMark(node, 160, 180)).toBe(0);
        expect(distanceToMark(node, 300, 180)).toBeCloseTo(60, 6);
        // The closing side, from the last vertex back to the first, is part of the outline.
        expect(distanceToMark(node, 80, 180)).toBe(0);
        expect(distanceToMark({ ...node, polygon: false }, 75, 180)).toBeCloseTo(5, 6);
    });

    it('keeps the fill the author gives', async () => {
        const el = await mount({ schema: xy, data: square(), marks: [plot.polygon({ fill: '#ff0000', channels })] });
        expect(region(el).fill).toBe('#ff0000');
        expect(region(el).fillOpacity).toBeUndefined();
    });

    it('an open path still has no fill', async () => {
        const el = await mount({ schema: xy, data: square(), marks: [plot.path({ channels })] });
        expect([region(el).fill, region(el).closed, region(el).polygon]).toEqual(['none', undefined, undefined]);
    });

    it('polygon is path with closed: true', async () => {
        const a = region(await mount({ schema: xy, data: square(), marks: [plot.polygon({ channels })] }));
        const b = region(await mount({ schema: xy, data: square(), marks: [plot.path({ closed: true, channels })] }));
        expect(a).toEqual(b);
    });

    it('says when a curve cannot close', async () => {
        const seen = await warningsOf(() => mount({ schema: xy, data: square(), marks: [plot.polygon({ curve: 'step', channels })] }));
        expect(seen.some((m) => /closed path cannot run the "step" curve/.test(m))).toBe(true);
    });
});

describe('line.moveSeries', () => {
    const two = () => [...square().map((d) => ({ ...d, s: 'a' })), { s: 'b', x: 80, y: 80 }, { s: 'b', x: 95, y: 80 }, { s: 'b', x: 95, y: 95 }];
    const chart = (edits, mark = plot.polygon) => mount({
        schema: { s: { type: 'categorical' }, ...xy }, data: two(),
        marks: [mark({ channels: { series: { field: 's' }, ...channels }, edits })],
    });

    it('moves every vertex of the pressed region and no other', async () => {
        const el = await chart([edit.line.moveSeries()]);
        stroke(el, { x: 160, y: 180 }, { x: 200, y: 150 });
        const rows = el.getData();
        rows.slice(0, 4).forEach((d, i) => {
            expect(d.x).toBeCloseTo(square()[i].x + 10, 9);
            expect(d.y).toBeCloseTo(square()[i].y + 10, 9);
        });
        expect(rows.slice(4)).toEqual(two().slice(4));
    });

    it('a press away from every region does nothing', async () => {
        const el = await chart([edit.line.moveSeries()]);
        stroke(el, { x: 20, y: 20 }, { x: 60, y: 60 });
        expect(el.getData()).toEqual(two());
    });

    it('holds each vertex inside the domain, and a drag back restores the shape', async () => {
        const el = await chart([edit.line.moveSeries()]);
        // Out past the left edge and back, in one stroke.
        el.emit({ type: 'dragstart', x: 160, y: 180 });
        el.emit({ type: 'drag', x: 0, y: 180 });
        el.emit({ type: 'drag', x: 160, y: 180 });
        el.emit({ type: 'dragend', x: 160, y: 180 });
        el.getData().forEach((d, i) => { expect(d.x).toBeCloseTo(two()[i].x, 9); expect(d.y).toBeCloseTo(two()[i].y, 9); });
        // Released past the edge, each vertex stops at the domain.
        stroke(el, { x: 160, y: 180 }, { x: 0, y: 180 });
        el.getData().slice(0, 4).forEach((d, i) => expect(d.x).toBeCloseTo([0, 20, 20, 0][i], 9));
    });

    it('is one undo step', async () => {
        const el = await chart([edit.line.moveSeries()]);
        stroke(el, { x: 160, y: 180 }, { x: 200, y: 150 });
        el.undo();
        expect(el.getData()).toEqual(two());
    });

    it('grabs an open line by its stroke', async () => {
        const el = await chart([edit.line.moveSeries()], plot.path);
        // On the square's top side (y = 60 -> 120 px), not inside a region.
        stroke(el, { x: 160, y: 120 }, { x: 160, y: 150 });
        el.getData().slice(0, 4).forEach((d, i) => expect(d.y).toBeCloseTo([10, 10, 50, 50][i], 9));
        // The middle of the open square is not on the line.
        stroke(el, { x: 160, y: 210 }, { x: 200, y: 210 });
        el.getData().slice(0, 4).forEach((d, i) => expect(d.x).toBeCloseTo([20, 60, 60, 20][i], 9));
    });

    it('leaves a vertex press to move', async () => {
        const el = await chart([edit.move({ channels: ['x', 'y'] }), edit.line.moveSeries()]);
        const node = nodesOf(el, 'circle').find((n) => n.index === 2);
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: node.cx + 40, y: node.cy });
        el.emit({ type: 'dragend', node, x: node.cx + 40, y: node.cy });
        const rows = el.getData();
        expect(rows[2].x).toBe(70);
        expect(rows.filter((_, i) => i !== 2)).toEqual(two().filter((_, i) => i !== 2));
    });
});

describe('a region on a map', () => {
    const box = { type: 'LineString', coordinates: [[-10, -10], [10, 10]] };
    const lonLat = { lon: { type: 'quantitative', domain: [-10, 10] }, lat: { type: 'quantitative', domain: [-10, 10] } };
    const ring = () => [{ lon: -4, lat: -4 }, { lon: 4, lat: -4 }, { lon: 4, lat: 4 }, { lon: -4, lat: 4 }];
    const map = (mark) => mount({ projection: { type: 'mercator', domain: box }, schema: lonLat, data: ring(), marks: [mark] });
    const geo = { lon: { field: 'lon' }, lat: { field: 'lat' } };

    it('a ring is wound so its inside is the small side, either way round', () => {
        const coords = ring().map((d) => [d.lon, d.lat]);
        for (const c of [coords, coords.slice().reverse()]) {
            const polygon = ringPolygon(c);
            expect(d3.geoArea(polygon)).toBeLessThan(1);
            expect(polygon.coordinates[0].length).toBe(5);
        }
    });

    it('geoPolygon with lon and lat is a closed geoLine', async () => {
        const a = region(await map(plot.geoPolygon({ channels: geo })));
        const b = region(await map(plot.geoLine({ closed: true, channels: geo })));
        expect(a).toEqual(b);
        expect([a.closed, a.polygon, a.fillOpacity]).toEqual([true, true, 0.15]);
        expect(a.d.endsWith('Z')).toBe(true);
        expect(distanceToMark(a, 200, 150)).toBe(0);
    });

    it('geoPolygon with a geometry channel still draws GeoJSON', async () => {
        const el = await mount({
            projection: { type: 'mercator', domain: box }, schema: { geometry: { type: 'categorical' } },
            data: [{ geometry: ringPolygon(ring().map((d) => [d.lon, d.lat])) }],
            marks: [plot.geoPolygon({ channels: { geometry: { field: 'geometry', scale: null } } })],
        });
        const node = nodesOf(el, 'path')[0];
        expect(node.index).toBe(0);
        // The outline the pick layer reads.
        expect(Array.isArray(node.points) && node.points.length > 2).toBe(true);
    });

    it('geo.moveSeries writes what line.moveSeries on lon and lat writes', async () => {
        const out = [];
        for (const e of [edit.geo.moveSeries(), edit.line.moveSeries({ channels: ['lon', 'lat'] })]) {
            const el = await map(plot.geoPolygon({ channels: geo, edits: [e] }));
            stroke(el, { x: 200, y: 150 }, { x: 230, y: 130 });
            out.push(el.getData());
        }
        expect(out[0]).toEqual(out[1]);
        expect(out[0].every((d, i) => d.lon > ring()[i].lon && d.lat > ring()[i].lat)).toBe(true);
        // The region keeps its width in degrees: mercator is linear in longitude.
        expect(out[0][1].lon - out[0][0].lon).toBeCloseTo(8, 6);
    });

    it('a vertex drags with geo.move beside geo.moveSeries', async () => {
        const el = await map(plot.geoPolygon({ channels: geo, edits: [edit.geo.move(), edit.geo.moveSeries()] }));
        const handles = nodesOf(el, 'circle');
        expect(handles.length).toBe(4);
        const node = handles.find((n) => n.index === 0);
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: node.cx - 20, y: node.cy });
        el.emit({ type: 'dragend', node, x: node.cx - 20, y: node.cy });
        const rows = el.getData();
        expect(rows[0].lon).toBeLessThan(-4);
        expect(rows.slice(1)).toEqual(ring().slice(1));
    });
});
