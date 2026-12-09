// @vitest-environment jsdom
// plot.arc: a clockwise pie draws every slice, and its boundary handles sit in the gaps
// and on each slice's own rim.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a clockwise arc', () => {
    it('draws one slice per row', async () => {
        const el = Elicit({
            width: 200, height: 200, axes: false,
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 10 }, { k: 'b', v: 20 }, { k: 'c', v: 30 }],
            marks: [plot.arc({ start: 90, end: -270, channels: { theta: { field: 'v' }, fill: { field: 'k' } } })],
        });
        attach(el);
        await tick();
        expect(el.dom().querySelectorAll('path.mark-line').length).toBe(3);
    });
});

describe('arc boundary handles', () => {
    const schema = { v: { type: 'quantitative', domain: [0, 10] }, r: { type: 'quantitative', domain: [0, 10] } };
    const degOf = (n) => Math.round(Math.atan2(-(n.cy - 100), n.cx - 150) * 180 / Math.PI);

    it('sit in the pad gap of a clockwise pie', async () => {
        const el = await mount({
            schema, data: [{ v: 1 }, { v: 1 }, { v: 2 }],
            marks: [plot.arc({ start: 90, end: -270, padAngle: 20, outerRadius: 80, channels: { theta: { field: 'v' } }, edits: [edit.stack.edge()] })],
        });
        // Slices run [80,5], [-15,-90], [-110,-260]: the gaps are centred at -5 and -100.
        expect(nodesOf(el, 'circle').filter((n) => n.edge).map(degOf)).toEqual([-5, -100]);
    });
    it('sit on the slice\'s own rim under a radius channel', async () => {
        const el = await mount({
            schema, data: [{ v: 1, r: 5 }, { v: 1, r: 10 }],
            marks: [plot.arc({ outerRadius: 80, channels: { theta: { field: 'v' }, radius: { field: 'r' } }, edits: [edit.stack.edge()] })],
        });
        const [handle] = nodesOf(el, 'circle').filter((n) => n.edge);
        const first = nodesOf(el, 'path').find((n) => n.sector && n.index === 0);
        expect(first.sector.r1).toBeLessThan(80);
        expect(Math.hypot(handle.cx - 150, handle.cy - 100)).toBeCloseTo(first.sector.r1);
    });
});
