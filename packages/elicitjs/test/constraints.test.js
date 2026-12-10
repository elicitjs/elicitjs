// @vitest-environment jsdom
// The dataset's constraints in general, and the smaller rules: clamp, snap, spacing,
// ordering, count and unique.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { createTables } from '../src/core/engine/tables.js';
import { normalizeSchema } from '../src/core/schema.js';
import { createDataset } from '../src/core/dataset.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const xy = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } };

const day = (n) => new Date(Date.UTC(2024, 0, n));
const DAY = 24 * 3600 * 1000;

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

describe('a constraint with no `field`', () => {
    it('covers every column the edit writes', () => {
        const before = [{ x: 5, y: 50 }];
        const proposed = [{ x: 3.3, y: 33.3 }];
        const context = { activeIndex: 0, field: 'x', fields: ['x', 'y'] };
        expect(applyConstraint(constraints.snap({ step: 5 }), proposed, before, context)).toEqual([{ x: 5, y: 35 }]);
        expect(applyConstraint(constraints.clamp({ min: 4, max: 20 }), proposed, before, context)).toEqual([{ x: 4, y: 20 }]);
        // Its own `field` still wins.
        expect(applyConstraint(constraints.snap({ step: 5, field: 'y' }), proposed, before, context)).toEqual([{ x: 3.3, y: 35 }]);
        // One column, as before, when the context names one.
        expect(applyConstraint(constraints.snap({ step: 5 }), proposed, before, { activeIndex: 0, field: 'x' })).toEqual([{ x: 5, y: 33.3 }]);
    });

    it('is handed the columns by checkRows', () => {
        const schemaSpec = normalizeSchema(xy);
        const state = { tables: { data: [{ x: 5, y: 50 }] }, contextRows: {} };
        const { checkRows } = createTables(state, { spec: { schema: xy, constraints: [constraints.snap({ step: 5 })] }, schemaSpec });
        expect(checkRows('data', [{ x: 3.3, y: 33.3 }], { activeIndex: 0, field: 'x', fields: ['x', 'y'] })).toEqual([{ x: 5, y: 35 }]);
    });

    it('snaps both columns of a two-channel move', async () => {
        const chart = mount({
            width: 300, height: 200,
            schema: xy, data: [{ x: 5, y: 50 }],
            constraints: [constraints.snap({ step: 5 })],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['x', 'y'], name: 'm' })] })],
        });
        await tick();
        chart.control('m', 0).set({ x: 8.4, y: 33.3 });
        expect(chart.getData()).toEqual([{ x: 10, y: 35 }]);
    });

    it('keeps unique to one column', () => {
        const before = [{ x: 1, y: 1 }, { x: 2, y: 2 }];
        const proposed = [{ x: 1, y: 1 }, { x: 1, y: 5 }];
        expect(applyConstraint(constraints.unique(), proposed, before, { activeIndex: 1, field: 'x', fields: ['x', 'y'] })).toBe(false);
    });
});

describe('a constraint about a column or table that is not there', () => {
    const network = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true } },
            links: { source: { type: 'source' }, target: { type: 'target' }, weight: { type: 'quantitative', domain: [0, 10] } },
        },
    };

    it('warns when the table declares no such column', () => {
        const typo = captureWarnings(() => Elicit.dataset({ schema: xy, constraints: [constraints.clamp({ field: 'vlaue', max: 5 })] }));
        expect(typo.some((w) => w.includes('clamp()') && w.includes('"vlaue"') && w.includes('never applies'))).toBe(true);
        const other = captureWarnings(() => Elicit.dataset({ schema: network, constraints: [constraints.clamp({ field: 'weight', max: 5 })] }));
        expect(other.some((w) => w.includes('"weight"') && w.includes('Table "links" declares it'))).toBe(true);
    });

    it('warns when `table` names no table or role', () => {
        const named = captureWarnings(() => Elicit.dataset({ schema: xy, constraints: [constraints.custom(() => undefined, { table: 'lnks' })] }));
        expect(named.some((w) => w.includes('table: "lnks"') && w.includes('names no table'))).toBe(true);
        const flat = captureWarnings(() => Elicit.dataset({ schema: xy, constraints: [constraints.contain({ maxDepth: 1 })] }));
        expect(flat.some((w) => w.includes('contain') && w.includes('"tree" stands for the only tree table') && w.includes('declares no tree table'))).toBe(true);
    });

    it('stays quiet on a valid spec', () => {
        const warnings = captureWarnings(() => {
            Elicit.dataset({
                schema: xy,
                constraints: [
                    constraints.clamp({ min: 0 }), constraints.snap({ field: ['x', 'y'], step: 1 }),
                    constraints.ordering({ field: ['x', 'y'] }), (rows) => rows,
                ],
            });
            Elicit.dataset({ schema: network, constraints: [constraints.custom(() => undefined, { table: 'links', field: 'weight' })] });
            // No schema: nothing to check a name against.
            Elicit.dataset({ schema: {}, constraints: [constraints.clamp({ field: 'y', min: 0 })] });
        });
        expect(warnings).toEqual([]);
    });
});

