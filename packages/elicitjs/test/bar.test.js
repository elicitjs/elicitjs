// @vitest-environment jsdom
// plot.bar: it needs a band for its categories, and a value axis that is not one.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, elements, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };
const cats = { c: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** Mount with warnings on; returns the chart and what was warned. */
async function mountWarned(spec) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try {
        const el = await mount(spec);
        return { el, seen };
    } finally {
        console.warn = orig;
        setWarnings(false);
    }
}

describe('a bar needs a band', () => {
    it('warns when its category axis is continuous', async () => {
        const { seen } = await mountWarned({
            schema: xy, data: [{ x: 1, y: 50 }],
            marks: [plot.barY({ channels: at })],
        });
        expect(seen.some((w) => /bar\(\).*"x" scale is continuous/.test(w))).toBe(true);
    });
    it('warns when its value axis is a band', async () => {
        const { seen } = await mountWarned({
            schema: { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } },
            data: [{ c: 'a', d: 'u' }],
            marks: [plot.bar({ channels: { x: { field: 'c' }, y: { field: 'd' } } })],
        });
        expect(seen.some((w) => /bar\(\): the value axis "y" is a band/.test(w))).toBe(true);
    });
    it('is quiet with no category channel (one stacked bar)', async () => {
        const { seen } = await mountWarned({
            schema: { k: { type: 'categorical', domain: ['p', 'q'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'p', v: 30 }, { k: 'q', v: 20 }],
            marks: [plot.barX({ channels: { x: { field: 'v' }, stack: { field: 'k' } } })],
        });
        expect(seen).toEqual([]);
    });
    it('is quiet on a categorical axis', async () => {
        const { seen } = await mountWarned({
            schema: cats, data: [{ c: 'a', v: 40 }],
            marks: [plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' } } })],
        });
        expect(seen).toEqual([]);
    });
});

describe('grouped bars', () => {
    it('split each band into abutting sub-bands, one bar per pair', async () => {
        // The /marks/bar grouped example: 3 regions x 3 years on xOffset.
        const years = ['2022', '2023', '2024'];
        const el = await mount({
            width: 400, height: 250, motion: false, margins: { top: 16, right: 16, bottom: 28, left: 36 },
            data: ['North', 'South', 'West'].flatMap((region) => years.map((year) => ({ region, year, sales: 50 }))),
            schema: {
                region: { type: 'categorical', domain: ['North', 'South', 'West'] },
                year: { type: 'categorical', domain: years },
                sales: { type: 'quantitative', domain: [0, 80] },
            },
            marks: [plot.barY({ channels: { x: { field: 'region' }, xOffset: { field: 'year' }, y: { field: 'sales', edit: edit.move() }, fill: { field: 'year' } } })],
        });
        const bars = [...el.dom().querySelectorAll('rect.mark')]
            .map((r) => ({ x: +r.getAttribute('x'), w: +r.getAttribute('width') })).sort((a, b) => a.x - b.x);
        expect(bars.length).toBe(9);
        expect(Math.abs(bars[0].x + bars[0].w - bars[1].x)).toBeLessThan(0.5);
        expect(Math.abs(bars[1].x + bars[1].w - bars[2].x)).toBeLessThan(0.5);
        expect(bars[3].x - (bars[2].x + bars[2].w)).toBeGreaterThan(1);
    });
});

describe('bars beside chart elements', () => {
    it('draw and drag with axes and a grid given as elements', async () => {
        // The /marks/axes elements example.
        const el = await mount({
            width: 420, height: 220, motion: false, axes: false,
            margins: { top: 16, right: 16, bottom: 42, left: 52 },
            schema: { cat: { type: 'categorical', domain: ['A', 'B', 'C'] }, n: { type: 'quantitative', domain: [0, 100] } },
            data: [{ cat: 'A', n: 40 }, { cat: 'B', n: 70 }, { cat: 'C', n: 55 }],
            elements: [elements.axisX({ ticks: 3, title: 'category' }), elements.axisY({ ticks: 4, title: 'n' }), elements.gridY()],
            marks: [plot.barY({ channels: { x: { field: 'cat' }, y: { field: 'n', edit: edit.move() } } })],
        });
        const bars = [...el.dom().querySelectorAll('rect.mark')];
        expect(bars.length).toBe(3);
        const node = { ...bars[1].__data__ };
        const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
        el.emit({ type: 'dragstart', node, x: cx, y: cy });
        el.emit({ type: 'drag', node, x: cx, y: cy - 80 });
        el.emit({ type: 'dragend', node, x: cx, y: cy - 80 });
        expect(el.getData()[1].n).not.toBe(70);
    });
});
