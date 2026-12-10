// @vitest-environment jsdom
// Axes and grids: axis titles and the room they reserve, tick label paint, and how an axis and a
// grid share their ticks.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, elements, setWarnings } from '../src/index.js';
import { resolveTheme } from '../src/core/theme.js';
import { tick, attach } from './helpers.js';

setWarnings(false);
const quiet = () => setWarnings(false);

const schema = {
    k: { type: 'categorical', domain: ['a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
    g: { type: 'categorical', domain: ['north', 'south', 'east', 'west', 'centre'] },
};
const data = [{ k: 'a', v: 40, g: 'north' }, { k: 'b', v: 80, g: 'south' }, { k: 'c', v: 20, g: 'east' }];
const bar = (more = {}) => plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' }, ...more } });

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, schema, data, ...spec });
    attach(c);
    return c;
}
const num = (el, a) => +el.getAttribute(a);
const bgTexts = (c) => [...c.dom().querySelectorAll('g.bg-layer text')];

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('y-axis title', () => {
    it('is rotated along the axis by default and flat with titleAngle: 0', async () => {
        quiet();
        const spec = {
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        };
        const el = Elicit({ ...spec, axes: { x: {}, y: { title: 'value' } } });
        attach(el);
        await tick();
        const t = [...el.dom().querySelectorAll('text')].find((n) => n.textContent === 'value');
        expect(t.getAttribute('transform')).toMatch(/rotate/);
        const flat = Elicit({ ...spec, axes: false, elements: [elements.axisY({ title: 'value', titleAngle: 0 })] });
        attach(flat);
        await tick();
        const f = [...flat.dom().querySelectorAll('text')].find((n) => n.textContent === 'value');
        expect(f.getAttribute('transform') || '').not.toMatch(/rotate/);
    });
});

describe('axis titles reserve their room', () => {
    it('grows the left band so a rotated y title past wide labels stays inside the chart', async () => {
        quiet();
        const el = Elicit({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 30, left: 30 },
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 40000] } },
            data: [{ k: 'a', v: 20000 }],
            axes: { x: {}, y: { title: 'population' } },
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        });
        attach(el);
        await tick();
        const m = el.dom().querySelector('g.scene-container').getAttribute('transform').match(/translate\(([\d.]+),/);
        expect(+m[1]).toBeGreaterThan(30);
        const t = [...el.dom().querySelectorAll('text')].find((n) => n.textContent === 'population');
        expect(+t.getAttribute('x') + +m[1]).toBeGreaterThan(0);
        expect(el.dom().querySelector('svg').getAttribute('width')).toBe('300');
    });
});

describe('an axis with no title', () => {
    function mount(spec) {
        const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
        attach(c);
        return c;
    }
    const origin = (c) => {
        const m = c.dom().querySelector('g.scene-container').getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return { left: +m[1], top: +m[2] };
    };
    const yAxisChart = (top) => mount({
        axes: true, margins: { top: 10, right: 10, bottom: 10, left: 10 },
        schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, top] } },
        data: [{ k: 'a', v: 1 }],
        marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
    });

    it('is given room for its longest tick label', async () => {
        const short = yAxisChart(10);
        const long = yAxisChart(1e9);
        await tick();
        const widest = (c) => Math.max(...[...c.dom().querySelectorAll('.axis text, text')].map((t) => (t.textContent || '').length));
        expect(widest(long)).toBeGreaterThan(widest(short));
        // The plot starts further in, past the wider labels.
        expect(origin(long).left).toBeGreaterThan(origin(short).left);
    });
});

