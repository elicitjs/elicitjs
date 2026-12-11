// @vitest-environment jsdom
// Removing a node of a tree removes every row inside it, its nesting rows and every
// link that ends at a removed row, as one step (`removedInside` in core/hierarchy.js,
// run by `checkRows` in core/engine/tables.js, so every write path gets it).
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit } from '../src/index.js';
import { attach, captureWarnings, tick } from './helpers.js';

const nest = (child, parent) => ({ child, parent });

const schema = (tree = true) => ({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            kind: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 400] },
            y: { type: 'quantitative', domain: [0, 300] },
            w: { type: 'quantitative', domain: [0, 400], default: 40 },
            h: { type: 'quantitative', domain: [0, 300], default: 20 },
            folded: { type: 'boolean' },
        },
        ...(tree ? { nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } } } : {}),
        links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});

const box = (id, x, y, kind = 'box') => ({ id, kind, x, y, w: 40, h: 20, folded: false });

// g holds a and h; h holds b. c is on its own.
const seed = () => ({
    nodes: [box('g', 100, 150, 'group'), box('a', 80, 150), box('h', 140, 150, 'group'), box('b', 140, 150), box('c', 320, 60)],
    nesting: [nest('a', 'g'), nest('h', 'g'), nest('b', 'h')],
    links: [{ source: 'a', target: 'c' }, { source: 'c', target: 'b' }, { source: 'c', target: 'a' }, { source: 'g', target: 'c' }],
});

const chartOf = (data, { tree = true, lock, constraints, fold, children } = {}) => attach(Elicit({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
    schema: schema(tree), data, lock, constraints,
    marks: [
        plot.rect({
            id: 'boxes',
            contains: tree ? { padding: 10, fit: true } : undefined,
            edits: [
                edit.remove({ name: 'del', gesture: 'commit', ...(children ? { children } : {}) }),
                // Removes every row of one kind at once.
                edit.custom((ctx) => ctx.data.filter((d) => d.kind !== ctx.value), { name: 'sweep', gesture: 'commit', pick: 'plane', cardinality: 'delete' }),
            ],
            channels: {
                x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null },
                ...(fold ? { fold } : {}),
            },
        }),
        plot.link({ id: 'links', table: 'links' }),
    ],
}));

const ids = (el) => el.getData().nodes.map((d) => d.id);
const indexOf = (el, id) => ids(el).indexOf(id);

describe('removing a node of a tree', () => {
    it('removes everything inside it, their nesting rows and their links, as one undo step', async () => {
        const el = chartOf(seed());
        await tick();
        const before = el.getData();
        el.control('del', indexOf(el, 'g')).fire();
        const after = el.getData();
        expect(ids(el)).toEqual(['c']);
        expect(after.nesting).toEqual([]);
        expect(after.links).toEqual([]);
        el.undo();
        expect(el.getData()).toEqual(before);
    });

    it('removes a node inside another with what it holds, and leaves its container', async () => {
        const el = chartOf(seed());
        await tick();
        el.control('del', indexOf(el, 'h')).fire();
        const after = el.getData();
        expect(ids(el)).toEqual(['g', 'a', 'c']);
        expect(after.nesting).toEqual([nest('a', 'g')]);
        expect(after.links).toEqual([{ source: 'a', target: 'c' }, { source: 'c', target: 'a' }, { source: 'g', target: 'c' }]);
    });

    it('removes a leaf alone', async () => {
        const el = chartOf(seed());
        await tick();
        el.control('del', indexOf(el, 'b')).fire();
        expect(ids(el)).toEqual(['g', 'a', 'h', 'c']);
        expect(el.getData().nesting).toEqual([nest('a', 'g'), nest('h', 'g')]);
    });

    it('gives a fitted container back the size it had without the row', async () => {
        const without = chartOf(seed());
        await tick();
        const data = seed();
        data.nodes.push(box('n', 100, 220));
        data.nesting.push(nest('n', 'g'));
        const el = chartOf(data);
        await tick();
        const g = () => el.getData().nodes.find((d) => d.id === 'g');
        expect(g().h).toBeGreaterThan(without.getData().nodes[0].h + 40);
        el.control('del', indexOf(el, 'n')).fire();
        const want = without.getData().nodes[0];
        expect(g().w).toBeCloseTo(want.w, 5);
        expect(g().h).toBeCloseTo(want.h, 5);
    });

    it('takes a container and a row inside it, removed together, once each', async () => {
        const el = chartOf(seed());
        await tick();
        // Every group goes: g, and h inside it. Their contents go once.
        el.control('sweep').emit({ type: 'commit', value: 'group', x: 0, y: 0 });
        expect(ids(el)).toEqual(['c']);
        expect(el.getData().links).toEqual([]);
    });

    it('removes what is inside a folded node', async () => {
        const data = seed();
        data.nodes[0].folded = true;
        const el = chartOf(data, { fold: { field: 'folded', edit: edit.hierarchy.fold() } });
        await tick();
        el.control('del', indexOf(el, 'g')).fire();
        expect(ids(el)).toEqual(['c']);
    });

    it('refuses the whole removal when a row inside is locked, and says so', async () => {
        const el = chartOf(seed(), { lock: (d, i, table) => table === 'nodes' && d.id === 'b' });
        await tick();
        const before = el.getData();
        const lines = captureWarnings(() => el.control('del', indexOf(el, 'g')).fire());
        expect(el.getData()).toEqual(before);
        expect(lines.some((l) => l.includes('write-refused') && l.includes('locked'))).toBe(true);
    });

    it('reports Remove unavailable on a node with a locked row inside, without a warning', async () => {
        const el = chartOf(seed(), { lock: (d, i, table) => table === 'nodes' && d.id === 'b' });
        await tick();
        const ask = (id) => el.edits({ table: 'nodes', index: indexOf(el, id) }).find((e) => e.name === 'del').available;
        const lines = captureWarnings(() => {
            expect(ask('g')).toBe(false);
            expect(ask('c')).toBe(true);
        });
        expect(lines).toEqual([]);
    });

    it('runs the constraints on the whole removal', async () => {
        // At least three nodes: removing g alone would leave four, with what it holds one.
        const atLeastThree = (data, _old, ctx) => (ctx.table !== 'nodes' || data.length >= 3 ? undefined : false);
        const el = chartOf(seed(), { constraints: [atLeastThree] });
        await tick();
        const before = el.getData();
        el.control('del', indexOf(el, 'g')).fire();
        expect(el.getData()).toEqual(before);
        el.control('del', indexOf(el, 'h')).fire();
        expect(ids(el)).toEqual(['g', 'a', 'c']);
    });
});

