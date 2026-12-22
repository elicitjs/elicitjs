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

    it('supports two brushSpan edits on one mark (x1/x2 and y1/y2)', async () => {
        const el = mount({
            width: 300, height: 300, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x1: { type: 'quantitative', domain: [0, 100] },
                x2: { type: 'quantitative', domain: [0, 100] },
                y1: { type: 'quantitative', domain: [0, 100] },
                y2: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ x1: 20, x2: 80, y1: 20, y2: 80 }],
            marks: [plot.rect({
                channels: { x1: { field: 'x1' }, x2: { field: 'x2' }, y1: { field: 'y1' }, y2: { field: 'y2' } },
                edits: [
                    edit.brushSpan({ channels: ['x1', 'x2'], edgeInset: 10 }),
                    edit.brushSpan({ channels: ['y1', 'y2'], edgeInset: 10 }),
                ],
            })],
        });
        await tick();
        const r = el.dom().querySelector('rect.mark');
        // Grab the top edge (y2 = 80 -> py = 60, centre x = 150): second brushSpan edit handles it.
        const cx = +r.getAttribute('x') + +r.getAttribute('width') / 2;
        const topY = +r.getAttribute('y') + 2;
        el.emit({ type: 'dragstart', x: cx, y: topY });
        el.emit({ type: 'drag', x: cx, y: topY - 30 });
        el.emit({ type: 'dragend', x: cx, y: topY - 30 });
        expect(el.getData()[0].y2).toBeGreaterThan(85);
        expect(el.getData()[0].x1).toBe(20);
        expect(el.getData()[0].x2).toBe(80);
    });
});
