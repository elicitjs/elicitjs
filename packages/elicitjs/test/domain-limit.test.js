// @vitest-environment jsdom
// A zoom changes what is drawn, not which values are valid. The limit on a
// quantitative or temporal value is the hull of the declared domain and the
// current one: a zoom in leaves it at the declared domain, a grown domain widens it.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints } from '../src/index.js';
import { recenterSpan } from '../src/edit/shared.js';
import { resolveSamples } from '../src/core/samples.js';
import { createScale } from '../src/core/scales.js';
import { attach, tick, captureWarnings } from './helpers.js';

// A 200 x 100 plot with no margins.
const frame = { width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

function scatter({ x = { type: 'quantitative', domain: [0, 100] }, data = [{ x: 50, y: 5 }], pick = 'nearest', ...dataset } = {}) {
    const ds = Elicit.dataset({ schema: { x, y: { type: 'quantitative', domain: [0, 10] } }, data, ...dataset });
    const el = attach(ds.chart({
        ...frame,
        view: { edits: [edit.view.zoom({ channels: ['x'] })] },
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['x'], pick })] })],
    }));
    return { ds, el };
}

// Drag the point from where it is drawn to where `value` would be drawn.
const dragTo = (el, from, value) => {
    const x0 = el.scale('x').encode(from);
    const x1 = el.scale('x').encode(value);
    el.emit({ type: 'dragstart', x: x0, y: 50 });
    el.emit({ type: 'drag', x: x1, y: 50 });
    el.emit({ type: 'dragend', x: x1, y: 50 });
};

describe('a zoom leaves the declared domain as the limit on values', () => {
    it('ds.set and a drag write 80 on [0, 100] zoomed to [40, 60]', async () => {
        const { ds, el } = scatter();
        await tick();
        ds.setDomain('x', [40, 60]);
        expect(ds.getSchema().x.domain).toEqual([40, 60]);
        expect(ds.set('x', 80)).toBe(true);
        expect(ds.getData()[0].x).toBe(80);
        ds.set('x', 50);
        dragTo(el, 50, 80);
        expect(ds.getData()[0].x).toBeCloseTo(80, 6);
        // Out of view, the chart still draws, clipped to the plot.
        expect(el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toMatch(/^url\(#/);
    });

    it('a wheel zoom leaves the limit too', async () => {
        const { ds, el } = scatter();
        await tick();
        for (let i = 0; i < 9; i++) el.emit({ type: 'wheel', x: 100, y: 50, deltaY: -100, rawEvent: {} });
        const [lo, hi] = ds.getSchema().x.domain;
        expect(hi).toBeLessThan(65);
        expect(lo).toBeGreaterThan(35);
        dragTo(el, 50, 80);
        expect(ds.getData()[0].x).toBeCloseTo(80, 6);
    });

    it('a value outside the declared domain is still clamped', async () => {
        const { ds, el } = scatter();
        await tick();
        ds.setDomain('x', [40, 60]);
        ds.set('x', 150);
        expect(ds.getData()[0].x).toBe(100);
        ds.set('x', 50);
        dragTo(el, 50, 150);
        expect(ds.getData()[0].x).toBe(100);
    });

    it('a closed category list still refuses a value outside it', async () => {
        const ds = Elicit.dataset({ schema: { k: { type: 'categorical', domain: ['a', 'b'] } }, data: [{ k: 'a' }] });
        expect(ds.set('k', 'c')).toBe(false);
        expect(ds.getData()[0].k).toBe('a');
    });

    it('works the same on a temporal field', async () => {
        const d = (s) => new Date(s);
        const { ds, el } = scatter({
            x: { type: 'temporal', domain: ['2020-01-01', '2021-01-01'] },
            data: [{ x: '2020-06-01', y: 5 }],
        });
        await tick();
        ds.setDomain('x', [d('2020-05-01'), d('2020-07-01')]);
        ds.set('x', d('2020-10-01'));
        expect(ds.getData()[0].x).toEqual(d('2020-10-01'));
        ds.set('x', d('2022-06-01'));
        expect(ds.getData()[0].x).toEqual(d('2021-01-01'));
        ds.set('x', d('2020-06-01'));
        dragTo(el, d('2020-06-01'), d('2020-11-01'));
        expect(Math.abs(ds.getData()[0].x - d('2020-11-01'))).toBeLessThan(1000);
    });

    it('setDomain(field, null) still restores the declared domain', async () => {
        const { ds } = scatter();
        await tick();
        ds.setDomain('x', [40, 60]);
        ds.setDomain('x', null);
        expect(ds.getSchema().x.domain).toEqual([0, 100]);
        ds.set('x', 150);
        expect(ds.getData()[0].x).toBe(100);
    });

    it('a domain grown past the declared one widens the limit', async () => {
        const { ds, el } = scatter();
        await tick();
        ds.setDomain('x', [0, 200]);
        ds.set('x', 150);
        expect(ds.getData()[0].x).toBe(150);
        dragTo(el, 150, 180);
        expect(ds.getData()[0].x).toBeCloseTo(180, 6);
        ds.set('x', 250);
        expect(ds.getData()[0].x).toBe(200);
    });

    it('an open end stays open under a zoom', async () => {
        const { ds } = scatter({ x: { type: 'quantitative', domain: [0, null] }, data: [{ x: 50, y: 5 }, { x: 90, y: 5 }] });
        await tick();
        ds.setDomain('x', [40, 60]);
        ds.set('x', 500);
        expect(ds.getData()[0].x).toBe(500);
        ds.set('x', -5);
        expect(ds.getData()[0].x).toBe(0);
    });

    it('setData validates against the declared domain, not a narrowed zoom window', async () => {
        const { ds } = scatter();
        await tick();
        ds.setDomain('x', [40, 60]);
        const insideDeclared = captureWarnings(() => {
            ds.setData([{ x: 10, y: 5 }, { x: 90, y: 5 }]);
        });
        expect(insideDeclared).toEqual([]);
        expect(ds.getData().map((d) => d.x)).toEqual([10, 90]);

        const outsideDeclared = captureWarnings(() => {
            ds.setData([{ x: 150, y: 5 }]);
        });
        expect(outsideDeclared.some((w) => w.includes('out-of-domain'))).toBe(true);
    });
});

describe('the keyboard and accepts() under a zoom', () => {
    const dot = (el) => el.dom().querySelector('circle.mark');
    const press = (el, key) => dot(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

    it('an arrow key steps past the window edge, up to the declared domain', async () => {
        const { ds, el } = scatter({ data: [{ x: 59.5, y: 5 }], pick: 'direct' });
        await tick();
        ds.setDomain('x', [40, 60]);
        await tick();
        for (let i = 0; i < 4; i++) press(el, 'ArrowRight');
        expect(ds.getData()[0].x).toBeGreaterThan(60);
        for (let i = 0; i < 400; i++) press(el, 'ArrowRight');
        expect(ds.getData()[0].x).toBeCloseTo(100, 6);
    });

    it('an arrow key on a row outside the window moves it one step, not to the edge', async () => {
        const { ds, el } = scatter({ data: [{ x: 80, y: 5 }], pick: 'direct' });
        await tick();
        ds.setDomain('x', [40, 60]);
        await tick();
        press(el, 'ArrowLeft');
        const x = ds.getData()[0].x;
        expect(x).toBeLessThan(80);
        expect(x).toBeGreaterThan(70);
    });

    it('accepts() reports the declared domain, not the window', async () => {
        const ds = Elicit.dataset({
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 50, y: 5 }],
        });
        const el = attach(ds.chart({
            ...frame,
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ name: 'pos', channels: ['x'] })] })],
        }));
        await tick();
        expect(el.control('pos', 0).accepts().domain).toEqual([0, 100]);
        ds.setDomain('x', [40, 60]);
        await tick();
        expect(el.control('pos', 0).accepts().domain).toEqual([0, 100]);
    });
});

