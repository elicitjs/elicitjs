// @vitest-environment jsdom
// ONE orientation rule for every directional mark (plot/mark.js resolveValueAxis):
// the option, then a declared pair (meaning what the mark's `extent` says), then a
// band scale, then a lone channel (meaning what `single` says), then y. The
// `…X`/`…Y` variants are sugar that pin the option.
import { describe, it, expect } from 'vitest';
import { authoring, plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

const band = { kind: 'band' }, lin = { kind: 'continuous' };
const { resolveValueAxis } = authoring;

describe('resolveValueAxis', () => {
    it.each([
        // option wins
        [{ x: {}, y: {} }, { x: band, y: lin }, { orientation: 'horizontal' }, 'x'],
        // a pair: the value (area/rect) vs the chord (rule/tick/curve)
        [{ x: {}, y1: {}, y2: {} }, null, { extent: 'value' }, 'y'],
        [{ x: {}, y1: {}, y2: {} }, null, { extent: 'span' }, 'x'],
        [{ x1: {}, x2: {}, y: {} }, null, { extent: 'span' }, 'y'],
        // a band scale is the category, so the value is the other axis
        [{ x: {}, y: {} }, { x: band, y: lin }, {}, 'y'],
        [{ x: {}, y: {} }, { x: lin, y: band }, {}, 'x'],
        [{ x: {} }, { x: band }, { single: 'value' }, 'y'],
        // a lone channel: where the mark sits (rule/text) vs the category (waffle/dotStack)
        [{ x: {} }, null, { single: 'value' }, 'x'],
        [{ y: {} }, null, { single: 'other' }, 'x'],
        [{ x: {} }, null, { single: 'other' }, 'y'],
        // the default
        [{ x: {}, y: {} }, { x: lin, y: lin }, {}, 'y'],
        [{}, null, {}, 'y'],
    ])('%j / scales %j / %j -> %s', (channels, scales, opts, want) => {
        expect(resolveValueAxis(channels, scales, opts)).toBe(want);
    });
});

describe('variants are sugar over the option', () => {
    it('every …Y / …X pair pins orientation and builds the same mark as the bare form', () => {
        for (const name of ['bar', 'rect', 'tick', 'rule', 'waffle', 'dotStack', 'line', 'area', 'curve', 'text']) {
            const y = plot[name + 'Y']({ channels: { x: { field: 'x' }, y: { field: 'y' } } });
            const x = plot[name + 'X']({ channels: { x: { field: 'x' }, y: { field: 'y' } } });
            const viaOption = plot[name]({ channels: { x: { field: 'x' }, y: { field: 'y' } }, orientation: 'vertical' });
            for (const m of [y, x, viaOption]) expect(m.type).toBe(name);
            expect(Object.keys(y).sort()).toEqual(Object.keys(viaOption).sort());
        }
    });
});

describe('a horizontal waffle', () => {
    // The /marks/waffle example: the category on y, so the count runs along x.
    const cats = ['apples', 'bananas', 'oranges', 'pears'];
    async function chart() {
        setWarnings(false);
        const el = mount({
            width: 460, height: 260, motion: false,
            margins: { top: 16, right: 16, bottom: 28, left: 72 },
            axes: { count: true },
            data: [{ cat: 'apples', value: 210 }, { cat: 'bananas', value: 200 }, { cat: 'oranges', value: 310 }, { cat: 'pears', value: 40 }],
            schema: { cat: { type: 'categorical', domain: cats }, value: { type: 'quantitative', domain: [0, 320] } },
            scales: { y: { type: 'band' } },
            marks: [plot.waffleX({ fill: '#50AEB7', unit: 10, channels: { y: { field: 'cat' }, count: { field: 'value' } } })],
        });
        await tick();
        const svg = el.dom().querySelector('svg');
        const cells = [...svg.querySelectorAll('rect.mark')].map((r) => ({
            x: +r.getAttribute('x'), y: +r.getAttribute('y'),
            w: +r.getAttribute('width'), h: +r.getAttribute('height'),
            fill: (r.getAttribute('fill') || '').toLowerCase(),
        }));
        // Cells grouped by row, top to bottom; every block has the same number of rows.
        const byRow = new Map();
        for (const c of cells) {
            const k = Math.round(c.y / 5) * 5;
            if (!byRow.has(k)) byRow.set(k, []);
            byRow.get(k).push(c);
        }
        const rows = [...byRow.entries()].sort((a, b) => a[0] - b[0]);
        const per = rows.length / 4;
        const blocks = [0, 1, 2, 3].map((k) => rows.slice(k * per, (k + 1) * per).flatMap(([, cs]) => cs));
        return { svg, cells, rows, blocks };
    }

    it('draws 4 blocks of 32 cells, every cell inside the frame', async () => {
        const { svg, cells, rows } = await chart();
        expect(cells.length).toBe(128);
        expect(rows.length % 4).toBe(0);
        const w = +svg.getAttribute('width'), h = +svg.getAttribute('height');
        for (const c of cells) {
            expect(c.x).toBeGreaterThanOrEqual(-1);
            expect(c.y).toBeGreaterThanOrEqual(-1);
            expect(c.x + c.w).toBeLessThanOrEqual(w + 1);
            expect(c.y + c.h).toBeLessThanOrEqual(h + 1);
        }
    });

    it('runs a block along x, filling value / unit cells per category', async () => {
        const { blocks } = await chart();
        const b0 = blocks[0];
        expect(new Set(b0.map((c) => Math.round(c.x))).size)
            .toBeGreaterThan(new Set(b0.map((c) => Math.round(c.y))).size * 3);
        // The first category sits at the bottom: read the blocks bottom-up.
        const counts = blocks.map((cs) => cs.filter((c) => c.fill === '#50aeb7').length).reverse();
        expect(counts).toEqual([21, 20, 31, 4]);
    });

    it('puts the count axis along the bottom', async () => {
        const { svg } = await chart();
        const ticks = [...svg.querySelectorAll('text')].filter((t) => /^\d+$/.test(t.textContent.trim()))
            .map((t) => ({ x: +t.getAttribute('x'), y: +t.getAttribute('y') }));
        expect(ticks.length).toBeGreaterThan(2);
        expect(new Set(ticks.map((t) => Math.round(t.x))).size).toBeGreaterThan(2);
        expect(new Set(ticks.map((t) => Math.round(t.y))).size).toBe(1);
    });
});

describe('a horizontal dotStack', () => {
    it('stacks the tokens of a slot rightward at one y', async () => {
        setWarnings(false);
        // The /marks/dotstack example: the category on y, so tokens stack along x.
        const bins = ['never', 'rarely', 'sometimes', 'often', 'always'];
        const el = mount({
            width: 460, height: 260, motion: false,
            margins: { top: 16, right: 16, bottom: 28, left: 84 },
            data: [{ bin: 'rarely' }, { bin: 'rarely' }, { bin: 'sometimes' }, { bin: 'sometimes' }, { bin: 'sometimes' }, { bin: 'often' }],
            schema: { bin: { type: 'ordinal', domain: bins } },
            scales: { y: { type: 'point' } },
            marks: [plot.dotStackX({
                size: 8, fill: '#2B5D87', channels: { y: { field: 'bin' } },
                edits: [edit.create({ gesture: 'click', channels: ['y'] }), edit.remove()],
            })],
        });
        await tick();
        const tokens = [...el.dom().querySelectorAll('svg circle')].map((c) => ({
            cx: +c.getAttribute('cx'), cy: +c.getAttribute('cy'), r: +c.getAttribute('r'),
            fill: (c.getAttribute('fill') || '').toLowerCase(),
        })).filter((c) => c.fill !== 'none');
        const rows = new Map();
        for (const t of tokens) {
            const k = Math.round(t.cy);
            if (!rows.has(k)) rows.set(k, []);
            rows.get(k).push(t);
        }
        expect(tokens.length).toBe(6);
        expect(rows.size).toBe(3);
        const tallest = [...rows.values()].sort((a, b) => b.length - a.length)[0];
        const xs = tallest.map((t) => t.cx).sort((a, b) => a - b);
        expect(tallest.length).toBe(3);
        expect(xs[1] - xs[0]).toBeGreaterThan(tallest[0].r);
        expect(Math.abs((xs[2] - xs[1]) - (xs[1] - xs[0]))).toBeLessThan(1);
    });
});