describe('every constraint takes `table`', () => {
    it('a built-in rule reaches a non-primary table, by role or by name', () => {
        // The links table is named `edges`, so `links` can only reach it by role.
        const renamed = {
            structure: 'network',
            tables: {
                people: { role: 'nodes', fields: { id: { type: 'categorical', key: true } } },
                edges: { source: { type: 'source' }, target: { type: 'target' }, w: { type: 'quantitative', domain: [0, 10] } },
            },
        };
        const snapped = (table) => {
            const ds = Elicit.dataset({
                schema: renamed,
                data: { people: [{ id: 'a' }, { id: 'b' }], edges: [{ source: 'a', target: 'b', w: 1 }] },
                constraints: [constraints.snap({ field: 'w', step: 2, ...(table ? { table } : {}) })],
            });
            ds.set('w', 2.9, { table: 'edges', index: 0 });
            return ds.getData().edges[0].w;
        };
        expect(snapped('links')).toBe(2);
        expect(snapped('edges')).toBe(2);
        // With no `table` the rule is about the primary table and leaves `edges` alone.
        expect(snapped(undefined)).toBe(2.9);
    });

    it('every factory validates `table` as one of its options', () => {
        const w = captureWarnings(() => {
            constraints.clamp({ table: 'links' });
            constraints.count({ max: 3, table: 'links' });
            constraints.contain({ table: 'nesting' });
            constraints.custom(() => undefined, { table: 'links' });
        });
        expect(w).toEqual([]);
        expect(constraints.count({ max: 3, table: 'links' }).table).toBe('links');
        expect(constraints.contain().table).toBe('tree');
    });
});

describe('a single-column rule given a list', () => {
    it('warns and reads the first name', () => {
        for (const make of [
            () => constraints.maintainSum({ total: 30, field: ['a', 'b'] }),
            () => constraints.monotonic({ field: ['a', 'b'], along: 'x' }),
            () => constraints.spacing({ field: ['a', 'b'] }),
        ]) {
            let rule;
            const warnings = captureWarnings(() => { rule = make(); });
            expect(warnings.some((w) => w.includes('one column') && w.includes('only "a" is read'))).toBe(true);
            expect(rule.field).toBe('a');
        }
        expect(captureWarnings(() => constraints.maintainSum({ total: 30, field: 'a' }))).toEqual([]);
    });
});

describe('option values a rule takes', () => {
    it('takes the strategies it names silently', () => {
        for (const strategy of [undefined, 'replace', 'reject']) {
            expect(made(() => constraints.count({ max: 2, strategy })).lines).toEqual([]);
            expect(made(() => constraints.unique({ strategy })).lines).toEqual([]);
        }
        for (const strategy of [undefined, 'cap', 'normalize', 'redistribute']) {
            expect(made(() => constraints.maintainSum({ total: 1, strategy })).lines).toEqual([]);
        }
    });

    it('takes valid numbers silently', () => {
        expect(made(() => constraints.unique({ max: 2 })).lines).toEqual([]);
        expect(made(() => constraints.snap({ step: 0.5 })).lines).toEqual([]);
        expect(made(() => constraints.spacing({ min: 0 })).lines).toEqual([]);
        expect(made(() => constraints.contain({ maxDepth: 2, maxChildren: 3, parent: () => true, child: () => true })).lines).toEqual([]);
    });
});

describe('Date columns stay Dates', () => {
    it('ordering', () => {
        const old = [{ lo: day(1), hi: day(5) }];
        const next = [{ lo: day(8), hi: day(5) }];
        const out = applyConstraint(constraints.ordering({ field: ['lo', 'hi'] }), next, old, { activeIndex: 0 });
        expect(out[0].lo).toBeInstanceOf(Date);
        expect(out[0].hi).toBeInstanceOf(Date);
        expect(out[0].hi.getTime()).toBe(day(8).getTime());
    });
    it('spacing', () => {
        const old = [{ t: day(1) }, { t: day(5) }];
        const next = [{ t: day(5) }, { t: day(5) }];
        const out = applyConstraint(constraints.spacing({ field: 't', min: DAY }), next, old, { activeIndex: 0 });
        expect(out[1].t).toBeInstanceOf(Date);
        expect(out[1].t.getTime()).toBe(day(6).getTime());
    });
    it('spacing, capped at the domain', () => {
        const old = [{ t: day(1) }, { t: day(5) }];
        const next = [{ t: day(1) }, { t: day(12) }];
        const out = applyConstraint(constraints.spacing({ field: 't', min: DAY }), next, old,
            { activeIndex: 1, schema: { t: { domain: [day(1), day(10)] } } });
        expect(out[1].t).toBeInstanceOf(Date);
        expect(out[1].t.getTime()).toBe(day(10).getTime());
    });
});

