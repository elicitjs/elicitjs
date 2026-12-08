// @vitest-environment jsdom
// D3: `cornerRadius` is a channel on bar, as on rect (the option is its constant), and
// a field on it reads as pixels unless it states a scale. `node`'s `dx` and `dy` are
// both label channels, as on `text`.
import { describe, it, expect } from 'vitest';
import { plot, compile } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const frame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const cats = {
    c: { type: 'categorical', domain: ['a', 'b'] },
    v: { type: 'quantitative', domain: [0, 100] },
    r: { type: 'quantitative', domain: [0, 100] },
};
const rows = () => [{ c: 'a', v: 40, r: 2 }, { c: 'b', v: 70, r: 10 }];
const bars = { x: { field: 'c' }, y: { field: 'v' } };

/** @param {any} spec */
async function draw(spec) {
    const el = mount({ ...frame, schema: cats, data: rows(), ...spec });
    await tick();
    return el;
}
/** @param {any} el @param {string} selector */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
/** @param {any} el */
const radii = (el) => nodesOf(el, 'rect').filter((n) => n.index != null).map((n) => n.rx);

describe('bar reads cornerRadius as a channel', () => {
    it('a constant, as the option or the channel', async () => {
        expect(radii(await draw({ marks: [plot.barY({ cornerRadius: 4, channels: bars })] }))).toEqual([4, 4]);
        expect(radii(await draw({ marks: [plot.barY({ channels: { ...bars, cornerRadius: { value: 4 } } })] }))).toEqual([4, 4]);
    });

    it('a function, as the option or the channel', async () => {
        const fn = (/** @type {any} */ d) => (d.v > 50 ? 8 : 2);
        expect(radii(await draw({ marks: [plot.barY({ cornerRadius: fn, channels: bars })] }))).toEqual([2, 8]);
        expect(radii(await draw({ marks: [plot.barY({ channels: { ...bars, cornerRadius: { fn } } })] }))).toEqual([2, 8]);
    });

    it('a field, read as pixels', async () => {
        const seen = await captureWarnings(async () => {
            expect(radii(await draw({ marks: [plot.barY({ channels: { ...bars, cornerRadius: { field: 'r' } } })] }))).toEqual([2, 10]);
        });
        expect(seen).toEqual([]);
    });

    it('a field with a stated scale is scaled', async () => {
        const cornerRadius = { field: 'r', scale: { range: [0, 50] } };
        expect(radii(await draw({ marks: [plot.barY({ channels: { ...bars, cornerRadius } })] }))).toEqual([1, 5]);
    });

    it('the theme token is the fallback, and 0 squares the corners', async () => {
        const theme = { marks: { bar: { cornerRadius: 3 } } };
        expect(radii(await draw({ theme, marks: [plot.barY({ channels: bars })] }))).toEqual([3, 3]);
        expect(radii(await draw({ theme, marks: [plot.barY({ cornerRadius: 0, channels: bars })] }))).toEqual([undefined, undefined]);
    });

    it('takes a function from JSON', async () => {
        const spec = compile({ marks: [{ type: 'barY', cornerRadius: { expr: 'datum.r' }, channels: bars }] });
        expect(radii(await draw(spec))).toEqual([2, 10]);
    });
});

describe('rect reads a cornerRadius field as pixels', () => {
    const box = { x: { field: 'c' }, y: { field: 'v' } };

    it('with no scale', async () => {
        expect(radii(await draw({ marks: [plot.rect({ channels: { ...box, cornerRadius: { field: 'r' } } })] }))).toEqual([2, 10]);
    });

    it('with a stated scale, through it', async () => {
        const cornerRadius = { field: 'r', scale: { range: [0, 50] } };
        expect(radii(await draw({ marks: [plot.rect({ channels: { ...box, cornerRadius } })] }))).toEqual([1, 5]);
    });

    it('takes a function from JSON', async () => {
        const spec = compile({ marks: [{ type: 'rect', cornerRadius: { expr: 'datum.r' }, channels: box }] });
        expect(radii(await draw(spec))).toEqual([2, 10]);
    });
});

describe('node takes dx and dy as label channels', () => {
    const xy = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } };
    const at = { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } };

    /** @param {any} options */
    async function offsets(options) {
        const el = mount({ ...frame, schema: { ...xy, o: { type: 'quantitative' } }, data: [{ x: 5, y: 5, t: 'hi', o: 12 }], marks: [plot.node(options)] });
        await tick();
        const [dot] = nodesOf(el, 'circle');
        const [label] = nodesOf(el, 'text');
        return { dx: label.x - dot.cx, dy: label.y - dot.cy };
    }

    it('defaults dy to -16', async () => {
        expect(await offsets({ channels: at })).toEqual({ dx: 0, dy: -16 });
    });

    it('as a shorthand, a channel, a function or a field', async () => {
        expect(await offsets({ dx: 4, dy: 20, channels: at })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ channels: { ...at, dx: { value: 4 }, dy: { value: 20 } } })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ dx: () => 4, dy: () => 20, channels: at })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ channels: { ...at, dx: { field: 'o' }, dy: { field: 'o' } } })).toEqual({ dx: 12, dy: 12 });
    });

    it('the shorthand is read, with no warning', () => {
        const seen = captureWarnings(() => plot.node({ dy: 20, dx: 4, channels: at }));
        expect(seen).toEqual([]);
    });

    it('dy does not reach the dot', () => {
        const parts = /** @type {any[]} */ (plot.node({ dy: 20, dx: 4, channels: at }));
        const dot = parts.find((p) => p.type === 'point');
        expect(dot.channels.dy).toBeUndefined();
        expect(dot.channels.dx).toBeUndefined();
    });
});
