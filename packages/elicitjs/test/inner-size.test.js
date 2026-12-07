// @vitest-environment jsdom
// A chart smaller than its margins draws in a zero-size plot, never a negative
// one, and says why.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';

const mounted = [];
const tick = () => new Promise((r) => setTimeout(r, 0));
const offs = [];
afterEach(() => { offs.splice(0).forEach((off) => off()); mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

function chart(width, height, margins) {
    const codes = [];
    const off = onWarning((w) => codes.push(w.code));
    const el = Elicit({
        width, height, margins, axes: false, motion: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 2, y: 3 }, { x: 8, y: 7 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    offs.push(off);
    return { el, codes };
}

describe('inner size', () => {
    it('never goes below zero, keeps the scales unreversed, and warns', async () => {
        const { el, codes } = chart(50, 40, { top: 30, right: 30, bottom: 30, left: 30 });
        await tick();
        const [x0, x1] = el.scale('x').range;
        const [y0, y1] = el.scale('y').range;
        expect(x1 - x0).toBeGreaterThanOrEqual(0);
        expect(y0 - y1).toBeGreaterThanOrEqual(0);
        expect(codes).toContain('degraded-drawing');
    });

    it('says nothing for a chart that fits its margins', async () => {
        const { codes } = chart(300, 200, { top: 10, right: 10, bottom: 10, left: 10 });
        await tick();
        expect(codes).not.toContain('degraded-drawing');
    });
});
