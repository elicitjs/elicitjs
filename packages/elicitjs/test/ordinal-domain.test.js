// @vitest-environment jsdom
// Encoding never changes a scale's domain. d3's ordinal scale adds an unseen value
// to its domain when asked for it; here a value outside a closed domain gets the
// channel's fallback (a colour: theme.muted), and the legend lists exactly the
// scale's domain.
import { describe, it, expect, afterEach } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, elements, setWarnings } from '../src/index.js';
import { DEFAULT_THEME } from '../src/core/theme.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); }); });

function mount(chart) {
    document.body.appendChild(chart.dom());
    mounted.push(chart);
    return chart;
}

const schema = {
    fruit: { type: 'categorical', domain: ['apple', 'pear'] },
    n: { type: 'quantitative', domain: [0, 10] },
};
const rows = () => [{ fruit: 'apple', n: 3 }, { fruit: 'pear', n: 5 }, { fruit: 'kiwi', n: 7 }, { fruit: 'fig', n: 2 }];
const chartOf = (data, fill = { field: 'fruit' }, extra = {}) => mount(Elicit({
    width: 300, height: 200, schema, data,
    marks: [plot.bar({ channels: { x: { field: 'fruit' }, y: { field: 'n' }, fill } })],
    elements: [elements.legend({ channel: 'fill' })],
    ...extra,
}));
const fills = (chart) => [...chart.dom().querySelectorAll('rect.mark')].map((r) => r.getAttribute('fill'));
const texts = (chart) => [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('an ordinal scale keeps its domain while marks are encoded', () => {
    setWarnings(false);

    it('paints a value outside a closed domain muted, and the legend lists only the domain', async () => {
        const chart = chartOf(rows());
        await tick();
        expect(chart.scale('fill').domain).toEqual(['apple', 'pear']);
        const [apple, pear, kiwi, fig] = fills(chart);
        expect(apple).not.toBe(pear);
        expect([kiwi, fig]).toEqual([DEFAULT_THEME.muted, DEFAULT_THEME.muted]);
        expect(texts(chart).filter((t) => t === 'kiwi' || t === 'fig')).toEqual([]);
        // A second render reads the same domain.
        chart.set('n', 4, { index: 0 });
        await tick();
        expect(chart.scale('fill').domain).toEqual(['apple', 'pear']);
    });

    it('gives each row the same colour whatever the row order', async () => {
        const a = chartOf(rows());
        const b = chartOf([...rows()].reverse());
        await tick();
        expect(fills(b).reverse()).toEqual(fills(a));
    });

    it('takes the theme muted colour', async () => {
        const chart = chartOf(rows(), { field: 'fruit' }, { theme: { muted: 'rebeccapurple' } });
        await tick();
        expect(fills(chart).slice(2)).toEqual(['rebeccapurple', 'rebeccapurple']);
    });

    it('does not grow an author-supplied d3 ordinal scale either', async () => {
        const chart = chartOf(rows(), { field: 'fruit', scale: d3.scaleOrdinal(['red', 'blue']) });
        await tick();
        expect(chart.scale('fill').domain).toEqual(['apple', 'pear']);
        expect(fills(chart)).toEqual(['red', 'blue', DEFAULT_THEME.muted, DEFAULT_THEME.muted]);
    });
});