describe('a clamp constraint under a zoom', () => {
    it('bounds a value by the declared domain, from a drag and from ds.set', async () => {
        const { ds, el } = scatter({ constraints: [constraints.clamp({ field: 'x' })] });
        await tick();
        ds.setDomain('x', [40, 60]);
        dragTo(el, 50, 80);
        expect(ds.getData()[0].x).toBeCloseTo(80, 6);
        ds.set('x', 70);
        expect(ds.getData()[0].x).toBe(70);
        dragTo(el, 70, 150);
        expect(ds.getData()[0].x).toBe(100);
    });
});

describe('a map pin under a zoom', () => {
    const box = {
        type: 'Polygon',
        coordinates: [[[-123.3, 49.2], [-123.3, 49.35], [-123.0, 49.35], [-123.0, 49.2], [-123.3, 49.2]]],
    };
    const W = 400, H = 300;
    const map = () => attach(Elicit({
        width: W, height: H, margins: { top: 0, right: 0, bottom: 0, left: 0 }, motion: false,
        projection: { type: 'mercator', domain: box },
        schema: {
            lon: { type: 'quantitative', domain: [-123.3, -123.0] },
            lat: { type: 'quantitative', domain: [49.2, 49.35] },
        },
        data: [{ lon: -123.12, lat: 49.28 }],
        view: { edits: [edit.view.zoom({ factor: 2 })] },
        marks: [plot.geoPoint({ size: 6, channels: { lon: { field: 'lon' }, lat: { field: 'lat' } }, edits: [edit.geo.move()] })],
    }));
    const pin = (el) => [...el.dom().querySelectorAll('circle.mark')].map((n) => n.__data__)[0];

    it('moves past the window, and stops at the declared domain', async () => {
        const el = map();
        await tick();
        const a = pin(el);
        el.emit({ type: 'wheel', x: a.cx, y: a.cy, deltaY: -100, rawEvent: {} });
        const win = el.getSchema().lon.domain;
        const at = pin(el);
        // Past the window's east edge, still inside the declared domain.
        const to = { x: W + 40, y: at.cy };
        el.emit({ type: 'dragstart', x: at.cx, y: at.cy });
        el.emit({ type: 'drag', x: to.x, y: to.y });
        el.emit({ type: 'dragend', x: to.x, y: to.y });
        const lon = el.getData()[0].lon;
        expect(lon).toBeGreaterThan(win[1] + 1e-6);
        expect(lon).toBeLessThan(-123.0);
        // Far past the declared east edge: clamped to it. (A pin out of the
        // window can't be grabbed, so start again from where it was.)
        el.undo();
        const now = pin(el);
        el.emit({ type: 'dragstart', x: now.cx, y: now.cy });
        el.emit({ type: 'drag', x: W * 4, y: now.cy });
        el.emit({ type: 'dragend', x: W * 4, y: now.cy });
        expect(el.getData()[0].lon).toBeCloseTo(-123.0, 9);
    });
});

