// @vitest-environment jsdom
// A `width` / `height` channel bound to a field with no `scale` reads the field as
// pixels, exactly like `{ field, scale: null }`. A stated scale with a `range` is
// scaled; a stated scale with no range maps onto [0, 1] px and warns.
import { describe, it, expect, afterEach } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, edit, compile, recorder, onWarning, setWarnings } from '../src/index.js';
import { attach } from './helpers.js';

const offs = [];
afterEach(() => { offs.splice(0).forEach((off) => off()); setWarnings(true); });

const SCHEMA = {
    x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] },
    w: { type: 'quantitative', domain: [0, 100] },
};
const ROWS = () => [{ x: 2, y: 3, w: 20 }, { x: 7, y: 6, w: 80 }];

/** Collect warnings from here on. */
function listen() {
    const got = [];
    offs.push(onWarning((w) => got.push(w)));
    return got;
}

async function mount(spec) {
    const el = Elicit({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: SCHEMA, data: ROWS(), ...spec,
    });
    attach(el);
    await new Promise((r) => setTimeout(r, 0));
    return el;
}

const widthsOf = (el, mark) => el.scene().filter((v) => v.index != null && (mark == null || v.mark === mark)).map((v) => v.box.width);

async function chart(width, extra = {}) {
    const got = listen();
    const el = await mount({
        marks: [plot.rect({ id: 'box', channels: { x: { field: 'x' }, y: { field: 'y' }, width, height: { value: 20 } } })],
        ...extra,
    });
    return { el, widths: widthsOf(el, 'box'), codes: got.map((w) => w.code), warnings: got };
}