describe('axis per-tick fill', () => {
    const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
    /** Mount a chart and wait for its first render. */
    async function mount(spec) {
        const el = Elicit({ ...frame, ...spec });
        attach(el);
        await tick();
        return el;
    }
    /** The scene nodes bound to the drawn elements matching `selector`. */
    const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

    it('falls back to the theme where the function returns nothing', async () => {
        const el = await mount({
            axes: false,
            schema: xy, data: [{ x: 1, y: 50 }],
            elements: [elements.axisX({ tickValues: [0, 1, 2], fill: (v) => (v === 1 ? '#ff0000' : undefined) })],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        const fills = nodesOf(el, 'text').filter((n) => n.background).map((n) => n.fill);
        const themed = resolveTheme().axis.labelFill;
        expect(fills).toEqual([themed, '#ff0000', themed]);
    });
});

describe('an axis and its grid', () => {
    const lines = (c) => [...c.dom().querySelectorAll('g.bg-layer line')];
    const flat = (l) => l.getAttribute('y1') === l.getAttribute('y2');
    const long = (l) => Math.abs(num(l, 'x2') - num(l, 'x1')) > 100;
    /** The lines of the features that draw only full-width horizontal lines: the grid. */
    const gridLines = (c) => {
        const byFeature = Map.groupBy(lines(c), (l) => l.__data__?.featureId);
        return [...byFeature.values()].filter((ls) => ls.every((l) => flat(l) && long(l))).flat();
    };
    /** The y axis's tick marks: short horizontal lines. */
    const yTicks = (c) => lines(c).filter((l) => flat(l) && !long(l) && num(l, 'x1') !== num(l, 'x2'));
    const ys = (ls) => ls.map((l) => num(l, 'y1')).sort((a, b) => a - b);

    it('`grid: true` borrows the ticks, not the spine paint', async () => {
        const c = mount({ axes: { y: { stroke: 'red', strokeWidth: 3, ticks: 3, grid: true } }, marks: [bar()] });
        await tick();
        const grid = gridLines(c);
        // One gridline at each of the axis's ticks: 0, 50 and 100.
        expect(yTicks(c).length).toBe(3);
        expect(ys(grid)).toEqual(ys(yTicks(c)));
        expect(grid.every((l) => l.getAttribute('stroke') !== 'red' && l.getAttribute('stroke-width') !== '3')).toBe(true);
    });

    it('`grid: { … }` still paints the grid its own way', async () => {
        const c = mount({ axes: { y: { stroke: 'red', grid: { stroke: 'blue' } } }, marks: [bar()] });
        await tick();
        const grid = gridLines(c);
        expect(grid.length).toBeGreaterThan(0);
        expect(grid.every((l) => l.getAttribute('stroke') === 'blue')).toBe(true);
    });

    it('`grid` on a composed axis warns; the `axes` config does not', async () => {
        const composed = await warned(() => { elements.axisY({ grid: true }); });
        expect(composed.some((m) => /axis\(\{ grid: … \}\) does nothing/.test(m))).toBe(true);
        const config = await warned(async () => { mount({ axes: { y: { grid: true }, x: { grid: { strokeDash: '2 3' } } }, marks: [bar()] }); });
        expect(config).toEqual([]);
    });
});

describe('a composed grid keeps the implicit axis', () => {
    const axisTexts = (c) => bgTexts(c).map((t) => t.textContent);

    it('gridX alone: the x axis still draws', async () => {
        const c = mount({ marks: [bar()], elements: [elements.gridX()] });
        await tick();
        expect(axisTexts(c)).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    });

    it('a composed axisX still replaces the implicit one', async () => {
        const c = mount({ marks: [bar()], elements: [elements.axisX({ tickFormat: (v) => `k:${v}` })] });
        await tick();
        const t = axisTexts(c);
        expect(t).toEqual(expect.arrayContaining(['k:a']));
        expect(t).not.toContain('a');
    });

    it('a composed grid stands in for axes.x.grid, and says so', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], axes: { x: { grid: true } }, elements: [elements.gridX()] });
            await tick();
        });
        expect(seen.some((m) => m.includes('axes.x.grid'))).toBe(true);
        expect(axisTexts(c)).toEqual(expect.arrayContaining(['a']));
    });
});
