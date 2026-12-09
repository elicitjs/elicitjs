// @vitest-environment jsdom
// Shape constraints under a drag: ordering, monotonic and spacing hold the row or field
// you grabbed and carry the others out of its way.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

async function make(spec) {
    const el = attach(Elicit(spec));
    await tick();
    return el;
}
/** Drag `node` from (x, y) by (dx, dy) in eight steps. */
async function drag(el, node, x, y, dx, dy) {
    el.emit({ type: 'dragstart', node, x, y });
    for (let k = 1; k <= 8; k++) el.emit({ type: 'drag', node, x: x + (dx * k) / 8, y: y + (dy * k) / 8 });
    el.emit({ type: 'dragend', node, x: x + dx, y: y + dy });
    await tick();
}
const nodes = (el, sel) => [...el.dom().querySelectorAll(sel)].map((n) => ({ ...n.__data__ }));

describe('constraints repair a drag', () => {
    it('ordering: a cap dragged past the mean and the other cap carries both', async () => {
        const el = await make({
            width: 320, height: 260,
            margins: { top: 20, right: 20, bottom: 30, left: 44 },
            axes: { y: {}, x: false },
            schema: {
                q: { type: 'categorical', domain: ['2027 GDP'] },
                lo: { type: 'quantitative', domain: [0, 10] },
                mean: { type: 'quantitative', domain: [0, 10] },
                hi: { type: 'quantitative', domain: [0, 10] },
            },
            data: [{ q: '2027 GDP', lo: 2, mean: 4, hi: 6 }],
            constraints: [constraints.ordering({ field: ['lo', 'mean', 'hi'] })],
            marks: [
                plot.ruleY({ channels: { x: { field: 'q' }, y1: { field: 'lo' }, y2: { field: 'hi' } }, stroke: '#94A5B3', strokeWidth: 2 }),
                plot.tickY({ channels: { x: { field: 'q' }, y: { field: 'lo', edit: edit.move() } }, stroke: '#6F8294' }),
                plot.tickY({ channels: { x: { field: 'q' }, y: { field: 'hi', edit: edit.move() } }, stroke: '#6F8294' }),
                plot.point({ size: 7, fill: '#50AEB7', channels: { x: { field: 'q' }, y: { field: 'mean', edit: edit.move() } } }),
            ],
        });
        const before = el.getData()[0];
        // The low cap is the editable tick lower on the page.
        const lowCap = nodes(el, 'line.mark').filter((n) => n.editable).sort((a, b) => b.y1 - a.y1)[0];
        await drag(el, lowCap, (lowCap.x1 + lowCap.x2) / 2, lowCap.y1, 0, -120);
        const after = el.getData()[0];
        expect(after.lo).not.toBe(before.lo);
        expect(after.lo <= after.mean && after.mean <= after.hi).toBe(true);
        expect(after.mean).toBeGreaterThan(before.mean);
    });

    it('monotonic: a point dragged up raises the later points it would cross', async () => {
        const ps = [0.05, 0.12, 0.20, 0.34, 0.45, 0.60, 0.72, 0.80];
        const el = await make({
            width: 420, height: 260,
            margins: { top: 16, right: 16, bottom: 32, left: 42 },
            schema: { year: { type: 'quantitative', domain: [2025, 2032] }, p: { type: 'quantitative', domain: [0, 1] } },
            data: ps.map((p, i) => ({ year: 2025 + i, p })),
            constraints: [constraints.monotonic({ field: 'p', along: 'year' }), constraints.clamp({ min: 0, max: 1, field: 'p' })],
            marks: [plot.lineY({ stroke: '#50AEB7', handleSize: 5, channels: { x: { field: 'year' }, y: { field: 'p', edit: edit.move() } } })],
        });
        const before = el.getData();
        const dot = nodes(el, 'circle.mark').find((n) => n.index === 2);
        await drag(el, dot, dot.cx, dot.cy, 0, -90);
        const after = el.getData();
        expect(after[2].p).toBeGreaterThan(before[2].p);
        expect(after[3].p).toBeGreaterThan(before[3].p);
        expect(after.every((d, i) => i === 0 || d.p >= after[i - 1].p - 1e-9)).toBe(true);
    });

    it('spacing: a threshold shoved into its neighbours keeps them min apart', async () => {
        const el = await make({
            width: 420, height: 170,
            margins: { top: 20, right: 24, bottom: 34, left: 24 },
            axes: { x: {}, y: false },
            schema: { grade: { type: 'categorical', domain: ['D', 'C', 'B', 'A'] }, at: { type: 'quantitative', domain: [0, 100] } },
            data: [{ grade: 'D', at: 50 }, { grade: 'C', at: 65 }, { grade: 'B', at: 78 }, { grade: 'A', at: 90 }],
            constraints: [constraints.spacing({ field: 'at', min: 8 }), constraints.clamp({ min: 0, max: 100, field: 'at' })],
            marks: [
                plot.tickX({ strokeWidth: 2, stroke: '#50AEB7', channels: { x: { field: 'at', edit: edit.move() } } }),
                plot.text({ dy: -14, fontSize: 11, channels: { x: { field: 'at' }, text: { field: 'grade' } } }),
            ],
        });
        const tick0 = nodes(el, 'line.mark').find((n) => n.editable && n.index === 0);
        await drag(el, tick0, tick0.x1, (tick0.y1 + tick0.y2) / 2, 160, 0);
        const at = el.getData().map((d) => d.at);
        // The drag landed: the first threshold moved right.
        expect(at[0]).toBeGreaterThan(50);
        const sorted = at.slice().sort((a, b) => a - b);
        const gaps = sorted.slice(1).map((v, i) => v - sorted[i]);
        expect(gaps.every((g) => g >= 8 - 1e-9)).toBe(true);
    });
});
