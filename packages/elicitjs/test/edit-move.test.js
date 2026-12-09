// @vitest-environment jsdom
// edit.move(): a move names the channels it writes and leaves the others alone.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200: value v sits at y = 200 - 2v; column x sits at x = 100·x.
const yOf = (v) => 200 - 2 * v;
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('area span edits', () => {
    it('a mark-level edit on one edge does not move the other', async () => {
        const el = await mount({
            schema: { ...xy, lo: { type: 'quantitative', domain: [0, 100] }, hi: { type: 'quantitative', domain: [0, 100] } },
            data: [0, 1, 2, 3].map((x) => ({ x, lo: 30, hi: 70 })),
            marks: [plot.areaY({
                channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } },
                edits: [edit.move({ channels: ['y1'] }), edit.move({ channels: ['y2'] })],
            })],
        });
        const node = { ...nodesOf(el, 'circle').find((n) => n.channel === 'y1' && n.index === 1) };
        el.emit({ type: 'dragstart', node, x: 100, y: yOf(30) });
        el.emit({ type: 'drag', node, x: 100, y: yOf(20) });
        el.emit({ type: 'dragend', node, x: 100, y: yOf(20) });
        const row = el.getData()[1];
        expect(row.lo).toBeCloseTo(20);
        expect(row.hi).toBe(70);
    });
});
