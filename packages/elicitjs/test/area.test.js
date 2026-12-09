// @vitest-environment jsdom
// plot.area: its curve and gaps, an ordinal x in domain order, its series named like
// line's, and its handles.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { areaGenerator } from '../src/core/curves.js';
import { tick, attach } from './helpers.js';

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('area shape', () => {
    beforeEach(() => { setWarnings(false); });

    it('areaGenerator curves both edges consistently and breaks at a missing sample', () => {
        const d = areaGenerator('stepAfter')([{ x: 0, y0: 100, y1: 10 }, { x: 10, y0: 100, y1: 20 }, { x: 20, y0: 100, y1: null }, { x: 30, y0: 100, y1: 40 }, { x: 40, y0: 100, y1: 50 }]);
        expect((d.match(/M/g) || []).length).toBe(2);
    });

    describe('area over an ordinal x', () => {
        it('orders the band by the declared domain, not alphabetically', async () => {
            const el = Elicit({
                width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
                schema: { k: { type: 'categorical', domain: ['zeta', 'alpha', 'mid'] }, v: { type: 'quantitative', domain: [0, 10] } },
                data: [{ k: 'mid', v: 5 }, { k: 'alpha', v: 2 }, { k: 'zeta', v: 8 }],
                marks: [plot.areaY({ handles: false, channels: { x: { field: 'k' }, y: { field: 'v' } } })],
            });
            attach(el);
            await tick();
            const d = el.dom().querySelector('path.mark-line').getAttribute('d');
            const xs = [...d.matchAll(/([ML])([\d.]+),/g)].slice(0, 3).map((m) => +m[2]);
            expect(xs[0]).toBeLessThan(xs[1]);
            expect(xs[1]).toBeLessThan(xs[2]);
        });
    });
});

describe('a plain area', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    const frame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    async function mount(spec) {
        const c = Elicit({ ...frame, ...spec });
        attach(c);
        await tick();
        return c;
    }

    const data = () => [0, 1, 2, 3].map((x) => ({ x, y: 40 }));
    const chart = (edits) => mount({
        schema: xy, data: data(),
        marks: [plot.areaY({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits })],
    });

    it('names its one series like a line does', async () => {
        const area = await chart([edit.line.moveSeries()]);
        const line = await mount({ schema: xy, data: data(), marks: [plot.line({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] });
        const seriesOf = (c) => nodesOf(c, 'path').map((n) => n.series).filter((s) => s !== undefined);
        expect(seriesOf(area)).toEqual(seriesOf(line));
        expect(seriesOf(area)).toHaveLength(1);
    });

});

describe('a Date series', () => {
    beforeEach(() => { setWarnings(false); });
    const d1 = new Date(2020, 0, 1), d2 = new Date(2021, 0, 1);
    it('area tags its nodes with the value, as line does', async () => {
        const schema = { ...xy, s: { type: 'temporal' } };
        const data = [{ x: 0, y: 1, s: d1 }, { x: 1, y: 2, s: new Date(+d1) }, { x: 0, y: 5, s: d2 }, { x: 1, y: 6, s: new Date(+d2) }];
        const channels = { ...at, series: { field: 's' } };
        const tagsOf = async (mark) => nodesOf(await mount({ schema, data, marks: [mark] }), 'path, circle').map((n) => n.series);
        const area = await tagsOf(plot.area({ handles: true, channels }));
        const line = await tagsOf(plot.line({ handles: true, channels }));
        expect(area.every((s) => s instanceof Date)).toBe(true);
        expect(new Set(area.map(Number))).toEqual(new Set(line.map(Number)));
    });
});

describe('area handles', () => {
    beforeEach(() => { setWarnings(false); });
    it('an area with stroke none still shows grabbable handles', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 1] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 0, y: 2 }, { x: 1, y: 5 }],
            marks: [plot.areaY({ stroke: 'none', fill: '#0a0', channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        const fills = [...el.dom().querySelectorAll('circle.mark')].map((c) => c.getAttribute('fill'));
        expect(fills.length).toBe(2);
        expect(fills.every((f) => f && f !== 'none')).toBe(true);
    });
});

