// @vitest-environment jsdom
// An x or y channel with `scale: null` holds pixels, so its inverse is the identity:
// a move (absolute or relative), a keyboard nudge and chart.scale read it back
// through a scale over the plot. On another channel, `scale: null` has no inverse
// and an inverting edit says so.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { tick, mount, captureWarnings } from './helpers.js';

const spec = (move, extra = {}) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        x: { type: 'quantitative', domain: [0, 400] },
        y: { type: 'quantitative', domain: [0, 300] },
        r: { type: 'quantitative', domain: [0, 40] },
    },
    data: [{ x: 100, y: 100, r: 10 }, { x: 300, y: 200, r: 10 }],
    marks: [plot.rect({
        id: 'box',
        channels: {
            x: { field: 'x', scale: null, edit: move },
            y: { field: 'y', scale: null },
            width: { value: 40 }, height: { value: 30 },
            ...extra,
        },
    })],
});
const rectOf = (el, i) => [...el.dom().querySelectorAll('rect')].find((r) => r.__data__ && r.__data__.index === i && r.__data__.data).__data__;

describe('scale: null on x and y', () => {
    it('an absolute move writes the pixel', async () => {
        const el = mount(spec(edit.move({ channels: ['x', 'y'] })));
        await tick();
        const node = rectOf(el, 0);
        el.emit({ type: 'dragstart', node, x: 100, y: 100 });
        el.emit({ type: 'drag', node, x: 150, y: 120 });
        el.emit({ type: 'dragend', node, x: 150, y: 120 });
        expect(el.getData()[0]).toMatchObject({ x: 150, y: 120 });
    });

    it('a relative move adds the pointer\'s travel', async () => {
        const el = mount(spec(edit.move({ channels: ['x', 'y'], mode: 'relative' })));
        await tick();
        const node = rectOf(el, 0);
        el.emit({ type: 'dragstart', node, x: 110, y: 90 });
        el.emit({ type: 'drag', node, x: 140, y: 100 });
        el.emit({ type: 'dragend', node, x: 140, y: 100 });
        expect(el.getData()[0].x).toBeCloseTo(130, 9);
        expect(el.getData()[0].y).toBeCloseTo(110, 9);
    });

    it('a keyboard nudge steps a relative move, as one undo step', async () => {
        const el = mount(spec(edit.move({ channels: ['x', 'y'], mode: 'relative' })));
        await tick();
        el.emit({ type: 'nudge', node: rectOf(el, 0), dx: 1, dy: 0 });
        const moved = el.getData()[0];
        expect(moved.x).toBeGreaterThan(100);
        expect(moved.y).toBe(100);
        expect(el.undo()).toBe(true);
        expect(el.getData()[0].x).toBe(100);
    });

    it('chart.scale reads it back through the identity', async () => {
        const el = mount(spec(edit.move({ channels: ['x', 'y'] })));
        await tick();
        const s = el.scale('x', { mark: 'box' });
        expect(s && s.invert && s.invert(123)).toBe(123);
    });

    it('an inverting edit on another unscaled channel warns', async () => {
        const lines = await captureWarnings(async () => {
            const el = mount(spec(edit.move({ channels: ['x', 'y'] }), { size: { field: 'r', scale: null, edit: edit.move({ channels: ['size'] }) } }));
            await tick();
        });
        expect(lines.some((l) => l.includes('edit-never-fires') && l.includes('"size" with scale: null'))).toBe(true);
    });

    it('a relative move on a scaled x still works beside it', async () => {
        const s = spec(edit.move({ channels: ['x', 'y'], mode: 'relative' }));
        s.marks[0].channels.x = { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) };
        s.marks[0].channels.y = { field: 'y' };
        const el = mount(s);
        await tick();
        el.emit({ type: 'nudge', node: rectOf(el, 0), dx: 1, dy: 0 });
        expect(el.getData()[0].x).toBeGreaterThan(100);
    });
});
