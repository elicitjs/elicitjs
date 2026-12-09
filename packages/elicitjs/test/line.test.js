// @vitest-environment jsdom
// plot.line: a missing value breaks the path, a handle takes its series colour, and a
// series is locked only when every row of it is.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { isNodeLocked } from '../src/core/lock.js';
import { lineGenerator } from '../src/core/curves.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const quiet = () => setWarnings(false);

describe('missing values', () => {
    it('lineGenerator breaks the path at an undefined point', () => {
        const d = lineGenerator('linear')([[0, 0], [10, 10], null, [20, 20], [30, 30]]);
        expect((d.match(/M/g) || []).length).toBe(2);
    });
    it('a line with a null value draws a gap and no handle there', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 4] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 0, y: 2 }, { x: 1, y: 4 }, { x: 2, y: null }, { x: 3, y: 4 }, { x: 4, y: 2 }],
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        const path = el.dom().querySelector('path.mark-line');
        expect((path.getAttribute('d').match(/M/g) || []).length).toBe(2);
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(4);
    });
});

describe('line handles', () => {
    it('fill a handle with the series colour', async () => {
        quiet();
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 1] }, y: { type: 'quantitative', domain: [0, 10] }, s: { type: 'categorical', domain: ['a', 'b'] } },
            data: [{ x: 0, y: 2, s: 'a' }, { x: 1, y: 4, s: 'a' }, { x: 0, y: 6, s: 'b' }, { x: 1, y: 8, s: 'b' }],
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() }, stroke: { field: 's' } } })],
        });
        attach(el);
        await tick();
        const lines = [...el.dom().querySelectorAll('path.mark-line')].map((p) => p.getAttribute('stroke'));
        const fills = [...el.dom().querySelectorAll('circle.mark')].map((c) => c.getAttribute('fill'));
        expect(new Set(fills)).toEqual(new Set(lines));
    });
});

describe('a Date series', () => {
    const d1 = new Date(2020, 0, 1), d2 = new Date(2021, 0, 1);
    it('a series path is locked only when every row of the series is', () => {
        const feature = { seriesKey: 's' };
        const rows = [{ s: d1, free: false }, { s: new Date(+d1), free: true }, { s: d2, free: false }];
        const isLocked = (row) => !row.free;
        // Equal but distinct Dates are one series: its second row is free.
        expect(isNodeLocked({ series: d1 }, feature, rows, isLocked)).toBe(false);
        expect(isNodeLocked({ series: new Date(+d2) }, feature, rows, isLocked)).toBe(true);
    });
});
