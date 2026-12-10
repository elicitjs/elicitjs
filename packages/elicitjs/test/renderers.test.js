// @vitest-environment jsdom
// The renderer contract beyond `render`: choosing one by name, declared capabilities,
// teardown, a node a layer cannot draw, and the places the canvas renderer must draw
// and pick as the SVG renderer does.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, guides, recorder, D3Renderer, CanvasRenderer, setWarnings } from '../src/index.js';
import { hitTest } from '../src/edit/pick.js';
import { paintScene } from '../src/renderers/canvas/draw.js';
import { bindPointerEvents } from '../src/renderers/pointer.js';
import { tick, attach, wait, mount, captureWarnings } from './helpers.js';

setWarnings(false);

const base = {
    width: 320, height: 220, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] }, t: { type: 'categorical' } },
    data: [{ x: 1, y: 50, t: 'hello' }],
};
const point = () => plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } });

/** A renderer that draws nothing and declares `supports`. */
const stub = (supports) => ({ render() {}, ...(supports ? { supports } : {}) });

const barSpec = (extra = {}) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        cat: { type: 'categorical', domain: ['a', 'b', 'c'] },
        n: { type: 'quantitative', domain: [0, 100] },
        g: { type: 'categorical', domain: ['p', 'q', 'r'] },
    },
    data: [{ cat: 'a', n: 10, g: 'p' }, { cat: 'b', n: 20, g: 'q' }, { cat: 'c', n: 30, g: 'r' }],
    marks: [plot.barY({
        id: 'bars',
        channels: {
            x: { field: 'cat' },
            y: { field: 'n', edit: edit.move({ name: 'drag' }) },
            fill: { field: 'g', edit: edit.cycle({ name: 'cyc' }) },
        },
        edits: [edit.select({ name: 'sel' }), edit.remove({ name: 'rm', gesture: 'dblclick', stage: 1 })],
    })],
    ...extra,
});

/** Build a chart with warnings on, wait for its first render, return what was warned. */
async function warningsOf(spec) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try {
        const chart = Elicit({ ...base, marks: [point()], ...spec });
        attach(chart);
        await tick();
        chart.destroy();
    } finally { console.warn = orig; setWarnings(false); }
    return seen.filter((m) => /this renderer|renderer's inline editor/.test(m));
}

describe('renderer capabilities', () => {
    it('the built-in renderers declare theirs', () => {
        expect(new D3Renderer().supports).toEqual({ keyboard: true, textEditor: true, filter: true, overflow: true, shaders: false });
        expect(new CanvasRenderer().supports).toMatchObject({ keyboard: false, textEditor: false, overflow: false });
    });

    it('the SVG renderer warns about none of them', async () => {
        const seen = await warningsOf({
            overflow: 'visible', focusOutline: true,
            marks: [plot.sticker({ channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't', edit: edit.editText() } } })],
        });
        expect(seen).toEqual([]);
    });

    it('a renderer with no overflow warns on overflow: "visible"', async () => {
        const seen = await warningsOf({ overflow: 'visible', renderer: stub({ filter: true }) });
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatch(/overflow: "visible"/);
    });

    it('a renderer with no keyboard warns on focusOutline', async () => {
        const seen = await warningsOf({ focusOutline: true, renderer: stub({ filter: true }) });
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatch(/focusOutline/);
    });

    it('a renderer with no filter warns on the effect that needs one', async () => {
        const seen = await warningsOf({ effects: { selected: { filter: 'blur(1px)' }, grabbed: false }, renderer: stub({}) });
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatch(/effects\.selected\.filter/);
    });

    it('a renderer with no text editor warns on a typed edit', async () => {
        const seen = await warningsOf({
            renderer: stub({ filter: true }),
            marks: [plot.sticker({ channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't', edit: edit.editText() } } })],
        });
        expect(seen).toHaveLength(1);
        expect(seen[0]).toMatch(/editText\(\) on "sticker\/label"/);
    });

    it('a renderer that declares nothing supports nothing', async () => {
        const seen = await warningsOf({ overflow: 'visible', effects: { grabbed: false }, renderer: stub(null) });
        expect(seen).toHaveLength(1);
    });
});

describe('renderer by name', () => {
    it('takes "canvas" in a JavaScript spec and warns for an unknown name', async () => {
        const el = mount({ ...barSpec(), renderer: 'canvas' });
        await tick();
        expect(el.dom().querySelector('canvas')).not.toBeNull();
        const w = await captureWarnings(() => { mount({ ...barSpec(), renderer: 'webgl' }); });
        expect(w.some((m) => m.includes('"webgl"') && m.includes('"svg", "canvas"'))).toBe(true);
    });
    it('records a name as the same name', () => {
        const rec = recorder();
        expect(rec.toJSON({ renderer: 'canvas' }).json.renderer).toBe('canvas');
    });
});

