// @vitest-environment jsdom
// The selection: which rows are selected, how they are named, and how it follows its rows.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

/** Run `fn` with warnings on and return the messages it logged. */
function warnings(fn) {
    setWarnings(true);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { fn(); } finally {
        setWarnings(false);
    }
    const out = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    return out;
}

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('the selection follows its row', () => {
    const mount = () => scatter([edit.select(), edit.remove({ name: 'rm', gesture: 'dblclick' })]);

    it('moves to the row\'s new index when a row above it is removed', async () => {
        const { el } = mount();
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select(1);
        el.control('rm', 0).fire();
        expect(el.getSelection()).toBe(0);
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        // The index a listener holds is stale, so it is told.
        expect(heard[heard.length - 1]).toEqual([0, [0]]);
    });

    it('is dropped when its own row is removed', async () => {
        const { el } = mount();
        await tick();
        const heard = [];
        el.select(1);
        el.on('select', (first, all) => heard.push([first, all]));
        el.control('rm', 1).fire();
        expect(el.getSelection()).toBe(null);
        expect(el.getSelectionAll()).toEqual([]);
        expect(heard).toEqual([[null, []]]);
    });

    it('stays on the row through undo and redo', async () => {
        const { el } = mount();
        await tick();
        el.select(1);
        el.control('rm', 0).fire();
        el.undo();
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        expect(el.getSelection()).toBe(1);
        el.redo();
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        expect(el.getSelection()).toBe(0);
    });

    it('follows a rewritten key past surviving neighbours and through history', () => {
        const ds = Elicit.dataset({
            schema: { id: { type: 'quantitative', key: true }, x: [0, 10] },
            data: [0, 1, 2, 3].map(id => ({ id, x: 0 })),
            constraints: [constraints.custom(({ data }) => data.slice().reverse())],
        });
        ds.select([0, 2]);
        ds.set('x', 4);
        expect(ds.getSelectionAll()).toEqual([1, 3]);
        ds.undo();
        expect(ds.getSelectionAll()).toEqual([0, 2]);
        ds.redo();
        expect(ds.getSelectionAll()).toEqual([1, 3]);
    });

    it('counts unselected duplicates when matching a resized copy', () => {
        const ds = Elicit.dataset({
            schema: { x: [0, 10], y: [0, 10] },
            data: [{ x: 1, y: 2 }, { y: 2, x: 1 }, { x: 3, y: 4 }],
            constraints: [constraints.custom(({ oldData }) => [{ x: 5, y: 6 }, ...oldData])],
        });
        ds.select([1, 2]);
        ds.set('x', 9);
        expect(ds.getSelectionAll()).toEqual([2, 3]);
        ds.undo();
        expect(ds.getSelectionAll()).toEqual([1, 2]);
        ds.redo();
        expect(ds.getSelectionAll()).toEqual([2, 3]);
    });

    it('matches date values in resized copies', () => {
        const ds = Elicit.dataset({
            schema: { x: [0, 10], t: { type: 'temporal' } },
            data: [1, 2, 3].map(t => ({ x: 0, t: new Date(t) })),
            constraints: [constraints.custom(({ oldData }) => oldData.slice(1))],
        });
        ds.selectAll();
        ds.set('x', 1);
        expect(ds.getSelectionAll()).toEqual([0, 1]);
        ds.undo();
        expect(ds.getSelectionAll()).toEqual([1, 2]);
        ds.redo();
        expect(ds.getSelectionAll()).toEqual([0, 1]);
    });

    it('keeps duplicate key ranks when a copied table shrinks', () => {
        const ds = Elicit.dataset({
            schema: { id: { type: 'quantitative', key: true }, x: [0, 10] },
            data: [0, 1, 1, 2].map((id, x) => ({ id, x })),
            constraints: [constraints.custom(({ oldData }) => oldData.slice(1))],
        });
        ds.select([0, 2, 3]);
        ds.set('x', 8);
        expect(ds.getSelectionAll()).toEqual([1, 2]);
        ds.undo();
        expect(ds.getSelectionAll()).toEqual([2, 3]);
        ds.redo();
        expect(ds.getSelectionAll()).toEqual([1, 2]);
    });

    it('keeps its index while the row is only rewritten', async () => {
        const { el } = scatter([edit.select(), edit.move({ channels: ['x', 'y'] })]);
        await tick();
        el.select(2);
        const node = nodeOf(el, 'circle.mark', 2);
        el.emit({ type: 'dragstart', node, x: 360, y: 40 });
        el.emit({ type: 'drag', node, x: 300, y: 100 });
        el.emit({ type: 'dragend', node, x: 300, y: 100 });
        expect(el.getData()[2]).toMatchObject({ x: 75, y: 75 });
        expect(el.getSelectionAll()).toEqual([2]);
    });

    it('defaults multi: true on edit.select() (matching brushSelect) and honours multi: false', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        const n0 = nodeOf(el, 'circle.mark', 0);
        const n1 = nodeOf(el, 'circle.mark', 1);
        el.emit({ type: 'click', node: n0, x: n0.cx, y: n0.cy, rawEvent: {} });
        el.emit({ type: 'click', node: n1, x: n1.cx, y: n1.cy, rawEvent: { shiftKey: true } });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        const single = scatter([edit.select({ multi: false })]).el;
        await tick();
        const s0 = nodeOf(single, 'circle.mark', 0);
        const s1 = nodeOf(single, 'circle.mark', 1);
        single.emit({ type: 'click', node: s0, x: s0.cx, y: s0.cy, rawEvent: {} });
        single.emit({ type: 'click', node: s1, x: s1.cx, y: s1.cy, rawEvent: { shiftKey: true } });
        expect(single.getSelectionAll()).toEqual([1]);
    });
});

