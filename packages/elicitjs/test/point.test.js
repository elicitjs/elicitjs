// @vitest-environment jsdom
// plot.point: its `shape` option takes only the shapes it draws, and a negative size
// paints no radius.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach, captureWarnings } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('an unknown shape', () => {
    it('warns on point', () => {
        expect(captureWarnings(() => plot.point({ shape: 'rect' })).some((w) => /point\(\{ shape: "rect" \}\)/.test(w))).toBe(true);
        expect(captureWarnings(() => { plot.point({ shape: 'square' }); plot.point({ shape: 'circle' }); plot.point(); })).toEqual([]);
    });
});

describe('point size', () => {
    it('a point never paints a negative radius', async () => {
        const el = await mount({
            schema: { ...xy, s: { type: 'quantitative', domain: [-5, 5] } }, data: [{ x: 1, y: 50, s: -5 }],
            marks: [plot.point({ channels: { ...at, size: { field: 's', scale: null } } })],
        });
        expect(nodesOf(el, 'circle')[0].r).toBe(0);
    });
});
