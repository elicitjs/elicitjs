// edit.axis.scale drags an end-handle in the scale's own space: a log axis moves in
// decades, the domain stays valid for the scale, and the handle never crosses its
// anchor.
import { describe, it, expect } from 'vitest';
import { edit } from '../src/index.js';
import { createScale } from '../src/core/scales.js';
import { DEFAULT_MARGINS } from '../src/core/scene.js';

const make = (type, domain) => {
    const s = createScale({ type, domain }, [0, 100]);
    s.fields = ['v'];
    return s;
};

// The lock the axisDrag driver takes at dragstart: the max handle, anchored at the
// min (pixel 0), or the min handle anchored at the max (pixel 100).
const lockOf = (scale, end) => {
    const [lo, hi] = scale.domain();
    const max = end === 'max';
    const gV = max ? hi : lo, aV = max ? lo : hi;
    return {
        axis: 'x', grabEnd: end,
        anchorPixel: scale(aV), anchorValue: aV, grabPixel: scale(gV), grabValue: gV,
        pxPerUnit: (scale(gV) - scale(aV)) / (Number(gV) - Number(aV)),
    };
};

const drag = (scale, end, x, options) => edit.axis.scale(options).apply({
    session: lockOf(scale, end),
    channels: [{ name: 'x', field: 'v', scale }],
    pointer: { x, y: 0 },
});

// Where `value` lands on a fresh scale over `domain`.
const place = (type, domain, value) => createScale({ type, domain }, [0, 100])(value);

describe('edit.axis.scale on a log axis', () => {
    it('puts the grabbed value under the pointer, in decades', () => {
        const s = make('log', [1, 1000]);
        const { domains } = drag(s, 'max', 50);
        expect(domains.v[0]).toBe(1);
        expect(place('log', domains.v, 1000)).toBeCloseTo(50, 6);
    });

    it('does the same from the min handle', () => {
        const s = make('log', [1, 1000]);
        const { domains } = drag(s, 'min', 50);
        expect(domains.v[1]).toBe(1000);
        expect(place('log', domains.v, 1)).toBeCloseTo(50, 6);
        expect(domains.v[0]).toBeGreaterThan(0);
    });

    it('never crosses the anchor or reaches zero, whatever the pointer does', () => {
        const s = make('log', [1, 1000]);
        for (const x of [-500, -20, 0, 1, 3, 100, 400]) {
            const r = drag(s, 'max', x);
            if (!r) continue;
            const [lo, hi] = r.domains.v;
            expect(lo).toBe(1);
            expect(hi).toBeGreaterThan(1);
            expect(Number.isFinite(hi)).toBe(true);
            expect(Number.isNaN(place('log', r.domains.v, 1000))).toBe(false);
        }
        for (const x of [600, 120, 100, 99, 0, -50]) {
            const r = drag(s, 'min', x);
            if (!r) continue;
            const [lo, hi] = r.domains.v;
            expect(hi).toBe(1000);
            expect(lo).toBeGreaterThan(0);
            expect(lo).toBeLessThan(1000);
        }
    });

    it('grow mode moves the extreme to the pointer in decades, and sizes the chart to it', () => {
        const s = make('log', [1, 1000]);
        const r = drag(s, 'max', 200, { mode: 'grow' });
        expect(r.domains.v[0]).toBe(1);
        expect(r.domains.v[1]).toBeCloseTo(1e6, 3);
        // Three decades took 100 px, six take 200: the slope is kept.
        expect(r.resize.width - DEFAULT_MARGINS.left - DEFAULT_MARGINS.right).toBeCloseTo(200, 6);
    });
});

describe('edit.axis.scale on a linear axis', () => {
    it('is as it was: the grabbed value under the pointer', () => {
        const s = make('linear', [0, 10]);
        const { domains } = drag(s, 'max', 50);
        expect(domains.v).toEqual([0, 20]);
        expect(drag(s, 'min', 50).domains.v).toEqual([-10, 10]);
    });

    it('keeps the anchor at one end when the pointer crosses it', () => {
        const s = make('linear', [0, 10]);
        const [lo, hi] = drag(s, 'max', -30).domains.v;
        expect(lo).toBe(0);
        expect(hi).toBeGreaterThan(0);
    });

    it('grow mode holds the slope', () => {
        const s = make('linear', [0, 10]);
        const r = drag(s, 'max', 200, { mode: 'grow' });
        expect(r.domains.v).toEqual([0, 20]);
    });
});

describe('edit.axis.scale on a time axis', () => {
    it('writes Dates', () => {
        const s = make('time', [new Date(2020, 0, 1), new Date(2021, 0, 1)]);
        const { domains } = drag(s, 'max', 50);
        expect(domains.v.every((d) => d instanceof Date)).toBe(true);
        expect(domains.v[0].getTime()).toBe(new Date(2020, 0, 1).getTime());
        expect(domains.v[1].getTime()).toBeCloseTo(new Date(2021, 0, 1).getTime() + (new Date(2021, 0, 1) - new Date(2020, 0, 1)), -2);
    });
});
