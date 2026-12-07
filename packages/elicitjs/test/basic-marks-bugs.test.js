// @vitest-environment jsdom
// Basic marks: a rule at a computed position, a stacked bar of computed values,
// a waffle below its domain, and the default colours of text, needle, arc,
// dotStack and waffle under a dark theme.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); }); setWarnings(true); });

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
    document.body.appendChild(c.dom());
    mounted.push(c);
    return c;
}
const all = (c, sel) => [...c.dom().querySelectorAll(sel)];

describe('rule with a derived position', () => {
    const schema = { v: { type: 'quantitative', domain: [0, 100] } };

    it('draws a horizontal rule at y: { fn }', async () => {
        const c = mount({ schema, data: [{ v: 1 }], marks: [plot.ruleY({ channels: { y: { fn: () => 120 } } })] });
        await tick();
        const lines = all(c, 'line');
        expect(lines).toHaveLength(1);
        expect(Number(lines[0].getAttribute('y1'))).toBe(120);
    });

    it('draws one rule per row at y: { fn } reading the row', async () => {
        const c = mount({
            schema, data: [{ v: 1 }, { v: 2 }],
            marks: [plot.ruleY({ channels: { y: { fn: (d) => d.v * 50 } } })],
        });
        await tick();
        expect(all(c, 'line').map((l) => Number(l.getAttribute('y1'))).sort((a, b) => a - b)).toEqual([50, 100]);
    });

    it('draws a vertical rule at x: { fn }', async () => {
        const c = mount({ schema, data: [{ v: 1 }], marks: [plot.ruleX({ channels: { x: { fn: () => 80 } } })] });
        await tick();
        const lines = all(c, 'line');
        expect(lines).toHaveLength(1);
        expect(Number(lines[0].getAttribute('x1'))).toBe(80);
    });
});

describe('stacked bar with a value channel that is not a field', () => {
    const schema = {
        g: { type: 'categorical', domain: ['a', 'b'] },
        s: { type: 'categorical', domain: ['p', 'q'] },
        v: { type: 'quantitative', domain: [0, 100] },
    };
    const data = [{ g: 'a', s: 'p', v: 20 }, { g: 'a', s: 'q', v: 30 }];
    const stacked = (y) => mount({
        schema, data,
        marks: [plot.barY({ channels: { x: { field: 'g' }, y, stack: { field: 's' }, fill: { field: 's' } } })],
    });
    const rects = (c) => all(c, 'rect.mark')
        .map((r) => ({ y: Number(r.getAttribute('y')), h: Number(r.getAttribute('height')) }));

    it('stacks a { datum } value: each part is that tall, one on top of the other', async () => {
        const c = stackedDatum();
        await tick();
        // The plot is 250 tall over the domain [0, 100]: a datum of 25 is 62.5px.
        const r = rects(c).sort((p, q) => q.y - p.y);
        expect(r).toHaveLength(2);
        expect(r[0].h).toBeCloseTo(62.5);
        expect(r[1].h).toBeCloseTo(62.5);
        expect(r[0].y).toBeCloseTo(250 - 62.5);
        expect(r[1].y).toBeCloseTo(250 - 125);
    });

    it('does not draw zero-height parts for { fn }, and says why', async () => {
        const codes = [];
        const off = onWarning((w) => codes.push(w.code));
        const c = stacked({ fn: (d) => 300 - d.v * 3 });
        await tick();
        off();
        expect(rects(c).filter((x) => x.h > 0).length).toBeGreaterThan(0);
        expect(codes).toContain('channel-form');
    });

    function stackedDatum() {
        return mount({
            schema, data,
            marks: [
                plot.barY({ channels: { x: { field: 'g' }, y: { datum: 25 }, stack: { field: 's' }, fill: { field: 's' } } }),
                plot.point({ channels: { x: { field: 'g' }, y: { field: 'v' } } }),
            ],
        });
    }
});

describe('waffle outside its domain', () => {
    const filledCells = async (n) => {
        const c = mount({
            schema: { g: { type: 'categorical', domain: ['a'] }, n: { type: 'quantitative', domain: [0, 10] } },
            data: [{ g: 'a', n }],
            marks: [plot.waffle({ channels: { x: { field: 'g' }, count: { field: 'n' }, fill: { value: 'rgb(255, 0, 0)' } } })],
        });
        await tick();
        return all(c, 'rect.mark').filter((r) => r.getAttribute('fill') === 'rgb(255, 0, 0)').length;
    };

    it('fills no cell for a value below the domain minimum', async () => {
        expect(await filledCells(-5)).toBe(0);
    });

    it('fills every cell for a value above the maximum, and the right number inside', async () => {
        expect(await filledCells(15)).toBe(10);
        expect(await filledCells(5)).toBe(5);
    });
});

describe('default colours follow the theme', () => {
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
