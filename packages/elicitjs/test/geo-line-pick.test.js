// @vitest-environment jsdom
// A geoLine trail is picked along the line it draws (great circles, cut at the
// antimeridian), not along straight segments between its vertices.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';
import { distanceToMark } from '../src/edit/pick.js';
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

describe('geoLine, row form', () => {
    const trail = (rows) => map({
        schema: { lon: { type: 'quantitative' }, lat: { type: 'quantitative' } },
        data: rows,
        marks: [plot.geoLine({ channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } })],
    });

    it('is picked along the great circle it draws', async () => {
        const { el } = await trail([{ lon: -60, lat: 50 }, { lon: 60, lat: 50 }]);
        const lines = nodesOf(el, 'path').filter((n) => n.series !== undefined);
        expect(lines.length).toBeGreaterThan(0);
        // The drawn line's highest point bows north of the two vertices.
        const apex = drawnPoints(lines.map((n) => n.d).join('')).reduce((a, p) => (p[1] < a[1] ? p : a));
        const near = Math.min(...lines.map((n) => distanceToMark(n, apex[0], apex[1])));
        expect(near).toBeLessThan(1);
    });

    it('is not picked across the map where a line over the antimeridian is not drawn', async () => {
        const { el } = await trail([{ lon: 170, lat: 0 }, { lon: -170, lat: 0 }]);
        const lines = nodesOf(el, 'path').filter((n) => n.series !== undefined);
        expect(lines.length).toBeGreaterThan(0);
        const near = Math.min(...lines.map((n) => distanceToMark(n, frame.width / 2, frame.height / 2)));
        expect(near).toBeGreaterThan(50);
    });
});
