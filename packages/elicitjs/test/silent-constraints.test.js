// A constraint option given a value it does not take warns `invalid-value`, and the
// rule does what it did before with that value.
import { describe, it, expect } from 'vitest';
import { constraints } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { captureWarnings } from './helpers.js';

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

describe('strategy', () => {
    it('count replaces on a strategy it does not take', () => {
        const { c, lines } = made(() => constraints.count({ max: 2, strategy: 'drop' }));
        expectInvalid(lines, 'count({ strategy }) is "replace" or "reject", got "drop"', 'Using "replace"');
        const a = { id: 'a' }, b = { id: 'b' }, n = { id: 'n' };
        expect(applyConstraint(c, [a, b, n], [a, b], { activeIndex: 2 })).toEqual([b, n]);
    });

    it('unique replaces on a strategy it does not take, not its default "reject"', () => {
        const { c, lines } = made(() => constraints.unique({ field: 'k', strategy: 'block' }));
        expectInvalid(lines, 'unique({ strategy }) is "reject" or "replace", got "block"', 'Using "replace"');
        const old = [{ k: 'a' }];
        expect(applyConstraint(c, [...old, { k: 'a' }], old, { activeIndex: 1, field: 'k' })).toEqual([{ k: 'a' }]);
    });

    it('maintainSum caps on a strategy it does not take', () => {
        const { c, lines } = made(() => constraints.maintainSum({ total: 100, field: 'v', strategy: 'scale' }));
        expectInvalid(lines, 'maintainSum({ strategy }) is "cap", "normalize" or "redistribute", got "scale"', 'Using "cap"');
        const old = [{ v: 50 }, { v: 30 }];
        const out = applyConstraint(c, [{ v: 90 }, { v: 30 }], old, { activeIndex: 0, field: 'v', value: 90 });
        expect(Array.isArray(out) ? out[0].v : out).toBe(70);
    });

    it('takes the strategies it names silently', () => {
        for (const strategy of [undefined, 'replace', 'reject']) {
            expect(made(() => constraints.count({ max: 2, strategy })).lines).toEqual([]);
            expect(made(() => constraints.unique({ strategy })).lines).toEqual([]);
        }
        for (const strategy of [undefined, 'cap', 'normalize', 'redistribute']) {
            expect(made(() => constraints.maintainSum({ total: 1, strategy })).lines).toEqual([]);
        }
    });
});

describe('numbers', () => {
    it('unique accepts every edit when max is not a number', () => {
        const { c, lines } = made(() => constraints.unique({ field: 'k', max: 'one' }));
        expectInvalid(lines, 'unique({ max }) is a number of rows, got "one"', 'accepts every edit');
        const old = [{ k: 'a' }];
        expect(applyConstraint(c, [...old, { k: 'a' }], old, { activeIndex: 1, field: 'k' })).toBeUndefined();
    });

    it('snap changes nothing when step is not above 0', () => {
        const { c, lines } = made(() => constraints.snap({ field: 'v', step: 0 }));
        expectInvalid(lines, 'snap({ step }) is a number above 0, got 0', 'changes nothing');
        expect(applyConstraint(c, [{ v: 1.4 }], [{ v: 1 }], { activeIndex: 0, field: 'v', value: 1.4 })).toBeUndefined();
    });

    it('spacing changes nothing when min is below 0', () => {
        const { c, lines } = made(() => constraints.spacing({ field: 'v', min: -2 }));
        expectInvalid(lines, 'spacing({ min }) is a number of 0 or more, got -2', 'changes nothing');
        const old = [{ v: 0 }, { v: 5 }];
        expect(applyConstraint(c, [{ v: 4.5 }, { v: 5 }], old, { activeIndex: 0, field: 'v', value: 4.5 })).toBeUndefined();
    });

    it('contain ignores a limit that is not a number and a test that is not a function', () => {
        expectInvalid(made(() => constraints.contain({ maxDepth: '2' })).lines, 'contain({ maxDepth }) is a number, got "2"', 'Ignoring it');
        expectInvalid(made(() => constraints.contain({ maxChildren: 'many' })).lines, 'contain({ maxChildren })');
        expectInvalid(made(() => constraints.contain({ parent: 'box' })).lines, 'contain({ parent }) is a function', 'Ignoring it');
    });

    it('takes valid numbers silently', () => {
        expect(made(() => constraints.unique({ max: 2 })).lines).toEqual([]);
        expect(made(() => constraints.snap({ step: 0.5 })).lines).toEqual([]);
        expect(made(() => constraints.spacing({ min: 0 })).lines).toEqual([]);
        expect(made(() => constraints.contain({ maxDepth: 2, maxChildren: 3, parent: () => true, child: () => true })).lines).toEqual([]);
    });
});

// These used to write a wrong value into the rows, not fall back.
describe('a bound or total that cannot be used', () => {
    const before = [{ v: 50 }];
    const context = { activeIndex: 0, field: 'v', schema: { v: { type: 'quantitative', domain: [0, 100] } } };
    const clamped = (c, v) => {
        const out = applyConstraint(c, [{ v }], before, context);
        return Array.isArray(out) ? out[0].v : out;
    };

    it('clamp reads a null bound as an omitted one', () => {
        const { c, lines } = made(() => constraints.clamp({ field: 'v', min: null, max: null }));
        expect(lines).toEqual([]);
        // The declared domain, not 0 at both ends.
        expect(clamped(c, 140)).toBe(100);
        expect(clamped(c, -20)).toBe(0);
        expect(applyConstraint(c, [{ v: 60 }], before, context)).toBeUndefined();
    });

    it('clamp warns on a bound that is not a number and uses the declared domain', () => {
        const { c, lines } = made(() => constraints.clamp({ field: 'v', min: 10, max: 'high' }));
        expectInvalid(lines, 'clamp({ max }) is a number or a Date, got "high"', 'declared domain');
        expect(clamped(c, 140)).toBe(100);
        expect(clamped(c, -20)).toBe(10);
        expectInvalid(made(() => constraints.clamp({ min: NaN })).lines, 'clamp({ min })', 'got NaN');
    });

    it('clamp with no usable bound and no domain changes nothing', () => {
        const { c } = made(() => constraints.clamp({ field: 'v', max: NaN }));
        expect(applyConstraint(c, [{ v: 140 }], before, { activeIndex: 0, field: 'v', value: 140 })).toBeUndefined();
    });

    it('clamp takes numbers, Dates and an infinite bound silently', () => {
        expect(made(() => constraints.clamp({ min: 0, max: 5 })).lines).toEqual([]);
        expect(made(() => constraints.clamp({ min: -Infinity, max: Infinity })).lines).toEqual([]);
        const { c, lines } = made(() => constraints.clamp({ field: 'v', max: new Date(2026, 0, 1) }));
        expect(lines).toEqual([]);
        const late = new Date(2027, 0, 1);
        const out = applyConstraint(c, [{ v: late }], [{ v: new Date(2025, 0, 1) }], { activeIndex: 0, field: 'v', value: late });
        expect(out[0].v).toEqual(new Date(2026, 0, 1));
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
