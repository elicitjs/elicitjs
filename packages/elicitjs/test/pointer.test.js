// @vitest-environment jsdom
// Pointer state is recorded, never dispatched: a tip or a crosshair draws from it
// and no mark becomes pointer-active to show one, under either renderer.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, guides, setWarnings } from '../src/index.ts';
import { bindPointerEvents } from '../src/renderers/pointer.ts';
import { tick, attach, wait } from './helpers.js';

setWarnings(false);

function chart(extra = {}) {
    const el = Elicit({
        width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
        schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } },
        data: [{ k: 'a', v: 40 }, { k: 'b', v: 80 }],
        marks: [plot.barY({ tip: true, channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
        ...extra,
    });
    attach(el);
    return el;
}
const guideTexts = (el) => [...el.dom().querySelectorAll('.guide-front-layer text')].map((t) => t.textContent);

describe('mark tip', () => {
    it('shows the row under the pointer and hides when it leaves', async () => {
        const el = chart();
        await tick();
        expect(guideTexts(el).length).toBe(0);
        // Bar b spans the right half; value 80 → y = 180 * 0.2 = 36. Point inside it.
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(guideTexts(el).some((t) => /k: b/.test(t) && /v: 80/.test(t))).toBe(true);
        el.emit({ type: 'pointermove', x: 2, y: 2 });
        expect(guideTexts(el).length).toBe(0);
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        el.emit({ type: 'pointerleave' });
        expect(guideTexts(el).length).toBe(0);
    });

    it('lists only the named columns, and works on a locked row', async () => {
        const el = chart({
            lock: 'seed',
            marks: [plot.barY({ tip: ['v'], channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
        });
        await tick();
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        const texts = guideTexts(el);
        expect(texts.some((t) => /v: 80/.test(t))).toBe(true);
        expect(texts.some((t) => /k:/.test(t))).toBe(false);
    });

    it('does not change dispatch: a drag under a tip still edits', async () => {
        const el = chart();
        await tick();
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        const node = { ...el.dom().querySelectorAll('rect.mark')[1].__data__ };
        el.emit({ type: 'dragstart', node, x: 210, y: 36 });
        el.emit({ type: 'drag', node, x: 210, y: 90 });
        el.emit({ type: 'dragend', node, x: 210, y: 90 });
        expect(el.getData()[1].v).toBeLessThan(80);
    });

    it('without a pointer guide, pointer movement is not tracked', async () => {
        const el = chart({ marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })] });
        await tick();
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(guideTexts(el).length).toBe(0);
    });
});

describe('guides.crosshair', () => {
    it('draws two rules at the pointer with axis readouts', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { x: { type: 'quantitative', domain: [0, 280] }, y: { type: 'quantitative', domain: [0, 180] } },
            data: [{ x: 10, y: 10 }],
            guides: [guides.crosshair()],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        el.emit({ type: 'pointermove', x: 140, y: 90 });
        const lines = el.dom().querySelectorAll('.guide-front-layer line');
        expect(lines.length).toBe(2);
        const texts = guideTexts(el);
        expect(texts).toContain('140');
        expect(texts).toContain('90');
    });
    it('quadrants is the old centre frame', () => {
        expect(guides.quadrants().type).toBe('quadrants');
        expect(guides.crosshair().type).toBe('crosshair');
    });
});

describe('tip layering and options', () => {
    it('draws its box above the marks and takes the object form with a format', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 42.1234 }],
            marks: [plot.barY({ tip: { text: ['v'], format: '.1f' }, channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        });
        attach(el);
        await tick();
        el.emit({ type: 'pointermove', x: 140, y: 150 });
        expect(el.dom().querySelectorAll('.guide-front-layer rect.guide-rect').length).toBe(1);
        expect(el.dom().querySelectorAll('.guide-back-layer rect, .guide-regions-layer rect').length).toBe(0);
        expect(guideTexts(el).some((t) => /v: 42\.1$/.test(t))).toBe(true);
    });
});

describe('a bound tip under an inert label', () => {
    it('still finds its own mark\'s row', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 40 }, { k: 'b', v: 80 }],
            marks: [
                plot.barY({ tip: ['v'], channels: { x: { field: 'k' }, y: { field: 'v' } } }),
                plot.text({ fontSize: 40, channels: { x: { field: 'k' }, y: { value: 100 }, text: { field: 'k' } } }),
            ],
        });
        attach(el);
        await tick();
        // Over the label's anchor, which sits on bar b.
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(guideTexts(el).some((t) => /v: 80/.test(t))).toBe(true);
    });
});

