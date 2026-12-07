// An absolute slide, and the legend's value picker, write a value of the field's own
// type: a Date on a time scale, a category on a band scale, never a string.
import { describe, it, expect } from 'vitest';
import { slide } from '../src/edit/basic.js';
import { value as legendValue } from '../src/edit/legend.js';
import { createScale } from '../src/core/scales.js';

const time = () => createScale({ type: 'time', domain: [new Date(2020, 0, 1), new Date(2021, 0, 1)] }, [0, 100]);
const band = () => createScale({ type: 'band', domain: ['a', 'b', 'c'] }, [0, 100]);
const linear = () => createScale({ type: 'linear', domain: [0, 10] }, [0, 100]);

// The mark sits at 50, so an absolute track runs from -50 to 150.
const slideCtx = (scale, field, datum, x) => ({
    channels: [{ name: 'size', field, scale }],
    pointer: { x, y: 0 },
    datum,
    node: { cx: 50, cy: 50 },
});

describe('an absolute slide', () => {
    const e = slide({ mode: 'absolute', extent: 100 });

    it('writes a Date on a time scale', () => {
        const out = e.apply(slideCtx(time(), 'due', { due: new Date(2020, 5, 1) }, 150));
        expect(out.due).toBeInstanceOf(Date);
        expect(out.due.getTime()).toBe(new Date(2021, 0, 1).getTime());
        const mid = e.apply(slideCtx(time(), 'due', { due: new Date(2020, 5, 1) }, 50));
        const lo = new Date(2020, 0, 1).getTime(), hi = new Date(2021, 0, 1).getTime();
        expect(mid.due).toBeInstanceOf(Date);
        expect(mid.due.getTime()).toBeCloseTo((lo + hi) / 2, -1);
    });

    it('writes one of the categories on a band scale', () => {
        const at = (x) => e.apply(slideCtx(band(), 'k', { k: 'a' }, x)).k;
        expect(at(-50)).toBe('a');
        expect(at(50)).toBe('b');
        expect(at(150)).toBe('c');
    });

    it('still writes a number on a linear scale', () => {
        const out = e.apply(slideCtx(linear(), 'v', { v: 1 }, 150));
        expect(out.v).toBe(10);
        expect(e.apply(slideCtx(linear(), 'v', { v: 1 }, 50)).v).toBe(5);
    });
});

describe('the legend value picker', () => {
    const e = legendValue();
    const lo = new Date(2020, 0, 1).getTime(), hi = new Date(2021, 0, 1).getTime();
    const run = (scale, loValue, hiValue, x, current) => e.apply({
        channels: [{ name: 'fill', field: 'd', scale }],
        pointer: { x, y: 0 },
        datum: { d: current },
        data: [{ d: current }],
        node: { rampStart: 0, rampEnd: 100, along: 'x', loValue, hiValue, indices: [0] },
    });

    it('writes a Date on a time scale', () => {
        const out = run(time(), lo, hi, 100, new Date(2020, 5, 1));
        expect(out.d).toBeInstanceOf(Date);
        expect(out.d.getTime()).toBe(hi);
        expect(run(time(), lo, hi, 0, new Date(2020, 5, 1)).d.getTime()).toBe(lo);
    });

    it('still writes a number on a linear scale', () => {
        expect(run(linear(), 0, 10, 50, 1).d).toBe(5);
    });
});
