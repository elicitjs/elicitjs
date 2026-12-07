// @vitest-environment jsdom
// Basic marks: a rule at a computed position, a stacked bar of computed values,
// a waffle below its domain, and the default colours of text, needle, arc,
// dotStack and waffle under a dark theme.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';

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
