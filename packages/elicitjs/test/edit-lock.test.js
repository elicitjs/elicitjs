// @vitest-environment jsdom
// Gestures on a chart with locked rows (spec.lock): a locked row is never grabbed,
// and the free rows beside it edit as usual.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 400x400 with no margins: a value v sits at x = 40v, y = 400 - 40v.
const px = (x, y) => ({ x: 40 * x, y: 400 - 40 * y });

function seededScatter() {
    const el = Elicit({
        width: 400, height: 400, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 10] },
            y: { type: 'quantitative', domain: [0, 10] },
            source: { type: 'categorical', domain: ['observed', 'yours'], default: 'yours' },
        },
        data: [
            { x: 1.2, y: 2.4, source: 'observed' },
            { x: 2.6, y: 3.1, source: 'observed' },
            { x: 3.4, y: 4.6, source: 'observed' },
            { x: 4.1, y: 4.2, source: 'observed' },
            { x: 5.3, y: 6.0, source: 'observed' },
        ],
        lock: 'seed',
        marks: [plot.point({
            size: 7,
            channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { field: 'source' } },
            edits: [edit.create(), edit.move({ channels: ['x', 'y'] })],
        })],
    });
    attach(el);
    return el;
}

describe('a scatter whose seeded rows are locked', () => {
    it('draws the seeded points pointer-transparent', async () => {
        const el = seededScatter();
        await tick();
        const circles = [...el.dom().querySelectorAll('circle.mark')].slice(0, 5);
        expect(circles.length).toBe(5);
        for (const c of circles) expect(c.style.pointerEvents || c.getAttribute('pointer-events')).toBe('none');
    });

    it('a click on empty space adds a free row with the schema default, and that row drags', async () => {
        const el = seededScatter();
        await tick();
        const at = px(8, 8);
        el.emit({ type: 'click', ...at });
        await tick();
        const rows = el.getData();
        expect(rows.length).toBe(6);
        expect(rows[5].source).toBe('yours');

        const node = { ...el.dom().querySelectorAll('circle.mark')[5].__data__ };
        const to = px(3, 8);
        el.emit({ type: 'dragstart', node, ...at });
        el.emit({ type: 'drag', node, ...to });
        el.emit({ type: 'dragend', node, ...to });
        const moved = el.getData()[5];
        expect(Math.abs(moved.x - 3)).toBeLessThan(0.5);
        expect(Math.abs(moved.y - 8)).toBeLessThan(0.5);
    });
});

// A line drawn over the years after a locked record. Inner plot 480x300: a year
// sits at x = 10 (year - 1968), a count at y = 300 - count / 200.
describe('drawing beside a locked line', () => {
    const record = [52725, 53543, 52627, 52542, 54589, 54052, 45196, 44525, 45523, 47878, 50331, 51093,
        51091, 49301, 43945, 42589, 44257, 43825, 46087, 46390, 47087, 45582, 44599]
        .map((deaths, i) => ({ year: 1968 + i, deaths }));
    const yr = (year, deaths) => ({ x: 10 * (year - 1968), y: 300 - deaths / 200 });
    const samples = Array.from({ length: 26 }, (_, i) => 1991 + i);

    function drawChart() {
        const el = Elicit({
            width: 480, height: 300, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                year: { type: 'quantitative', domain: [1968, 2016] },
                deaths: { type: 'quantitative', domain: [0, 60000] },
            },
            data: record.map((d) => ({ ...d })),
            lock: 'seed',
            marks: [plot.lineY({
                curve: 'catmullRom', handleSize: 3,
                channels: { x: { field: 'year' }, y: { field: 'deaths' } },
                edits: [edit.line.draw({ samples })],
            })],
        });
        attach(el);
        return el;
    }
    const stroke = (el, from, to, steps = 40) => {
        el.emit({ type: 'dragstart', ...from });
        for (let i = 1; i <= steps; i++) {
            el.emit({ type: 'drag', x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
        }
        el.emit({ type: 'dragend', ...to });
    };

    it('a stroke over the free years writes the swept value there and leaves the record', async () => {
        const el = drawChart();
        await tick();
        stroke(el, yr(1991, 20000), yr(2016, 20000));
        const rows = el.getData();
        const mine = rows.filter((d) => d.year > 1990);
        expect(mine.length).toBeGreaterThanOrEqual(20);
        expect(mine.every((d) => Math.abs(d.deaths - 20000) < 3000)).toBe(true);
        expect(rows.slice(0, 23)).toEqual(record);
    });

    it('a stroke back across the record leaves it and repaints the free years it crossed', async () => {
        const el = drawChart();
        await tick();
        stroke(el, yr(1991, 20000), yr(2016, 20000));
        stroke(el, yr(2010, 55000), yr(1970, 55000));
        const rows = el.getData();
        expect(rows.slice(0, 23)).toEqual(record);
        const repainted = rows.filter((d) => d.year >= 1991 && d.year <= 2010);
        expect(repainted.length).toBeGreaterThan(0);
        expect(repainted.every((d) => Math.abs(d.deaths - 55000) < 3000)).toBe(true);
    });
});
