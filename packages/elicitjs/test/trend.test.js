// @vitest-environment jsdom
// plot.trend and plot.trendBand: paint, grips, a curve on log scales, and a default
// colour that follows the theme.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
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

describe('trend handles', () => {
    beforeEach(() => { setWarnings(false); });
    it('take handleColor', async () => {
        const el = await mount({
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ intercept: 2, slope: 0.5 }],
            marks: [plot.trend({ handles: true, handleColor: '#ff0000', channels: { intercept: { field: 'intercept' }, slope: { field: 'slope' } } })],
        });
        const fills = nodesOf(el, 'circle').map((n) => n.fill);
        expect(fills.length).toBeGreaterThan(0);
        expect(new Set(fills)).toEqual(new Set(['#ff0000']));
    });
});

describe('trend paint', () => {
    beforeEach(() => { setWarnings(false); });
    const schema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, intercept: { type: 'quantitative' }, slope: { type: 'quantitative' }, s: { type: 'quantitative' } };
    const data = [{ intercept: 2, slope: 0.5, s: 1 }];
    const line = { intercept: { field: 'intercept' }, slope: { field: 'slope' } };

    it('the line takes strokeDash, opacity and strokeOpacity', async () => {
        const el = await mount({ schema, data, marks: [plot.trend({ handles: false, strokeDash: '4 2', opacity: 0.3, strokeOpacity: 0.5, channels: line })] });
        const [node] = nodesOf(el, 'line');
        expect(node.strokeDasharray).toBe('4 2');
        expect(node.opacity).toBe(0.3);
        expect(node.strokeOpacity).toBe(0.5);
        expect(node.fill).toBeUndefined();
    });
    it('a band takes opacity in every form, and its sampled lines a dash', async () => {
        const band = (o) => plot.trendBand({ opacity: 0.4, strokeDash: '2 2', ...o, channels: { ...line, interceptSpread: { field: 's' } } });
        const region = nodesOf(await mount({ schema, data, marks: [band({})] }), 'path');
        expect(region.map((n) => n.opacity)).toEqual([0.4]);
        // A filled form keeps no outline: `stroke` paints the sampled fan.
        expect(region[0].stroke).toBe('none');
        const rings = nodesOf(await mount({ schema, data, marks: [band({ render: 'gradient', levels: 3 })] }), 'path');
        expect(rings.length).toBe(3);
        expect(new Set(rings.map((n) => n.opacity))).toEqual(new Set([0.4]));
        const fan = nodesOf(await mount({ schema, data, marks: [band({ render: 'samples', samples: 5 })] }), 'line');
        expect(fan.length).toBe(5);
        expect(new Set(fan.map((n) => `${n.opacity}|${n.strokeDasharray}`))).toEqual(new Set(['0.4|2 2']));
    });
    it('grips carry the theme handle stroke', async () => {
        const el = await mount({ schema, data, marks: [plot.trend({ channels: { intercept: { field: 'intercept', edit: edit.trend.intercept() }, slope: { field: 'slope' } } })] });
        const grips = nodesOf(el, 'circle');
        expect(grips.length).toBeGreaterThan(0);
        for (const g of grips) {
            expect(g.stroke).toBe('#fff');
            expect(g.strokeWidth).toBeGreaterThan(0);
        }
    });
});