describe('removing a node with no tree', () => {
    it('drops only its links: a plain links table never removes nodes', async () => {
        const { nesting, ...data } = seed();
        const el = chartOf(data, { tree: false });
        await tick();
        el.control('del', indexOf(el, 'g')).fire();
        expect(ids(el)).toEqual(['a', 'h', 'b', 'c']);
        expect(el.getData().links).toEqual([{ source: 'a', target: 'c' }, { source: 'c', target: 'b' }, { source: 'c', target: 'a' }]);
    });
});

describe("removing a node with children: 'keep'", () => {
    const keep = (data = seed(), more = {}) => chartOf(data, { children: 'keep', ...more });

    it('moves what it holds up to its parent, in its place, as one undo step', async () => {
        const data = seed();
        // g holds a, h and then d; h's child b takes h's place, before d.
        data.nodes.push(box('d', 60, 150));
        data.nesting.push(nest('d', 'g'));
        const el = keep(data);
        await tick();
        const before = el.getData();
        el.control('del', indexOf(el, 'h')).fire();
        const after = el.getData();
        expect(ids(el)).toEqual(['g', 'a', 'b', 'c', 'd']);
        expect(after.nesting).toEqual([nest('a', 'g'), nest('b', 'g'), nest('d', 'g')]);
        expect(after.links).toEqual(before.links);
        expect(el.undo()).toBe(true);
        expect(el.getData()).toEqual(before);
        expect(el.canUndo()).toBe(false);
    });

    it('makes them roots when the node has no parent', async () => {
        const el = keep();
        await tick();
        el.control('del', indexOf(el, 'g')).fire();
        const after = el.getData();
        expect(ids(el)).toEqual(['a', 'h', 'b', 'c']);
        expect(after.nesting).toEqual([nest('b', 'h')]);
        // Only the removed node's own link goes.
        expect(after.links).toEqual([{ source: 'a', target: 'c' }, { source: 'c', target: 'b' }, { source: 'c', target: 'a' }]);
    });

    it('lifts past a removed parent to the nearest node that stays', async () => {
        // Every group goes at once: b, inside h inside g, becomes a root.
        const el = attach(Elicit({
            width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema: schema(), data: seed(),
            marks: [plot.rect({
                id: 'boxes', contains: { padding: 10, fit: true },
                edits: [edit.remove({ name: 'del', gesture: 'commit', children: 'keep' })],
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            })],
        }));
        await tick();
        el.control('del', indexOf(el, 'h')).fire();
        el.control('del', indexOf(el, 'g')).fire();
        expect(ids(el)).toEqual(['a', 'b', 'c']);
        expect(el.getData().nesting).toEqual([]);
    });

    it('refuses the whole removal when the tree table refuses the move, or a moved row is locked', async () => {
        // The tree table's own rule: no nesting row may change.
        const noMoves = Object.assign((data, old) => (data.every((r) => old.some((o) => o.child === r.child && o.parent === r.parent)) ? undefined : false), { table: 'nesting' });
        const el = keep(seed(), { constraints: [noMoves] });
        await tick();
        const before = el.getData();
        el.control('del', indexOf(el, 'h')).fire();
        expect(el.getData()).toEqual(before);
        // A locked node inside no longer refuses: it stays.
        const locked = keep(seed(), { lock: (d, i, table) => table === 'nodes' && d.id === 'b' });
        await tick();
        locked.control('del', indexOf(locked, 'h')).fire();
        expect(ids(locked)).toEqual(['g', 'a', 'b', 'c']);
        // A locked nesting row cannot be moved.
        const frozen = keep(seed(), { lock: (d, i, table) => table === 'nesting' && d.child === 'b' });
        await tick();
        const was = frozen.getData();
        frozen.control('del', indexOf(frozen, 'h')).fire();
        expect(frozen.getData()).toEqual(was);
    });

    it('removes a leaf as a plain removal does', async () => {
        const el = keep();
        await tick();
        el.control('del', indexOf(el, 'b')).fire();
        expect(ids(el)).toEqual(['g', 'a', 'h', 'c']);
        expect(el.getData().nesting).toEqual([nest('a', 'g'), nest('h', 'g')]);
    });

    it('warns on a value it does not take and removes the children', () => {
        const lines = captureWarnings(() => {
            const e = edit.remove({ children: 'lift' });
            expect(e.children).toBe('remove');
        });
        expect(lines.some((l) => l.includes('invalid-value') && l.includes('children'))).toBe(true);
    });
});
