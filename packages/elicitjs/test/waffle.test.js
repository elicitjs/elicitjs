// @vitest-environment jsdom
// plot.waffle: the shapes it takes, its cell layout, and a value outside its domain.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { waffleLayout } from '../src/plot/waffle.js';
import { tick, attach, captureWarnings } from './helpers.js';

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