// Charts drawn with motion off.
describe('trend lines and colours', () => {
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
    /** Handle circles: not the effect overlays. */
    const circles = (c) => nodesOf(c, 'circle').filter((n) => n.channel);
    const trendSchema = {
        x: { type: 'quantitative', domain: [-10, 10] }, y: { type: 'quantitative', domain: [-10, 10] },
        intercept: { type: 'quantitative' }, slope: { type: 'quantitative' },
    };

    describe('a trend on log scales', () => {
        // Inner plot 300x200; both axes log over [1, 100], so a decade is half the axis.
        const logSchema = {
            x: { type: 'quantitative', domain: [1, 100] }, y: { type: 'quantitative', domain: [1, 100] },
            intercept: { type: 'quantitative' }, slope: { type: 'quantitative' },
        };
        const chart = (scale, edits = {}) => mount({
            schema: logSchema,
            data: [{ intercept: 5, slope: 0.5 }],
            marks: [plot.trend({ channels: {
                x: { field: 'x', scale }, y: { field: 'y', scale },
                intercept: { field: 'intercept', edit: edit.trend.intercept() },
                slope: { field: 'slope', edit: edit.trend.slope() },
                ...edits,
            } })],
        });
        const xAt = (px) => 10 ** (2 * px / 300);
        const yAt = (py) => 10 ** (2 * (200 - py) / 200);

        it('draws the data-space line as a curve through the scales', async () => {
            const c = await chart('log');
            const drawn = nodesOf(c, 'path').find((n) => n.points && n.points.length > 2 && !n.channel);
            expect(drawn).toBeTruthy();
            for (const [px, py] of drawn.points) {
                expect(yAt(py)).toBeCloseTo(5 + 0.5 * xAt(px), 4);
            }
            // Not collinear in pixels: the middle bows away from the chord.
            const pts = drawn.points;
            const [a, m, b] = [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]];
            const chord = a[1] + (b[1] - a[1]) * (m[0] - a[0]) / (b[0] - a[0]);
            expect(Math.abs(m[1] - chord)).toBeGreaterThan(2);
        });

        it('keeps the grips on the drawn line', async () => {
            const c = await chart('log');
            const grips = circles(c);
            // The anchor is the domain's start, so the near end grip would sit on the
            // intercept handle and is left out; the far one turns the line.
            expect(grips.map((g) => g.channel).sort()).toEqual(['intercept', 'slope']);
            // A grip pulled in along the curve sits on a sample chord: well under a pixel off.
            for (const g of grips) expect(yAt(g.cy)).toBeCloseTo(5 + 0.5 * xAt(g.cx), 1);
        });

        it('keeps the two-point line on linear scales', async () => {
            const c = await chart(undefined);
            expect(nodesOf(c, 'line').length).toBeGreaterThan(0);
            expect(nodesOf(c, 'path').filter((n) => n.points && !n.channel)).toHaveLength(0);
        });
    });

    describe('a trend\'s default colour', () => {
        const chart = (theme) => mount({
            theme,
            schema: { ...trendSchema },
            data: [{ intercept: 0, slope: 1 }],
            marks: [plot.trend({ channels: { slope: { field: 'slope', edit: edit.trend.slope() } } })],
        });
        const lineOf = (c) => nodesOf(c, 'line').find((n) => n.stroke);

        it('follows the theme: light chart ink on dark', async () => {
            const dark = lineOf(await chart('dark'));
            expect(dark.stroke).toBe('#cbd5e1');
            expect(circles(await chart('dark')).every((g) => g.fill !== '#333')).toBe(true);
        });

        it('stays a dark grey on the default theme', async () => {
            expect(lineOf(await chart(undefined)).stroke).toBe('#374151');
        });

        it('still takes a colour the author gives', async () => {
            const c = await mount({
                schema: trendSchema, data: [{ intercept: 0, slope: 1 }],
                marks: [plot.trend({ stroke: 'crimson', channels: { slope: { field: 'slope' } } })],
            });
            expect(lineOf(c).stroke).toBe('crimson');
        });
    });
});

describe('trendBand', () => {
    beforeEach(() => { setWarnings(false); });
    const schema = {
        x: { type: 'quantitative', domain: [-10, 10] }, y: { type: 'quantitative', domain: [-10, 10] },
        intercept: { type: 'quantitative' }, slope: { type: 'quantitative' },
        aSd: { type: 'quantitative' }, bSd: { type: 'quantitative' },
    };
    const line = { intercept: { field: 'intercept', edit: edit.trend.intercept() }, slope: { field: 'slope', edit: edit.trend.slope() } };

    it('draws one region, a polygon per gradient level, or a line per sample', async () => {
        // The /marks/trend "three readings of one band" example.
        const band = (render) => mount({
            width: 200, height: 170, axes: true, motion: false, margins: { top: 10, right: 10, bottom: 22, left: 26 },
            schema, data: [{ intercept: 1, slope: 0.4, aSd: 1.5, bSd: 0.25 }],
            marks: [
                plot.trendBand({ render, levels: 6, samples: 80, fill: '#1B3F60', stroke: '#1B3F60', channels: { interceptSpread: { field: 'aSd' }, slopeSpread: { field: 'bSd' } } }),
                plot.trend({ stroke: '#1B3F60', channels: line }),
            ],
        });
        const region = await band('region');
        const gradient = await band('gradient');
        const samples = await band('samples');
        expect(region.dom().querySelectorAll('svg path').length).toBe(1);
        expect(gradient.dom().querySelectorAll('svg path').length).toBe(6);
        // Measured against the region chart, which differs only in the band.
        expect(samples.dom().querySelectorAll('svg line').length - region.dom().querySelectorAll('svg line').length).toBe(80);
    });

    it('a spread handle writes its own spread and leaves the line alone', async () => {
        // The /marks/trend "editing the band" example.
        const el = await mount({
            width: 360, height: 300, motion: false, margins: { top: 16, right: 16, bottom: 28, left: 34 },
            schema, data: [{ intercept: 1, slope: 0.4, aSd: 2, bSd: 0.3 }],
            marks: [
                plot.trendBand({ fill: '#8A78C0', channels: {
                    interceptSpread: { field: 'aSd', edit: edit.trend.interceptSpread() },
                    slopeSpread: { field: 'bSd', edit: edit.trend.slopeSpread() },
                } }),
                plot.trend({ stroke: '#8A78C0', channels: line }),
            ],
        });
        const node = { ...el.dom().querySelector('circle').__data__ };
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: node.cx, y: node.cy - 30 });
        el.emit({ type: 'dragend', node, x: node.cx, y: node.cy - 30 });
        const row = el.getData()[0];
        expect(row.aSd).not.toBe(2);
        expect(row.intercept).toBe(1);
        expect(row.slope).toBe(0.4);
    });
});

