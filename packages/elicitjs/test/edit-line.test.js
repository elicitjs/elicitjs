// @vitest-environment jsdom
// edit.line.*: draw, anchor, newSeries, moveSeries and removeSeries.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach, mount } from './helpers.js';

setWarnings(false);

const day = (n) => new Date(Date.UTC(2024, 0, n));
const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

// Inner plot 300x200: value v sits at y = 200 - 2v; column x sits at x = 100·x.
const areaFrame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };

async function mountArea(spec) {
    const c = Elicit({ ...areaFrame, ...spec });
    attach(c);
    await tick();
    return c;
}

describe('a drawn line takes the edit\'s defaults', () => {
    const stroke = (el) => {
        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'drag', x: 90, y: 60 });
        el.emit({ type: 'drag', x: 140, y: 80 });
        el.emit({ type: 'dragend', x: 140, y: 80 });
    };
    const kind = { type: 'categorical', domain: ['road', 'trail'] };

    it('edit.line.draw, on a line ordered along x', async () => {
        const el = mount({
            ...frame,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, kind },
            data: [],
            marks: [plot.line({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.line.draw({ defaults: { kind: 'trail' } })] })],
        });
        await tick();
        stroke(el);
        const rows = el.getData();
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((d) => d.kind === 'trail')).toBe(true);
    });
});

describe('line.anchor({ into: "nearest" }) beside a locked line', () => {
    it('extends the locked line (appending breaks no locked row)', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            lock: 'seed',
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, s: { type: 'categorical', domain: ['given', 'other'] } },
            data: [{ x: 1, y: 5, s: 'given' }, { x: 5, y: 5, s: 'given' }],
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y' }, series: { field: 's' } }, edits: [edit.line.anchor()] })],
        });
        attach(el);
        await tick();
        // Just above the line's midpoint (y=5 → pixel 90), within the 40px threshold.
        el.emit({ type: 'click', x: 100, y: 80 });
        const rows = el.getData();
        expect(rows.length).toBe(3);
        expect(rows[2].s).toBe('given');
    });
});

describe('line.newSeries', () => {
    it('never writes a column the line does not encode as a field', async () => {
        const el = Elicit({
            width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { t: { type: 'quantitative', domain: [0, 10] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [],
            marks: [
                plot.point({ channels: { x: { field: 't' }, y: { field: 'v' } } }),
                plot.lineY({ channels: { x: { field: 't' }, y: { value: 50 } }, edits: [edit.line.newSeries()] }),
            ],
        });
        attach(el);
        await tick();
        el.emit({ type: 'dblclick', x: 100, y: 100 });
        for (const row of el.getData()) {
            expect(Object.keys(row)).not.toContain('y');
            expect(Object.keys(row)).not.toContain('undefined');
        }
    });
});

describe('a plain area', () => {
    const data = () => [0, 1, 2, 3].map((x) => ({ x, y: 40 }));
    const chart = (edits) => mountArea({
        schema: xy, data: data(),
        marks: [plot.areaY({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits })],
    });

    it('is moved as a whole by line.moveSeries', async () => {
        const c = await chart([edit.line.moveSeries()]);
        // Press on the top edge (y = 40 -> 120 px) and drag up by 10 units (20 px).
        c.emit({ type: 'dragstart', x: 150, y: 120 });
        c.emit({ type: 'drag', x: 150, y: 100 });
        c.emit({ type: 'dragend', x: 150, y: 100 });
        expect(c.getData().map((d) => d.y)).toEqual([50, 50, 50, 50]);
    });
});

describe('line.removeSeries', () => {
    it('removes every row of a Date-keyed series', () => {
        const data = [{ s: day(1), y: 1 }, { s: day(1), y: 2 }, { s: day(2), y: 3 }];
        const out = edit.line.removeSeries().apply({ data, datum: data[0], index: 0, seriesKey: 's' });
        expect(out).toEqual([data[2]]);
    });
});

// The /marks/line examples: inner plot 376x260, margins left 30 and top 14.
const lineFrame = { width: 420, height: 300, motion: false, margins: { top: 14, right: 14, bottom: 26, left: 30 } };

describe('line.anchor on a 2D path', () => {
    it('a click near the path appends one point to the nearest series, at the pointer', async () => {
        const el = mount({
            ...lineFrame,
            data: [{ s: 0, x: 20, y: 30 }, { s: 0, x: 45, y: 70 }, { s: 0, x: 70, y: 40 }, { s: 0, x: 85, y: 80 }],
            schema: { s: { type: 'categorical' }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.path({
                channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y' } },
                edits: [
                    edit.move({ channels: ['x', 'y'], pick: 'nearest', threshold: 40 }),
                    edit.line.anchor({ into: 'nearest', channels: ['x', 'y'], series: 's', threshold: 80 }),
                ],
            })],
        });
        await tick();
        // Data (60, 55) in inner pixels.
        el.emit({ type: 'click', x: 0.6 * 376, y: (1 - 0.55) * 260 });
        const rows = el.getData();
        expect(rows.length).toBe(5);
        expect(rows[4].s).toBe(0);
        expect(Math.abs(rows[4].x - 60)).toBeLessThan(3);
        expect(Math.abs(rows[4].y - 55)).toBeLessThan(3);
    });
});

describe('line.newSeries on an empty chart', () => {
    it('a double-click seeds a whole flat line at the clicked value', async () => {
        const el = mount({
            ...lineFrame,
            data: [],
            schema: { s: { type: 'categorical' }, x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.lineY({
                curve: 'catmullRom',
                channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y', edit: edit.move({ pick: 'sweep', guide: true }) } },
                edits: [edit.line.newSeries({ along: 'x', value: 'y', series: 's', samples: 6 })],
            })],
        });
        await tick();
        // Data (5, 50).
        el.emit({ type: 'dblclick', x: 0.5 * 376, y: 0.5 * 260 });
        const rows = el.getData();
        expect(rows.length).toBe(6);
        for (const d of rows) expect(Math.abs(d.y - 50)).toBeLessThan(5);
    });
});
