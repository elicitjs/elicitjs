// @vitest-environment jsdom
// plot.rect: a rect pinned to a value axis needs a continuous one, and width and height
// may be functions of the row.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, elements, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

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
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a rect forced to a value axis', () => {
    const schema = { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } };
    const channels = { x: { field: 'c' }, y: { field: 'd' } };
    it('warns when that axis is a band', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rectY({ channels })] });
        expect(seen.some((w) => /rectY\(\).*band of categories/.test(w))).toBe(true);
    });
    it('is quiet when each axis resolves on its own', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rect({ channels })] });
        expect(seen).toEqual([]);
    });
});

describe('rect width and height', () => {
    it('take a function of the row', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50, w: 30 }], marks: [plot.rect({ width: (d) => d.w, height: () => 20, channels: at })] });
        const [node] = nodesOf(el, 'rect');
        expect(node.width).toBe(30);
        expect(node.height).toBe(20);
        expect(node.x).toBeCloseTo(100 - 15);
    });
});

// The /marks/rect heatmap: a category on both axes, no band padding, a colour ramp,
// and a legend that sets the selected cell.
const HEAT = [
    { day: 'Mon', slot: 'AM', load: 4 }, { day: 'Mon', slot: 'PM', load: 9 }, { day: 'Mon', slot: 'Eve', load: 6 },
    { day: 'Tue', slot: 'AM', load: 7 }, { day: 'Tue', slot: 'PM', load: 14 }, { day: 'Tue', slot: 'Eve', load: 8 },
    { day: 'Wed', slot: 'AM', load: 12 }, { day: 'Wed', slot: 'PM', load: 20 }, { day: 'Wed', slot: 'Eve', load: 11 },
    { day: 'Thu', slot: 'AM', load: 6 }, { day: 'Thu', slot: 'PM', load: 16 }, { day: 'Thu', slot: 'Eve', load: 10 },
];
const heatmap = () => mount({
    width: 420, height: 260, motion: false, axes: true,
    margins: { top: 16, right: 84, bottom: 30, left: 56 },
    data: HEAT.map((d) => ({ ...d })),
    schema: {
        day: { type: 'categorical', domain: ['Mon', 'Tue', 'Wed', 'Thu'] },
        slot: { type: 'categorical', domain: ['AM', 'PM', 'Eve'] },
        load: { type: 'quantitative', domain: [0, 20] },
    },
    marks: [
        plot.rect({
            edits: [edit.select()],
            channels: { x: { field: 'day', scale: { padding: 0 } }, y: { field: 'slot', scale: { padding: 0 } }, fill: { field: 'load' } },
        }),
        elements.legendColor({ anchor: 'right', title: 'load', edit: edit.legend.value() }),
    ],
});

describe('a rect heatmap', () => {
    it('tiles one cell per pair of categories, touching, with a fill ramp', async () => {
        const el = await heatmap();
        const cells = nodesOf(el, 'rect.mark');
        expect(cells.length).toBe(12);
        const xs = [...new Set(cells.map((c) => Math.round(c.x * 10) / 10))].sort((a, b) => a - b);
        expect(xs.length).toBe(4);
        for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i] - xs[i - 1] - cells[0].width)).toBeLessThan(0.75);
        const fills = new Set([...el.dom().querySelectorAll('rect.mark')].map((r) => r.getAttribute('fill')));
        expect(fills.size).toBeGreaterThanOrEqual(6);
    });

    it('a click selects a cell, and the colour legend\'s handle then sets that cell', async () => {
        const el = await heatmap();
        const cell = { ...nodesOf(el, 'rect.mark')[5] };
        el.emit({ type: 'click', node: cell, x: cell.x + cell.width / 2, y: cell.y + cell.height / 2 });
        await tick();
        expect(el.getSelection()).toBe(5);
        // The ramp handle is the chart's only circle, drawn once a row is selected.
        const handle = nodesOf(el, 'circle.mark')[0];
        expect(handle).toBeTruthy();
        const before = el.getData()[5].load;
        el.emit({ type: 'dragstart', node: { ...handle }, x: handle.cx, y: handle.cy });
        el.emit({ type: 'drag', node: { ...handle }, x: handle.cx, y: handle.cy + 55 });
        el.emit({ type: 'dragend', node: { ...handle }, x: handle.cx, y: handle.cy + 55 });
        const after = el.getData()[5].load;
        expect(after).toBeLessThan(before - 2);
        expect(after).toBeGreaterThanOrEqual(0);
    });
});