describe('renderer teardown', () => {
    it('chart.destroy() releases the renderer', async () => {
        const renderer = { render() {}, destroy: vi.fn() };
        const chart = Elicit({ ...base, marks: [point()], renderer });
        await tick();
        chart.destroy();
        expect(renderer.destroy).toHaveBeenCalledTimes(1);
    });

    it('a renderer without destroy() is left alone', async () => {
        const chart = Elicit({ ...base, marks: [point()], renderer: { render() {} } });
        await tick();
        expect(() => chart.destroy()).not.toThrow();
    });

    it('the SVG renderer drops its window listeners', () => {
        const renderer = new D3Renderer();
        const removed = vi.spyOn(window, 'removeEventListener');
        renderer._watchModifiers(0, 0, () => {});
        renderer._trackPlaneGesture();
        renderer.destroy();
        expect(removed.mock.calls.map((c) => c[0]).sort())
            .toEqual(['keydown', 'keyup', 'pointercancel', 'pointermove', 'pointerup']);
        removed.mockRestore();
    });

    it('unbinding the pointer stops its events', () => {
        const canvas = document.createElement('canvas');
        const events = [];
        const ctx = { scene: { children: [] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: true, onEvent: (e) => events.push(e) };
        const pointer = bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5 }));
        pointer.unbind();
        canvas.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5 }));
        expect(events.map((e) => e.type)).toEqual(['click']);
    });
});

describe('D3Renderer.destroy()', () => {
    const fakeTime = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    const scatter = (more = {}) => Elicit({
        width: 300, height: 200, axes: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 5, y: 5 }],
        ...more,
    });

    it('leaves a chart that takes no click, key or pointermove', async () => {
        fakeTime();
        let changes = 0;
        let renders = 0;
        const c = scatter({
            onChange: () => { changes++; },
            marks: [plot.point({ tip: true, channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } }, edits: [edit.create()] })],
        });
        attach(c);
        await tick();
        c.on('render', () => { renders++; });
        const mark = c.dom().querySelector('circle.mark');
        expect(mark.getAttribute('tabindex')).toBe('0');
        c.destroy();

        c.dom().querySelector('rect.plane').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 50 }));
        mark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
        c.dom().querySelector('svg').dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 20, clientY: 20 }));
        await wait(50);
        expect(c.getData()).toEqual([{ x: 5, y: 5 }]);
        expect(changes).toBe(0);
        expect(renders).toBe(0);
        expect(mark.getAttribute('tabindex')).toBe(null);
    });
});

describe('the pointer cursor', () => {
    const ctxOf = (node, more = {}) => ({ scene: { children: [node] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: () => {}, ...more });
    const over = (canvas) => canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 50 }));

    it("takes an effect's cursor over the node's own", () => {
        const canvas = document.createElement('canvas');
        const node = { type: 'circle', cx: 50, cy: 50, r: 10, featureId: 'f', index: 0, editable: true, cursor: 'ns-resize' };
        let ctx = ctxOf(node);
        const pointer = bindPointerEvents(canvas, () => ctx);
        over(canvas);
        expect(canvas.style.cursor).toBe('ns-resize');
        // The next frame's node carries the effect; no pointer move is needed.
        ctx = ctxOf({ ...node, effectStyle: { cursor: 'grabbing' } });
        pointer.refresh();
        expect(canvas.style.cursor).toBe('grabbing');
    });

    it('follows the plane cursor between pointer moves', () => {
        const canvas = document.createElement('canvas');
        let ctx = ctxOf({ type: 'circle', cx: 50, cy: 50, r: 10 }, { planeOnTop: true, planeCursor: 'crosshair' });
        const pointer = bindPointerEvents(canvas, () => ctx);
        over(canvas);
        expect(canvas.style.cursor).toBe('crosshair');
        ctx = { ...ctx, planeCursor: 'ew-resize' };
        pointer.refresh();
        expect(canvas.style.cursor).toBe('ew-resize');
    });
});

describe('canvas paint', () => {
    /** A 2D context that records its calls and the style in force at each. */
    const recorder = () => {
        const calls = [];
        const state = {};
        const ctx = new Proxy(state, {
            get: (t, k) => (k in t ? t[k] : (...args) => { calls.push({ op: k, args, lineWidth: t.lineWidth, textAlign: t.textAlign, font: t.font }); }),
            set: (t, k, v) => { t[k] = v; return true; },
        });
        return { ctx, calls };
    };
    const io = { images: new Map(), requestRepaint: () => {} };

    it('rounds a rect with rx and ry apart as ellipses', () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [{ type: 'rect', x: 0, y: 0, width: 100, height: 40, rx: 20, ry: 8, fill: 'red' }], io);
        const corners = calls.filter((c) => c.op === 'ellipse');
        expect(corners).toHaveLength(4);
        expect(corners.every((c) => c.args[2] === 20 && c.args[3] === 8)).toBe(true);
    });

    it('caps a corner radius at half the side', () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [{ type: 'rect', x: 0, y: 0, width: 100, height: 10, rx: 20, fill: 'red' }], io);
        const corner = calls.find((c) => c.op === 'ellipse');
        expect([corner.args[2], corner.args[3]]).toEqual([20, 5]);
    });

    it('draws no stroke at strokeWidth 0', () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [
            { type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, stroke: 'red', strokeWidth: 3 },
            { type: 'line', x1: 0, y1: 5, x2: 10, y2: 5, stroke: 'red', strokeWidth: 0 },
        ], io);
        expect(calls.filter((c) => c.op === 'stroke').map((c) => c.lineWidth)).toEqual([3]);
    });

    it('anchors mark text in the middle and uses the host font', () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [{ type: 'text', x: 50, y: 50, text: 'hi', fill: 'black' }], { ...io, fontFamily: 'Georgia' });
        const drawn = calls.find((c) => c.op === 'fillText');
        expect(drawn.textAlign).toBe('center');
        expect(drawn.font).toMatch(/Georgia$/);
    });
});