// A bound that cannot be used used to write a wrong value into the rows, not fall back.
describe('clamp', () => {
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
});

describe('snap', () => {
    it('lands on the grid without float noise', () => {
        const ds = Elicit.dataset({
            schema: { v: { type: 'quantitative', domain: [0, 1] } }, data: [{ v: 0 }],
            constraints: [constraints.snap({ step: 0.1 })],
        });
        const out = [0.31, 0.72, 0.58].map((v) => { ds.set('v', v); return ds.getData()[0].v; });
        expect(out).toEqual([0.3, 0.7, 0.6]);
        // An origin's decimals count too.
        const rule = constraints.snap({ step: 0.5, origin: 0.25, field: 'v' });
        expect(applyConstraint(rule, [{ v: 1.1 }], [{ v: 0 }], { activeIndex: 0 })).toEqual([{ v: 1.25 }]);
    });

    it('snap changes nothing when step is not above 0', () => {
        const { c, lines } = made(() => constraints.snap({ field: 'v', step: 0 }));
        expectInvalid(lines, 'snap({ step }) is a number above 0, got 0', 'changes nothing');
        expect(applyConstraint(c, [{ v: 1.4 }], [{ v: 1 }], { activeIndex: 0, field: 'v', value: 1.4 })).toBeUndefined();
    });
});

describe('spacing', () => {
    it('spacing stops the dragged value short of a locked neighbour', () => {
        const ds = Elicit.dataset({
            schema: { at: { type: 'quantitative', domain: [0, 100] } },
            data: [{ at: 20 }, { at: 50 }, { at: 80 }],
            lock: (_d, i) => i === 2,
            constraints: [constraints.spacing({ field: 'at', min: 10 })],
        });
        ds.set('at', 78, { index: 1 });
        expect(ds.getData().map((d) => d.at)).toEqual([20, 70, 80]);
        // A free row beside it is pushed, and the chain still fits under the wall.
        ds.set('at', 75, { index: 0 });
        expect(ds.getData().map((d) => d.at)).toEqual([70, 60, 80]);
    });

    it('spacing changes nothing when min is below 0', () => {
        const { c, lines } = made(() => constraints.spacing({ field: 'v', min: -2 }));
        expectInvalid(lines, 'spacing({ min }) is a number of 0 or more, got -2', 'changes nothing');
        const old = [{ v: 0 }, { v: 5 }];
        expect(applyConstraint(c, [{ v: 4.5 }, { v: 5 }], old, { activeIndex: 0, field: 'v', value: 4.5 })).toBeUndefined();
    });
});

describe('ordering', () => {
    it("ordering refuses with strategy 'reject'; 'block' warns", () => {
        const rule = constraints.ordering({ field: ['lo', 'hi'], strategy: 'reject' });
        const before = [{ lo: 1, hi: 5 }];
        expect(applyConstraint(rule, [{ lo: 7, hi: 5 }], before, { activeIndex: 0 })).toBe(false);
        const w = captureWarnings(() => constraints.ordering({ field: ['lo', 'hi'], strategy: 'block' }));
        expect(w.some((m) => m.includes("'reject'"))).toBe(true);
    });

    // As with no active row: when it cannot tell which field the edit moved, push refuses.
    it('push refuses an active row where two ordered fields moved', () => {
        const rule = constraints.ordering({ field: ['lo', 'mean', 'hi'] });
        const before = [{ lo: 1, mean: 2, hi: 3 }];
        expect(applyConstraint(rule, [{ lo: 5, mean: 2, hi: 0 }], before, { activeIndex: 0, field: 'lo' })).toBe(false);
    });

    it('push refuses a new active row that breaks the order', () => {
        const rule = constraints.ordering({ field: ['lo', 'hi'] });
        const before = [{ lo: 1, hi: 3 }];
        expect(applyConstraint(rule, [...before, { lo: 5, hi: 2 }], before, { activeIndex: 1, field: 'lo' })).toBe(false);
    });

    it('push leaves an active row alone when it was broken before and no ordered field moved', () => {
        const rule = constraints.ordering({ field: ['lo', 'hi'] });
        const before = [{ x: 0, lo: 5, hi: 3 }];
        expect(applyConstraint(rule, [{ x: 1, lo: 5, hi: 3 }], before, { activeIndex: 0, field: 'x' })).toBeUndefined();
    });

    it('push still holds the one field that moved', () => {
        const rule = constraints.ordering({ field: ['lo', 'mean', 'hi'] });
        const before = [{ lo: 1, mean: 2, hi: 3 }];
        expect(applyConstraint(rule, [{ lo: 1, mean: 2, hi: 0 }], before, { activeIndex: 0, field: 'hi' }))
            .toEqual([{ lo: 0, mean: 0, hi: 0 }]);
    });
});

