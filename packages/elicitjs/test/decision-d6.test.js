// @vitest-environment jsdom
// D6: maintainSum leaves context rows out of the sum, as count does. The total is
// over the rows the reader answers with; a context row is never written.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, guides } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { attach, tick } from './helpers.js';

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

describe('D6: maintainSum sums the answer rows only', () => {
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

describe('D6: a context row is never written', () => {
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

describe("D6: the maintainSum guide agrees with the rule", () => {
    const capsOf = async (withContext) => {
        const el = attach(Elicit({
            width: 320, height: 220,
            schema,
            data: withContext ? seed() : seed().slice(1),
            ...(withContext ? { context: (d) => d.k === 'h' } : {}),
            constraints: [constraints.maintainSum({ total: 100, field: 'v' })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move({ guide: true }) } } })],
        }));
        await tick();
        return [...el.dom().querySelectorAll('line.guide-line')]
            .map((l) => [Math.round(parseFloat(l.getAttribute('x1'))), Math.round(parseFloat(l.getAttribute('y1')))]);
    };

    it('draws a cap over each answer only, at the room the answers leave', async () => {
        const withContext = await capsOf(true);
        const without = await capsOf(false);
        // No tick over the context bar; the answers' caps sit where they would with no context row.
        expect(withContext.length).toBe(3);
        expect(withContext).toEqual(without);
    });
});

describe('D6: guides.remaining agrees with the rule', () => {
    const leftOf = async (withContext) => {
        const el = attach(Elicit({
            width: 320, height: 220,
            schema,
            data: withContext ? seed() : seed().slice(1),
            ...(withContext ? { context: (d) => d.k === 'h' } : {}),
            constraints: [constraints.maintainSum({ total: 100, field: 'v' })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
            guides: [guides.remaining({ total: 100, field: 'v' })],
        }));
        await tick();
        return [...el.dom().querySelectorAll('text')].map((t) => t.textContent).find((t) => /40/.test(t));
    };

    it('counts the answers only: 40 left with or without the context row', async () => {
        // The answers are 20 + 30 + 10; the context row's 40 is not used budget.
        expect(await leftOf(false)).toBeTruthy();
        expect(await leftOf(true)).toBe(await leftOf(false));
    });
});
