// @vitest-environment jsdom
// plot.waffle: the shapes it takes, its cell layout, and a value outside its domain.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.ts';
import { waffleLayout } from '../src/plot/waffle.ts';
import { tick, attach, captureWarnings } from './helpers.js';
import { outlineNodes, resolveEffects } from '../src/core/effects.ts';

describe('an unknown shape', () => {
    beforeEach(() => { setWarnings(false); });
    it('warns on waffle', () => {
        expect(captureWarnings(() => plot.waffle({ shape: 'triangle' })).some((w) => /waffle\(\{ shape: "triangle" \}\)/.test(w))).toBe(true);
        expect(captureWarnings(() => { for (const shape of ['square', 'circle']) plot.waffle({ shape }); plot.waffle(); })).toEqual([]);
    });
    it('names the replacement for a waffle\'s old values', () => {
        expect(captureWarnings(() => plot.waffle({ shape: 'rect' })).some((w) => /'square'/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.waffle({ shape: 'symbol' })).some((w) => /`symbol` channel/.test(w))).toBe(true);
    });
});

describe('waffleLayout', () => {
    beforeEach(() => { setWarnings(false); });
    it('is width-limited when square cells cannot fill the block', () => {
        const l = waffleLayout({ totalCells: 20, thickness: 40, blockLen: 400, multiple: 10 });
        expect(l.cellSize).toBe(4);
        expect(l.rows * l.cellSize).toBeLessThan(400);
    });
});

describe('waffle outside its domain', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    function mount(spec) {
        const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
        attach(c);
        return c;
    }
    const all = (c, sel) => [...c.dom().querySelectorAll(sel)];

    const filledCells = async (n) => {
        const c = mount({
            schema: { g: { type: 'categorical', domain: ['a'] }, n: { type: 'quantitative', domain: [0, 10] } },
            data: [{ g: 'a', n }],
            marks: [plot.waffle({ channels: { x: { field: 'g' }, count: { field: 'n' }, fill: { value: 'rgb(255, 0, 0)' } } })],
        });
        await tick();
        return all(c, 'rect.mark').filter((r) => r.getAttribute('fill') === 'rgb(255, 0, 0)').length;
    };

    it('fills no cell for a value below the domain minimum', async () => {
        expect(await filledCells(-5)).toBe(0);
    });

    it('fills every cell for a value above the maximum, and the right number inside', async () => {
        expect(await filledCells(15)).toBe(10);
        expect(await filledCells(5)).toBe(5);
    });
});

describe('the hover outline', () => {
    const hovered = resolveEffects().hovered;

    // The outline of a row with `n` of 9 cells filled, 3 across, read from a cell.
    const outlineOf = async (n, options = {}) => {
        const c = Elicit({
            width: 300, height: 300, axes: false, motion: false,
            schema: { g: { type: 'categorical', domain: ['a'] }, n: { type: 'quantitative', domain: [0, 9] } },
            data: [{ g: 'a', n }],
            marks: [plot.waffle({ multiple: 3, gap: 2, ...options, channels: { x: { field: 'g' }, count: { field: 'n' } } })],
        });
        attach(c);
        await tick();
        const cells = [...c.dom().querySelectorAll('.mark')].map((el) => /** @type {any} */ (el).__data__);
        const [outline] = outlineNodes(cells[cells.length - 1], hovered);
        const points = outline.d.match(/-?[\d.]+,-?[\d.]+/g).map((p) => p.split(',').map(Number));
        return { outline, points, cells };
    };

    it('traces the filled cells, a step where the top row is part-filled', async () => {
        const { outline, points, cells } = await outlineOf(7);
        expect(outline.type).toBe('path');
        expect(points).toHaveLength(6);
        // The trace sits on the filled cells' outer edges.
        const filled = cells.slice(0, 7);
        const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
        expect(Math.min(...xs)).toBeCloseTo(Math.min(...filled.map((n) => n.x)), 1);
        expect(Math.max(...xs)).toBeCloseTo(Math.max(...filled.map((n) => n.x + n.width)), 1);
        expect(Math.min(...ys)).toBeCloseTo(Math.min(...filled.map((n) => n.y)), 1);
        expect(Math.max(...ys)).toBeCloseTo(Math.max(...filled.map((n) => n.y + n.height)), 1);
    });

    it('is a plain box over whole rows, and the first cell when nothing is filled', async () => {
        expect((await outlineOf(6)).points).toHaveLength(4);
        const { points, cells } = await outlineOf(0);
        expect(points).toHaveLength(4);
        const xs = points.map((p) => p[0]);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(cells[0].width, 1);
    });

    it('traces from a cell painted transparent, in the row colour', async () => {
        const { outline } = await outlineOf(3, { showEmpty: false, fill: '#50AEB7' });
        expect(outline.stroke).not.toBe('#475569');
    });

    it('rounds the corners of circle cells', async () => {
        expect((await outlineOf(7, { shape: 'circle' })).outline.d).toContain('Q');
    });
});