describe('a tip over a line or an area', () => {
    it('names the row of the nearest vertex', async () => {
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 0, y: 10 }, { x: 1, y: 50 }, { x: 2, y: 90 }],
            marks: [plot.areaY({ tip: ['x', 'y'], channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        // Inside the band near x = 1 (pixel 140), below the top edge.
        el.emit({ type: 'pointermove', x: 140, y: 150 });
        expect(guideTexts(el).some((t) => /x: 1/.test(t) && /y: 50/.test(t))).toBe(true);
    });
});

describe('a tip over a geo region', () => {
    it('finds the region through the projection', async () => {
        const square = (x0, y0, s) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x0, y0 + s], [x0 + s, y0 + s], [x0 + s, y0], [x0, y0]]] });
        const regions = [{ name: 'west', geometry: square(-10, -5, 10) }, { name: 'east', geometry: square(0, -5, 10) }];
        const el = Elicit({
            width: 300, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            projection: { type: 'mercator', domain: { type: 'FeatureCollection', features: regions.map((r) => ({ type: 'Feature', geometry: r.geometry, properties: {} })) } },
            schema: { name: { type: 'categorical' }, geometry: { type: 'categorical' } },
            data: regions,
            marks: [plot.geoPolygon({ tip: ['name'], channels: { geometry: { field: 'geometry', scale: null } } })],
        });
        attach(el);
        await tick();
        el.emit({ type: 'pointermove', x: 225, y: 100 });
        expect(guideTexts(el).some((t) => /name: east/.test(t))).toBe(true);
    });
});

describe('a tip over a geo region under an identity projection', () => {
    it('tests the drawn path, not lon/lat', async () => {
        const square = (x0, y0, s) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s], [x0, y0]]] });
        const regions = [{ name: 'left', geometry: square(0, 0, 100) }, { name: 'right', geometry: square(100, 0, 100) }];
        const fc = { type: 'FeatureCollection', features: regions.map((r) => ({ type: 'Feature', geometry: r.geometry, properties: {} })) };
        const el = Elicit({
            width: 300, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            projection: { type: 'identity', domain: fc },
            schema: { name: { type: 'categorical' }, geometry: { type: 'categorical' } },
            data: regions,
            marks: [plot.geoPolygon({ tip: ['name'], channels: { geometry: { field: 'geometry', scale: null } } })],
        });
        attach(el);
        await tick();
        const right = [...el.dom().querySelectorAll('path')].find((p) => p.__data__ && p.__data__.data && p.__data__.data.name === 'right');
        const pts = right.__data__.d.match(/-?[\d.]+/g).map(Number);
        const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
        el.emit({ type: 'pointermove', x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
        expect(guideTexts(el).some((t) => /name: right/.test(t))).toBe(true);
    });
});

describe('pointer tracking (SVG)', () => {
    const fakeTime = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    it('a move still waiting for its frame cannot bring a tip back after the pointer left', async () => {
        fakeTime();
        const c = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 5, y: 5 }],
            marks: [plot.point({ tip: true, size: 40, channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(c);
        await wait(30);
        const svg = c.dom().querySelector('svg');
        const move = () => svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 100 }));
        const tips = () => c.dom().querySelectorAll('g.guide-front-layer text.guide-label').length;
        move();
        await wait(40);
        expect(tips()).toBe(1);
        svg.dispatchEvent(new MouseEvent('pointerleave'));
        await wait(40);
        expect(tips()).toBe(0);
        // A render from elsewhere lands between the move and its frame.
        move();
        c.setData([{ x: 5, y: 5 }]);
        svg.dispatchEvent(new MouseEvent('pointerleave'));
        await wait(60);
        expect(tips()).toBe(0);
    });
});

