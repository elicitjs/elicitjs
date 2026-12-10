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

describe('the legends key', () => {
    it('`legends: true` draws a legend no mark composes, and the bars make room for it', async () => {
        const c = attach(Elicit({
            width: 420, height: 240,
            margins: { top: 16, right: 16, bottom: 30, left: 34 },
            data: [{ cat: 'A', n: 40, team: 'north' }, { cat: 'B', n: 65, team: 'south' }, { cat: 'C', n: 28, team: 'north' }],
            schema: {
                cat: { type: 'categorical', domain: ['A', 'B', 'C'] },
                n: { type: 'quantitative', domain: [0, 100] },
                team: { type: 'categorical', domain: ['north', 'south'] },
            },
            legends: true,
            marks: [plot.bar({ channels: { x: { field: 'cat' }, y: { field: 'n', edit: edit.move() }, fill: { field: 'team' } } })],
        }));
        await tick();
        const svg = c.dom().querySelector('svg');
        expect(svg.querySelectorAll('rect').length).toBeGreaterThan(3);
        expect(svg.querySelectorAll('text').length).toBeGreaterThan(3);
        expect(texts(c)).toEqual(expect.arrayContaining(['north', 'south']));
        // The rightmost bar stops short of the chart's edge.
        const right = Math.max(...[...svg.querySelectorAll('rect.mark')].map((r) => +r.getAttribute('x') + +r.getAttribute('width')));
        expect(right).toBeGreaterThan(0);
        expect(right).toBeLessThan(+svg.getAttribute('width') - 40);
    });
});

describe('a discrete colour legend', () => {
    const regions = ['North', 'South', 'East', 'West'];
    const spec = {
        width: 380, height: 220,
        margins: { top: 20, right: 16, bottom: 30, left: 40 },
        data: [{ group: 'North', value: 12 }, { group: 'South', value: 8 }, { group: 'East', value: 15 }, { group: 'West', value: 6 }],
        schema: { group: { type: 'categorical', domain: regions }, value: { type: 'quantitative', domain: [0, 16] } },
        marks: [
            plot.barY({ channels: { x: { field: 'group' }, y: { field: 'value' }, fill: { field: 'group' } } }),
            elements.legendColor({ anchor: 'right' }),
        ],
    };

    it('reserves its band: the plane is narrower than the plot without it', async () => {
        const c = attach(Elicit(spec));
        await tick();
        // Without the legend the plot is 380 - 40 - 16 = 324 wide.
        const planeW = +c.dom().querySelector('rect.plane').getAttribute('width');
        expect(planeW).toBeGreaterThan(150);
        expect(planeW).toBeLessThan(300);
    });

    it('draws one swatch per category, in the colours the bars have', async () => {
        const c = attach(Elicit(spec));
        await tick();
        const svg = c.dom().querySelector('svg');
        const swatches = [...svg.querySelectorAll('rect.bg-rect')]
            .map((r) => r.getAttribute('fill')).filter((f) => f && f !== 'none');
        const bars = [...svg.querySelectorAll('rect.mark')].map((r) => r.getAttribute('fill'));
        expect(swatches).toHaveLength(4);
        expect(swatches).toEqual(bars);
    });

    it('takes the field name as its title', async () => {
        const c = attach(Elicit(spec));
        await tick();
        expect(texts(c)).toContain('group');
    });
});

describe('legends for size, angle and stroke width', () => {
    it('a size legend draws graduated circles, not a grey ramp', async () => {
        const c = attach(Elicit({
            width: 400, height: 230,
            margins: { top: 20, right: 20, bottom: 24, left: 24 },
            axes: false,
            data: [
                { city: 'A', x: 20, y: 70, people: 120 }, { city: 'B', x: 55, y: 40, people: 640 },
                { city: 'C', x: 85, y: 76, people: 980 }, { city: 'D', x: 38, y: 22, people: 320 },
            ],
            schema: {
                city: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                people: { type: 'quantitative', domain: [0, 1000] },
            },
            marks: [
                plot.point({ fill: '#50AEB7', fillOpacity: 0.5, channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 'people' } } }),
                elements.legendSize({ anchor: 'right' }),
            ],
        }));
        await tick();
        const svg = c.dom().querySelector('svg');
        const grey = [...svg.querySelectorAll('rect')].filter((r) => r.getAttribute('fill') === '#94a3b8');
        expect(grey).toHaveLength(0);
        // The four dots plus the legend's own circles.
        const radii = [...svg.querySelectorAll('circle')].map((n) => +n.getAttribute('r')).sort((a, b) => a - b);
        expect(radii.length).toBeGreaterThanOrEqual(6);
        expect(radii[radii.length - 1]).toBeGreaterThan(radii[0] + 6);
    });

    it('a strokeWidth legend draws segments of differing weight; a theta legend, spokes at differing bearings', async () => {
        const c = attach(Elicit({
            width: 460, height: 210,
            margins: { top: 18, right: 18, bottom: 22, left: 22 },
            axes: false,
            data: [{ site: 'A', x: 60, bearing: 20, flow: 2 }, { site: 'B', x: 140, bearing: 75, flow: 6 }, { site: 'C', x: 220, bearing: 130, flow: 9 }],
            schema: {
                site: { type: 'categorical', domain: ['A', 'B', 'C'] },
                x: { type: 'quantitative', domain: [0, 280] },
                bearing: { type: 'quantitative', domain: [0, 180] },
                flow: { type: 'quantitative', domain: [0, 10] },
            },
            marks: [plot.needle({
                channels: {
                    x: { field: 'x' }, y: { value: 90 },
                    theta: { field: 'bearing', legend: { anchor: 'right' } },
                    strokeWidth: { field: 'flow', legend: { anchor: 'right' } },
                },
            })],
        }));
        await tick();
        const lines = [...c.dom().querySelectorAll('svg line')].map((l) => ({
            dx: +l.getAttribute('x2') - +l.getAttribute('x1'),
            dy: +l.getAttribute('y2') - +l.getAttribute('y1'),
            w: +l.getAttribute('stroke-width'),
        }));
        const flat = lines.filter((l) => Math.abs(l.dy) < 0.5 && Math.abs(l.dx) > 20);
        const angled = lines.filter((l) => Math.abs(l.dy) > 0.5 || (Math.abs(l.dx) > 0 && Math.abs(l.dx) < 25));
        const weights = [...new Set(flat.map((l) => l.w))].sort((a, b) => a - b);
        const bearings = [...new Set(angled.map((l) => Math.round(Math.atan2(-l.dy, l.dx) * 180 / Math.PI)))].sort((a, b) => a - b);
        expect(weights.length).toBeGreaterThanOrEqual(4);
        expect(weights[weights.length - 1]).toBeGreaterThan(weights[0]);
        expect(bearings.length).toBeGreaterThanOrEqual(3);
        expect(bearings[bearings.length - 1] - bearings[0]).toBeGreaterThan(60);
    });
});