describe('the edits that read a domain read the declared one under a zoom', () => {
    it('a slide sweeps the declared domain, not the window', async () => {
        const ds = Elicit.dataset({
            schema: {
                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] },
                s: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ x: 50, y: 5, s: 50 }],
        });
        const el = attach(ds.chart({
            ...frame,
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's', edit: edit.slide() } } })],
        }));
        await tick();
        ds.setDomain('s', [40, 60]);
        const node = el.dom().querySelector('circle.mark');
        // One key step is 2px of a 120px track, over a domain of 100.
        el.emit({ type: 'nudge', node: node.__data__, dx: 1, dy: 0 });
        expect(ds.getData()[0].s).toBeCloseTo(50 + (2 / 120) * 100, 6);
        // And a value past the window is kept.
        for (let i = 0; i < 12; i++) el.emit({ type: 'nudge', node: el.dom().querySelector('circle.mark').__data__, dx: 1, dy: 0, shiftKey: true });
        expect(ds.getData()[0].s).toBeGreaterThan(60);
        expect(ds.getData()[0].s).toBeLessThanOrEqual(100);
    });

    // A scale as the engine hands it to an edit: zoomed to `window`, limited to `declared`.
    const zoomed = (type, declared, window) => {
        const scale = createScale({ type, domain: window }, [0, 200]);
        scale.limit = declared;
        return scale;
    };

    it('a span is recentred inside the declared domain, not the window', () => {
        const scale = zoomed('linear', [0, 100], [40, 60]);
        const ch = (name, field) => ({ name, field, scale });
        const at = (value) => ({ x: scale.encode(value), y: 50 });
        const row = { a: 45, b: 55 };
        const span = (value) => recenterSpan(null, ch('x1', 'a'), ch('x2', 'b'), at(value), row);
        expect(span(80).a).toBeCloseTo(75, 6);
        expect(span(80).b).toBeCloseTo(85, 6);
        // The declared domain still stops it, with its width kept.
        expect(span(99).a).toBeCloseTo(90, 6);
        expect(span(99).b).toBeCloseTo(100, 6);
    });

    it('a count of samples is laid on the declared domain; the default follows the ticks drawn', () => {
        expect(resolveSamples(createScale({ type: 'linear', domain: [0, 100] }, [0, 200]), 5)).toEqual([0, 25, 50, 75, 100]);
        const scale = zoomed('linear', [0, 100], [40, 60]);
        expect(resolveSamples(scale, 5)).toEqual([0, 25, 50, 75, 100]);
        expect(resolveSamples(scale, { count: 3 })).toEqual([0, 50, 100]);
        const ticks = resolveSamples(scale);
        expect(Math.min(...ticks)).toBe(40);
        expect(Math.max(...ticks)).toBe(60);
        // A domain drawn downwards keeps its direction.
        expect(resolveSamples(zoomed('linear', [0, 100], [60, 40]), 3)).toEqual([100, 50, 0]);
    });

    it('a time interval of samples covers the declared domain', () => {
        const jan = new Date(2026, 0, 1), dec = new Date(2026, 11, 1);
        const months = resolveSamples(createScale({ type: 'time', domain: [jan, dec] }, [0, 200]), { every: 'month' });
        expect(months).toHaveLength(12);
        const scale = zoomed('time', [jan, dec], [new Date(2026, 4, 1), new Date(2026, 6, 1)]);
        expect(resolveSamples(scale, { every: 'month' })).toEqual(months);
        expect(resolveSamples(scale, 2)).toEqual([jan, dec]);
    });
});