describe('the canvas pointer binding', () => {
    it('reports hover for a hoverable node', () => {
        const canvas = document.createElement('canvas');
        const node = { type: 'circle', cx: 50, cy: 50, r: 10, featureId: 'f', index: 0, hoverable: true };
        const events = [];
        const ctx = { scene: { children: [node] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: (e) => events.push(e) };
        bindPointerEvents(canvas, () => ctx);
        const move = (x, y) => canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }));
        move(50, 50);
        expect(events.map((e) => e.type)).toEqual(['pointerover']);
        expect(events[0].node).toBe(node);
        expect(canvas.style.cursor).toBe('default');
        move(150, 150);
        expect(events.map((e) => e.type)).toEqual(['pointerover', 'pointerout']);
    });

    it('over a hover-only node, shows the cursor of the editable node beneath it', () => {
        const canvas = document.createElement('canvas');
        // A label lit by a row-wide hover, drawn over the circle it names.
        const circle = { type: 'circle', cx: 50, cy: 50, r: 20, featureId: 'dots', index: 0, editable: true, cursor: 'grab' };
        const label = { type: 'text', x: 50, y: 50, text: 'you', fontSize: 11, featureId: 'labels', index: 0, hoverable: true };
        const ctx = { scene: { children: [circle, label] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, planeCursor: 'crosshair', onEvent: () => {} };
        bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 50 }));
        expect(canvas.style.cursor).toBe('grab');
        // With nothing editable beneath, a press reaches the plane, and the cursor shows the plane's.
        ctx.scene.children = [label];
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 51, clientY: 50 }));
        expect(canvas.style.cursor).toBe('crosshair');
    });

    it('shows the plane cursor over empty space, and asks a gated plane on hover', () => {
        const canvas = document.createElement('canvas');
        const events = [];
        const ctx = { scene: { children: [] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, planeCursor: 'crosshair', onEvent: (e) => events.push(e) };
        const { unbind } = bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 20 }));
        expect(canvas.style.cursor).toBe('crosshair');
        expect(events.length).toBe(0);
        ctx.planeGated = true;
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 30, clientY: 30 }));
        expect(events.map((e) => e.type)).toEqual(['hover']);
        // A modifier key under a still pointer asks again.
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }));
        expect(events.map((e) => e.type)).toEqual(['hover', 'hover']);
        expect(events[1].rawEvent.altKey).toBe(true);
        unbind();
    });

    it('re-reports a gated node when a modifier key changes over it', () => {
        const canvas = document.createElement('canvas');
        const node = { type: 'circle', cx: 50, cy: 50, r: 10, featureId: 'f', index: 0, editable: true, gated: true, cursor: 'move' };
        const events = [];
        const ctx = { scene: { children: [node] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: (e) => events.push(e) };
        const { unbind } = bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 50 }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }));
        expect(events.map((e) => e.type)).toEqual(['pointerover', 'pointerover']);
        expect(events[1].node).toBe(node);
        expect(events[1].rawEvent.altKey).toBe(true);
        unbind();
    });

    /** A bound canvas over these nodes, its events, and a way to redraw. */
    const bound = (children) => {
        const canvas = document.createElement('canvas');
        canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 });
        const events = [];
        const ctx = { scene: { children }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: (e) => events.push(e) };
        const { refresh, unbind } = bindPointerEvents(canvas, () => ctx);
        const fire = (type, x, y, buttons = 0) => canvas.dispatchEvent(Object.assign(
            new MouseEvent(type, { clientX: x, clientY: y, buttons }), { pointerType: 'mouse', pointerId: 1 }));
        const seen = () => events.map((e) => (e.node ? `${e.type} ${e.node.featureId}` : e.type));
        return { canvas, ctx, events, fire, seen, refresh, unbind };
    };
    const dot = (featureId, cx, cy, r, extra = {}) => ({ type: 'circle', cx, cy, r, featureId, index: 0, editable: true, ...extra });

    it('takes the mark under the pointer before one it only comes near', () => {
        // The dot is above the box, and first 3 px from the pointer, then under it.
        const box = { type: 'rect', x: 20, y: 20, width: 100, height: 60, featureId: 'box', index: 0, editable: true };
        const near = dot('near', 70, 40, 10);
        const { fire, seen } = bound([box, near]);
        fire('pointermove', 83, 40);
        fire('pointermove', 78, 40);
        fire('pointermove', 123, 50);
        expect(seen()).toEqual(['pointerover box', 'pointerover near', 'pointerover box']);
    });

    it("takes a port's target over the node it sits on", () => {
        const box = { type: 'rect', x: 20, y: 20, width: 100, height: 60, featureId: 'box', index: 0, editable: true };
        const port = dot('port', 120, 50, 4, { atop: true, portRole: 'out', side: 'right' });
        const { fire, seen } = bound([port, box]);
        fire('pointermove', 114, 50);
        fire('pointermove', 108, 50);
        expect(seen()).toEqual(['pointerover port', 'pointerover box']);
    });

    it('tells two handles of one row apart', () => {
        const { fire, events } = bound([dot('span', 50, 50, 6, { channel: 'x1' }), dot('span', 60, 50, 6, { channel: 'x2' })]);
        fire('pointermove', 47, 50);
        fire('pointermove', 63, 50);
        expect(events.map((e) => e.node.channel)).toEqual(['x1', 'x2']);
    });

    it('reports hover for what a drag passes over', () => {
        const { fire, seen } = bound([dot('b', 120, 50, 10), dot('a', 50, 50, 10)]);
        fire('pointermove', 50, 50);
        fire('pointerdown', 50, 50, 1);
        fire('pointermove', 120, 50, 1);
        expect(seen()).toEqual(['pointerover a', 'dragstart a', 'pointerover b', 'drag a']);
    });

    it('shows the cursor of the mark under the pointer after a release', () => {
        const { canvas, fire, refresh } = bound([dot('b', 120, 50, 10, { cursor: 'pointer' }), dot('a', 50, 50, 10, { cursor: 'grab' })]);
        fire('pointerdown', 50, 50, 1);
        fire('pointermove', 120, 50, 1);
        refresh();
        expect(canvas.style.cursor).toBe('grab');
        fire('pointerup', 120, 50);
        expect(canvas.style.cursor).toBe('pointer');
    });

    it('hovers what a redraw puts under a still pointer, and never flickers between two', async () => {
        vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'] });
        try {
            const a = dot('a', 50, 50, 10);
            const b = dot('b', 50, 50, 10);
            const { ctx, fire, seen, refresh, unbind } = bound([a]);
            fire('pointermove', 50, 50);
            ctx.scene = { children: [b] };
            refresh();
            vi.advanceTimersByTime(40);
            expect(seen()).toEqual(['pointerover a', 'pointerover b']);
            // The first one back in its place: the pointer has not moved, so it stops here.
            ctx.scene = { children: [a] };
            refresh();
            vi.advanceTimersByTime(40);
            expect(seen()).toEqual(['pointerover a', 'pointerover b']);
            unbind();
        } finally { vi.useRealTimers(); }
    });
});