describe('a width bound to a field', () => {
    it('reads the field as pixels when no scale is stated', async () => {
        const { widths, codes } = await chart({ field: 'w' });
        expect(widths).toEqual([20, 80]);
        expect(codes).toEqual([]);
    });

    it('reads it as pixels with scale: null', async () => {
        const { widths, codes } = await chart({ field: 'w', scale: null });
        expect(widths).toEqual([20, 80]);
        expect(codes).toEqual([]);
    });

    it('needs no schema domain for the pixel reading', async () => {
        const { widths, codes } = await chart({ field: 'w' }, { schema: { ...SCHEMA, w: { type: 'quantitative' } } });
        expect(widths).toEqual([20, 80]);
        expect(codes).toEqual([]);
    });

    it('is scaled when the scale states a range', async () => {
        const { widths, codes } = await chart({ field: 'w', scale: { range: [10, 50] } });
        expect(widths).toEqual([18, 42]);
        expect(codes).not.toContain('degraded-drawing');
    });

    it('warns when a stated scale has no range, with a hint that names range', async () => {
        const { widths, warnings } = await chart({ field: 'w', scale: { type: 'linear' } });
        expect(Math.max(...widths)).toBeLessThanOrEqual(1);
        const w = warnings.find((x) => x.code === 'degraded-drawing');
        expect(w).toBeTruthy();
        expect(w.hint).toMatch(/range/);
    });

    it('leaves constants unchanged', async () => {
        for (const opts of [{ channels: { width: { value: 30, scale: null } } }, { channels: { width: { value: 30 } } }, { width: 30, channels: {} }]) {
            const got = listen();
            const el = await mount({
                marks: [plot.rect({ id: 'box', ...opts, channels: { ...opts.channels, x: { field: 'x' }, y: { field: 'y' }, height: { value: 20 } } })],
            });
            expect(widthsOf(el, 'box')).toEqual([30, 30]);
            expect(got.map((w) => w.code)).toEqual([]);
        }
    });

    it('works the same on height', async () => {
        const got = listen();
        const el = await mount({
            marks: [plot.rect({ id: 'box', channels: { x: { field: 'x' }, y: { field: 'y' }, width: { value: 10 }, height: { field: 'w' } } })],
        });
        expect(el.scene().filter((v) => v.index != null).map((v) => v.box.height)).toEqual([20, 80]);
        expect(got.map((w) => w.code)).toEqual([]);
    });

    it('takes an edit the same way as scale: null', async () => {
        const drag = async (width) => {
            const el = await mount({
                marks: [plot.rect({ id: 'box', channels: { x: { field: 'x' }, y: { field: 'y' }, width, height: { value: 20 } } })],
            });
            const node = { index: 0, featureId: 'box' };
            const at = el.scene().find((v) => v.index === 0).center;
            el.emit({ type: 'dragstart', node, ...at });
            el.emit({ type: 'drag', node, x: at.x + 30, y: at.y });
            el.emit({ type: 'dragend', node, x: at.x + 30, y: at.y });
            return el.getData().map((d) => d.w);
        };
        const unstated = await drag({ field: 'w', edit: edit.slide({ extent: 100 }) });
        const nulled = await drag({ field: 'w', scale: null, edit: edit.slide({ extent: 100 }) });
        expect(unstated).toEqual(nulled);
    });

    it('draws a sticker pinned by a width field at that width', async () => {
        const got = listen();
        const el = await mount({
            schema: { ...SCHEMA, note: { type: 'categorical', open: true } },
            data: [{ x: 3, y: 5, w: 90, note: 'a fairly long note that wraps' }],
            marks: [plot.sticker({ id: 'note', channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w' }, text: { field: 'note' } } })],
        });
        expect(widthsOf(el, 'note/body')).toEqual([90]);
        expect(got.map((w) => w.code)).toEqual([]);
    });

    it('leaves a frame-local width in a composite box as it was', async () => {
        const got = listen();
        const el = await mount({
            marks: [plot.composite({
                id: 'g',
                channels: { x: { field: 'x' }, y: { field: 'y' }, size: { value: 40 } },
                parts: [plot.rect({ id: 'part', channels: { width: { field: 'w', frame: [0, 40] }, height: { value: 10 } } })],
            })],
        });
        // The field's domain [0, 100] maps onto the local [0, 40]: 20 -> 8, 80 -> 32.
        expect(widthsOf(el, 'part').map((w) => Math.round(w))).toEqual([8, 32]);
        expect(got.map((w) => w.code)).toEqual([]);
    });
});

describe('a scale for a width field', () => {
    it('does not warn for a d3 scale instance on width', async () => {
        const { widths, codes } = await chart({ field: 'w', scale: d3.scaleLinear().range([10, 50]) });
        expect(widths).toEqual([18, 42]);
        expect(codes).toEqual([]);
    });

    it('says spec.scales.width is not read, and where the scale goes', async () => {
        const { widths, warnings } = await chart({ field: 'w' }, { scales: { width: { range: [10, 50] } } });
        expect(widths).toEqual([20, 80]);
        const w = warnings.find((x) => x.code === 'unknown-option');
        expect(w.message).toContain('read as pixels');
        expect(w.hint).toContain('width: { field, scale: { range');
    });
});

describe('from JSON', () => {
    const json = () => ({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: SCHEMA, data: ROWS(),
        marks: [{ type: 'rect', id: 'box', channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w' }, height: { value: 20 } } }],
    });

    it('compiles "width": { "field": "w" } to the pixel reading', async () => {
        const got = listen();
        const el = await mount(compile(json()));
        expect(widthsOf(el, 'box')).toEqual([20, 80]);
        expect(got.map((w) => w.code)).toEqual([]);
    });

    it('records the channel as written, which compiles to the same drawing', async () => {
        const rec = recorder();
        const spec = { marks: [rec.plot.rect({ id: 'box', channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w' }, height: { value: 20 } } })] };
        const out = rec.toJSON(spec).json;
        expect(out.marks[0].channels.width).toEqual({ field: 'w' });
        const el = await mount(compile(out));
        expect(widthsOf(el, 'box')).toEqual([20, 80]);
    });
});
