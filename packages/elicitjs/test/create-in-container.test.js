// @vitest-environment jsdom
// A node row `create` makes at a point inside a container joins it in the same
// step, as a row `edit.hierarchy.nest` drops there would (`joinedNesting` in
// core/engine/compute.js, `containerAt` in edit/hierarchy.js).
import { describe, it, expect } from 'vitest';
import { plot, layout, edit, constraints } from '../src/index.js';
import { mount, tick } from './helpers.js';

const group = (d) => d.kind === 'group';
const card = (d) => d.kind === 'card';
const nest = (child, parent) => ({ child, parent });

const spec = ({ contain = true, rules = [constraints.contain({ parent: group, child: card })] } = {}) => ({
    width: 600, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                kind: { type: 'categorical', domain: ['group', 'card'] },
                x: { type: 'quantitative', domain: [0, 600] },
                y: { type: 'quantitative', domain: [0, 400] },
                w: { type: 'quantitative', domain: [0, 600], default: 100 },
                h: { type: 'quantitative', domain: [0, 600], default: 30 },
            },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        },
    },
    data: {
        nodes: [
            { id: 'g', kind: 'group', x: 100, y: 300, w: 120, h: 80 },
            { id: 'a', kind: 'card', x: 100, y: 300, w: 100, h: 30 },
            { id: 'b', kind: 'card', x: 100, y: 300, w: 100, h: 30 },
            // An inner group in an outer one.
            { id: 'outer', kind: 'group', x: 400, y: 300, w: 160, h: 120 },
            { id: 'inner', kind: 'group', x: 400, y: 300, w: 120, h: 60 },
        ],
        nesting: [nest('a', 'g'), nest('b', 'g'), nest('inner', 'outer')],
    },
    constraints: rules,
    layout: contain ? [
        layout.hierarchy.contain({ where: group, padding: { top: 20, right: 10, bottom: 10, left: 10 }, fit: true }),
        layout.column({ gap: 0, stretch: true }),
    ] : [],
    marks: [
        plot.rect({
            id: 'boxes',
            edits: [
                edit.create({ name: 'addCard', gesture: 'commit', defaults: { kind: 'card' } }),
                edit.create({ name: 'addGroup', gesture: 'commit', defaults: { kind: 'group' } }),
            ],
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
        }),
    ],
});

const indexOf = (el, id) => el.getData().nodes.findIndex((d) => d.id === id);
const boxOf = (el, id) => el.scene({ table: 'nodes', index: indexOf(el, id) }).find((v) => v.type === 'rect').box;
const parentOf = (el, id) => (el.getData().nesting.find((r) => r.child === id) || {}).parent;
const last = (el) => el.getData().nodes[el.getData().nodes.length - 1];
const add = (el, name, x, y) => el.control(name).emit({ type: 'commit', x, y });

describe('a row created inside a container', () => {
    it('joins it as its last row, in one undo step', async () => {
        const el = mount(spec());
        await tick();
        const before = el.getData();
        const g = boxOf(el, 'g');
        add(el, 'addCard', g.x + g.width / 2, g.y + g.height - 4);
        await tick();
        const row = last(el);
        expect(el.getData().nodes.length).toBe(before.nodes.length + 1);
        expect(parentOf(el, row.id)).toBe('g');
        // The column puts it under the others, and the group grows by its height.
        const g1 = boxOf(el, 'g');
        const box = boxOf(el, row.id);
        expect(g1.height).toBeCloseTo(g.height + 30, 3);
        expect(box.y + box.height).toBeCloseTo(g1.y + g1.height - 10, 3);
        expect(box.y).toBeGreaterThan(boxOf(el, 'b').y);
        el.undo();
        expect(el.getData()).toEqual(before);
    });

    it('takes the slot the point names', async () => {
        const el = mount(spec());
        await tick();
        const a = boxOf(el, 'a');
        add(el, 'addCard', a.x + a.width / 2, a.y + 2);
        await tick();
        const row = last(el);
        expect(parentOf(el, row.id)).toBe('g');
        expect(boxOf(el, row.id).y).toBeLessThan(boxOf(el, 'a').y);
    });

    it('goes after a row whose lower half the point is on, so the foot of a list adds last', async () => {
        const el = mount(spec());
        await tick();
        const b = boxOf(el, 'b');
        add(el, 'addCard', b.x + b.width / 2, b.y + b.height * 0.75);
        await tick();
        const row = last(el);
        expect(parentOf(el, row.id)).toBe('g');
        expect(boxOf(el, row.id).y).toBeGreaterThan(boxOf(el, 'b').y);
    });

    it('joins the deepest container under the point', async () => {
        const el = mount(spec());
        await tick();
        const inner = boxOf(el, 'inner');
        add(el, 'addCard', inner.x + inner.width / 2, inner.y + inner.height - 4);
        await tick();
        expect(parentOf(el, last(el).id)).toBe('inner');
    });

    it('joins the container round a row that may hold nothing', async () => {
        const el = mount(spec());
        await tick();
        const a = boxOf(el, 'a');
        add(el, 'addCard', a.x + a.width / 2, a.y + a.height / 2);
        await tick();
        expect(parentOf(el, last(el).id)).toBe('g');
    });

    it('stays loose outside every container', async () => {
        const el = mount(spec());
        await tick();
        const before = el.getData();
        add(el, 'addCard', 300, 380);
        await tick();
        expect(el.getData().nodes.length).toBe(before.nodes.length + 1);
        expect(el.getData().nesting).toEqual(before.nesting);
    });

    it('stays loose where the nesting rules refuse it, as a drop would', async () => {
        const el = mount(spec());
        await tick();
        const before = el.getData();
        const g = boxOf(el, 'g');
        // A group may not go in a group here: the contain rule says only a card.
        add(el, 'addGroup', g.x + g.width / 2, g.y + g.height - 4);
        await tick();
        expect(el.getData().nodes.length).toBe(before.nodes.length + 1);
        expect(el.getData().nesting).toEqual(before.nesting);
    });

    it('nests nothing in a chart that draws no containers', async () => {
        const el = mount(spec({ contain: false }));
        await tick();
        const before = el.getData();
        const g = boxOf(el, 'g');
        add(el, 'addCard', g.x + g.width / 2, g.y + g.height / 2);
        await tick();
        expect(el.getData().nodes.length).toBe(before.nodes.length + 1);
        expect(el.getData().nesting).toEqual(before.nesting);
    });
});
