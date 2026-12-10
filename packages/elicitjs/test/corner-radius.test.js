// @vitest-environment jsdom
// cornerRadius on bar, rect and sticker: an option, a theme token or a channel; a field
// on it reads as pixels unless it states a scale; the old names warn.
import { describe, it, expect, beforeEach } from 'vitest';
import { Elicit, plot, compile, setWarnings } from '../src/index.js';
import { tick, attach, captureWarnings, mount as mountSpec } from './helpers.js';

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** Mount with warnings on; returns the chart and what was warned. */
async function mountWarned(spec) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try {
        const el = await mount(spec);
        return { el, seen };
    } finally {
        console.warn = orig;
        setWarnings(false);
    }
}
/** @param {any} el @param {string} selector */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a corner radius is cornerRadius', () => {
    beforeEach(() => { setWarnings(false); });
    const cats = { c: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } };
    const cat = { schema: cats, data: [{ c: 'a', v: 40 }, { c: 'b', v: 70 }] };
    const bars = { x: { field: 'c' }, y: { field: 'v' } };
    it('on bar, as an option and a theme token', async () => {
        const own = nodesOf(await mount({ ...cat, marks: [plot.barY({ cornerRadius: 4, channels: bars })] }), 'rect');
        expect(own.every((n) => n.rx === 4)).toBe(true);
        const themed = nodesOf(await mount({ ...cat, theme: { marks: { bar: { cornerRadius: 3 } } }, marks: [plot.barY({ channels: bars })] }), 'rect');
        expect(themed.every((n) => n.rx === 3)).toBe(true);
    });
    it('on rect, as an option and a channel', async () => {
        const own = nodesOf(await mount({ ...cat, marks: [plot.rect({ cornerRadius: 5, channels: bars })] }), 'rect');
        expect(own.every((n) => n.rx === 5)).toBe(true);
        const chan = nodesOf(await mount({ ...cat, marks: [plot.rect({ channels: { ...bars, cornerRadius: { value: 6 } } })] }), 'rect');
        expect(chan.every((n) => n.rx === 6)).toBe(true);
    });
    it('on sticker', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50, t: 'hi' }], marks: [plot.sticker({ cornerRadius: 9, channels: { ...at, text: { field: 't' } } })] });
        expect(nodesOf(el, 'rect').every((n) => n.rx === 9)).toBe(true);
    });
    it('the old names warn', async () => {
        expect(captureWarnings(() => plot.barY({ rx: 3 })).some((w) => /rx/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.rect({ rx: 3 })).some((w) => /rx/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.sticker({ radius: 3 })).some((w) => /radius/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.rect({ channels: { rx: { value: 3 } } })).some((w) => /`cornerRadius`/.test(w))).toBe(true);
        const { seen } = await mountWarned({ ...cat, theme: { marks: { bar: { rx: 3 } } }, marks: [plot.barY({ channels: bars })] });
        expect(seen.some((w) => /marks\.bar\.cornerRadius/.test(w))).toBe(true);
    });
});

// A cornerRadius channel, drawn on two categories.
describe('cornerRadius as a channel', () => {
    beforeEach(() => { setWarnings(true); });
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
        const el = mountSpec({ ...frame, schema: cats, data: rows(), ...spec });
        await tick();
        return el;
    }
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
});
