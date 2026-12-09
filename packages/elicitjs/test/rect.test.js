// @vitest-environment jsdom
// plot.rect: a rect pinned to a value axis needs a continuous one, and width and height
// may be functions of the row.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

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
/** Mount with warnings on; returns the chart and what was warned. */
async function mountWarned(spec) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try {
        const el = await mount(spec);
        return { el, seen };
    } finally {
        console.warn = orig;
        setWarnings(false);
    }
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a rect forced to a value axis', () => {
    const schema = { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } };
    const channels = { x: { field: 'c' }, y: { field: 'd' } };
    it('warns when that axis is a band', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rectY({ channels })] });
        expect(seen.some((w) => /rectY\(\).*band of categories/.test(w))).toBe(true);
    });
    it('is quiet when each axis resolves on its own', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rect({ channels })] });
        expect(seen).toEqual([]);
    });
});

describe('rect width and height', () => {
    it('take a function of the row', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50, w: 30 }], marks: [plot.rect({ width: (d) => d.w, height: () => 20, channels: at })] });
        const [node] = nodesOf(el, 'rect');
        expect(node.width).toBe(30);
        expect(node.height).toBe(20);
        expect(node.x).toBeCloseTo(100 - 15);
    });
});