describe('the selection API checks its index in one place', () => {
    it('toggleSelection refuses a row that is not there', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        let moved;
        const out = warnings(() => { moved = [el.toggleSelection(99), el.toggleSelection(1.5), el.toggleSelection(-1)]; });
        expect(moved).toEqual([false, false, false]);
        expect(heard).toEqual([]);
        expect(el.getSelectionAll()).toEqual([]);
        expect(out.some((m) => /toggleSelection\(99\)/.test(m))).toBe(true);
    });

    it('select treats a fraction as no row', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        el.select(0);
        el.select(1.5);
        expect(el.getSelectionAll()).toEqual([]);
        el.select([2, 0.5]);
        expect(el.getSelectionAll()).toEqual([2]);
    });

    it('reports the event\'s rows in the order getSelectionAll does', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select([2, 0]);
        expect(heard[heard.length - 1][1]).toEqual(el.getSelectionAll());
        expect(el.getSelectionAll()).toEqual([0, 2]);
    });
});

describe('one primary selection: the lowest index', () => {
    it('getSelection, the select event and ctx.selection agree, whatever the order rows were picked', async () => {
        let seen;
        const { el } = scatter([
            edit.select({ multi: true }),
            edit.custom((ctx) => { seen = ctx.selection; return undefined; }, { name: 'peek', gesture: 'commit' }),
        ]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select(2);
        el.toggleSelection(0);
        expect(el.getSelection()).toBe(0);
        expect(el.getSelectionAll()).toEqual([0, 2]);
        expect(heard[heard.length - 1]).toEqual([0, [0, 2]]);
        el.control('peek', 1).set(1);
        expect(seen).toBe(0);
    });
});

describe('a selected row is named by one shape', () => {
    const network = () => {
        const el = Elicit({
            width: 300, height: 300, axes: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
                    links: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
            data: {
                nodes: [{ id: 'a', x: 1, y: 1 }, { id: 'b', x: 5, y: 5 }, { id: 'c', x: 9, y: 9 }],
                links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
            },
            marks: [
                plot.link({ channels: { source: { field: 'source' }, target: { field: 'target' } } }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
            ],
        });
        attach(el);
        return el;
    };
    it('a primary row is a bare index, another table\'s is { table, index }', async () => {
        const el = network();
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select([{ table: 'links', index: 1 }, 2, { table: 'nodes', index: 0 }]);
        expect(el.getSelectionAll()).toEqual([0, 2, { table: 'links', index: 1 }]);
        expect(el.getSelection()).toBe(0);
        expect(heard[heard.length - 1]).toEqual([0, [0, 2, { table: 'links', index: 1 }]]);
        el.toggleSelection({ table: 'links', index: 0 });
        el.toggleSelection(0);
        expect(el.getSelectionAll()).toEqual([2, { table: 'links', index: 0 }, { table: 'links', index: 1 }]);
    });
    it('with no primary row selected, the primary is the first other row', async () => {
        const el = network();
        await tick();
        el.select({ table: 'links', index: 1 });
        expect(el.getSelection()).toEqual({ table: 'links', index: 1 });
    });
    it('an unknown table warns', async () => {
        const el = network();
        await tick();
        const w = warnings(() => { el.select({ table: 'edges', index: 0 }); });
        expect(w.some((m) => m.includes('no table "edges"'))).toBe(true);
        const t = warnings(() => { el.toggleSelection({ table: 'edges', index: 0 }); });
        expect(t.some((m) => m.includes('toggleSelection'))).toBe(true);
        expect(el.getSelectionAll()).toEqual([]);
    });
});

describe('select, selectWhere and clearSelection', () => {
    const bars = () => {
        const el = Elicit({
            width: 360, height: 210, axes: false,
            data: [
                { name: 'A', value: 12, group: 'North' },
                { name: 'B', value: 8, group: 'South' },
                { name: 'C', value: 15, group: 'North' },
                { name: 'D', value: 6, group: 'South' },
            ],
            schema: {
                name: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                group: { type: 'categorical', domain: ['North', 'South'] },
                value: { type: 'quantitative', domain: [0, 16] },
            },
            marks: [plot.barY({ channels: { x: { field: 'name' }, y: { field: 'value' }, fill: { field: 'group' } }, edits: [edit.select()] })],
        });
        attach(el);
        return el;
    };

    it('select picks a row by index, selectWhere the first row of a category, clearSelection none', async () => {
        const el = bars();
        await tick();
        expect(el.select(2)).toBe(true);
        expect(el.getSelection()).toBe(2);
        el.selectWhere('group', 'South');
        expect(el.getSelection()).toBe(1);
        el.clearSelection();
        expect(el.getSelection()).toBe(null);
    });

    it('never writes the dataset', async () => {
        const el = bars();
        await tick();
        el.select(2);
        el.selectWhere('group', 'South');
        expect(el.getData().every((d) => !('selected' in d))).toBe(true);
    });
});

describe('dataset selection changes', () => {
    const make = () => Elicit.dataset({
        schema: { x: { type: 'quantitative', domain: [0, 10] }, t: { type: 'temporal' } },
        data: [1, 2, 3].map(x => ({ x, t: new Date(2020, 0, x) })),
        lock: true,
    });

    it('isolates the predicate from live values, including dates', () => {
        const ds = make();
        const before = ds.getData();
        ds.selectWhere(row => {
            row.x = 88;
            row.t.setFullYear(1950);
            return true;
        });
        expect(ds.getData()).toEqual(before);
        expect(ds.canUndo()).toBe(false);
        expect(ds.getSelection()).toBe(0);
    });

    it('reports a reseed once, after clearing history and selection', () => {
        const ds = make();
        ds.selectAll();
        ds.setDomain('x', [2, 5]);
        const heard = [];
        ds.on('select', (first, all) => heard.push([first, all, ds.canUndo(), ds.getData()]));
        ds.setData([{ x: 2 }]);
        ds.setData([]);
        expect(heard).toEqual([[null, [], false, [{ x: 2 }]]]);
    });

    it('compares membership even when callers reorder or repeat rows', () => {
        const ds = make();
        const heard = vi.fn();
        ds.on('select', heard);
        expect(ds.select([2, 1, 0])).toBe(true);
        expect(ds.select([0, 2, 1, 1])).toBe(false);
        expect(ds.selectAll()).toBe(false);
        expect(heard).toHaveBeenCalledExactlyOnceWith(0, [0, 1, 2]);
    });
});
