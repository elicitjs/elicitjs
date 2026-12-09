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

describe('a line over context rows', () => {
    // The /editing/existence context example: the record is context, the forecast
    // the answer. Inner plot 384x212 over year [2010, 2030] and rate [0, 10].
    const chart = async () => {
        quiet();
        const el = Elicit({
            width: 440, height: 260, motion: false, margins: { top: 16, right: 16, bottom: 32, left: 40 },
            schema: { year: { type: 'quantitative', domain: [2010, 2030] }, rate: { type: 'quantitative', domain: [0, 10] } },
            data: [
                { year: 2010, rate: 4.2 }, { year: 2012, rate: 4.8 }, { year: 2014, rate: 5.1 },
                { year: 2016, rate: 4.6 }, { year: 2018, rate: 5.5 }, { year: 2020, rate: 6.1 },
                { year: 2022, rate: 6.1 }, { year: 2025, rate: 6.1 }, { year: 2028, rate: 6.1 }, { year: 2030, rate: 6.1 },
            ],
            context: (d) => d.year <= 2020,
            marks: [plot.lineY({ channels: { x: { field: 'year' }, y: { field: 'rate', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        return el;
    };
    const px = (year, rate) => ({ x: (year - 2010) / 20 * 384, y: (1 - rate / 10) * 212 });
    const drag = (el, from) => {
        el.emit({ type: 'dragstart', x: from.x, y: from.y });
        el.emit({ type: 'drag', x: from.x, y: from.y - 40 });
        el.emit({ type: 'dragend', x: from.x, y: from.y - 40 });
    };

    it('draws record and forecast as one line', async () => {
        const el = await chart();
        expect(el.dom().querySelectorAll('path.mark-line').length).toBe(1);
    });

    it('does not move a record point, and reports a forecast drag', async () => {
        const el = await chart();
        const before = JSON.stringify(el.getData());
        drag(el, px(2010, 4.2));
        expect(JSON.stringify(el.getData())).toBe(before);
        drag(el, px(2025, 6.1));
        const after = el.getData();
        expect(after.length).toBe(4);
        expect(after[1].rate).toBeGreaterThan(6.1 + 0.5);
    });
});
