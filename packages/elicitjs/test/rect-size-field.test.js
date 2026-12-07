// @vitest-environment jsdom
// A rect's `width` / `height` bound to a field with the default scale has no
// pixel range to map onto, so the boxes would draw about 1 px wide. It warns;
// `scale: null` (the field is pixels) or a scale with a `range` says nothing.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';

const mounted = [];
const offs = [];
afterEach(() => { offs.splice(0).forEach((off) => off()); mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

async function chart(width) {
    const codes = [];
    offs.push(onWarning((w) => codes.push(w.code)));
    const el = Elicit({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: {
            x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] },
            w: { type: 'quantitative', domain: [0, 100] },
        },
        data: [{ x: 2, y: 3, w: 20 }, { x: 7, y: 6, w: 80 }],
        marks: [plot.rect({ channels: { x: { field: 'x' }, y: { field: 'y' }, width, height: { value: 20, scale: null } } })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await new Promise((r) => setTimeout(r, 0));
    const widths = el.scene().filter((v) => v.index != null).map((v) => v.box.width);
    return { widths, codes };
}

describe('rect width bound to a field', () => {
    it('warns when the default scale gives it no pixel range', async () => {
        const { widths, codes } = await chart({ field: 'w' });
        expect(Math.max(...widths)).toBeLessThanOrEqual(1);
        expect(codes).toContain('degraded-drawing');
    });

    it('says nothing with scale: null, and reads the field as pixels', async () => {
        const { widths, codes } = await chart({ field: 'w', scale: null });
        expect(widths).toEqual([20, 80]);
        expect(codes).not.toContain('degraded-drawing');
    });

    it('says nothing with a declared range', async () => {
        const { widths, codes } = await chart({ field: 'w', scale: { range: [10, 50] } });
        expect(widths[1]).toBeGreaterThan(widths[0]);
        expect(widths[0]).toBeGreaterThanOrEqual(10);
        expect(codes).not.toContain('degraded-drawing');
    });

    it('says nothing for a constant width', async () => {
        for (const width of [{ value: 30, scale: null }, { value: 30 }]) {
            const { widths, codes } = await chart(width);
            expect(widths).toEqual([30, 30]);
            expect(codes).not.toContain('degraded-drawing');
        }
    });
});
