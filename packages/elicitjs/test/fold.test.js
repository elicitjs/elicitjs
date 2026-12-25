// @vitest-environment jsdom
// Folding a hierarchy node: the `fold` channel, its button, `edit.hierarchy.fold`.
// A fold writes the fold column and nothing else; what it hides is a matter of
// drawing (core/fold.ts, engine/fold.ts).
import { describe, it, expect } from 'vitest';
import { normalizeSchema } from '../src/core/schema.ts';
import { foldOf, foldLinks } from '../src/core/fold.ts';
import { Elicit, plot, edit, layout, setWarnings } from '../src/index.ts';
import { tick, attach, captureWarnings } from './helpers.js';

setWarnings(false);

const nest = (child, parent) => ({ child, parent });

describe('foldOf', () => {
    const spec = normalizeSchema({
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true } },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        },
    });
    const nodes = ['g', 'a', 'h', 'b', 'c'].map((id) => ({ id }));
    // g holds a and h; h holds b. c is on its own.
    const nesting = [nest('a', 'g'), nest('h', 'g'), nest('b', 'h')];

    it('hides every row inside a folded node, and counts them', () => {
        const state = foldOf(spec, { nodes, nesting }, (row) => row.id === 'g');
        expect([...state.folded]).toEqual([0]);
        expect([...state.hidden].sort()).toEqual([1, 2, 3]);
        expect(state.standIn.get(3)).toBe(0);
        expect(state.inside.get(0)).toBe(3);
    });

    it('lets the outermost folded node stand in for one folded inside it', () => {
        const state = foldOf(spec, { nodes, nesting }, (row) => row.id === 'g' || row.id === 'h');
        expect([...state.folded]).toEqual([0]);
        expect(state.standIn.get(3)).toBe(0);
    });

    it('folds nothing that holds nothing', () => {
        expect(foldOf(spec, { nodes, nesting }, (row) => row.id === 'c')).toBe(null);
    });

    it('draws a link to a hidden row to its folded node, once per pair', () => {
        const state = foldOf(spec, { nodes, nesting }, (row) => row.id === 'h');
        const links = [
            { source: 'b', target: 'c' }, // b is in h: drawn h -> c
            { source: 'h', target: 'c' }, // already h -> c: the b link merges into it
            { source: 'a', target: 'b' }, // a -> h, a new pair
            { source: 'h', target: 'b' }, // inside h: not drawn
        ];
        const out = foldLinks(links, { source: 'source', target: 'target' }, nodes, 'id', state);
        expect([...out.hidden].sort()).toEqual([0, 3]);
        expect(out.count.get(1)).toBe(2);
        expect(out.rows[2]).toEqual({ source: 'a', target: 'h' });
        expect([...out.proxy]).toEqual([2]);
        // The table itself is untouched.
        expect(links[2]).toEqual({ source: 'a', target: 'b' });
    });

    it('never hides an end that names a row of another table by the same key', () => {
        const state = foldOf(spec, { nodes, nesting }, (row) => row.id === 'h');
        const links = [
            { source: 'c', target: 'b' }, // the other table's b, not the hidden one
            { source: 'b', target: 'h' }, // from inside h to the other table's h
        ];
        const out = foldLinks(links, { source: 'source', target: 'target', targetIn: false }, nodes, 'id', state, true);
        expect([...out.hidden]).toEqual([]);
        expect(out.rows).toEqual([links[0], { source: 'h', target: 'h' }]);
    });
});

// pixel == data on x; y is flipped (domain 0..300 over 300px).
const schema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative', domain: [0, 400] },
            y: { type: 'quantitative', domain: [0, 300] },
            w: { type: 'quantitative', domain: [0, 400], default: 30 },
            h: { type: 'quantitative', domain: [0, 300], default: 16 },
            folded: { type: 'boolean' },
        },
        nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        links: { source: { type: 'source' }, target: { type: 'target' } },
    },
};
const box = (id, x, y, w = 40, h = 20) => ({ id, x, y, w, h, folded: false });
const boxes = (fold, edits = []) => plot.rect({
    id: 'boxes',
    channels: {
        x: { field: 'x' }, y: { field: 'y' },
        width: { field: 'w', scale: null },
        height: { field: 'h', scale: null },
        fold,
    },
    contains: { padding: 10, fit: true },
    edits,
});
const chartOf = (data, fold, { edits = [], layouts = [] } = {}) => {
    const el = Elicit({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema, data, layout: layouts, marks: [boxes(fold, edits), plot.link({ id: 'links', table: 'links' })],
    });
    attach(el);
    return el;
};
const byId = (el) => Object.fromEntries(el.getData().nodes.map((d) => [d.id, d]));
const drawnBox = (el, index) => el.scene({ mark: 'boxes', index }).find((v) => v.type === 'rect');

