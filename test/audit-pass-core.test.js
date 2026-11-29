// @vitest-environment jsdom
// Regression tests for the data-core audit pass: the dataset, the constraints,
// scale resolution and feature assembly.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { createTables } from '../src/core/engine/tables.js';
import { resolveScales } from '../src/core/resolve.js';
import { createScale, baselineOf } from '../src/core/scales.js';
import { normalizeSchema } from '../src/core/schema.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => {
    mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); });
    setWarnings(false);
});
setWarnings(false);

function mount(spec) {
    const chart = Elicit(spec);
    document.body.appendChild(chart.dom());
    mounted.push(chart);
    return chart;
}

// The [elicit] warnings `fn` raises. `setWarnings(true)` clears the dedup store.
function captureWarnings(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { fn(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

const xy = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } };
const sum = (rows, f) => rows.reduce((s, d) => s + (d[f] || 0), 0);

describe('change notification', () => {
    it('hands onChange and every listener one copy, never the dataset\'s rows', () => {
        let given;
        const ds = Elicit.dataset({
            schema: xy, data: [{ x: 0, y: 10 }, { x: 1, y: 20 }],
            onChange: (rows) => { given = rows; rows[1].y = 999; rows.push({ x: 5, y: 5 }); },
        });
        const heard = [];
        ds.on('change', (rows) => heard.push(rows));
        ds.on('change', (rows) => heard.push(rows));
        ds.set('y', 30, { index: 0 });
        expect(ds.getData()).toEqual([{ x: 0, y: 30 }, { x: 1, y: 20 }]);
        expect(heard[0]).toBe(given);
        expect(heard[1]).toBe(given);
    });
});

describe('Dataset.set', () => {
    it('reads an equal Date as unchanged', () => {
        const ds = Elicit.dataset({
            schema: { t: { type: 'temporal' }, y: { type: 'quantitative', domain: [0, 1] } },
            data: [{ t: new Date('2020-01-01'), y: 0 }],
        });
        expect(ds.set('t', '2021-05-05')).toBe(true);
        expect(ds.set('t', '2021-05-05')).toBe(false);
        ds.undo();
        expect(ds.canUndo()).toBe(false);
    });
});

describe('one spec, several charts', () => {
    const network = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
            links: { source: { type: 'ref' }, target: { type: 'ref' } },
        },
    };

    it('draws a `ports` channel in each chart built from the same spec', async () => {
        const spec = {
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: network,
            data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }], links: [] },
            marks: [
                plot.link(),
                plot.point({ size: 12, channels: { x: { field: 'x' }, y: { field: 'y' }, ports: { value: ['left', 'right'], edit: edit.network.connect() } } }),
            ],
        };
        const ports = (c) => c.dom().querySelectorAll('circle[data-channel="port"]').length;
        const a = mount(spec);
        const b = mount(spec);
        await tick();
        expect([ports(a), ports(b)]).toEqual([4, 4]);
    });

    it('leaves the author\'s marks as written', () => {
        const mark = plot.rect({ channels: { x: { field: 'x' }, y: { field: 'y' }, ports: { value: true } }, contains: { fit: true } });
        const before = { keys: Object.keys(mark).sort(), channels: Object.keys(mark.channels), contains: mark.contains };
        mount({
            width: 400, height: 300, axes: false,
            schema: {
                structure: 'hierarchy',
                tables: { ...network.tables, nesting: { child: { type: 'ref' }, parent: { type: 'ref' } } },
            },
            data: { nodes: [{ id: 'a', x: 1, y: 1 }], nesting: [] },
            marks: [mark],
        });
        expect(Object.keys(mark).sort()).toEqual(before.keys);
        expect(Object.keys(mark.channels)).toEqual(before.channels);
        expect(mark.contains).toBe(before.contains);
        expect(mark.id).toBeUndefined();
    });

    it('binds one mark to each dataset\'s own table', () => {
        const mark = plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } });
        const warnings = captureWarnings(() => {
            mount({ schema: xy, data: [{ x: 1, y: 1 }], marks: [mark] });
            mount({ schema: network, marks: [mark] });
        });
        expect(warnings.filter((w) => w.includes('draws table'))).toEqual([]);
    });
});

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
            links: { source: { type: 'ref' }, target: { type: 'ref' }, weight: { type: 'quantitative', domain: [0, 10] } },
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
        expect(named.some((w) => w.includes('table "lnks"') && w.includes('names no table'))).toBe(true);
        const flat = captureWarnings(() => Elicit.dataset({ schema: xy, constraints: [constraints.contain({ maxDepth: 1 })] }));
        expect(flat.some((w) => w.includes('contain()') && w.includes('table "nesting"'))).toBe(true);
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

describe('monotonic', () => {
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
        expect(run({ field: 'p' }, schema).some((w) => w.includes('monotonic') && w.includes('no row has a "x" column'))).toBe(true);
        expect(run({ field: 'p', along: 'year' }, schema)).toEqual([]);
    });
});

