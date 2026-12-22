// CSS filters by pixel, for a browser whose 2D context has none (renderers/canvas/filter.js).
import { describe, it, expect } from 'vitest';
import { filterPixels } from '../src/renderers/canvas/filter.js';

/** Run a filter over a row of pixels. */
function run(filter, pixels, w = pixels.length, h = 1) {
    const data = Uint8ClampedArray.from(pixels.flat());
    const ctx = { getImageData: () => ({ data }), putImageData: () => {} };
    filterPixels(/** @type {any} */ (ctx), filter, w, h);
    return Array.from({ length: pixels.length }, (_, i) => [...data.slice(i * 4, i * 4 + 4)]);
}

describe('filterPixels', () => {
    it('runs the colour functions as CSS does', () => {
        const px = [[200, 100, 50, 255]];
        expect(run('brightness(0.5)', px)).toEqual([[100, 50, 25, 255]]);
        expect(run('brightness(150%)', px)).toEqual([[255, 150, 75, 255]]);
        expect(run('contrast(0)', px)[0].slice(0, 3).every((v) => Math.abs(v - 128) <= 1)).toBe(true);
        expect(run('invert(1)', px)).toEqual([[55, 155, 205, 255]]);
        expect(run('saturate(1)', px)).toEqual(px);
        expect(run('hue-rotate(360deg)', px)).toEqual(px);
        const [r, g, b] = run('grayscale(1)', px)[0];
        expect([g, b]).toEqual([r, r]);
    });

    it('runs a list in order, and leaves a clear pixel and an unknown function alone', () => {
        expect(run('brightness(0.5) invert(1)', [[200, 100, 50, 255]])).toEqual([[155, 205, 230, 255]]);
        expect(run('invert(1)', [[0, 0, 0, 0]])).toEqual([[0, 0, 0, 0]]);
        expect(run('url(#x)', [[1, 2, 3, 255]])).toEqual([[1, 2, 3, 255]]);
    });

    it('blurs without darkening the edge: a clear pixel lends no colour', () => {
        const row = Array.from({ length: 21 }, (_, i) => (i > 6 && i < 14 ? [200, 100, 50, 255] : [0, 0, 0, 0]));
        const out = run('blur(2px)', row);
        expect(out[6][3]).toBeGreaterThan(0);
        expect(out[6][3]).toBeLessThan(255);
        expect(Math.abs(out[6][0] - 200)).toBeLessThanOrEqual(3);
        expect(out[0][3]).toBe(0);
    });

    it('leaves a canvas it may not read as it is', () => {
        const ctx = { getImageData: () => { throw new Error('tainted'); }, putImageData: () => { throw new Error('wrote'); } };
        expect(() => filterPixels(/** @type {any} */ (ctx), 'invert(1)', 1, 1)).not.toThrow();
    });
});
