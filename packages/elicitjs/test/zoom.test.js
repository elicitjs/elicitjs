// @vitest-environment jsdom
// Zoom is a DOMAIN change: a wheel over the plot narrows the view's declared
// domain about the value under the pointer, through the same commit a handle
// drag takes (undoable, notified), and `setDomain` is its external twin.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.ts';
import { clipRect, clipProblem } from '../src/core/scene.ts';
import { clipVisible } from '../src/edit/pick.ts';
import { tick, attach, wait } from './helpers.js';

setWarnings(false);

function chart(extra = {}) {
    const changes = [];
    const el = Elicit({
        // A 280 x 180 plot, with margins that hold the tick labels.
        width: 340, height: 230, margins: { top: 10, right: 10, bottom: 40, left: 50 },
        schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 50, y: 5 }],
        view: { edits: [edit.view.zoom({ channels: ['x'] })] },
        onChange: (d) => changes.push(d),
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('edit.view.zoom', () => {
    it('narrows the x domain about the pointer on a wheel-up, and widens on wheel-down up to the declared domain', async () => {
        const { el } = chart();
        await tick();
        // Pointer at the plot's centre: x = 50.
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        let d = el.getSchema().x.domain;
        expect(d[1] - d[0]).toBeLessThan(100);
        expect((d[0] + d[1]) / 2).toBeCloseTo(50, 3);
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: 300, rawEvent: {} });
        d = el.getSchema().x.domain;
        expect(d).toEqual([0, 100]); // the declared domain is the ceiling
    });

    it('is the only edit the plane runs, leaves y alone, and coalesces into one undo step', async () => {
        // The wheel's undo transaction closes on a timer.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
        const { el, changes } = chart();
        await tick();
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        expect(el.getSchema().y.domain).toEqual([0, 10]);
        expect(changes.length).toBe(2);
        await wait(400);
        el.undo();
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });

    it('a wheel edit never raises the plane', async () => {
        const { driverFor, needsPlaneOnTop } = await import('../src/edit/drivers/index.ts');
        const e = edit.view.zoom();
        expect(e.pick).toBe('plane');
        expect(driverFor(e).name).toBe('plane');
        expect(needsPlaneOnTop([e])).toBe(false);
    });

    it('keeps minSpan inside the limit', async () => {
        const el = Elicit({
            width: 430, height: 400, margins: { top: 0, right: 0, bottom: 20, left: 30 },
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 50, y: 50 }],
            view: { edits: [edit.view.zoom({ channels: ['x'], minSpan: 20 })] },
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        // Zoom in hard about the left edge.
        for (let i = 0; i < 12; i++) el.emit({ type: 'wheel', x: 0, y: 100, deltaY: -100 });
        const [lo, hi] = el.getSchema().x.domain;
        expect(lo).toBeGreaterThanOrEqual(0);
        expect(hi - lo).toBeCloseTo(20, 6);
    });
});

describe('el.setDomain', () => {
    it('sets a field domain, notifies, and null restores the declared one', async () => {
        const { el, changes } = chart({ view: undefined });
        await tick();
        expect(el.setDomain('x', [20, 40])).toBe(true);
        expect(el.getSchema().x.domain).toEqual([20, 40]);
        expect(changes.length).toBe(1);
        expect(el.setDomain('x', null)).toBe(true);
        expect(el.getSchema().x.domain).toEqual([0, 100]);
        expect(el.setDomain('nope', [0, 1])).toBe(false);
        el.undo();
        expect(el.getSchema().x.domain).toEqual([20, 40]);
    });
});

