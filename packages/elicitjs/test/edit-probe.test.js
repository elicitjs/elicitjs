// @vitest-environment jsdom
// pick: 'probe': a hover previews as a ghost, a click or a drag's release commits.
import { describe, it, expect } from 'vitest';
import { plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

// Inner plot 400 wide with no margins: a value v sits at x = 4v.
const probe = () => mount({
    width: 400, height: 100, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    data: [{ v: 20 }],
    schema: { v: { type: 'quantitative', domain: [0, 100] } },
    constraints: [constraints.clamp({ min: 0, max: 100, field: 'v' })],
    marks: [plot.point({ size: 9, channels: { x: { field: 'v', edit: edit.move({ pick: 'probe', advance: false }) } } })],
});
const ghosts = (el) => el.dom().querySelectorAll('svg [data-ghost]').length;
const knob = (el) => {
    const c = el.dom().querySelector('circle.mark');
    return { x: +c.getAttribute('cx'), y: +c.getAttribute('cy') };
};

describe('a probe on one value', () => {
    it('a hover previews a ghost and commits nothing; a click commits and clears the ghost', async () => {
        const el = probe();
        await tick();
        const y = knob(el).y;
        el.emit({ type: 'hover', x: 280, y });
        await tick();
        expect(el.getData()[0].v).toBe(20);
        expect(ghosts(el)).toBeGreaterThan(0);
        el.emit({ type: 'click', x: 280, y });
        await tick();
        expect(el.getData()[0].v).toBeGreaterThan(20 + 10);
        expect(ghosts(el)).toBe(0);
    });

    it('a drag from the knob commits on release, as one undo entry', async () => {
        const el = probe();
        await tick();
        const y = knob(el).y;
        el.emit({ type: 'hover', x: 280, y });
        el.emit({ type: 'click', x: 280, y });
        await tick();
        const clicked = el.getData()[0].v;
        const from = knob(el);
        el.emit({ type: 'hover', ...from });
        el.emit({ type: 'dragstart', ...from });
        for (let k = 1; k <= 8; k++) el.emit({ type: 'drag', x: from.x + (120 - from.x) * k / 8, y });
        el.emit({ type: 'dragend', x: 120, y });
        await tick();
        expect(el.getData()[0].v).toBeLessThan(clicked - 5);
        expect(ghosts(el)).toBe(0);
        el.undo();
        expect(Math.abs(el.getData()[0].v - clicked)).toBeLessThan(1.5);
    });
});