describe('rules beside a lock', () => {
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

describe('count and unique', () => {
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

    it('count() with no max warns, like its siblings', () => {
        const warnings = captureWarnings(() => constraints.count());
        expect(warnings.some((w) => w.includes('count() needs'))).toBe(true);
        expect(captureWarnings(() => constraints.count({ max: 4 }))).toEqual([]);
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
});

describe('scale resolution', () => {
    const dims = { width: 200, height: 100 };
    const resolve = (schema, channels, extra = {}, rows = [{ x: 5 }]) => {
        const schemaSpec = normalizeSchema(schema);
        let scales;
        const warnings = captureWarnings(() => {
            scales = resolveScales([{ channels, table: 'data' }], { data: rows }, { schema: schemaSpec.tables.data.fields, schemaSpec, ...extra }, dims);
        });
        return { scales, warnings };
    };
    const x100 = { x: { type: 'quantitative', domain: [0, 100] } };

    it('warns on a scale type it does not build', () => {
        const { scales, warnings } = resolve(x100, { x: { field: 'x', scale: 'treshold' } });
        expect(warnings.some((w) => w.includes('scale type "treshold"') && w.includes('channel "x"'))).toBe(true);
        expect(scales.x.type).toBe('linear');
    });

    it('warns on a `domain` inside a scale, naming the schema', () => {
        const onChannel = resolve(x100, { x: { field: 'x', scale: { type: 'linear', domain: [0, 10] } } });
        expect(onChannel.warnings.some((w) => w.includes('inside its `scale`') && w.includes('schema'))).toBe(true);
        expect(onChannel.scales.x.domain()).toEqual([0, 100]);
        const onSpec = resolve(x100, { x: { field: 'x' } }, { scales: { x: { domain: [0, 10] } } });
        expect(onSpec.warnings.some((w) => w.includes('spec.scales.x declares "domain"') && w.includes('schema'))).toBe(true);
    });

    it('warns on a `spec.scales` key no scale reads', () => {
        const { warnings } = resolve(x100, { x1: { field: 'x' } }, { scales: { colour: { scheme: 'blues' }, x1: { nice: true } } });
        expect(warnings.some((w) => w.includes('spec.scales.colour is not read'))).toBe(true);
        expect(warnings.some((w) => w.includes('spec.scales.x1 is not read') && w.includes('scales: { x: … }'))).toBe(true);
    });

    it('warns on a log scale whose domain includes zero', () => {
        expect(resolve(x100, { x: { field: 'x', scale: 'log' } }).warnings.some((w) => w.includes('log scale') && w.includes('symlog'))).toBe(true);
        expect(resolve({ x: { type: 'quantitative', domain: [-5, 5] } }, { x: { field: 'x', scale: 'log' } }).warnings).toHaveLength(1);
    });

    it('stays quiet on valid scales', () => {
        const { warnings } = resolve(
            { x: { type: 'quantitative', domain: [1, 1000] }, k: { type: 'categorical', domain: ['a', 'b'] } },
            { x: { field: 'x', scale: 'log' }, fill: { field: 'k', scale: { scheme: 'tableau10' } }, size: { field: 'x', scale: { type: 'sqrt', range: [2, 9] } } },
            { scales: { x: { nice: true }, fill: { reverse: true }, y: undefined } },
            [{ x: 5, k: 'a' }],
        );
        expect(warnings).toEqual([]);
    });
});

describe('baselineOf', () => {
    it('is the range end nearest zero on a log scale', () => {
        const up = createScale({ type: 'log', domain: [1, 1000] }, [100, 0]);
        expect(baselineOf(up)).toBe(100);
        const down = createScale({ type: 'log', domain: [1000, 1] }, [100, 0]);
        expect(baselineOf(down)).toBe(0);
        const across = createScale({ type: 'log', domain: [1, 1000] }, [0, 200]);
        expect(baselineOf(across)).toBe(0);
        // A scale that can place zero is unchanged.
        expect(baselineOf(createScale({ type: 'linear', domain: [-50, 50] }, [100, 0]))).toBe(50);
    });

    it('gives a bar on a log axis a finite rect', async () => {
        const chart = mount({
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, n: { type: 'quantitative', domain: [1, 1000] } },
            data: [{ k: 'a', n: 10 }, { k: 'b', n: 100 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'n', scale: 'log' } } })],
        });
        await tick();
        const bars = chart.scene({ mark: 'bar' }).length ? chart.scene({ mark: 'bar' }) : chart.scene({});
        const boxes = bars.filter((v) => v.box).map((v) => v.box);
        expect(boxes.length).toBeGreaterThan(0);
        for (const b of boxes) expect(Object.values(b).every((n) => typeof n !== 'number' || Number.isFinite(n))).toBe(true);
    });
});