describe('the fold channel', () => {
    const seed = () => ({
        nodes: [box('g', 0, 0), box('a', 100, 200), box('b', 160, 200), box('c', 320, 60)],
        nesting: [nest('a', 'g'), nest('b', 'g')],
        links: [{ source: 'a', target: 'c' }, { source: 'b', target: 'c' }, { source: 'a', target: 'b' }],
    });
    const fold = { field: 'folded', edit: edit.hierarchy.fold() };

    it('draws a button on each node that holds others, and a click on it folds the node', async () => {
        const el = chartOf(seed(), fold);
        await tick();
        const buttons = el.scene({ mark: 'boxes/fold' });
        expect(new Set(buttons.map((v) => v.index))).toEqual(new Set([0]));
        const before = el.getData();
        el.emit({ type: 'click', node: { index: 0, featureId: 'boxes/fold', holds: true }, x: 0, y: 0 });
        const after = el.getData();
        expect(after.nodes[0].folded).toBe(true);
        // Only the fold column changed.
        expect({ ...after.nodes[0], folded: false }).toEqual(before.nodes[0]);
        after.nodes.slice(1).forEach((row, i) => expect(row).toEqual(before.nodes[i + 1]));
        expect(after.links).toEqual(before.links);
    });

    it('hides what a folded node holds and draws it at its empty size', async () => {
        const data = seed();
        data.nodes[0].folded = true;
        const el = chartOf(data, fold);
        await tick();
        expect(el.scene({ mark: 'boxes', index: 1 })).toEqual([]);
        expect(el.scene({ mark: 'boxes', index: 2 })).toEqual([]);
        const g = drawnBox(el, 0);
        // The schema defaults: 30 x 16, about the same centre.
        expect(g.box.width).toBeCloseTo(30, 5);
        expect(g.box.height).toBeCloseTo(16, 5);
        expect(g.center.x).toBeCloseTo(byId(el).g.x, 5);
        // Its columns keep the size it has open.
        expect(byId(el).g.w).toBeGreaterThan(30);
    });

    it('draws links to hidden rows to the folded node, merged, and none inside it', async () => {
        const data = seed();
        data.nodes[0].folded = true;
        const el = chartOf(data, fold);
        await tick();
        const links = el.scene({ mark: 'links' }).filter((v) => v.type === 'path' && v.index != null);
        expect(new Set(links.map((v) => v.index))).toEqual(new Set([0]));
        expect(el.dom().textContent).toContain('×2');
        expect(el.getData().links).toHaveLength(3);
    });

    it('a click on the button asks nothing of its fit (the size is the host mark\'s)', async () => {
        const lines = await captureWarnings(async () => {
            const el = attach(Elicit({
                width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
                schema, data: { nodes: [box('g', 0, 0), box('a', 100, 200)], nesting: [nest('a', 'g')], links: [] },
                marks: [boxes(fold)],
            }));
            await tick();
            el.emit({ type: 'click', node: { index: 0, featureId: 'boxes/fold', holds: true }, x: 0, y: 0 });
            expect(el.getData().nodes[0].folded).toBe(true);
        });
        expect(lines).toEqual([]);
    });

    it('opens again on a second click, with its contents where they were', async () => {
        const el = chartOf(seed(), fold);
        await tick();
        const before = el.getData();
        el.emit({ type: 'click', node: { index: 0, featureId: 'boxes/fold', holds: true }, x: 0, y: 0 });
        el.emit({ type: 'click', node: { index: 0, featureId: 'boxes/fold', holds: true }, x: 0, y: 0 });
        expect(el.getData()).toEqual(before);
        expect(el.scene({ mark: 'boxes', index: 1 }).length).toBeGreaterThan(0);
    });

    it('carries what a folded node holds when it is moved', async () => {
        const data = seed();
        data.nodes[0].folded = true;
        const el = chartOf(data, fold, { edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })] });
        await tick();
        const before = byId(el);
        const at = { x: before.g.x, y: 300 - before.g.y };
        const node = { index: 0, featureId: 'boxes' };
        el.emit({ type: 'dragstart', node, ...at });
        el.emit({ type: 'drag', node, x: at.x + 50, y: at.y });
        el.emit({ type: 'dragend', node, x: at.x + 50, y: at.y });
        const after = byId(el);
        expect(after.g.x).toBeCloseTo(before.g.x + 50, 5);
        expect(after.a.x).toBeCloseTo(before.a.x + 50, 5);
        expect(after.g.folded).toBe(true);
    });

    it('takes a fold computed from the row, with no button', async () => {
        const el = chartOf(seed(), { fn: (d) => d.id === 'g' });
        await tick();
        expect(el.scene({ mark: 'boxes/fold' })).toEqual([]);
        expect(el.scene({ mark: 'boxes', index: 1 })).toEqual([]);
    });
});

