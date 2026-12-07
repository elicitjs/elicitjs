// @vitest-environment jsdom
// A legend's first category, date ramps, and options a composed legend takes from the channel.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, elements, edit, setWarnings } from '../src/index.js';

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
const texts = (c) => [...c.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('a legend with no categories yet', () => {
    it('draws the plus that adds the first one', async () => {
        const c = mount({
            schema: { g: { type: 'categorical', domain: [] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [],
            marks: [
                plot.barY({ channels: { x: { field: 'g' }, y: { field: 'v' }, fill: { field: 'g' } } }),
                elements.legendColor({ edit: edit.scale.categories() }),
            ],
        });
        await tick();
        expect(texts(c)).toContain('＋');
    });
});

describe('a colour ramp over dates', () => {
    it('labels its ticks as dates, as a time axis does', async () => {
        const c = mount({
            schema: { d: { type: 'temporal', domain: [new Date('2020-01-01'), new Date('2024-01-01')] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [{ d: new Date('2021-06-01'), v: 3 }],
            marks: [
                plot.point({ channels: { x: { field: 'v' }, y: { field: 'v' }, fill: { field: 'd' } } }),
                elements.legendColor(),
            ],
        });
        await tick();
        const labels = texts(c).filter((t) => t !== 'd');
        expect(labels.length).toBeGreaterThan(1);
        for (const t of labels) expect(t).toMatch(/^(\d{4}|[A-Z][a-z]{2}( \d{2})?)$/);
    });

    it('takes a time format and listed ticks, as numbers or Dates', async () => {
        const c = mount({
            schema: { d: { type: 'temporal', domain: [new Date('2020-01-01'), new Date('2024-01-01')] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [{ d: new Date('2021-06-01'), v: 3 }],
            marks: [
                plot.point({ channels: { x: { field: 'v' }, y: { field: 'v' }, fill: { field: 'd' } } }),
                elements.legendColor({ tickFormat: '%Y', ticks: [new Date(2021, 0, 1).getTime(), new Date(2023, 0, 1)] }),
            ],
        });
        await tick();
        expect(texts(c).filter((t) => t !== 'd')).toEqual(['2021', '2023']);
    });
});

describe('a composed legend takes what the channel gives it', () => {
    const schema = {
        g: { type: 'categorical', domain: ['a', 'b', 'c'] },
        h: { type: 'categorical', domain: ['p', 'q'] },
        v: { type: 'quantitative', domain: [0, 10] },
    };
    const data = [{ g: 'a', h: 'p', v: 3 }];
    const bar = (channels) => plot.barY({ channels: { x: { field: 'g' }, y: { field: 'v' }, ...channels } });
    const chips = (c) => [...c.dom().querySelectorAll('.bg-layer rect, rect')].map((n) => n.__data__).filter((n) => n && n.category !== undefined);

    it('arms the edit given on the channel', async () => {
        const c = mount({
            schema, data,
            marks: [bar({ fill: { field: 'g', legend: { edit: edit.legend.category() } } }), elements.legendColor({ anchor: 'bottom' })],
        });
        await tick();
        expect(chips(c)).toHaveLength(3);
        c.emit({ type: 'click', node: chips(c)[1] });
        expect(c.getData()[0].g).toBe('b');
    });

    it('arms a legend-scoped edit on the channel', async () => {
        const c = mount({
            schema, data,
            marks: [bar({ fill: { field: 'g', edit: edit.legend.category() } }), elements.legendColor()],
        });
        await tick();
        expect(chips(c)).toHaveLength(3);
    });

    it('takes the title from the channel', async () => {
        const c = mount({
            schema, data,
            marks: [bar({ fill: { field: 'g', legend: { title: 'Region' } } }), elements.legendColor()],
        });
        await tick();
        expect(texts(c)).toContain('Region');
    });

    it('draws the field the channel names when the element names none', async () => {
        const c = mount({
            schema, data,
            marks: [bar({ fill: { field: 'g' } }), plot.point({ channels: { x: { field: 'g' }, y: { field: 'v' }, fill: { field: 'h', legend: { title: 'H' } } } }), elements.legendColor({ field: 'h' })],
        });
        await tick();
        expect(texts(c)).toContain('H');
        expect(texts(c)).toContain('p');
    });
});

describe('an axis with no title', () => {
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
