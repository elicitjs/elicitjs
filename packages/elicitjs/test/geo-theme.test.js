// @vitest-environment jsdom
// The geo marks take their default colours from the theme, so the `dark` theme's
// lines, boxes and basemap outlines stand out from its slate background.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { resolveTheme } from '../src/core/theme.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); }); setWarnings(true); });

const box = { type: 'LineString', coordinates: [[-10, -10], [10, 10]] };
const land = { type: 'Polygon', coordinates: [[[-8, -8], [8, -8], [8, 8], [-8, 8], [-8, -8]]] };
const sides = { west: { field: 'west' }, east: { field: 'east' }, south: { field: 'south' }, north: { field: 'north' } };

/** Mount a small map with every themed geo mark, and return its scene by mark. */
async function map(theme, rectOptions = {}) {
    const el = Elicit({
        width: 300, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        projection: { type: 'mercator', domain: box },
        ...(theme ? { theme } : {}),
        data: [{ lon: -5, lat: -5, west: -4, east: 4, south: -3, north: 3, coordinates: [[-6, 6], [6, 6]] }, { lon: 5, lat: 5 }],
        marks: [
            plot.geoBasemap({ id: 'base', geojson: land }),
            plot.geoLine({ id: 'trail', channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } }),
            plot.geoLine({ id: 'cell', channels: { coordinates: { field: 'coordinates' } } }),
            plot.geoRect({ id: 'box', channels: sides, ...rectOptions }),
        ],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    // The drawn node of the first path each mark draws.
    const path = (mark) => [...el.dom().querySelectorAll('path')].map((n) => /** @type {any} */ (n).__data__)
        .find((d) => d && d.featureId === mark);
    return { el, path, theme: resolveTheme(theme) };
}

describe('geo marks follow the theme', () => {
    it('the dark theme draws lines, boxes and outlines in its own colours', async () => {
        const { path, theme } = await map('dark');
        expect(path('trail').stroke).toBe(theme.accent);
        expect(path('cell').stroke).toBe(theme.accent);
        expect(path('box').stroke).toBe(theme.accent);
        expect(path('box').fill).toBe(theme.accent);
        expect(path('box').fillOpacity).toBe(0.2);
        expect(path('base').stroke).toBe(theme.muted);
    });

    it('the default theme keeps the box tint', async () => {
        const { path } = await map(null);
        expect(path('box').fill).toBe('#2563eb');
        expect(path('box').fillOpacity).toBe(0.2);
    });

    it("an author's box fill is drawn as given, with no tint added", async () => {
        const { path } = await map('dark', { fill: 'rgba(80, 174, 183, 0.18)' });
        expect(path('box').fill).toBe('rgba(80, 174, 183, 0.18)');
        expect(path('box').fillOpacity ?? 1).toBe(1);
    });
});
