// @vitest-environment jsdom
// Legends: where a legend sits beside the plot and the axis, its direction and colour channel, a
// legend with no categories yet, a ramp over dates, and what a composed legend takes from its channel.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, elements, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
    attach(c);
    return c;
}
const texts = (c) => [...c.dom().querySelectorAll('text')].map((t) => t.textContent);

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('legend placement', () => {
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
    /** The plot's offset in the svg. */
    const origin = (c) => {
        const m = c.dom().querySelector('g.scene-container').getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/);
        return { left: +m[1], top: +m[2] };
    };
    const num = (el, a) => +el.getAttribute(a);
    const bgTexts = (c) => [...c.dom().querySelectorAll('g.bg-layer text')];

    describe('a legend reserves by its side', () => {
        const tight = { axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

        it('a vertical legend on top stays above the plot', async () => {
            const c = mount({ ...tight, marks: [bar({ fill: { field: 'g', legend: { anchor: 'top', orientation: 'vertical' } } })] });
            await tick();
            const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
            expect(swatches).toHaveLength(5);
            // Scene y 0 is the plot's top edge.
            expect(Math.max(...swatches.map((r) => num(r, 'y') + num(r, 'height')))).toBeLessThanOrEqual(0);
        });

        it('a horizontal legend on the right stays inside the chart', async () => {
            const c = mount({ ...tight, marks: [bar({ fill: { field: 'g', legend: { anchor: 'right', orientation: 'horizontal' } } })] });
            await tick();
            const { left } = origin(c);
            const plotW = num(c.dom().querySelector('rect.plane'), 'width');
            const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
            expect(Math.min(...swatches.map((r) => num(r, 'x')))).toBeGreaterThanOrEqual(plotW);
            expect(Math.max(...swatches.map((r) => num(r, 'x') + num(r, 'width'))) + left).toBeLessThanOrEqual(400);
        });
    });

    describe('legend bands and the axis', () => {
        it('a bottom legend sits past turned tick labels and the axis title', async () => {
            const long = ['a very long category label', 'b another long label', 'c third long label'];
            const c = mount({
                schema: { ...schema, k: { type: 'categorical', domain: long } },
                data: data.map((d, i) => ({ ...d, k: long[i] })),
                axes: { x: { labelAngle: 60, title: 'Category' } },
                marks: [bar({ fill: { field: 'g', legend: { anchor: 'bottom' } } })],
            });
            await tick();
            const axisTitle = bgTexts(c).find((t) => t.textContent === 'Category');
            const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
            expect(Math.min(...swatches.map((r) => num(r, 'y')))).toBeGreaterThan(num(axisTitle, 'y'));
        });

        it('a bottom legend wraps at the plot width a side legend leaves', async () => {
            const cats = ['alpha one', 'bravo two', 'charlie three', 'delta four', 'echo five', 'foxtrot six', 'golf seven', 'hotel eight'];
            const sides = ['a rather long legend label', 'another rather long label'];
            const c = Elicit({
                width: 420, height: 300, axes: false,
                schema: { ...schema, g: { type: 'categorical', domain: cats }, h: { type: 'categorical', domain: sides } },
                data: [{ k: 'a', v: 40, g: cats[0], h: sides[0] }, { k: 'b', v: 80, g: cats[1], h: sides[1] }],
                marks: [bar({ fill: { field: 'g', legend: { anchor: 'bottom' } }, stroke: { field: 'h', legend: { anchor: 'right' } } })],
            });
            attach(c);
            await tick();
            const { top } = origin(c);
            const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
            expect(Math.max(...swatches.map((r) => num(r, 'y') + num(r, 'height'))) + top).toBeLessThanOrEqual(300);
        });
    });
});

describe('legend orientation', () => {
    it('`orientation` sets the direction; `orient` is unknown and warns', async () => {
        const lg = elements.legendColor({ anchor: 'right', orientation: 'horizontal' });
        expect(lg.orientation).toBe('horizontal');
        expect(elements.legendColor({ anchor: 'right' }).orientation).toBe('vertical');
        const seen = await warned(() => { elements.legendColor({ orient: 'horizontal' }); });
        expect(seen.some((m) => m.includes('orient: …'))).toBe(true);
    });
});

describe('legendColor pins a colour channel', () => {
    it('keeps fill or stroke', () => {
        expect(elements.legendColor().channel).toBe('fill');
        expect(elements.legendColor({ channel: 'stroke' }).channel).toBe('stroke');
    });

    it('warns on any other channel and draws fill', async () => {
        let lg;
        const seen = await warned(() => { lg = elements.legendColor({ channel: 'size' }); });
        expect(lg.channel).toBe('fill');
        expect(seen.some((m) => m.includes('legendColor({ channel: "size" })'))).toBe(true);
    });
});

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

    it('takes a time format and tickValues, as numbers or Dates', async () => {
        const c = mount({
            schema: { d: { type: 'temporal', domain: [new Date('2020-01-01'), new Date('2024-01-01')] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [{ d: new Date('2021-06-01'), v: 3 }],
            marks: [
                plot.point({ channels: { x: { field: 'v' }, y: { field: 'v' }, fill: { field: 'd' } } }),
                elements.legendColor({ tickFormat: '%Y', tickValues: [new Date(2021, 0, 1).getTime(), new Date(2023, 0, 1)] }),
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
