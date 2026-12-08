// @vitest-environment jsdom
// `ctx.place` inside a CSS-transformed ancestor. jsdom does no layout, so the boxes are
// stubbed the way a browser reports them under `transform: scale(k)`: client rects are
// k times the layout size, `offsetWidth` is the layout size.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, ui } from '../src/index.js';
import { flowSpec, tick } from './ui-fixtures.js';

const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); }); });

// A chart whose container and svg are laid out 400 x 300 at (left, top) on the page, then scaled.
async function mountScaled({ left = 100, top = 50, kx = 1, ky = kx } = {}) {
    const el = Elicit(flowSpec());
    document.body.appendChild(el.dom());
    mounted.push(el);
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
        expect(dot.style.transform).toContain('translate(46px, 30px)');
    });

    it('places in the layer\'s own pixels under scale(0.5)', async () => {
        const el = await mountScaled({ kx: 0.5 });
        const dot = placeAt(el, { x: 40, y: 30 }, { at: 'right', offset: 6 });
        expect(dot.style.transform).toContain('translate(46px, 30px)');
    });

    it('places in the layer\'s own pixels under scale(2)', async () => {
        const el = await mountScaled({ kx: 2 });
        const dot = placeAt(el, { x: 40, y: 30 }, { dx: 3, dy: -2 });
        expect(dot.style.transform).toContain('translate(43px, 28px)');
    });

    it('handles a different scale on each axis', async () => {
        const el = await mountScaled({ kx: 0.5, ky: 2 });
        const dot = placeAt(el, { x: 40, y: 30 });
        expect(dot.style.transform).toContain('translate(40px, 30px)');
    });

    it('does not read layout rounding as a scale', async () => {
        const el = await mountScaled({ kx: 1 });
        const host = el.dom();
        const r = host.getBoundingClientRect();
        host.getBoundingClientRect = () => ({ ...r, width: 400.4 });
        const dot = placeAt(el, { x: 40, y: 30 });
        expect(dot.style.transform).toContain('translate(40px, 30px)');
    });
});
