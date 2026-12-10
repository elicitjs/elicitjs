// @vitest-environment jsdom
// The brush edits: where a press counts as an edge grab, and what it resizes.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

const spans = (edgeInset) => mount({
    width: 380, height: 220, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    data: [
        { person: 'Ada', start: 1830, end: 1852 },
        { person: 'Grace', start: 1930, end: 1992 },
        { person: 'Alan', start: 1931, end: 1954 },
    ],
    schema: {
        person: { type: 'categorical', domain: ['Ada', 'Grace', 'Alan'] },
        start: { type: 'quantitative', domain: [1820, 2000] },
        end: { type: 'quantitative', domain: [1840, 2000] },
    },
    marks: [plot.barX({
        channels: { y: { field: 'person' }, x1: { field: 'start' }, x2: { field: 'end' } },
        edits: [edit.brushSpan({ channels: ['x1', 'x2'], threshold: 40, edgeInset, guide: true })],
    })],
});

describe('brushSpan edgeInset', () => {
    it('a press 9px inside the end, with edgeInset 10, drags that edge alone', async () => {
        const el = spans(10);
        await tick();
        const r = el.dom().querySelector('rect.mark');
        const x = +r.getAttribute('x') + +r.getAttribute('width') - 9;
        const y = +r.getAttribute('y') + +r.getAttribute('height') / 2;
        const before = el.getData()[0];
        el.emit({ type: 'dragstart', x, y });
        for (let k = 1; k <= 6; k++) el.emit({ type: 'drag', x: x + k * 5, y });
        el.emit({ type: 'dragend', x: x + 30, y });
        const after = el.getData()[0];
        expect(Math.abs(after.start - before.start)).toBeLessThan(0.01);
        expect(after.end).toBeGreaterThan(before.end + 5);
    });
});
