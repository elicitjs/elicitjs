// @vitest-environment jsdom
// The canvas renderer draws what the SVG renderer draws: SVG's miter limit, a
// stroke's line join, `dominant-baseline: middle`, and what a press can hit.
// jsdom has no 2D context, so the canvas side is read from a recording context.
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, edit, D3Renderer, setWarnings } from '../src/index.js';
import { paintScene } from '../src/renderers/canvas/draw.js';
import { hitTest } from '../src/edit/pick.js';
import { tick, attach, mount } from './helpers.js';

setWarnings(false);
afterEach(() => setWarnings(false));
// jsdom has no Path2D; the recorder only needs one to pass along.
beforeAll(() => { if (typeof Path2D === 'undefined') vi.stubGlobal('Path2D', class { constructor(d) { this.d = d; } }); });

/** A 2D context that records each call with the stroke and text state in force. */
const recorder = (more = {}) => {
    const calls = [];
    const state = { ...more };
    const ctx = new Proxy(state, {
        get: (t, k) => (k in t ? t[k] : (...args) => {
            calls.push({ op: k, args, lineJoin: t.lineJoin, miterLimit: t.miterLimit, textBaseline: t.textBaseline });
        }),
        set: (t, k, v) => { t[k] = v; return true; },
    });
    return { ctx, calls };
};
const io = { images: new Map(), requestRepaint: () => {} };

describe('canvas strokes as SVG strokes them', () => {
    it("uses SVG's miter limit, 4, on a path and on a text halo", () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [
            { type: 'path', d: 'M0,0L10,10L20,0', stroke: 'red', strokeWidth: 2 },
            { type: 'text', x: 5, y: 5, text: 'W', fill: 'black', stroke: 'white', strokeWidth: 3 },
        ], io);
        const strokes = calls.filter((c) => c.op === 'stroke' || c.op === 'strokeText');
        expect(strokes.map((c) => c.op)).toEqual(['stroke', 'strokeText']);
        expect(strokes.every((c) => c.miterLimit === 4)).toBe(true);
        expect(strokes.every((c) => c.lineJoin === 'miter')).toBe(true);
    });

    it("applies a node's strokeLinejoin, then puts the default back", () => {
        const { ctx, calls } = recorder();
        paintScene(ctx, [
            { type: 'path', d: 'M0,0L3,3L9,-3', fill: 'none', stroke: 'white', strokeWidth: 2, strokeLinejoin: 'round' },
            { type: 'path', d: 'M0,0L3,3L9,-3', fill: 'none', stroke: 'white', strokeWidth: 2 },
        ], io);
        expect(calls.filter((c) => c.op === 'stroke').map((c) => c.lineJoin)).toEqual(['round', 'miter']);
    });
});

describe('the SVG renderer writes strokeLinejoin', () => {
    it('as stroke-linejoin', () => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const sel = d3.select(svg).append('path').datum({ type: 'path', d: 'M0,0L3,3', stroke: 'white', strokeLinejoin: 'round' });
        new D3Renderer()._applyStyle(sel);
        expect(sel.attr('stroke-linejoin')).toBe('round');
    });
});

describe("canvas text at dominant-baseline 'middle'", () => {
    it('sits half the x-height above the alphabetic baseline, as SVG puts it', () => {
        const { ctx, calls } = recorder({ measureText: () => ({ width: 6, actualBoundingBoxAscent: 5 }) });
        paintScene(ctx, [
            { type: 'text', x: 0, y: 50, text: 'mid', fill: 'black', dominantBaseline: 'middle' },
            { type: 'text', x: 0, y: 50, text: 'cen', fill: 'black', dominantBaseline: 'central' },
        ], io);
        const [mid, cen] = calls.filter((c) => c.op === 'fillText');
        expect(mid.textBaseline).toBe('alphabetic');
        expect(mid.args[2]).toBe(52.5);
        // `central` is the em box's centre, which is canvas 'middle'.
        expect(cen.textBaseline).toBe('middle');
        expect(cen.args[2]).toBe(50);
    });
});

