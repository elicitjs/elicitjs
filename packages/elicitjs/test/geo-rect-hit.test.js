// @vitest-environment jsdom
// A geoRect is a lon/lat box: its edges run along parallels and meridians, and it
// is hit where it is drawn. West lies west of east; a pair swapped by more than
// half the globe is warned about, since the box across the antimeridian is written
// with east past 180.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, onWarning, setWarnings } from '../src/index.js';
import { parsePath, flatten } from '../src/plot/shapes.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); }); setWarnings(true); });

const frame = { width: 600, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 } };

/** Mount a world Mercator map; returns the chart and the warning records. */
async function map(spec) {
    const seen = [];
    const off = onWarning((w) => seen.push(w));
    const el = Elicit({ ...frame, projection: 'mercator', ...spec });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    off();
    return { el, seen };
}
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => /** @type {any} */ (n).__data__).filter(Boolean);
/** The drawn path's points, in pixels. */
const drawnPoints = (d) => flatten(parsePath(d) || []).flat();
const boundsOf = (pts) => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

const sides = {
    west: { type: 'quantitative' }, east: { type: 'quantitative' },
    south: { type: 'quantitative' }, north: { type: 'quantitative' },
};
const sideChannels = { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } };

describe('geoRect', () => {
    it('hits the box it draws, under Mercator', async () => {
        const { el } = await map({
            schema: sides,
            data: [{ west: -60, east: 60, south: 40, north: 70 }],
            marks: [plot.geoRect({ channels: sideChannels, edits: [edit.geo.brush()] })],
        });
        const ring = nodesOf(el, 'path').find((n) => n.index === 0);
        const rect = nodesOf(el, 'rect').find((n) => n.index === 0);
        const b = boundsOf(drawnPoints(ring.d));
        expect(b.x0).toBeCloseTo(rect.x, 0);
        expect(b.x1).toBeCloseTo(rect.x + rect.width, 0);
        expect(b.y0).toBeCloseTo(rect.y, 0);
        expect(b.y1).toBeCloseTo(rect.y + rect.height, 0);
    });

    it('warns when west lies east of east by more than half the globe', async () => {
        const { el, seen } = await map({
            schema: sides,
            data: [{ west: 170, east: -170, south: -10, north: 10 }],
            marks: [plot.geoRect({ channels: sideChannels })],
        });
        expect(seen.map((w) => w.code)).toContain('invalid-value');
        // Still drawn, as the box between the two edges.
        expect(nodesOf(el, 'rect').filter((n) => n.index === 0).length).toBe(1);
    });

    it('draws a box dragged inside out by a little without a warning', async () => {
        const { seen } = await map({
            schema: sides,
            data: [{ west: 10, east: 4, south: -10, north: 10 }],
            marks: [plot.geoRect({ channels: sideChannels })],
        });
        expect(seen.map((w) => w.code)).not.toContain('invalid-value');
    });

    it('a box written across the antimeridian (east past 180) is hit only where it is drawn', async () => {
        const { el } = await map({
            schema: sides,
            data: [{ west: 170, east: 190, south: -10, north: 10 }],
            marks: [plot.geoRect({ channels: sideChannels })],
        });
        const rects = nodesOf(el, 'rect').filter((n) => n.index === 0);
        expect(rects.length).toBeGreaterThan(0);
        // The middle of the map (lon 0) is not inside the box.
        const centre = { x: frame.width / 2, y: frame.height / 2 };
        const inside = rects.some((r) => centre.x >= r.x && centre.x <= r.x + r.width && centre.y >= r.y && centre.y <= r.y + r.height);
        expect(inside).toBe(false);
        // Each rect covers less than a tenth of the map's width (the box is 20 degrees).
        for (const r of rects) expect(r.width).toBeLessThan(frame.width / 10);
    });
});
