// @vitest-environment jsdom
// The canvas renderer draws what the SVG renderer draws: SVG's miter limit, a
// stroke's line join, `dominant-baseline: middle`, and what a press can hit.
// jsdom has no 2D context, so the canvas side is read from a recording context.
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, edit, D3Renderer, setWarnings } from '../src/index.js';
import { paintScene } from '../src/renderers/canvas/draw.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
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
        document.body.appendChild(chart.dom());
        await tick();
        const el = chart.dom().querySelector('ellipse.mark');
        expect(el).not.toBe(null);
        expect(el.style.pointerEvents).toBe('visible');
        chart.destroy();
        chart.dom().remove();
    });
});
