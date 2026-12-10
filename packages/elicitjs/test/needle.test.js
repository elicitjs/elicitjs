// @vitest-environment jsdom
// plot.needle: one shape per row, hub and body, with the outline a geometric hit test reads.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { hitTest } from '../src/edit/pick.js';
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

describe('needle body', () => {
    it('carries its outline, so a geometric hit test finds it', async () => {
        const el = await mount({
            schema: { v: { type: 'quantitative', domain: [0, 100] } }, data: [{ v: 40 }],
            marks: [plot.needle({ baseWidth: 12, tipWidth: 12, channels: { theta: { field: 'v', edit: edit.rotate() } } })],
        });
        const body = nodesOf(el, 'path').find((n) => n.data && n.d);
        expect(body.polygon).toBe(true);
        const mid = [0, 1].map((k) => body.points.reduce((sum, p) => sum + p[k], 0) / body.points.length);
        const grabbable = { ...body, editable: true, pointerEvents: undefined };
        expect(hitTest([grabbable], mid[0], mid[1])).toBe(grabbable);
    });

    it('draws the hub and the body as one path in the needle\'s paint', async () => {
        const el = await mount({
            schema: { v: { type: 'quantitative', domain: [0, 100] } }, data: [{ v: 50 }],
            marks: [plot.needle({ fill: 'red', length: 80, channels: { theta: { field: 'v', edit: edit.rotate() } } })],
        });
        expect(nodesOf(el, 'circle').filter((n) => n.data)).toHaveLength(0);
        const body = nodesOf(el, 'path').filter((n) => n.data && n.d);
        expect(body).toHaveLength(1);
        expect(body[0].fill).toBe('red');
        // v 50 points up from the pivot (150, 100): the hub rounds the back, 5px below it.
        const ys = body[0].points.map((p) => p[1]);
        expect(Math.min(...ys)).toBeCloseTo(20, 3);
        expect(Math.max(...ys)).toBeCloseTo(105, 1);
    });

    it('handleSize sets the hub radius, and 0 leaves the bare taper', async () => {
        const outline = async (handleSize) => {
            const el = await mount({
                schema: { v: { type: 'quantitative', domain: [0, 100] } }, data: [{ v: 50 }],
                marks: [plot.needle({ handleSize, baseWidth: 4, length: 80, channels: { theta: { field: 'v' } } })],
            });
            return nodesOf(el, 'path').find((n) => n.data && n.d).points;
        };
        const big = await outline(12);
        expect(Math.max(...big.map((p) => p[1]))).toBeCloseTo(112, 1);
        expect(Math.min(...big.map((p) => p[0]))).toBeCloseTo(138, 1);
        expect(await outline(0)).toHaveLength(3);
    });
});
