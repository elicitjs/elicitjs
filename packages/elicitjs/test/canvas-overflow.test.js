// @vitest-environment jsdom
// `overflow: 'visible'` on a canvas: what passes the chart's edge is drawn on a second
// canvas, and a mark out there can still be taken.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.ts';
import { tick, mountCanvas } from './helpers.js';

setWarnings(false);
afterEach(() => { vi.restoreAllMocks(); });

const spec = (x, extra = {}) => ({
    width: 300, height: 200, axes: false, motion: false, overflow: 'visible', margins: { top: 0, right: 0, bottom: 0, left: 0 },
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
    data: [{ x, y: 50 }],
    marks: [plot.point({ edits: [edit.move({ channels: ['x', 'y'] })], channels: { x: { field: 'x' }, y: { field: 'y' }, size: { value: 20 } } })],
    ...extra,
});
const spill = (chart) => /** @type {any} */ (chart.dom().querySelector('.canvas-overlay canvas'));
const pad = (chart) => /** @type {any} */ (chart.dom().querySelector('.canvas-overlay div[style*="pointer-events: auto"]'));

describe('overflow: "visible" on a canvas', () => {
    it('draws the mark that passes the edge on a canvas that lets the pointer through', async () => {
        const { chart, painted } = mountCanvas(spec(100));
        await tick();
        const el = spill(chart);
        expect(parseFloat(el.style.width)).toBeGreaterThan(300);
        expect(painted(el).some((c) => c[0] === 'arc')).toBe(true);
        // The inside is the chart's own canvas's.
        expect(painted(el).at(-1)).toEqual(['clearRect', 0, expect.any(Number), 300, 200]);
        expect(chart.dom().querySelector('.canvas-overlay').style.pointerEvents).toBe('none');
    });

    it('a chart that stays inside, or hides what does not, has none', async () => {
        const inside = mountCanvas(spec(50)).chart;
        await tick();
        expect(spill(inside)).toBe(null);
        vi.restoreAllMocks();
        const hidden = mountCanvas(spec(100, { overflow: 'hidden' })).chart;
        await tick();
        expect(spill(hidden)).toBe(null);
    });

    it('a mark is taken by its part past the edge, and nothing is left when it is home', async () => {
        const { chart } = mountCanvas(spec(100));
        await tick();
        const send = (type, x, y) => pad(chart).dispatchEvent(Object.assign(
            new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }), { pointerId: 1, pointerType: 'mouse' }));
        const el = pad(chart);
        send('pointerdown', 310, 100);
        send('pointermove', 210, 100);
        el.dispatchEvent(Object.assign(new MouseEvent('pointerup', { bubbles: true, clientX: 210, clientY: 100 }), { pointerId: 1, pointerType: 'mouse' }));
        await tick();
        expect(chart.getData()[0].x).toBeLessThan(80);
        expect(chart.dom().querySelector('.canvas-overlay')).toBe(null);
    });
});
