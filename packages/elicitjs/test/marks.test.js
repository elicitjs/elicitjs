// @vitest-environment jsdom
// Rules every mark shares: a span with one end given, derived channels, missing values,
// default colours from the theme, and the raw-channel warning.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { rawChannel } from '../src/plot/mark.js';
import { tick, attach, captureWarnings } from './helpers.js';

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a span with one end given', () => {
    beforeEach(() => { setWarnings(false); });
    const cat = { schema: { c: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } }, data: [{ c: 'a', v: 50 }] };
    // Inner plot 300x200: v = 50 is y = 100, the baseline (0) is y = 200.
    it('bar runs from the baseline to the given end', async () => {
        const [node] = nodesOf(await mount({ ...cat, marks: [plot.barY({ channels: { x: { field: 'c' }, y2: { field: 'v' } } })] }), 'rect');
        expect(node.y).toBeCloseTo(100);
        expect(node.height).toBeCloseTo(100);
    });
    it('rect runs from the baseline to the given end', async () => {
        const [node] = nodesOf(await mount({ ...cat, marks: [plot.rect({ channels: { x: { field: 'c' }, y2: { field: 'v' } } })] }), 'rect');
        expect(node.y).toBeCloseTo(100);
        expect(node.height).toBeCloseTo(100);
    });
    it('area fills from the baseline to the given end', async () => {
        const data = [{ x: 0, v: 50 }, { x: 3, v: 50 }];
        const schema = { x: { type: 'quantitative', domain: [0, 3] }, v: { type: 'quantitative', domain: [0, 100] } };
        const [node] = nodesOf(await mount({ schema, data, marks: [plot.areaY({ channels: { x: { field: 'x' }, y2: { field: 'v' } } })] }), 'path');
        const ys = node.points.map((p) => p[1]);
        expect(Math.min(...ys)).toBeCloseTo(100);
        expect(Math.max(...ys)).toBeCloseTo(200);
    });
    it('tick spans from the baseline to the given end', async () => {
        const schema = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
        const [node] = nodesOf(await mount({ schema, data: [{ x: 2, y: 50 }], marks: [plot.tickY({ channels: { x2: { field: 'x' }, y: { field: 'y' } } })] }), 'line');
        expect(Math.min(node.x1, node.x2)).toBeCloseTo(0);
        expect(Math.max(node.x1, node.x2)).toBeCloseTo(200);
    });
});

describe('a derived channel gets (d, i, data)', () => {
    beforeEach(() => { setWarnings(false); });
    const complete = (calls) => calls.length > 0 && calls.every(([i, data]) => typeof i === 'number' && Array.isArray(data));

    it('dotStack position', async () => {
        const calls = [];
        await mount({
            schema: { k: { type: 'categorical', domain: ['a', 'b'] } },
            data: [{ k: 'a' }, { k: 'a' }, { k: 'b' }],
            marks: [plot.dotStackY({ ghost: false, channels: { x: { fn: (d, i, data) => { calls.push([i, data]); return d.k === 'a' ? 50 : 150; } } } })],
        });
        expect(complete(calls)).toBe(true);
    });
});

describe('missing values on dot-like marks', () => {
    beforeEach(() => { setWarnings(false); });
    it('a tick or a dot with a null value draws nothing (no mid-axis fallback)', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [{ k: 'a', v: 4 }, { k: 'b', v: null }],
            marks: [plot.tickY({ channels: { x: { field: 'k' }, y: { field: 'v' } } }), plot.point({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        });
        attach(el);
        await tick();
        expect(el.dom().querySelectorAll('line.mark-line, line').length).toBeGreaterThanOrEqual(1);
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(1);
        const ticks = [...el.dom().querySelectorAll('line')].filter((l) => l.__data__ && l.__data__.index != null);
        expect(ticks.length).toBe(1);
    });
});

