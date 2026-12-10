// plot.dotStack: every dot in a stack has one size.
import { describe, it, expect } from 'vitest';
import { plot, setWarnings } from '../src/index.js';
import { captureWarnings } from './helpers.js';

setWarnings(false);

describe('dotStack size', () => {
    it('dotStack warns when size is not a constant', () => {
        expect(captureWarnings(() => plot.dotStack({ channels: { x: { field: 'b' }, size: { field: 's' } } })).some((w) => /dotStack\(\): `size`/.test(w))).toBe(true);
        expect(captureWarnings(() => { plot.dotStack({ size: 9, channels: { x: { field: 'b' } } }); plot.dotStack({ channels: { x: { field: 'b' } } }); })).toEqual([]);
    });
});
