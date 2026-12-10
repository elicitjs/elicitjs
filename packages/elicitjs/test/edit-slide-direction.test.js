// @vitest-environment jsdom
// edit.slide({ increase }): the way a slide grows is signed, not radial.
import { describe, it, expect } from 'vitest';
import { plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

describe('slide({ axis: "x", increase: "left" })', () => {
    it('a drag left raises the value and a drag right lowers it', async () => {
        const el = mount({
            width: 380, height: 260, axes: false, motion: false, margins: { top: 14, right: 14, bottom: 26, left: 30 },
            data: [{ x: 50, y: 50, mag: 7 }],
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                mag: { type: 'quantitative', domain: [0, 14] },
            },
            constraints: [constraints.clamp({ field: 'mag', min: 1, max: 14 })],
            marks: [plot.point({ channels: {
                x: { field: 'x' }, y: { field: 'y' },
                size: { field: 'mag', edit: edit.slide({ axis: 'x', increase: 'left' }) },
            } })],
        });
        await tick();
        const drag = (dx) => {
            const c = el.dom().querySelector('circle.mark');
            const node = { ...c.__data__ };
            const x = +c.getAttribute('cx'), y = +c.getAttribute('cy');
            el.emit({ type: 'dragstart', node, x, y });
            el.emit({ type: 'drag', node, x: x + dx, y });
            el.emit({ type: 'dragend', node, x: x + dx, y });
        };
        drag(-60);
        const raised = el.getData()[0].mag;
        expect(raised).toBeGreaterThan(7 + 1);
        await tick();
        drag(90);
        expect(el.getData()[0].mag).toBeLessThan(raised - 1);
    });
});
