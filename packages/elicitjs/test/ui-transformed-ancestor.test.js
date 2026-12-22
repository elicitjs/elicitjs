// @vitest-environment jsdom
// `ctx.place` inside a CSS-transformed ancestor. jsdom does no layout, so the boxes are
// stubbed the way a browser reports them under `transform: scale(k)`: client rects are
// k times the layout size, `offsetWidth` is the layout size.
import { describe, it, expect } from 'vitest';
import { Elicit, ui } from '../src/index.ts';
import { flowSpec } from './ui-fixtures.js';
import { tick, attach } from './helpers.js';

// A chart whose container and svg are laid out 400 x 300 at (left, top) on the page, then scaled.
async function mountScaled({ left = 100, top = 50, kx = 1, ky = kx } = {}) {
    const el = Elicit(flowSpec());
    attach(el);
    await tick();
    const host = el.dom();
    const rect = { left, top, width: 400 * kx, height: 300 * ky, right: left + 400 * kx, bottom: top + 300 * ky, x: left, y: top };
    host.getBoundingClientRect = () => rect;
    Object.defineProperty(host, 'offsetWidth', { configurable: true, get: () => 400 });
    Object.defineProperty(host, 'offsetHeight', { configurable: true, get: () => 300 });
    host.querySelector(':scope > svg').getBoundingClientRect = () => rect;
    return el;
}

function placeAt(el, anchor, placement) {
    let dot;
    ui.attach(el, [ui.custom((ctx) => { dot = document.createElement('div'); ctx.place(dot, anchor, placement); })]);
    return dot;
}

describe('ctx.place in a transformed ancestor', () => {
    it('is unchanged without a transform, wherever the chart sits on the page', async () => {
        const el = await mountScaled({ left: 100, top: 50 });
        const dot = placeAt(el, { x: 40, y: 30 }, { at: 'right', offset: 6 });
        expect(dot.style.transform).toBe('translate(46px, 30px) translate(0, -50%)');
        expect(dot.style.transformOrigin).toBe('');
    });

    it('keeps screen-pixel offset and counter-scales under scale(0.5)', async () => {
        const el = await mountScaled({ kx: 0.5 });
        const dot = placeAt(el, { x: 40, y: 30 }, { at: 'right', offset: 6 });
        expect(dot.style.transform).toBe('translate(52px, 30px) scale(2, 2) translate(0, -50%)');
        expect(dot.style.transformOrigin).toBe('0 0');
    });

    it('keeps screen-pixel offset and counter-scales under scale(2)', async () => {
        const el = await mountScaled({ kx: 2 });
        const dot = placeAt(el, { x: 40, y: 30 }, { dx: 3, dy: -2 });
        expect(dot.style.transform).toBe('translate(41.5px, 29px) scale(0.5, 0.5) translate(-50%, -50%)');
        expect(dot.style.transformOrigin).toBe('0 0');
    });

    it('handles a different scale on each axis', async () => {
        const el = await mountScaled({ kx: 0.5, ky: 2 });
        const dot = placeAt(el, { x: 40, y: 30 });
        expect(dot.style.transform).toBe('translate(40px, 30px) scale(2, 0.5) translate(-50%, -50%)');
        expect(dot.style.transformOrigin).toBe('0 0');
    });

    it('does not read layout rounding as a scale', async () => {
        const el = await mountScaled({ kx: 1 });
        const host = el.dom();
        const r = host.getBoundingClientRect();
        host.getBoundingClientRect = () => ({ ...r, width: 400.4 });
        const dot = placeAt(el, { x: 40, y: 30 });
        expect(dot.style.transform).toBe('translate(40px, 30px) translate(-50%, -50%)');
    });
});

describe('ctx.menu under CSS scale and zoom', () => {
    it('counter-zooms a top-layer popover using currentCSSZoom', async () => {
        const el = await mountScaled({ left: 100, top: 50, kx: 0.8 });
        let handle;
        const origCreate = document.createElement.bind(document);
        const origProto = HTMLElement.prototype.showPopover;
        HTMLElement.prototype.showPopover = function () {
            Object.defineProperty(this, 'currentCSSZoom', { configurable: true, value: 0.8 });
        };
        try {
            ui.attach(el, [ui.custom((ctx) => {
                ctx.layer.getBoundingClientRect = () => el.dom().getBoundingClientRect();
                handle = ctx.menu([{ label: 'One', onSelect: () => {} }], { x: 50, y: 40 });
            })]);
            expect(handle.element.style.zoom).toBe(String(1 / 0.8));
            // 100 + 50 * 0.8 = 140, 50 + 40 * 0.8 = 82
            expect(handle.element.style.transform).toBe('translate(140px, 82px)');
            handle.close();
        } finally {
            HTMLElement.prototype.showPopover = origProto;
            void origCreate;
        }
    });

    it('converts client offsets to layer pixels and counter-scales without popover', async () => {
        const el = await mountScaled({ left: 100, top: 50, kx: 0.5 });
        let handle;
        ui.attach(el, [ui.custom((ctx) => {
            const rect = el.dom().getBoundingClientRect();
            ctx.layer.getBoundingClientRect = () => rect;
            Object.defineProperty(ctx.layer, 'offsetWidth', { configurable: true, get: () => 400 });
            Object.defineProperty(ctx.layer, 'offsetHeight', { configurable: true, get: () => 300 });
            handle = ctx.menu([{ label: 'One', onSelect: () => {} }], { x: 50, y: 40 });
        })]);
        // Inner (50, 40) -> client offset (25, 20) -> layer (50, 40), counter-scaled by 2
        expect(handle.element.style.transform).toBe('translate(50px, 40px) scale(2, 2)');
        expect(handle.element.style.transformOrigin).toBe('0 0');
        handle.close();
    });
});
