// monotonic: row order and `along`, locked and context rows as walls, its options,
// and Date columns.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, constraints, setWarnings } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const schema = {
    x: { type: 'quantitative', domain: [0, 10] },
    p: { type: 'quantitative', domain: [0, 1] },
};

const day = (n) => new Date(Date.UTC(2024, 0, n));

// `along` has no default column. Without it the rows are ordered by their position
// in the table, and nothing reads a column called `x`.
describe('monotonic without `along` follows row order', () => {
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

describe('monotonic along a column', () => {
    it('stops at a context row, as it does at a locked one', () => {
        const ds = Elicit.dataset({
            context: (d) => d.x === 0,
            schema: { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 0, y: 50 }, { x: 1, y: 50 }, { x: 2, y: 50 }],
            constraints: [constraints.monotonic({ field: 'y', along: 'x' })],
        });
        // Reported row 0 is the row at x = 1.
        expect(ds.set('y', 40, { index: 0 })).toBe(false);
        expect(ds.getData().map((d) => d.y)).toEqual([50, 50]);
        ds.set('y', 70, { index: 0 });
        expect(ds.getData().map((d) => d.y)).toEqual([70, 70]);
    });

    it('warns when no row has the `along` column', () => {
        const run = (options, schema) => captureWarnings(() => {
            const ds = Elicit.dataset({
                schema,
                data: [{ year: 2002, p: 0.6 }, { year: 2000, p: 0.1 }, { year: 2001, p: 0.3 }],
                constraints: [constraints.monotonic(options)],
            });
            ds.set('p', 0.9, { index: 1 });
        });
        const schema = { year: { type: 'quantitative', domain: [2000, 2003] }, p: { type: 'quantitative', domain: [0, 1] } };
        expect(run({ field: 'p', along: 'x' }, schema).some((w) => w.includes('monotonic') && w.includes('no row has a "x" column'))).toBe(true);
        expect(run({ field: 'p', along: 'year' }, schema)).toEqual([]);
    });
});

describe('monotonic options', () => {
    it('monotonic reads `direction`; the old `dir` warns as unknown', () => {
        const rule = constraints.monotonic({ field: 'y', along: 'x', direction: 'down' });
        const rows = [{ x: 0, y: 5 }, { x: 1, y: 9 }];
        // The moved point keeps its value and pushes the earlier one up.
        const out = applyConstraint(rule, rows, rows, { activeIndex: 1, field: 'y' });
        expect(out.map((d) => d.y)).toEqual([9, 9]);
        const w = captureWarnings(() => constraints.monotonic({ dir: 'down' }));
        expect(w.some((m) => m.includes('dir') && m.includes('direction'))).toBe(true);
        const bad = captureWarnings(() => constraints.monotonic({ direction: 'sideways' }));
        expect(bad.some((m) => m.includes("'up' or 'down'"))).toBe(true);
    });
});

describe('monotonic keeps a Date column Dates', () => {
    it('monotonic', () => {
        const old = [{ x: 0, t: day(1) }, { x: 1, t: day(5) }];
        const next = [{ x: 0, t: day(8) }, { x: 1, t: day(5) }];
        const out = applyConstraint(constraints.monotonic({ field: 't', along: 'x' }), next, old, { activeIndex: 0 });
        expect(out[1].t).toBeInstanceOf(Date);
        expect(out[1].t.getTime()).toBe(day(8).getTime());
    });
    it('monotonic, capped by a locked row', () => {
        const old = [{ x: 0, t: day(1) }, { x: 1, t: day(5) }];
        const next = [{ x: 0, t: day(8) }, { x: 1, t: day(5) }];
        const out = applyConstraint(constraints.monotonic({ field: 't', along: 'x' }), next, old,
            { activeIndex: 0, locked: (_row, i) => i === 1 });
        expect(out[0].t).toBeInstanceOf(Date);
        expect(out[0].t.getTime()).toBe(day(5).getTime());
    });
});
