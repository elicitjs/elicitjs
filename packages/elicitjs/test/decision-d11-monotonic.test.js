// D11 (b): monotonic's `along` has no default column. Without it the rows are
// ordered by their position in the table, and nothing reads a column called `x`.
import { describe, it, expect } from 'vitest';
import { Elicit, constraints } from '../src/index.js';
import { captureWarnings } from './helpers.js';

const schema = {
    x: { type: 'quantitative', domain: [0, 10] },
    p: { type: 'quantitative', domain: [0, 1] },
};

describe('D11: monotonic without `along` follows row order', () => {
    it('pushes the rows after the moved one in the table, not in x', () => {
        // x runs backwards, so ordering by x would push the earlier rows instead.
        const ds = Elicit.dataset({
            schema,
            data: [{ x: 3, p: 0.1 }, { x: 2, p: 0.3 }, { x: 1, p: 0.5 }],
            constraints: [constraints.monotonic({ field: 'p' })],
        });
        ds.set('p', 0.4, { index: 0 });
        expect(ds.getData().map((d) => d.p)).toEqual([0.4, 0.4, 0.5]);
    });

    it('`along` still orders by the column it names', () => {
        const ds = Elicit.dataset({
            schema,
            data: [{ x: 3, p: 0.5 }, { x: 2, p: 0.3 }, { x: 1, p: 0.1 }],
            constraints: [constraints.monotonic({ field: 'p', along: 'x' })],
        });
        ds.set('p', 0.4, { index: 2 });
        expect(ds.getData().map((d) => d.p)).toEqual([0.5, 0.4, 0.4]);
    });

    it('reads no column called x and warns about none', () => {
        const warnings = captureWarnings(() => {
            const ds = Elicit.dataset({
                schema: { year: { type: 'quantitative', domain: [2000, 2003] }, p: schema.p },
                data: [{ year: 2000, p: 0.1 }, { year: 2001, p: 0.3 }, { year: 2002, p: 0.6 }],
                constraints: [constraints.monotonic({ field: 'p' })],
            });
            ds.set('p', 0.5, { index: 0 });
            expect(ds.getData().map((d) => d.p)).toEqual([0.5, 0.5, 0.6]);
        });
        expect(warnings).toEqual([]);
    });

    it('a locked row caps the moved one, in row order', () => {
        const ds = Elicit.dataset({
            schema,
            lock: (d) => d.x === 1,
            data: [{ x: 3, p: 0.1 }, { x: 2, p: 0.3 }, { x: 1, p: 0.5 }],
            constraints: [constraints.monotonic({ field: 'p' })],
        });
        ds.set('p', 0.9, { index: 1 });
        // Capped at the locked row after it; nothing writes the locked row.
        expect(ds.getData().map((d) => d.p)).toEqual([0.1, 0.5, 0.5]);
    });

    it('a context row is a wall, in row order', () => {
        const ds = Elicit.dataset({
            schema,
            context: (d) => d.x === 3,
            data: [{ x: 3, p: 0.2 }, { x: 2, p: 0.3 }, { x: 1, p: 0.5 }],
            constraints: [constraints.monotonic({ field: 'p' })],
        });
        // Reported row 0 is the row at x = 2; it may not drop below the context row before it.
        ds.set('p', 0.1, { index: 0 });
        expect(ds.getData().map((d) => d.p)).toEqual([0.2, 0.5]);
    });
});