describe('a text node is hit by its box', () => {
    const label = { type: 'text', x: 20, y: 50, text: 'a fairly long label', fontSize: 12, textAnchor: 'start', editable: true };

    it('along its whole length', () => {
        expect(hitTest([label], 90, 50)).toBe(label);
    });

    it('not on the far side of its anchor', () => {
        expect(hitTest([label], 4, 50)).toBe(null);
    });

    it('not a line above it', () => {
        expect(hitTest([label], 30, 20)).toBe(null);
    });
});

describe('a node a layer cannot draw', () => {
    const schema = {
        k: { type: 'categorical', domain: ['a', 'b', 'c'] },
        v: { type: 'quantitative', domain: [0, 100] },
        g: { type: 'categorical', domain: ['north', 'south', 'east', 'west', 'centre'] },
    };
    const data = [{ k: 'a', v: 40, g: 'north' }, { k: 'b', v: 80, g: 'south' }, { k: 'c', v: 20, g: 'east' }];
    const bar = (more = {}) => plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' }, ...more } });
    const mount = (spec) => {
        const c = Elicit({ width: 400, height: 300, schema, data, ...spec });
        attach(c);
        return c;
    };
    /** Run `fn` with warnings on and return what was warned. */
    const warned = async (fn) => {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(true);
        try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
        return seen;
    };
    const odd = () => [
        { type: 'ellipse', cx: 50, cy: 50, rx: 20, ry: 10, fill: 'red' },
        { type: 'circle', cx: 50, cy: 50, r: 5, fill: 'red' },
    ];

    it('warns under the SVG renderer', async () => {
        const seen = await warned(async () => { mount({ marks: [bar()], guides: [guides.custom(odd)] }); });
        expect(seen.filter((m) => /type "ellipse" in a guide is not drawn/.test(m))).toHaveLength(1);
    });

    it('warns under the canvas renderer', async () => {
        const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
        const seen = await warned(() => {
            paintScene(ctx, odd().map((n) => ({ ...n, guide: true })), { images: new Map(), requestRepaint: () => {} });
        });
        expect(seen.filter((m) => /type "ellipse" in a guide is not drawn/.test(m))).toHaveLength(1);
    });

    it('says nothing about a scene every layer can draw', async () => {
        const seen = await warned(async () => {
            mount({ title: 'T', marks: [bar({ fill: { field: 'g', legend: true } }), plot.ellipse({ channels: { x: { field: 'k' }, y: { field: 'v' } } })], guides: [guides.rule({ y: 50, label: 'half' }), guides.region({ y: [10, 20] })] });
        });
        expect(seen.filter((m) => /is not drawn/.test(m))).toEqual([]);
    });
});

describe('canvas background paths', () => {
    it('paints background paths in scene order', () => {
        const hadPath2D = 'Path2D' in globalThis;
        if (!hadPath2D) globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} };
        const strokes = [];
        const ctx = new Proxy({ strokeStyle: null }, {
            get: (t, k) => (k in t ? t[k] : (k === 'stroke' ? () => strokes.push(t.strokeStyle) : () => {})),
            set: (t, k, v) => { t[k] = v; return true; },
        });
        try {
            paintScene(ctx, [
                { type: 'path', d: 'M0,0L10,10', stroke: 'red', background: true },
                { type: 'line', x1: 0, y1: 0, x2: 10, y2: 10, stroke: 'blue', background: true },
            ], { images: new Map(), requestRepaint: () => {} });
        } finally {
            if (!hadPath2D) delete globalThis.Path2D;
        }
        expect(strokes).toEqual(['red', 'blue']);
    });
});

describe('the canvas cursor over a mark and off it', () => {
    it('shows an editable bar\'s drag cursor, and resets to default off the bar', () => {
        const canvas = document.createElement('canvas');
        const bar = { type: 'rect', x: 40, y: 40, width: 30, height: 100, featureId: 'bars', index: 0, editable: true, cursor: 'ns-resize' };
        const ctx = { scene: { children: [bar] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: () => {} };
        bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 55, clientY: 90 }));
        expect(canvas.style.cursor).toBe('ns-resize');
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 4, clientY: 4 }));
        expect(canvas.style.cursor).toBe('default');
    });
});
