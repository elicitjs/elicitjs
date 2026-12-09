// maintainSum: its three strategies, context and locked rows, unset cells and the
// options it takes. The total is over the answer rows; a context row is never written.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, constraints, setWarnings } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const sum = (rows, f) => rows.reduce((s, d) => s + (d[f] || 0), 0);

const schema = {
    k: { type: 'categorical', domain: ['h', 'a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
};
// 'h' is history: context, drawn and locked, not part of the answer.
const seed = () => [{ k: 'h', v: 40 }, { k: 'a', v: 20 }, { k: 'b', v: 30 }, { k: 'c', v: 10 }];

/** Set `a` through the dataset and read the reported rows (context left out). */
const setA = (strategy, value, { lockB = false, context = true } = {}) => {
    const ds = Elicit.dataset({
        schema,
        data: context ? seed() : seed().slice(1),
        ...(context ? { context: (d) => d.k === 'h' } : {}),
        ...(lockB ? { lock: (d) => d.k === 'b' } : {}),
        constraints: [constraints.maintainSum({ total: 100, field: 'v', strategy })],
    });
    ds.set('v', value, { index: 0 });
    return ds.getData().map((d) => d.v);
};

/** The rule `make()` returns, and the warnings it gave. */
const made = (make) => {
    let c;
    const lines = captureWarnings(() => { c = make(); });
    return { c, lines };
};

/** The one invalid-value line, checked to hold every part of `text`. */
const expectInvalid = (lines, ...text) => {
    const hits = lines.filter((l) => l.includes('invalid-value'));
    expect(hits.length, lines.join('\n')).toBe(1);
    for (const t of text) expect(hits[0]).toContain(t);
};

describe('maintainSum sums the answer rows only', () => {
    it("'cap' gives the touched row the room the context row used to take", () => {
        // Answers b + c = 40, so a may reach 60 (it was held at 20 by the context row's 40).
        expect(setA('cap', 80)).toEqual([60, 30, 10]);
        expect(setA('cap', 80, { context: false })).toEqual([60, 30, 10]);
    });

    it("'cap' with a locked row: the locked share still comes off the budget", () => {
        expect(setA('cap', 90, { lockB: true })).toEqual([60, 30, 10]);
    });

    it("'normalize' scales the answers to the total; the context row is not part of it", () => {
        expect(setA('normalize', 40)).toEqual([50, 37.5, 12.5]);
        expect(setA('normalize', 40, { context: false })).toEqual([50, 37.5, 12.5]);
    });

    it("'normalize' with a locked row keeps it and scales the free answers to the rest", () => {
        // held 30, free a 40 + c 10 = 50, scaled to 70.
        expect(setA('normalize', 40, { lockB: true })).toEqual([56, 30, 14]);
    });

    it("'redistribute' holds the edit and scales the other answers to fill the total", () => {
        expect(setA('redistribute', 50)).toEqual([50, 37.5, 12.5]);
        expect(setA('redistribute', 50, { context: false })).toEqual([50, 37.5, 12.5]);
    });

    it("'redistribute' with a locked row: only the free answers give way", () => {
        expect(setA('redistribute', 50, { lockB: true })).toEqual([50, 30, 20]);
    });
});

describe('maintainSum never writes a context row', () => {
    // The rule on its own, told which row is context but with no lock behind it.
    const isContext = (/** @type {any} */ d) => d.k === 'h';
    const run = (strategy, next, old, extra = {}) => applyConstraint(
        constraints.maintainSum({ total: 100, field: 'v', strategy }), next, old,
        { field: 'v', isContext, ...extra },
    );

    for (const strategy of ['cap', 'normalize', 'redistribute']) {
        it(`'${strategy}' leaves the context row as it was`, () => {
            const old = seed();
            const next = old.map((d, i) => (i === 1 ? { ...d, v: 45 } : d));
            const out = run(strategy, next, old, { activeIndex: 1 });
            const rows = Array.isArray(out) ? out : next;
            expect(rows[0]).toEqual({ k: 'h', v: 40 });
            // The answers add up to no more than the total, the context row aside.
            const answers = rows.slice(1).reduce((s, d) => s + d.v, 0);
            if (strategy === 'cap') expect(answers).toBeLessThanOrEqual(100);
            else expect(answers).toBeCloseTo(100);
        });
    }

    it('a whole-table proposal is judged on the answers alone', () => {
        // A series move with no active row: the answers sum to 100 exactly, the
        // context row would make it 140.
        const old = seed();
        const next = [old[0], { k: 'a', v: 50 }, { k: 'b', v: 40 }, { k: 'c', v: 10 }];
        expect(run('redistribute', next, old, { activeIndex: null })).toBeUndefined();
        expect(run('cap', next, old, { activeIndex: null })).toBeUndefined();
        // Over the total among the answers: refused.
        const over = [old[0], { k: 'a', v: 60 }, { k: 'b', v: 40 }, { k: 'c', v: 10 }];
        expect(run('redistribute', over, old, { activeIndex: null })).toBe(false);
    });
});

describe('maintainSum beside a lock', () => {
    const shares = (strategy) => Elicit.dataset({
        schema: { k: { type: 'categorical', domain: ['a', 'b', 'c'] }, p: { type: 'quantitative', domain: [0, 100] } },
        data: [{ k: 'a', p: 50 }, { k: 'b', p: 30 }, { k: 'c', p: 20 }],
        lock: (d) => d.k === 'a',
        constraints: [constraints.maintainSum({ total: 100, field: 'p', strategy })],
    });

    it('maintainSum normalize scales only the free rows', () => {
        const ds = shares('normalize');
        ds.set('p', 40, { index: 1 });
        const rows = ds.getData();
        expect(rows[0].p).toBe(50);
        expect(sum(rows, 'p')).toBeCloseTo(100, 9);
        expect(rows[1].p / rows[2].p).toBeCloseTo(2, 9);
    });

    it('maintainSum redistribute takes the difference from the free rows', () => {
        const ds = shares('redistribute');
        ds.set('p', 40, { index: 1 });
        expect(ds.getData().map((d) => d.p)).toEqual([50, 40, 10]);
        // The edited row cannot take more than the locked row leaves.
        ds.set('p', 90, { index: 1 });
        expect(ds.getData().map((d) => d.p)).toEqual([50, 50, 0]);
    });
});

describe('maintainSum redistribute', () => {
    it('splits a negative budget in proportion, not evenly', () => {
        const old = [{ v: -50 }, { v: -30 }, { v: -20 }];
        const next = [{ v: -60 }, { v: -30 }, { v: -20 }];
        const out = applyConstraint(
            constraints.maintainSum({ total: -100, field: 'v', strategy: 'redistribute' }),
            next, old, { activeIndex: 0 },
        );
        expect(out[0].v).toBe(-60);
        expect(out[1].v).toBeCloseTo(-24, 6);
        expect(out[2].v).toBeCloseTo(-16, 6);
    });
});

describe('maintainSum and unset cells', () => {
    const run = (strategy) => {
        const ds = Elicit.dataset({
            schema: { p: { type: 'quantitative', domain: [0, 100] } },
            data: [{ p: 50 }, { p: null }, { p: 20 }],
            constraints: [constraints.maintainSum({ total: 100, field: 'p', strategy })],
        });
        ds.set('p', 60, { index: 0 });
        return ds.getData().map((d) => d.p);
    };

    it('leaves a null cell null under every strategy', () => {
        expect(run('cap')).toEqual([60, null, 20]);
        expect(run('normalize')).toEqual([75, null, 25]);
        expect(run('redistribute')).toEqual([60, null, 40]);
    });

    it('cap does not turn a null value into 0', () => {
        const rule = constraints.maintainSum({ total: 100, field: 'p' });
        expect(applyConstraint(rule, [{ p: 50 }, { p: null }], [{ p: 50 }], { activeIndex: 1 })).toBeUndefined();
    });
});

describe('maintainSum options', () => {
    it('maintainSum caps on a strategy it does not take', () => {
        const { c, lines } = made(() => constraints.maintainSum({ total: 100, field: 'v', strategy: 'scale' }));
        expectInvalid(lines, 'maintainSum({ strategy }) is "cap", "normalize" or "redistribute", got "scale"', 'Using "cap"');
        const old = [{ v: 50 }, { v: 30 }];
        const out = applyConstraint(c, [{ v: 90 }, { v: 30 }], old, { activeIndex: 0, field: 'v', value: 90 });
        expect(Array.isArray(out) ? out[0].v : out).toBe(70);
    });

    it('maintainSum accepts every edit when total is not a finite number', () => {
        for (const strategy of ['cap', 'normalize', 'redistribute']) {
            for (const total of [NaN, Infinity]) {
                const { c, lines } = made(() => constraints.maintainSum({ total, field: 'v', strategy }));
                expectInvalid(lines, `maintainSum({ total }) is a finite number, got ${total}`, 'accepts every edit');
                const old = [{ v: 50 }, { v: 30 }];
                expect(applyConstraint(c, [{ v: 90 }, { v: 30 }], old, { activeIndex: 0, field: 'v', value: 90 })).toBeUndefined();
            }
        }
    });
});