describe('clip and a zoom-only axis', () => {
    it('clip: true confines the mark layer, and a zoom-only axis draws no handles', async () => {
        const { el } = chart({ clip: true });
        await tick();
        expect(el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toMatch(/^url\(#/);
        // The x axis carries only a zoom: no end-handles (the axis's circles) are drawn.
        expect([...el.dom().querySelectorAll('circle.mark')].filter((c) => c.__data__ && c.__data__.axisHandle).length).toBe(0);
        // Shift-wheel arrives as deltaX.
        el.emit({ type: 'wheel', x: 140, y: 90, deltaX: -100, deltaY: 0, rawEvent: {} });
        const d = el.getSchema().x.domain;
        expect(d[1] - d[0]).toBeLessThan(100);
    });
});

describe('zoom on a log axis', () => {
    it('keeps the value under the pointer in view', async () => {
        const el = Elicit({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { x: { type: 'quantitative', domain: [100, 1e6] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 1000, y: 5 }],
            scales: { x: { type: 'log' } },
            view: { edits: [edit.view.zoom({ channels: ['x'] })] },
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        // Pointer at x ≈ 11.5k on [100, 1e6] over 280 px: log10 position 0.515 → 144 px.
        const px = 280 * (Math.log10(11500) - 2) / 4;
        for (let i = 0; i < 4; i++) el.emit({ type: 'wheel', x: px, y: 90, deltaY: -100, rawEvent: {} });
        const d = el.getSchema().x.domain;
        expect(d[0]).toBeLessThan(11500);
        expect(d[1]).toBeGreaterThan(11500);
        expect(d[1] / d[0]).toBeLessThan(1e4);
    });
});

// Pan: a plane drag slides the domain by the pointer's pixel travel. Inner plot
// is 280 × 180 px, so on x one pixel is 100/280 of a unit at the declared domain.
describe('edit.view.pan', () => {
    const panChart = (extra = {}) => chart({
        view: { edits: [edit.view.zoom({ channels: ['x'] }), edit.view.pan()] },
        ...extra,
    });
    const drag = (el, from, to) => {
        el.emit({ type: 'dragstart', x: from[0], y: from[1], rawEvent: {} });
        el.emit({ type: 'drag', x: to[0], y: to[1], rawEvent: {} });
        el.emit({ type: 'dragend', x: to[0], y: to[1], rawEvent: {} });
    };

    it('is served by its own driver, raises the plane, and draws no axis handles', async () => {
        const { driverFor, needsPlaneOnTop } = await import('../src/edit/drivers/index.ts');
        const e = edit.view.pan();
        expect(e.type).toBe('view.pan');
        expect(driverFor(e).name).toBe('pan');
        expect(needsPlaneOnTop([e])).toBe(true);
        expect(e.viewport).toBe(true);
        const { el } = panChart();
        await tick();
        expect([...el.dom().querySelectorAll('circle.mark')].filter((c) => c.__data__ && c.__data__.axisHandle).length).toBe(0);
    });

    it('stays inside the declared domain at full view', async () => {
        const { el } = panChart();
        await tick();
        drag(el, [100, 90], [160, 90]);
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });

    it('slides a zoomed window against the pointer on both axes, as one undo step', async () => {
        const { el } = panChart();
        await tick();
        el.setDomain('x', [20, 40]);
        el.setDomain('y', [2, 4]);
        // 28 px right on x at 20 units / 280 px = 2 units left; 18 px down on y at
        // 2 units / 180 px = 0.2 units up (screen y runs down, values up).
        drag(el, [100, 90], [128, 108]);
        const x = el.getSchema().x.domain;
        const y = el.getSchema().y.domain;
        expect(x[0]).toBeCloseTo(18, 6);
        expect(x[1]).toBeCloseTo(38, 6);
        expect(y[0]).toBeCloseTo(2.2, 6);
        expect(y[1]).toBeCloseTo(4.2, 6);
        el.undo();
        expect(el.getSchema().x.domain).toEqual([20, 40]);
        expect(el.getSchema().y.domain).toEqual([2, 4]);
    });

    it('stops at the declared edge and keeps the span', async () => {
        const { el } = panChart();
        await tick();
        el.setDomain('x', [10, 30]);
        drag(el, [100, 90], [260, 90]); // far more than 10 units to the right
        expect(el.getSchema().x.domain).toEqual([0, 20]);
    });

    it('composes with a wheel zoom mid-drag', async () => {
        const { el } = panChart();
        await tick();
        el.setDomain('x', [20, 60]);
        el.emit({ type: 'dragstart', x: 140, y: 90, rawEvent: {} });
        el.emit({ type: 'drag', x: 154, y: 90, rawEvent: {} }); // 14 px = 2 units
        expect(el.getSchema().x.domain[0]).toBeCloseTo(18, 6);
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        const z = el.getSchema().x.domain;
        expect(z[1] - z[0]).toBeLessThan(40);
        // The next tick pans the ZOOMED window by its own pixels.
        el.emit({ type: 'drag', x: 168, y: 90, rawEvent: {} });
        const p = el.getSchema().x.domain;
        expect(p[1] - p[0]).toBeCloseTo(z[1] - z[0], 6);
        expect(p[0]).toBeCloseTo(z[0] - (z[1] - z[0]) * 14 / 280, 6);
        el.emit({ type: 'dragend', x: 168, y: 90, rawEvent: {} });
    });

    it('a press on a draggable mark grabs the mark, not the view', async () => {
        const { el } = panChart({
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        });
        await tick();
        el.setDomain('x', [0, 100]);
        // The point sits at (140, 90).
        drag(el, [140, 90], [140, 54]);
        expect(el.getData()[0].y).toBeCloseTo(7, 6);
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });
});

describe('clip', () => {
    it('is on by default with a zoom or pan, and clip: false turns it off', async () => {
        const on = chart();
        await tick();
        expect(on.el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toMatch(/^url\(#/);
        expect(on.el.dom().querySelector('g.effects-data').getAttribute('clip-path')).toMatch(/^url\(#/);
        const off = chart({ clip: false });
        await tick();
        expect(off.el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toBeNull();
        const plain = chart({ view: undefined });
        await tick();
        expect(plain.el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toBeNull();
    });

    it('keeps a chart element\'s handles out of the clip', async () => {
        const { el } = chart({ axes: { x: { edit: edit.axis.scale() }, y: {} }, view: { edits: [edit.view.zoom({ channels: ['y'] })] } });
        await tick();
        const handles = [...el.dom().querySelectorAll('g.chrome-layer circle.mark')].filter((c) => c.__data__ && c.__data__.axisHandle);
        expect(handles.length).toBe(2);
        expect([...el.dom().querySelectorAll('g.mark-layer circle.mark')].some((c) => c.__data__ && c.__data__.axisHandle)).toBe(false);
    });

    it('a mark zoomed out of the plot rect is not grabbed past the axis', async () => {
        const { el } = chart({
            view: { edits: [edit.view.zoom({ channels: ['x'] }), edit.view.pan({ channels: ['x'] })] },
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        });
        await tick();
        el.setDomain('x', [0, 20]);
        // x = 50 now sits at 700 px, past the right edge (280 px). A press there,
        // in the margin, must not move the hidden point.
        el.emit({ type: 'dragstart', x: 700, y: 90, rawEvent: {} });
        el.emit({ type: 'drag', x: 700, y: 20, rawEvent: {} });
        el.emit({ type: 'dragend', x: 700, y: 20, rawEvent: {} });
        expect(el.getData()[0].y).toBe(5);
    });
});

describe('clip: padding and per-mark opt-out', () => {
    it('clipRect grows the plot rect by padding, on every side or per side', () => {
        expect(clipRect(undefined, false, 280, 180)).toBeNull();
        expect(clipRect(undefined, true, 280, 180)).toEqual({ x: 0, y: 0, width: 280, height: 180 });
        expect(clipRect(false, true, 280, 180)).toBeNull();
        expect(clipRect({ padding: 6 }, false, 280, 180)).toEqual({ x: -6, y: -6, width: 292, height: 192 });
        expect(clipRect({ padding: { top: 4, left: 10 } }, false, 280, 180)).toEqual({ x: -10, y: -4, width: 290, height: 184 });
    });

    it('clipProblem names a misspelled clip and passes a correct one', () => {
        expect(clipProblem(true)).toBeNull();
        expect(clipProblem({ padding: 6 })).toBeNull();
        expect(clipProblem({ padding: { top: 2, right: 3 } })).toBeNull();
        expect(clipProblem({ pad: 6 })).toMatch(/padding/);
        expect(clipProblem({ padding: { up: 2 } })).toMatch(/up/);
        expect(clipProblem({ padding: '6px' })).toMatch(/number of pixels/);
    });

    it('clipVisible measures from the padded rect\'s own corner', () => {
        const marks = [{ id: 'a' }, { id: 'b', unclipped: true }];
        const rect = { x: -6, y: -6, width: 292, height: 192 };
        expect(clipVisible(marks, -4, -4, rect)).toHaveLength(2);
        expect(clipVisible(marks, -8, 50, rect)).toEqual([marks[1]]);
    });

    it('draws the clipPath rect with the padding', async () => {
        const { el } = chart({ clip: { padding: { left: 8, top: 4 } } });
        await tick();
        const r = el.dom().querySelector('clipPath rect');
        expect([r.getAttribute('x'), r.getAttribute('y'), r.getAttribute('width'), r.getAttribute('height')])
            .toEqual(['-8', '-4', '288', '184']);
    });

    it('a padding turns the clip on for a chart with no zoom or pan', async () => {
        const { el } = chart({ view: undefined, clip: { padding: 4 } });
        await tick();
        expect(el.dom().querySelector('g.mark-layer').getAttribute('clip-path')).toMatch(/^url\(#/);
    });

    it('a mark with clip: false paints outside the clip and is grabbed past the axis', async () => {
        const { el } = chart({
            view: { edits: [edit.view.zoom({ channels: ['x'] })] },
            marks: [
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
                plot.point({ clip: false, channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } }),
            ],
        });
        await tick();
        const inChrome = [...el.dom().querySelectorAll('g.chrome-layer circle.mark')].filter((c) => c.__data__ && !c.__data__.axisHandle);
        expect(inChrome).toHaveLength(1);
        expect(el.dom().querySelectorAll('g.mark-layer circle.mark')).toHaveLength(1);
        el.setDomain('x', [0, 20]);
        // x = 50 now sits at 700 px, past the right edge; the opted-out point is
        // drawn there, so a press there grabs it.
        el.emit({ type: 'dragstart', x: 700, y: 90, rawEvent: {} });
        el.emit({ type: 'drag', x: 700, y: 36, rawEvent: {} });
        el.emit({ type: 'dragend', x: 700, y: 36, rawEvent: {} });
        expect(el.getData()[0].y).toBeCloseTo(8, 0);
    });

    it('a composite with clip: false stamps it on every part', () => {
        const parts = plot.composite({ clip: false, parts: [plot.point({}), plot.text({ clip: true })] });
        expect(parts.map((p) => p.clip)).toEqual([false, true]);
    });
});

describe('the view', () => {
    const board = (edits, extra = {}) => chart({ axes: false, view: { edits }, ...extra });

    it('zooms both axes by one factor about the pointer, with no axes drawn', async () => {
        const { el } = board([edit.view.zoom()]);
        await tick();
        el.emit({ type: 'wheel', x: 70, y: 45, deltaY: -100, rawEvent: {} });
        const { x, y } = el.getSchema();
        expect((x.domain[1] - x.domain[0]) / 100).toBeCloseTo((y.domain[1] - y.domain[0]) / 10, 9);
        expect(x.domain[1] - x.domain[0]).toBeLessThan(100);
        // The value under the pointer stays put: x = 25 at 70 of 280 px.
        expect(x.domain[0] + (x.domain[1] - x.domain[0]) * 0.25).toBeCloseTo(25, 6);
    });

    it('stops at min and max, as multiples of the declared view', async () => {
        const { el } = board([edit.view.zoom({ max: 2, min: 0.5, limit: false })]);
        await tick();
        for (let i = 0; i < 12; i++) el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        let d = el.getSchema().x.domain;
        expect(d[1] - d[0]).toBeCloseTo(50, 6);
        for (let i = 0; i < 24; i++) el.emit({ type: 'wheel', x: 140, y: 90, deltaY: 100, rawEvent: {} });
        d = el.getSchema().x.domain;
        expect(d[1] - d[0]).toBeCloseTo(200, 6);
        const y = el.getSchema().y.domain;
        expect(y[1] - y[0]).toBeCloseTo(20, 6);
    });

    it('pans both axes in one drag', async () => {
        const { el } = board([edit.view.zoom(), edit.view.pan()]);
        await tick();
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -200, rawEvent: {} });
        const before = el.getSchema();
        el.emit({ type: 'dragstart', x: 140, y: 90, rawEvent: {} });
        el.emit({ type: 'drag', x: 120, y: 100, rawEvent: {} });
        el.emit({ type: 'dragend', x: 120, y: 100, rawEvent: {} });
        const after = el.getSchema();
        expect(after.x.domain[0]).toBeGreaterThan(before.x.domain[0]);
        expect(after.y.domain[0]).toBeGreaterThan(before.y.domain[0]);
    });

    it('warns on a view edit placed on an axis, and on a channel that is not x or y', async () => {
        const seen = [];
        const { onWarning } = await import('../src/index.ts');
        setWarnings(true);
        const off = onWarning((w) => seen.push(w.code));
        edit.view.zoom({ channels: ['size'] });
        chart({ axes: { x: { edit: edit.view.zoom() }, y: {} } });
        await tick();
        off();
        setWarnings(false);
        expect(seen).toContain('invalid-value');
        expect(seen).toContain('edit-never-fires');
    });
});

describe('the view in a JSON spec', () => {
    it('compiles view edits and records them back', async () => {
        const { compile, recorder } = await import('../src/json/index.ts');
        const json = {
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 50, y: 5 }],
            view: { edits: [{ type: 'view.zoom', mode: 'magnify', max: 4 }, { type: 'view.pan', channels: ['x'] }] },
            marks: [{ type: 'point', channels: { x: { field: 'x' }, y: { field: 'y' } } }],
        };
        const spec = compile(json);
        expect(spec.view.edits.map((e) => e.type)).toEqual(['view.zoom', 'view.pan']);
        expect(spec.view.edits[0].magnifies).toBe(true);
        expect(spec.view.edits[1].channels).toEqual(['x']);
        const el = Elicit(spec);
        attach(el);
        await tick();
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        expect(el.getSchema().x.domain[1] - el.getSchema().x.domain[0]).toBeLessThan(100);
        expect(typeof recorder).toBe('function');
    });
});

describe('chart.view programmatic zoom, pan, reset and get', () => {
    it('zooms in and out about the plot centre in one change and one undo step', async () => {
        const { el, changes } = chart({ view: { edits: [edit.view.zoom(), edit.view.pan()] } });
        await tick();

        expect(el.view.get()).toMatchObject({
            level: 1,
            levels: { x: 1, y: 1 },
            domains: { x: [0, 100], y: [0, 10] },
            zoomed: false,
        });

        // Zoom in 2x about centre -> [25, 75] and [2.5, 7.5], one change, one undo step.
        expect(el.view.zoomBy(2)).toBe(true);
        expect(changes.length).toBe(1);
        expect(el.getSchema().x.domain).toEqual([25, 75]);
        expect(el.getSchema().y.domain).toEqual([2.5, 7.5]);
        const st = el.view.get();
        expect(st.level).toBeCloseTo(2, 6);
        expect(st.levels.x).toBeCloseTo(2, 6);
        expect(st.levels.y).toBeCloseTo(2, 6);
        expect(st.zoomed).toBe(true);
        // Returned domains are copies.
        st.domains.x[0] = -999;
        expect(el.getSchema().x.domain[0]).toBe(25);

        // One undo restores both axes at once.
        el.undo();
        expect(el.getSchema().x.domain).toEqual([0, 100]);
        expect(el.getSchema().y.domain).toEqual([0, 10]);

        // Zoom out past declared stops at declared (limit: 'declared' default).
        expect(el.view.zoomBy(0.5)).toBe(false);
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });

    it('zooms about an explicit inner focal point and keeps that data value pinned', async () => {
        const { el } = chart({ view: { edits: [edit.view.zoom()] } });
        await tick();
        // Inner plot is 280 x 180; x=70 is 25% across -> value 25, y=45 is 25% down -> value 7.5.
        const focus = { x: 70, y: 45 };
        const xBefore = el.scale('x').invert(focus.x);
        const yBefore = el.scale('y').invert(focus.y);
        expect(el.view.zoomBy(2, focus)).toBe(true);
        expect(el.scale('x').invert(focus.x)).toBeCloseTo(xBefore, 6);
        expect(el.scale('y').invert(focus.y)).toBeCloseTo(yBefore, 6);
    });

    it('inherits declared edit.view.zoom / pan defaults and lets call options override them', async () => {
        const { el } = chart({
            view: { edits: [edit.view.zoom({ channels: ['x'], max: 4 }), edit.view.pan({ channels: ['x'] })] },
        });
        await tick();
        // Inherits channels: ['x'] and max: 4.
        expect(el.view.zoomBy(10)).toBe(true);
        expect(el.getSchema().x.domain).toEqual([37.5, 62.5]);
        expect(el.getSchema().y.domain).toEqual([0, 10]);
        // Single-axis zoom reports that axis's level.
        expect(el.view.get().level).toBeCloseTo(4, 6);

        // Override channels to zoom y too, and limit: false to zoom out past declared.
        expect(el.view.zoomBy(0.5, { channels: ['y'], limit: false })).toBe(true);
        expect(el.getSchema().y.domain).toEqual([-5, 15]);
    });

    it('pans by inner pixels, clamps to limit, and resets all moved axes in one undo step', async () => {
        const { el, changes } = chart({ view: undefined }); // works even without spec.view!
        await tick();
        expect(el.view.zoomBy(2)).toBe(true); // x: [25, 75], y: [2.5, 7.5]
        changes.length = 0;

        // Inner width is 280 -> 50 units across 280px. Panning +56px moves content right -> window shifts left by 10.
        expect(el.view.panBy(56, 0)).toBe(true);
        expect(changes.length).toBe(1);
        expect(el.getSchema().x.domain[0]).toBeCloseTo(15, 6);
        expect(el.getSchema().x.domain[1]).toBeCloseTo(65, 6);

        // Pan hard past left bound -> stops at [0, 50] preserving span.
        expect(el.view.panBy(500, 0)).toBe(true);
        expect(el.getSchema().x.domain[0]).toBeCloseTo(0, 6);
        expect(el.getSchema().x.domain[1]).toBeCloseTo(50, 6);

        // Reset restores both axes in one change and one undo step.
        changes.length = 0;
        expect(el.view.reset()).toBe(true);
        expect(changes.length).toBe(1);
        expect(el.getSchema().x.domain).toEqual([0, 100]);
        expect(el.getSchema().y.domain).toEqual([0, 10]);
        expect(el.view.get().zoomed).toBe(false);
        // Resetting when already at declared is a no-op.
        expect(el.view.reset()).toBe(false);
        expect(changes.length).toBe(1);

        el.undo();
        expect(el.getSchema().x.domain[0]).toBeCloseTo(0, 6);
        expect(el.getSchema().x.domain[1]).toBeCloseTo(50, 6);
    });

    it('works on a multi-table network chart and warns on invalid arguments or destroyed charts', async () => {
        const el = Elicit({
            width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        role: 'nodes',
                        fields: {
                            id: { type: 'categorical', key: true },
                            x: { type: 'quantitative', domain: [0, 400] },
                            y: { type: 'quantitative', domain: [0, 300] },
                        },
                    },
                    links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
                },
            },
            data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 200 }], links: [{ source: 'a', target: 'b' }] },
            marks: [plot.link(), plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();

        expect(el.view.zoomBy(2)).toBe(true);
        expect(el.getSchema().tables.nodes.x.domain).toEqual([100, 300]);
        expect(el.getSchema().tables.nodes.y.domain).toEqual([75, 225]);
        expect(el.view.panBy(-40, 20)).toBe(true);
        expect(el.getSchema().tables.nodes.x.domain).toEqual([120, 320]);
        expect(el.view.reset()).toBe(true);
        expect(el.getSchema().tables.nodes.x.domain).toEqual([0, 400]);

        const seen = [];
        const { onWarning } = await import('../src/index.ts');
        setWarnings(true);
        const off = onWarning((w) => seen.push(w.code));
        expect(el.view.zoomBy(0)).toBe(false);
        expect(el.view.panBy(NaN, 0)).toBe(false);
        el.destroy();
        expect(el.view.zoomBy(2)).toBe(false);
        expect(el.view.panBy(10, 0)).toBe(false);
        expect(el.view.reset()).toBe(false);
        off();
        setWarnings(false);
        expect(seen).toContain('invalid-value');
        expect(seen).toContain('bad-call');
    });

    it('pointer edit.view.zoom and edit.view.pan respect declared domain limits on non-primary tables', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                structure: 'table',
                tables: {
                    meta: { role: 'data', fields: { id: { type: 'categorical', key: true } } },
                    series: {
                        fields: {
                            x: { type: 'quantitative', domain: [0, 100] },
                            y: { type: 'quantitative', domain: [0, 50] },
                        },
                    },
                },
            },
            data: { meta: [{ id: 'a' }], series: [{ x: 20, y: 10 }, { x: 80, y: 40 }] },
            view: { edits: [edit.view.zoom({ limit: 'declared' }), edit.view.pan({ limit: 'declared' })] },
            marks: [plot.point({ table: 'series', channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        // Attempting to zoom OUT past the declared domain on non-primary `series` clamps to [0, 100].
        el.emit({ type: 'wheel', x: 150, y: 100, deltaY: 200, rawEvent: {} });
        expect(el.getSchema().tables.series.x.domain).toEqual([0, 100]);
        expect(el.getSchema().tables.series.y.domain).toEqual([0, 50]);
        // Zoom IN, then try to pan past the declared left limit 0: clamps at 0.
        el.emit({ type: 'wheel', x: 150, y: 100, deltaY: -200, rawEvent: {} });
        const zoomed = el.getSchema().tables.series.x.domain;
        expect(zoomed[1] - zoomed[0]).toBeLessThan(100);
        el.emit({ type: 'dragstart', x: 0, y: 100, rawEvent: {} });
        el.emit({ type: 'drag', x: 500, y: 100, rawEvent: {} });
        el.emit({ type: 'dragend', x: 500, y: 100, rawEvent: {} });
        expect(el.getSchema().tables.series.x.domain[0]).toBeCloseTo(0, 5);
    });
});
