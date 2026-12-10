// @vitest-environment jsdom
// A constraint is a descriptor `{ type, field?, options, apply }`. Its `field`
// resolves to the column the DISPATCHING EDIT writes when the rule names none, so
// `clamp({ max })` on a chart whose value column is `p` clamps `p` — there is no
// column name baked into the library. The data-only context also carries which
// table the rows are and the rest of the dataset.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { createCompute } from '../src/core/engine/compute.js';
import { normalizeSchema } from '../src/core/schema.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

describe('constraint descriptor + context', () => {
    it('built-ins are descriptors with one identity key', () => {
        const c = constraints.clamp({ min: 0, max: 5 });
        expect(typeof c).toBe('object');
        expect(c.type).toBe('clamp');
        expect(c.field).toBeUndefined();
        expect(typeof c.apply).toBe('function');
        expect(constraints.ordering({ field: ['lo', 'hi'] }).field).toEqual(['lo', 'hi']);
        expect(constraints.maintainSum({ total: 10 }).options.total).toBe(10);
        expect(constraints.custom(() => undefined).type).toBe('custom');
    });

    it('a field-less clamp governs the column the edit writes', async () => {
        const el = Elicit({
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, p: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', p: 10 }, { k: 'b', p: 20 }],
            constraints: [constraints.clamp({ max: 40 })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'p', edit: edit.move({ name: 'v' }) } } })],
        });
        attach(el);
        await tick();
        el.control('v', 0).set(90);
        expect(el.getData()[0].p).toBeCloseTo(40, 6);
    });

    it('a custom rule sees field, table and tables, and a bare function still runs', async () => {
        const seen = {};
        let bareRan = false;
        const el = Elicit({
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a'] }, p: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', p: 10 }],
            constraints: [
                constraints.custom((ctx) => { Object.assign(seen, { field: ctx.field, table: ctx.table, tables: Object.keys(ctx.tables) }); return undefined; }),
                (rows) => { bareRan = true; return rows; },
            ],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'p', edit: edit.move({ name: 'v' }) } } })],
        });
        attach(el);
        await tick();
        el.control('v', 0).set(30);
        expect(seen).toEqual({ field: 'p', table: 'data', tables: ['data'] });
        expect(bareRan).toBe(true);
        expect(el.getData()[0].p).toBeCloseTo(30, 6);
    });
});

describe('the context an edit hands its constraints', () => {
    it('names every column a multi-channel edit writes', () => {
        const schemaSpec = normalizeSchema({ x: { type: 'quantitative' }, y: { type: 'quantitative' } });
        const table = schemaSpec.primary;
        const chart = /** @type {any} */ ({
            tables: { [table]: [{ x: 1, y: 2 }] }, scales: {}, innerWidth: 100, innerHeight: 100, effectiveMargins: {},
        });
        const feature = { id: 'm', table, channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { value: 'red' } } };
        const seen = [];
        const { runEdit } = createCompute(chart, /** @type {any} */ ({
            schemaSpec, seedSchemaSpec: schemaSpec, ui: { session: {}, preview: null }, featureNodes: {},
            hierarchyNodes: null, layoutTables: [], layoutTableFor: () => null, boxHosts: [],
            fitAxesAt: () => ({ x: false, y: false }), markContainsGate: null,
            tableOf: () => chart.tables[table], targetTableOf: () => table, isLockedIn: () => null,
            checkRows: (name, rows, context) => { seen.push(context); return rows; },
            nodeBoxRule: () => null, nodePortsRule: null, containsRule: null, channelsDrawing: () => null,
            settleNodes: () => {}, settledNodes: () => [], heldStill: () => null, activeEdits: () => [],
            selectionPrimary: () => null, commitSelectionEdit: () => false,
            recordHistory: () => {}, notifyChange: () => {}, applyResize: () => {},
        }));
        const write = edit.custom((ctx) => ({ ...ctx.datum, x: 3.3, y: 33.3 }), { channels: ['x', 'y', 'fill'] });
        expect(runEdit(feature, write, { type: 'drag', x: 0, y: 0 }, 0)).toBe(true);
        // `field` is still the first column; `fields` is all of them, and only
        // those the mark binds to a field.
        expect(seen[0].field).toBe('x');
        expect(seen[0].fields).toEqual(['x', 'y']);
        expect(chart.tables[table][0]).toEqual({ x: 3.3, y: 33.3 });
    });
});
