// @vitest-environment jsdom
// plot.point: its `shape` option takes only the shapes it draws, and a negative size
// paints no radius.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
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

describe('a point heatmap', () => {
    it('resize() on size raises the value of a dot dragged outward', async () => {
        // The /marks/point heatmap of circles: size and fill read one field.
        const el = Elicit({
            width: 420, height: 260, motion: false,
            margins: { top: 16, right: 84, bottom: 30, left: 56 },
            data: [{ day: 'Mon', slot: 'AM', load: 4 }, { day: 'Tue', slot: 'PM', load: 14 }],
            schema: {
                day: { type: 'categorical', domain: ['Mon', 'Tue'] },
                slot: { type: 'categorical', domain: ['AM', 'PM'] },
                load: { type: 'quantitative', domain: [0, 20] },
            },
            marks: [plot.point({
                channels: { x: { field: 'day' }, y: { field: 'slot' }, size: { field: 'load', edit: edit.resize() }, fill: { field: 'load' } },
            })],
        });
        attach(el);
        await tick();
        const node = { ...nodesOf(el, 'circle.mark')[0] };
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: node.cx + 16, y: node.cy });
        el.emit({ type: 'dragend', node, x: node.cx + 16, y: node.cy });
        expect(el.getData()[0].load).toBeGreaterThan(4 + 1);
    });
});