describe('default colours follow the theme', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    function mount(spec) {
        const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
        attach(c);
        return c;
    }
    const all = (c, sel) => [...c.dom().querySelectorAll(sel)];

    const schema = {
        g: { type: 'categorical', domain: ['a', 'b'] },
        v: { type: 'quantitative', domain: [0, 10] },
    };
    const data = [{ g: 'a', v: 4 }, { g: 'b', v: 7 }];
    const paint = async (spec, sel, attr) => {
        const c = mount({ schema, data, theme: 'dark', ...spec });
        await tick();
        return all(c, sel).map((n) => n.getAttribute(attr));
    };
    // `none(list, ...old)`: no painted colour is one of the light-theme colours the mark used to hard-code.
    const none = (list, ...old) => list.forEach((v) => expect(old).not.toContain(v));

    it('text', async () => {
        const fills = await paint({ marks: [plot.text({ channels: { x: { field: 'g' }, y: { field: 'v' }, text: { field: 'g' } } })] }, 'text', 'fill');
        expect(fills.length).toBeGreaterThan(0);
        none(fills, '#111');
    });

    it('needle', async () => {
        const fills = await paint({ marks: [plot.needle({ channels: { theta: { field: 'v' } } })] }, 'path.mark-line', 'fill');
        expect(fills.length).toBeGreaterThan(0);
        none(fills, '#1e293b');
    });

    it('arc: fill', async () => {
        const spec = { marks: [plot.arc({ channels: { theta: { field: 'v' } } })] };
        const fills = await paint(spec, 'path.mark-line', 'fill');
        expect(fills.length).toBeGreaterThan(0);
        none(fills, '#4f46e5');
    });

    it('dotStack: ghost ring and count label', async () => {
        const spec = { marks: [plot.dotStack({ label: true, channels: { x: { field: 'g' } } })] };
        const c = mount({ schema, data, theme: 'dark', ...spec });
        await tick();
        const ring = all(c, 'circle.mark').filter((n) => n.getAttribute('fill') === 'none').map((n) => n.getAttribute('stroke'));
        expect(ring.length).toBeGreaterThan(0);
        none(ring, '#bbb');
        const labels = all(c, 'text.mark').map((n) => n.getAttribute('fill'));
        expect(labels.length).toBeGreaterThan(0);
        none(labels, '#555');
    });

    it('waffle: empty cells', async () => {
        const c = mount({
            schema, data: [{ g: 'a', v: 2 }], theme: 'dark',
            marks: [plot.waffle({ channels: { x: { field: 'g' }, count: { field: 'v' } } })],
        });
        await tick();
        const fills = all(c, 'rect.mark').map((n) => n.getAttribute('fill'));
        expect(fills.length).toBeGreaterThan(0);
        none(fills, '#eee');
    });

    it('the default theme keeps its look', async () => {
        const c = mount({
            schema, data, marks: [plot.text({ channels: { x: { field: 'g' }, y: { field: 'v' }, text: { field: 'g' } } })],
        });
        await tick();
        // ui.ink on the default theme, close to the old #111.
        expect(all(c, 'text').map((n) => n.getAttribute('fill'))).toContain('#1f2937');
    });
});

describe('the raw-channel warning', () => {
    beforeEach(() => { setWarnings(false); });
    it('does not call every mark a text mark', () => {
        const seen = captureWarnings(() => rawChannel({ curve: { datum: 'step' } }, 'curve', {}, 'linear'));
        expect(seen.length).toBe(1);
        expect(seen[0]).not.toMatch(/text mark/);
    });
});

describe('a derived fill', () => {
    it('re-derives from the committed rows on every drag of its source field', async () => {
        // The /concepts threshold example. Inner plot 300x200: x = 3 px a unit.
        const el = await mount({
            data: [{ x: 25, y: 50 }, { x: 75, y: 50 }],
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.point({
                size: 10,
                channels: {
                    x: { field: 'x', edit: edit.move() }, y: { field: 'y' },
                    fill: { fn: (d) => (d.x > 50 ? '#EE7B5E' : '#50AEB7') },
                },
            })],
        });
        const fill = () => el.dom().querySelector('circle.mark').getAttribute('fill').toLowerCase();
        const drag = (to) => {
            const node = { ...el.dom().querySelector('circle.mark').__data__ };
            el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
            el.emit({ type: 'drag', node, x: to * 3, y: node.cy });
            el.emit({ type: 'dragend', node, x: to * 3, y: node.cy });
        };
        expect(fill()).toBe('#50aeb7');
        drag(85);
        await tick();
        expect(el.getData()[0].x).toBeGreaterThan(50);
        expect(fill()).toBe('#ee7b5e');
        drag(20);
        await tick();
        expect(fill()).toBe('#50aeb7');
    });
});