describe('an uncertainty band', () => {
    beforeEach(() => { setWarnings(false); });
    // The /marks/area confidence band: a lo/hi pair, an edit on each edge, and an
    // ordering invariant. Inner plot 350x216: value v sits at y = 216 - 2.16v.
    const yOf = (v) => 216 - 2.16 * v;
    const band = async () => {
        const el = Elicit({
            width: 400, height: 260, motion: false,
            margins: { top: 16, right: 16, bottom: 28, left: 34 },
            data: [{ year: 2025, lo: 20, hi: 45 }, { year: 2026, lo: 25, hi: 60 }, { year: 2027, lo: 22, hi: 72 }, { year: 2028, lo: 18, hi: 85 }],
            schema: {
                year: { type: 'quantitative', domain: [2025, 2028] },
                lo: { type: 'quantitative', domain: [0, 100] },
                hi: { type: 'quantitative', domain: [0, 100] },
            },
            constraints: [constraints.ordering({ field: ['lo', 'hi'] })],
            marks: [plot.areaY({
                fill: '#50AEB7',
                channels: {
                    x: { field: 'year' },
                    y1: { field: 'lo', edit: edit.move({ channels: ['y1'] }) },
                    y2: { field: 'hi', edit: edit.move({ channels: ['y2'] }) },
                },
            })],
        });
        attach(el);
        await tick();
        return el;
    };
    const handle = (el, index, channel) => ({ ...nodesOf(el, 'circle').find((n) => n.index === index && n.channel === channel) });
    const drag = (el, node, from, to) => {
        el.emit({ type: 'dragstart', node, x: node.cx, y: from });
        el.emit({ type: 'drag', node, x: node.cx, y: to });
        el.emit({ type: 'dragend', node, x: node.cx, y: to });
    };

    it('draws a handle on both edges of every row', async () => {
        const el = await band();
        expect(el.dom().querySelectorAll('circle').length).toBe(8);
    });

    it('dragging the low edge past the high one carries it, and leaves the other rows alone', async () => {
        const el = await band();
        const before = el.getData().map((d) => ({ ...d }));
        drag(el, handle(el, 0, 'y1'), yOf(20), yOf(90));
        const after = el.getData();
        expect(after[0].lo).not.toBe(before[0].lo);
        expect(after[0].lo).toBeLessThanOrEqual(after[0].hi);
        expect(after[0].hi).toBeGreaterThan(before[0].hi);
        expect(after.slice(1)).toEqual(before.slice(1));
    });

    it('a small drag on one edge leaves the other edge of the row alone', async () => {
        const el = await band();
        drag(el, handle(el, 1, 'y1'), yOf(25), yOf(34));
        const row = el.getData()[1];
        expect(row.lo).toBeGreaterThan(25);
        expect(row.hi).toBe(60);
    });
});

describe('handles: "hit" on an area', () => {
    beforeEach(() => { setWarnings(false); });
    it('draws invisible handles that still drag', async () => {
        const el = Elicit({
            width: 400, height: 260, motion: false,
            margins: { top: 16, right: 16, bottom: 28, left: 34 },
            data: [{ t: 1, n: 20 }, { t: 2, n: 45 }, { t: 3, n: 35 }, { t: 4, n: 60 }, { t: 5, n: 50 }],
            schema: { t: { type: 'quantitative', domain: [1, 5] }, n: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.areaY({ handles: 'hit', fill: '#50AEB7', channels: { x: { field: 't' }, y: { field: 'n', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        const circles = [...el.dom().querySelectorAll('circle')];
        expect(circles.length).toBeGreaterThanOrEqual(5);
        for (const c of circles) {
            const fill = c.getAttribute('fill');
            const opacity = c.getAttribute('opacity') ?? c.style.opacity;
            expect(fill === 'transparent' || fill === 'none' || Number(opacity) === 0).toBe(true);
        }
        const node = { ...circles[2].__data__ };
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: node.cx, y: node.cy - 60 });
        el.emit({ type: 'dragend', node, x: node.cx, y: node.cy - 60 });
        expect(el.getData()[2].n).not.toBe(35);
    });
});