describe('room to open', () => {
    // g is folded with c close beside its folded box, inside the space g takes open.
    const seed = () => ({
        nodes: [{ ...box('g', 0, 0), folded: true }, box('a', 100, 200), box('b', 180, 200), box('c', 190, 215)],
        nesting: [nest('a', 'g'), nest('b', 'g')],
        links: [],
    });
    const open = (el) => el.emit({ type: 'click', node: { index: 0, featureId: 'boxes/fold', holds: true }, x: 0, y: 0 });

    it("'push' moves its neighbours aside as it opens", async () => {
        const el = chartOf(seed(), { field: 'folded', edit: edit.hierarchy.fold(), room: 'push' }, { layouts: [layout.dodge()] });
        await tick();
        const before = byId(el);
        open(el);
        const after = byId(el);
        expect(after.g.folded).toBe(false);
        expect(after.g.x).toBeCloseTo(before.g.x, 5);
        expect(after.c.y !== before.c.y || after.c.x !== before.c.x).toBe(true);
    });

    it("'push' leaves the nodes away from it where they are", async () => {
        const data = seed();
        data.nodes.push(box('z', 360, 40));
        const el = chartOf(data, { field: 'folded', edit: edit.hierarchy.fold(), room: 'push' }, { layouts: [layout.dodge()] });
        await tick();
        const before = byId(el);
        open(el);
        const after = byId(el);
        expect(after.c).not.toEqual(before.c);
        expect(after.z).toEqual(before.z);
    });

    it("'overlap' moves nothing as it opens", async () => {
        const el = chartOf(seed(), { field: 'folded', edit: edit.hierarchy.fold(), room: 'overlap' }, { layouts: [layout.dodge()] });
        await tick();
        const before = byId(el);
        open(el);
        const after = byId(el);
        expect(after).toEqual({ ...before, g: { ...before.g, folded: false } });
    });
});

describe('dropping into a folded node', () => {
    const seed = () => ({
        nodes: [{ ...box('g', 0, 0), folded: true }, box('a', 100, 200), box('b', 180, 200), box('d', 320, 60)],
        nesting: [nest('a', 'g'), nest('b', 'g')],
        links: [],
    });
    const edits = [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()];
    const dropOnG = (el) => {
        const d = byId(el).d;
        const g = byId(el).g;
        const from = { x: d.x, y: 300 - d.y };
        const to = { x: g.x, y: 300 - g.y };
        const node = { index: 3, featureId: 'boxes' };
        el.emit({ type: 'dragstart', node, ...from });
        for (let k = 1; k <= 4; k++) el.emit({ type: 'drag', node, x: from.x + (to.x - from.x) * k / 4, y: from.y + (to.y - from.y) * k / 4 });
        el.emit({ type: 'dragend', node, ...to });
    };

    it("'open' opens it on the drop", async () => {
        const el = chartOf(seed(), { field: 'folded', edit: edit.hierarchy.fold(), drop: 'open' }, { edits });
        await tick();
        dropOnG(el);
        expect(el.getData().nesting).toContainEqual(nest('d', 'g'));
        expect(byId(el).g.folded).toBe(false);
        expect(el.scene({ mark: 'boxes', index: 3 }).length).toBeGreaterThan(0);
    });

    it("'stay' keeps it folded, holding one more", async () => {
        const el = chartOf(seed(), { field: 'folded', edit: edit.hierarchy.fold(), drop: 'stay' }, { edits });
        await tick();
        dropOnG(el);
        expect(el.getData().nesting).toContainEqual(nest('d', 'g'));
        expect(byId(el).g.folded).toBe(true);
        expect(el.scene({ mark: 'boxes', index: 3 })).toEqual([]);
    });
});

