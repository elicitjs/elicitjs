// @vitest-environment jsdom
// A clipping chart (spec.clip, or a zoomable view) clips its guides with its
// marks, in both renderers: a rule or a band past the plot does not paint in the
// margin. A guide node stamped `unclipped` paints free of the clip, as chrome does.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, guides, edit, setWarnings } from '../src/index.js';
import { partitionScene } from '../src/renderers/shared.js';
import { paintScene } from '../src/renderers/canvas/draw.js';
import { tick, attach } from './helpers.js';

setWarnings(false);
afterEach(() => setWarnings(false));

const spec = (more = {}) => ({
    width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 },
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
    data: [{ x: 50, y: 5 }],
    marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    guides: [guides.rule({ x: 20, label: 'twenty' }), guides.region({ x: [10, 30] })],
    ...more,
});

async function mount(more) {
    const el = Elicit(spec(more));
    attach(el);
    await tick();
    return el;
}
/** The clip-path an element paints under: its own or an ancestor's. */
const clipOf = (node) => {
    for (let n = node; n && n.getAttribute; n = n.parentNode) {
        const c = n.getAttribute('clip-path');
        if (c) return c;
    }
    return null;
};

describe('partitionScene under clip', () => {
    const line = { type: 'line', guide: true, x1: 0, y1: 0, x2: 10, y2: 0 };
    const band = { type: 'rect', guide: true, x: 0, y: 0, width: 5, height: 5 };
    const free = { type: 'text', guide: true, unclipped: true, x: 0, y: 0, text: 'tip' };

    it('keeps guides in the clipped layers, and an unclipped one beside them', () => {
        const p = partitionScene([line, band, free], { clip: true });
        expect(p.guideFront).toEqual([line]);
        expect(p.guideRegions).toEqual([band]);
        expect(p.guideFrontChrome).toEqual([free]);
        expect(p.guideRegionsChrome).toEqual([]);
    });

    it('without clip, every guide is in its one layer', () => {
        const p = partitionScene([line, band, free]);
        expect(p.guideFront).toEqual([line, free]);
        expect(p.guideFrontChrome).toEqual([]);
    });
});

describe('the SVG renderer clips guides', () => {
    it('with clip: true, a rule, its label and a band paint under the clip', async () => {
        const el = await mount({ clip: true });
        const clip = el.dom().querySelector('g.mark-layer').getAttribute('clip-path');
        expect(clip).toMatch(/^url\(#/);
        const rule = el.dom().querySelector('line.guide-line');
        const label = [...el.dom().querySelectorAll('text.guide-label')].find((t) => t.textContent === 'twenty');
        const band = el.dom().querySelector('rect.guide-region');
        expect(clipOf(rule)).toBe(clip);
        expect(clipOf(label)).toBe(clip);
        expect(clipOf(band)).toBe(clip);
        el.destroy();
        el.dom().remove();
    });

    it('a zoomable view clips them too', async () => {
        const el = await mount({ view: { edits: [edit.view.zoom({ channels: ['x'] })] } });
        expect(clipOf(el.dom().querySelector('line.guide-line'))).toMatch(/^url\(#/);
        // Zoomed in to x in [40, 60], the rule at 20 lies left of the plot.
        el.setDomain('x', [40, 60]);
        await tick();
        const rule = el.dom().querySelector('line.guide-line');
        expect(Number(rule.getAttribute('x1'))).toBeLessThan(0);
        expect(clipOf(rule)).toMatch(/^url\(#/);
        el.destroy();
        el.dom().remove();
    });

    it('a chart that does not clip leaves guides unclipped', async () => {
        const el = await mount();
        expect(clipOf(el.dom().querySelector('line.guide-line'))).toBe(null);
        el.destroy();
        el.dom().remove();
    });
});

describe('the canvas renderer clips guides', () => {
    /** Record the calls, and whether a clip is in force at each. */
    const recorder = () => {
        const calls = [];
        let depth = 0;
        const clips = [];
        const ctx = new Proxy({}, {
            get: (t, k) => {
                if (k in t) return t[k];
                return (...args) => {
                    if (k === 'save') clips.push(false);
                    if (k === 'clip' && clips.length) clips[clips.length - 1] = true;
                    if (k === 'restore') clips.pop();
                    depth = clips.filter(Boolean).length;
                    calls.push({ op: k, clipped: depth > 0, args });
                };
            },
            set: (t, k, v) => { t[k] = v; return true; },
        });
        return { ctx, calls };
    };
    const io = { images: new Map(), requestRepaint: () => {}, clip: { x: 0, y: 0, width: 100, height: 100 } };

    it('paints a guide line and a band inside the clip, an unclipped label outside it', () => {
        const { ctx, calls } = recorder();
        paintScene(/** @type {any} */ (ctx), [
            { type: 'rect', guide: true, x: -50, y: 0, width: 80, height: 100, fill: 'grey' },
            { type: 'line', guide: true, x1: -20, y1: 0, x2: -20, y2: 100, stroke: 'red' },
            { type: 'text', guide: true, unclipped: true, x: 5, y: 5, text: 'tip', fill: 'black' },
        ], io);
        expect(calls.find((c) => c.op === 'fill').clipped).toBe(true);
        expect(calls.find((c) => c.op === 'stroke').clipped).toBe(true);
        expect(calls.find((c) => c.op === 'fillText').clipped).toBe(false);
    });

    it('with no clip, paints guides as before', () => {
        const { ctx, calls } = recorder();
        paintScene(/** @type {any} */ (ctx), [
            { type: 'line', guide: true, x1: 0, y1: 0, x2: 0, y2: 100, stroke: 'red' },
        ], { ...io, clip: null });
        expect(calls.find((c) => c.op === 'stroke').clipped).toBe(false);
    });
});

describe('guides that float', () => {
    const ctx = (more) => ({ ui: { pointer: { x: 50, y: 40 } }, features: [], tableOf: () => [], ...more });

    it('a tip is unclipped', () => {
        const hit = { featureId: 'm', index: null, node: { data: { v: 3 } } };
        const nodes = guides.tip().build([], {}, 280, 180, ctx({ ui: { pointer: { x: 50, y: 40 }, hit } }));
        expect(nodes.length).toBeGreaterThan(0);
        expect(nodes.every((n) => n.unclipped === true)).toBe(true);
    });

    it('a crosshair clips its lines, not its readouts', async () => {
        const el = await mount({ clip: true });
        const scales = { x: el.scale('x'), y: el.scale('y') };
        const nodes = guides.crosshair().build([], scales, 280, 180, ctx());
        const lines = nodes.filter((n) => n.type === 'line');
        const labels = nodes.filter((n) => n.type !== 'line');
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.every((n) => !n.unclipped)).toBe(true);
        expect(labels.every((n) => n.unclipped === true)).toBe(true);
    });
});

describe('the clip option', () => {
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

    it('`clip: { pad }` warns and names `padding`', async () => {
        const seen = await warned(async () => { mount({ marks: [bar()], clip: { pad: 4 } }); await tick(); });
        expect(seen.some((m) => m.includes('padding'))).toBe(true);
    });
});