describe('trendBand on log scales', () => {
    beforeEach(() => { setWarnings(false); });
    // Inner plot 300x200; both axes log over [1, 100], so a decade is half the axis.
    const xAt = (px) => 10 ** (2 * px / 300);
    const yAt = (py) => 10 ** (2 * (200 - py) / 200);
    const band = (render) => mount({
        schema: {
            x: { type: 'quantitative', domain: [1, 100] }, y: { type: 'quantitative', domain: [1, 100] },
            a: { type: 'quantitative' }, b: { type: 'quantitative' }, aSd: { type: 'quantitative' }, bSd: { type: 'quantitative' },
        },
        data: [{ a: 5, b: 0.5, aSd: 2, bSd: 0.2 }],
        marks: [plot.trendBand({ render, channels: {
            x: { field: 'x', scale: 'log' }, y: { field: 'y', scale: 'log' },
            intercept: { field: 'a' }, slope: { field: 'b' },
            interceptSpread: { field: 'aSd' }, slopeSpread: { field: 'bSd' },
        } })],
    });
    // On [1, 100] x > 0, so the band runs from 3 + 0.3x to 7 + 0.7x.
    const lower = (x) => 3 + 0.3 * x;
    const upper = (x) => 7 + 0.7 * x;

    it('draws the region between the curved edges', async () => {
        const el = await band('region');
        const [ring] = nodesOf(el, 'path').filter((n) => n.points);
        expect(ring.points.length).toBeGreaterThan(20);
        for (const [px, py] of ring.points) {
            const x = xAt(px), y = yAt(py);
            expect(y).toBeGreaterThan(lower(x) * 0.99);
            expect(y).toBeLessThan(upper(x) * 1.01);
        }
        // Both edges are reached, not a straight chord between them.
        const onEdge = (f) => ring.points.filter(([px, py]) => Math.abs(yAt(py) / f(xAt(px)) - 1) < 0.01).length;
        expect(onEdge(lower)).toBeGreaterThan(10);
        expect(onEdge(upper)).toBeGreaterThan(10);
    });

    it('draws each sampled line as a curve', async () => {
        const el = await band('samples');
        const curves = nodesOf(el, 'path').filter((n) => n.points && n.points.length > 2);
        expect(curves.length).toBeGreaterThan(10);
        expect(nodesOf(el, 'line')).toHaveLength(0);
    });
});

describe('trendBand option values', () => {
    for (const [key, value, fallback] of [['render', 'regions', 'region'], ['distribution', 'gaussian', 'normal'], ['grip', 'probes', 'end']]) {
        it(`warns on an unknown ${key} and uses "${fallback}"`, () => {
            const lines = captureWarnings(() => plot.trendBand({ [key]: value }));
            expect(lines.some((l) => l.includes('invalid-value') && l.includes(key) && l.includes(fallback))).toBe(true);
        });
    }
    it('warns on an unknown trend grip', () => {
        const lines = captureWarnings(() => plot.trend({ grip: 'middle' }));
        expect(lines.some((l) => l.includes('invalid-value') && l.includes('grip'))).toBe(true);
    });
});