describe('a fold in one of two charts over a dataset', () => {
    // The /structure page's two drawings: boxes inside boxes, and the same nesting as links.
    const ds = () => Elicit.dataset({
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true },
                    kind: { type: 'categorical', domain: ['system', 'part'] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    w: { type: 'quantitative', domain: [0, 600], default: 110 },
                    h: { type: 'quantitative', domain: [0, 400], default: 34 },
                    nx: { type: 'quantitative', domain: [0, 100] },
                    ny: { type: 'quantitative', domain: [0, 100] },
                    folded: { type: 'boolean' },
                },
                nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
            },
        },
        data: {
            nodes: [
                { id: 'front', kind: 'system', x: 22, y: 55, w: 120, h: 80, nx: 20, ny: 80, folded: false },
                { id: 'back', kind: 'system', x: 72, y: 55, w: 120, h: 80, nx: 70, ny: 80, folded: false },
                { id: 'ui', kind: 'part', x: 22, y: 68, w: 70, h: 26, nx: 8, ny: 30, folded: false },
                { id: 'api', kind: 'part', x: 64, y: 68, w: 70, h: 26, nx: 58, ny: 30, folded: false },
                { id: 'db', kind: 'part', x: 82, y: 42, w: 70, h: 26, nx: 82, ny: 30, folded: false },
            ],
            nesting: [nest('ui', 'front'), nest('api', 'back'), nest('db', 'back')],
        },
    });
    const fold = { field: 'folded', edit: edit.hierarchy.fold() };

    it('folds the node in the other chart too', async () => {
        const data = ds();
        const frame = { width: 560, height: 300, margins: { top: 24, right: 16, bottom: 16, left: 16 }, axes: false, motion: false };
        const boxesChart = attach(data.chart({
            ...frame,
            layout: [layout.hierarchy.contain({ padding: 16, fit: true }), layout.dodge()],
            marks: [plot.rect({
                id: 'boxes',
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null }, fold },
            })],
        }));
        const network = attach(data.chart({
            ...frame,
            marks: [
                plot.link({ arrow: 'none' }),
                plot.node({ channels: { x: { field: 'nx' }, y: { field: 'ny' }, size: { value: 12 }, fold } }),
            ],
        }));
        await tick();
        const api = 3;
        expect(boxesChart.scene({ table: 'nodes', index: api }).filter((v) => v.type === 'rect')).toHaveLength(1);
        const button = network.scene({ channel: 'fold', index: 1 }).find((v) => v.type === 'circle');
        network.emit({ type: 'click', node: button, ...button.center });
        await tick();
        expect(network.getData().nodes[1].folded).toBe(true);
        expect(boxesChart.scene({ table: 'nodes', index: api }).filter((v) => v.type === 'rect')).toHaveLength(0);
    });
});

describe('folding from outside', () => {
    it('runs a named fold edit on the node mark, and only on a node that holds others', async () => {
        const data = {
            nodes: [box('g', 0, 0), box('a', 100, 200), box('c', 320, 60)],
            nesting: [nest('a', 'g')],
            links: [],
        };
        const el = chartOf(data, { field: 'folded' }, { edits: [edit.hierarchy.fold({ name: 'fold', gesture: 'commit' })] });
        await tick();
        expect(el.edits({ mark: 'boxes', index: 0 }).map((e) => e.name)).toContain('fold');
        expect(el.edits({ mark: 'boxes', index: 2 }).map((e) => e.name)).not.toContain('fold');
        el.control('fold', 0).fire();
        expect(byId(el).g.folded).toBe(true);
        expect(el.scene({ mark: 'boxes', index: 1 })).toEqual([]);
        el.control('fold', 0).fire();
        expect(byId(el).g.folded).toBe(false);
    });
});

describe('a chart that draws the nesting as links', () => {
    // A node-link view of the hierarchy: dots, a link mark over the nesting table.
    const treeChart = (data) => {
        const el = Elicit({
            width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema, data,
            marks: [
                plot.link({ id: 'tree', table: 'nesting' }),
                plot.point({
                    id: 'dots', size: 8,
                    channels: {
                        x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) }, y: { field: 'y' },
                        fold: { field: 'folded', edit: edit.hierarchy.fold() },
                    },
                }),
            ],
        });
        attach(el);
        return el;
    };
    const seed = () => ({
        nodes: [box('g', 200, 250), box('a', 100, 100), box('b', 300, 100)],
        nesting: [nest('a', 'g'), nest('b', 'g')],
        links: [],
    });

    it('keeps a node where it is, outside its container', async () => {
        const el = treeChart(seed());
        await tick();
        el.control('fold', 0).fire();
        el.control('fold', 0).fire();
        expect(byId(el).a).toMatchObject({ x: 100, y: 100 });
        expect(byId(el).b).toMatchObject({ x: 300, y: 100 });
    });

    it('hides the tree below a folded node', async () => {
        const data = seed();
        data.nodes[0].folded = true;
        const el = treeChart(data);
        await tick();
        expect(el.scene({ mark: 'dots', index: 1 })).toEqual([]);
        expect(el.scene({ mark: 'tree' }).filter((v) => v.type === 'path' && v.index != null)).toEqual([]);
    });
});
