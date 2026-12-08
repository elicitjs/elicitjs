// @vitest-environment jsdom
// A tile view has a ceiling on how many tiles it asks for. A `minZoom` far past
// what the view needs falls back to the deepest zoom under the ceiling, and says so.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';
import { createProjection } from '../src/core/projection.js';
import { tileCover } from '../src/core/tiles.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); }); setWarnings(true); });

/** A world map with one geoTile, its image nodes and the warning records it raised. */
async function world(tileOptions, size = { width: 800, height: 600 }) {
    const seen = [];
    const off = onWarning((w) => seen.push(w));
    const el = Elicit({
        ...size, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        projection: 'mercator',
        data: [],
        marks: [plot.geoTile({ attribution: null, ...tileOptions })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    off();
    // Each tile's zoom, read off its url (`…/{z}/{x}/{y}.png`).
    const images = [...el.dom().querySelectorAll('image')].map((n) => Number((n.getAttribute('href') || '').split('/').slice(-3)[0]));
    return { images, seen };
}

describe('geoTile caps the tiles a view asks for', () => {
    it('minZoom 8 on a world view stays under the cap and warns once, naming minZoom', async () => {
        const { images, seen } = await world({ minZoom: 8 });
        expect(images.length).toBeGreaterThan(0);
        expect(images.length).toBeLessThanOrEqual(512);
        const degraded = seen.filter((w) => w.code === 'degraded-drawing');
        expect(degraded.length).toBe(1);
        expect(degraded[0].message).toMatch(/minZoom/);
    });

    it('falls back to the deepest zoom that fits', () => {
        const projection = createProjection('mercator', { width: 800, height: 600 });
        const capped = /** @type {any} */ (tileCover(projection, 800, 600, { minZoom: 8 }));
        const deeper = /** @type {any} */ (tileCover(projection, 800, 600, { minZoom: capped.z + 1, maxZoom: capped.z + 1 }));
        expect(capped.tiles.length).toBeLessThanOrEqual(512);
        // One zoom deeper would pass the cap (and itself fall back to this one).
        expect(deeper.z).toBe(capped.z);
        expect(capped.z).toBeGreaterThan(2);
    });

    it('a full-screen view at its natural zoom is drawn as asked, with no warning', async () => {
        const { images, seen } = await world({}, { width: 3840, height: 2160 });
        const natural = Math.round(Math.log2((2 * Math.PI * createProjection('mercator', { width: 3840, height: 2160 }).raw.scale()) / 256));
        expect(images.length).toBeGreaterThan(0);
        expect(images.every((z) => z === natural)).toBe(true);
        expect(seen.filter((w) => w.code === 'degraded-drawing')).toEqual([]);
    });
});