describe('count', () => {
    it('count leaves rows that were already over the limit, and says so once', () => {
        let ds;
        const warnings = captureWarnings(() => {
            ds = Elicit.dataset({
                schema: xy, data: [0, 1, 2, 3, 4].map((x) => ({ x, y: 10 })),
                constraints: [constraints.count({ max: 3 })],
            });
            expect(ds.set('y', 50, { index: 4 })).toBe(true);
            ds.set('y', 60, { index: 4 });
        });
        expect(ds.getData()).toHaveLength(5);
        expect(warnings.filter((w) => w.includes('count({ max: 3 })'))).toHaveLength(1);
    });

    it('count still judges an edit that adds a row', () => {
        const before = [{ x: 0 }, { x: 1 }];
        const proposed = [...before, { x: 2 }];
        expect(applyConstraint(constraints.count({ max: 2, strategy: 'reject' }), proposed, before, {})).toBe(false);
        expect(applyConstraint(constraints.count({ max: 2 }), proposed, before, {})).toEqual([{ x: 1 }, { x: 2 }]);
    });

    it('counts only answer rows, and replace keeps every context row', () => {
        const ds = createDataset({
            schema: xy,
            data: [{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 3 }, { x: 5, y: 4 }],
            context: (d) => d.x < 3,
            constraints: [constraints.count({ max: 1 })],
        });
        const checked = ds.checkRows('data', [...ds.tables.data, { x: 6, y: 5 }], {});
        expect(checked.map((d) => d.x)).toEqual([0, 1, 2, 6]);
        // One answer row is within max: 1, though the table holds four rows.
        expect(ds.checkRows('data', ds.tables.data.slice(), {})).toHaveLength(4);
    });

    it('count() with no max warns, like its siblings', () => {
        const warnings = captureWarnings(() => constraints.count());
        expect(warnings.some((w) => w.includes('count() needs'))).toBe(true);
        expect(captureWarnings(() => constraints.count({ max: 4 }))).toEqual([]);
    });

    it('count replaces on a strategy it does not take', () => {
        const { c, lines } = made(() => constraints.count({ max: 2, strategy: 'drop' }));
        expectInvalid(lines, 'count({ strategy }) is "replace" or "reject", got "drop"', 'Using "replace"');
        const a = { id: 'a' }, b = { id: 'b' }, n = { id: 'n' };
        expect(applyConstraint(c, [a, b, n], [a, b], { activeIndex: 2 })).toEqual([b, n]);
    });
});

describe('unique', () => {
    it('accepts an edit that writes no column when it names no field', () => {
        const rows = [{ a: 1 }, { a: 2 }];
        expect(applyConstraint(constraints.unique(), rows, rows, {})).toBeUndefined();
    });

    it('unique leaves a seeded duplicate, and still refuses a new one', () => {
        let ds;
        const warnings = captureWarnings(() => {
            ds = Elicit.dataset({
                schema: xy, data: [{ x: 1, y: 10 }, { x: 1, y: 20 }, { x: 2, y: 30 }],
                constraints: [constraints.unique({ field: 'x' })],
            });
            // A write to another column, and to another key, is not the rule's to judge.
            expect(ds.set('y', 50, { index: 2 })).toBe(true);
            expect(ds.set('x', 3, { index: 2 })).toBe(true);
            // Moving a row onto a taken key is.
            expect(ds.set('x', 1, { index: 2 })).toBe(false);
        });
        expect(ds.getData().map((d) => d.x)).toEqual([1, 1, 3]);
        expect(warnings.filter((w) => w.includes('unique('))).toHaveLength(1);
    });

    it('unique replaces on a strategy it does not take, not its default "reject"', () => {
        const { c, lines } = made(() => constraints.unique({ field: 'k', strategy: 'block' }));
        expectInvalid(lines, 'unique({ strategy }) is "reject" or "replace", got "block"', 'Using "replace"');
        const old = [{ k: 'a' }];
        expect(applyConstraint(c, [...old, { k: 'a' }], old, { activeIndex: 1, field: 'k' })).toEqual([{ k: 'a' }]);
    });

    it('unique accepts every edit when max is not a number', () => {
        const { c, lines } = made(() => constraints.unique({ field: 'k', max: 'one' }));
        expectInvalid(lines, 'unique({ max }) is a number of rows, got "one"', 'accepts every edit');
        const old = [{ k: 'a' }];
        expect(applyConstraint(c, [...old, { k: 'a' }], old, { activeIndex: 1, field: 'k' })).toBeUndefined();
    });
});