describe('what a press can hit', () => {
    it('an outline ellipse is hit inside in SVG, as on canvas', async () => {
        const chart = Elicit({
            width: 200, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 5, y: 5 }],
            marks: [plot.ellipse({ fill: 'none', stroke: 'black', size: 20, channels: { x: { field: 'x', edit: edit.move() }, y: { field: 'y' } } })],
        });
        attach(chart);
        await tick();
        const el = chart.dom().querySelector('ellipse.mark');
        expect(el).not.toBe(null);
        expect(el.style.pointerEvents).toBe('visible');
        chart.destroy();
        chart.dom().remove();
    });

    it('a thin line answers 4px either side in SVG, as on canvas', async () => {
        const chart = mount({
            width: 200, height: 200, axes: false, schema: { y: { type: 'quantitative', domain: [0, 10] } }, data: [{ y: 5 }],
            marks: [plot.ruleY({ strokeWidth: 2, channels: { y: { field: 'y', edit: edit.move() } } })],
        });
        await tick();
        const target = chart.dom().querySelector('line.mark-hit');
        expect(target.style.strokeWidth).toBe('10');
        expect(target.style.pointerEvents).toBe('stroke');
        expect(target.nextElementSibling.classList.contains('mark')).toBe(true);
        const { y1 } = chart.dom().querySelector('line.mark').__data__;
        const hit = (d) => hitTest([target.__data__], 100, y1 + d);
        expect([0, 4.5, 6].map((d) => !!hit(d))).toEqual([true, true, false]);
    });

    it('a path that gives only its string is hit where it is drawn', () => {
        // jsdom measures no path: this one is a straight line of 100px.
        const proto = /** @type {any} */ (SVGElement.prototype);
        proto.getTotalLength = () => 100;
        proto.getPointAtLength = (/** @type {number} */ l) => ({ x: l, y: 20 });
        try {
            const wave = { type: 'path', d: 'M0,20L100,20', editable: true, strokeWidth: 2, fill: 'none' };
            expect(hitTest([wave], 50, 22)).toBe(wave);
            expect(hitTest([wave], 50, 40)).toBe(null);
        } finally {
            delete proto.getTotalLength;
            delete proto.getPointAtLength;
        }
    });
});

describe('an effect filter on canvas', () => {
    /** Paint nodes under a filter; the area of each filtered image, in backing-store px. */
    const filtered = async (nodes) => {
        const was = globalThis.CanvasRenderingContext2D;
        vi.stubGlobal('CanvasRenderingContext2D', class { get filter() { return ''; } });
        const spare = recorder().ctx;
        const make = document.createElement.bind(document);
        const spy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
            const el = make(tag);
            if (tag === 'canvas') el.getContext = () => spare;
            return el;
        });
        try {
            // The module asks once whether a 2D context takes a filter: this copy asks here.
            const draw = await import('../src/renderers/canvas/draw.js?filter');
            const { ctx, calls } = recorder({ canvas: { width: 2000, height: 1600 }, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 20, f: 20 }) });
            draw.paintScene(ctx, nodes, io);
            return calls.filter((c) => c.op === 'drawImage').map((c) => c.args.slice(5));
        } finally {
            spy.mockRestore();
            vi.stubGlobal('CanvasRenderingContext2D', was);
        }
    };
    const card = { type: 'rect', x: 100, y: 50, width: 80, height: 30, strokeWidth: 1 };

    it('goes over the area of the marks, not the whole chart', async () => {
        const [[x, y, w, h]] = await filtered([{ ...card, effectStyle: { filter: 'brightness(0.8)' } }]);
        // The card is at (220, 120) and 160 x 60 px there.
        expect(x).toBeLessThan(220);
        expect(y).toBeLessThan(120);
        expect(x + w).toBeGreaterThan(380);
        expect(y + h).toBeGreaterThan(180);
        expect(w * h).toBeLessThan(200 * 100);
    });

    it('leaves room for a blur, and takes the whole canvas when it cannot tell', async () => {
        const [[x]] = await filtered([{ ...card, effectStyle: { filter: 'blur(10px)' } }]);
        expect(x).toBeLessThanOrEqual(220 - 60);
        const whole = [0, 0, 2000, 1600];
        expect(await filtered([{ ...card, effectStyle: { filter: 'blur(1em)' } }])).toEqual([whole]);
        expect(await filtered([{ type: 'path', d: 'm10 10l20 20', effectStyle: { filter: 'brightness(0.8)' } }])).toEqual([whole]);
    });
});