describe('a rect with a pixel width and height', () => {
    // The /marks/rect fixed-size example: 28x28 boxes on an (x, y) anchor.
    const boxes = () => mount({
        width: 420, height: 260, motion: false,
        margins: { top: 16, right: 16, bottom: 30, left: 40 },
        data: [{ x: 1, y: 8 }, { x: 3, y: 3 }, { x: 5, y: 6 }, { x: 7, y: 2 }],
        schema: { x: { type: 'quantitative', domain: [0, 8] }, y: { type: 'quantitative', domain: [0, 10] } },
        marks: [plot.rect({
            fill: '#50AEB7',
            channels: { x: { field: 'x', edit: edit.move() }, y: { field: 'y', edit: edit.move() }, width: { value: 28 }, height: { value: 28 } },
        })],
    });

    it('draws a fixed box, not a band or a span', async () => {
        const el = await boxes();
        const rs = [...el.dom().querySelectorAll('rect.mark')];
        expect(rs.length).toBe(4);
        for (const r of rs) {
            expect(Math.abs(+r.getAttribute('width') - 28)).toBeLessThan(0.5);
            expect(Math.abs(+r.getAttribute('height') - 28)).toBeLessThan(0.5);
        }
    });

    it('moves as a whole: a rightward drag raises x', async () => {
        const el = await boxes();
        const node = { ...nodesOf(el, 'rect.mark')[0] };
        const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
        el.emit({ type: 'dragstart', node, x: cx, y: cy });
        el.emit({ type: 'drag', node, x: cx + 60, y: cy });
        el.emit({ type: 'dragend', node, x: cx + 60, y: cy });
        expect(el.getData()[0].x).toBeGreaterThan(1 + 0.3);
    });
});

describe('a rect sized in data units', () => {
    // The /editing/axis "sizes in data units" example: four edges, zoom and pan.
    const shapes = () => mount({
        width: 400, height: 340, motion: false,
        margins: { top: 12, right: 8, bottom: 28, left: 32 },
        schema: {
            x0: { type: 'quantitative', domain: [0, 120] }, x1: { type: 'quantitative', domain: [0, 120] },
            y0: { type: 'quantitative', domain: [0, 100] }, y1: { type: 'quantitative', domain: [0, 100] },
        },
        data: [{ x0: 10, x1: 40, y0: 60, y1: 85 }, { x0: 52, x1: 70, y0: 30, y1: 52 }],
        view: { edits: [edit.view.zoom({ max: 8 }), edit.view.pan()] },
        marks: [plot.rect({
            channels: { x1: { field: 'x0' }, x2: { field: 'x1' }, y1: { field: 'y0' }, y2: { field: 'y1' } },
            edits: [edit.move({ channels: ['x1', 'x2', 'y1', 'y2'], mode: 'relative' })],
        })],
    });

    it('grows with a wheel zoom', async () => {
        const el = await shapes();
        const width = () => +el.dom().querySelector('rect.mark').getAttribute('width');
        const w0 = width();
        el.emit({ type: 'wheel', x: 180, y: 150, deltaY: -240 });
        await tick();
        expect(width()).toBeGreaterThan(w0 * 1.2);
    });

    it('a relative drag moves the shape and keeps its size', async () => {
        const el = await shapes();
        const ds0 = { ...el.getData()[1] };
        const node = { ...nodesOf(el, 'rect.mark')[1] };
        const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
        el.emit({ type: 'dragstart', node, x: cx, y: cy });
        el.emit({ type: 'drag', node, x: cx + 30, y: cy + 24 });
        el.emit({ type: 'dragend', node, x: cx + 30, y: cy + 24 });
        const ds1 = el.getData()[1];
        expect(ds1.x0).toBeGreaterThan(ds0.x0 + 2);
        expect(ds1.x1 - ds1.x0).toBeCloseTo(ds0.x1 - ds0.x0, 6);
        expect(ds1.y1 - ds1.y0).toBeCloseTo(ds0.y1 - ds0.y0, 6);
    });
});
