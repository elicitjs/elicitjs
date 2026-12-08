// @vitest-environment jsdom
// A rect with no band axis is measured to its box on both axes, so a `nearest`
// pick takes the square the pointer is near, not one far off in the same column.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { distanceToMark } from '../src/edit/pick.js';

const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

describe('distance to a rect', () => {
    it('counts y when the rect has no band axis', () => {
        const square = { type: 'rect', x: 50, y: 0, width: 40, height: 40 };
        expect(distanceToMark(square, 70, 320)).toBeCloseTo(280, 6);
        expect(distanceToMark(square, 70, 20)).toBe(0);
        expect(distanceToMark(square, 100, 50)).toBeCloseTo(Math.hypot(10, 10), 6);
    });

    it('still measures a bar along its band only', () => {
        const bar = { type: 'rect', x: 50, y: 100, width: 40, height: 200, bandAxis: 'x' };
        expect(distanceToMark(bar, 70, 20)).toBe(0);
        expect(distanceToMark({ ...bar, bandAxis: 'y' }, 300, 150)).toBe(0);
    });
});

describe('nearest pick on squares', () => {
    it('moves the square near the pointer, not the one in its column', async () => {
        const el = Elicit({
            width: 400, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema: { x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 400] } },
            data: [{ x: 50, y: 380 }, { x: 150, y: 80 }],
            marks: [plot.rect({
                channels: {
                    x: { field: 'x' }, y: { field: 'y' },
                    width: { value: 40, scale: null }, height: { value: 40, scale: null },
                },
                edits: [edit.move({ channels: ['x', 'y'], pick: 'nearest', threshold: 100 })],
            })],
        });
        document.body.appendChild(el.dom());
        mounted.push(el);
        await new Promise((r) => setTimeout(r, 0));
        const box = (i) => el.scene().find((v) => v.index === i).box;
        const a = box(0);
        const b = box(1);
        // In the first square's column, far below it; 60 px left of the second.
        const x = a.x + a.width / 2;
        const y = b.y + b.height / 2;
        expect(a.y + a.height).toBeLessThan(y - 200);
        expect(b.x - x).toBeLessThan(100);
        el.emit({ type: 'dragstart', x, y, rawEvent: {} });
        el.emit({ type: 'drag', x: x + 5, y: y + 5, rawEvent: {} });
        el.emit({ type: 'dragend', x: x + 5, y: y + 5, rawEvent: {} });
        const rows = el.getData();
        expect(rows[0]).toEqual({ x: 50, y: 380 });
        expect(rows[1]).not.toEqual({ x: 150, y: 80 });
    });
});
