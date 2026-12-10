// @vitest-environment jsdom
// A node dropped in an arranged container: the kanban board, the pack of circles and
// the packed boxes of /marks/hierarchy/arrange. The column, the pack and the pack by
// angle each decide where the dropped node lands, and what moves while it is dragged.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit, constraints } from '../src/index.js';
import { mount, tick } from './helpers.js';

const nestingTable = { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } };
const moveAndNest = () => [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()];

const indexOf = (el, id) => el.getData().nodes.findIndex((d) => d.id === id);
const parentOf = (el, id) => (el.getData().nesting.find((r) => r.child === id) || {}).parent;
/** The shape a row draws, in the chart's pixels. */
const shapeOf = (el, id) => el.scene({ table: 'nodes', index: indexOf(el, id) }).find((v) => v.box && v.type !== 'text');
const centreOf = (el, id) => shapeOf(el, id).center;
const boxOf = (el, id) => shapeOf(el, id).box;

/**
 * Press a node at its centre and drag it to `to` in steps. `mid` runs before the
 * release, and its result is returned.
 */
async function dragTo(el, id, to, mid) {
    const node = shapeOf(el, id);
    const from = node.center;
    el.emit({ type: 'dragstart', node, ...from });
    for (let k = 1; k <= 6; k++) el.emit({ type: 'drag', node, x: from.x + (to.x - from.x) * k / 6, y: from.y + (to.y - from.y) * k / 6 });
    const seen = mid ? mid() : null;
    el.emit({ type: 'dragend', node, ...to });
    await tick();
    return seen;
}

describe('a kanban board: lanes that stack their cards', () => {
    const lane = (d) => d.kind === 'lane';
    const spec = () => ({
        width: 560, height: 360, margins: { top: 16, right: 16, bottom: 16, left: 16 }, axes: false, motion: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    label: { type: 'categorical', open: true },
                    kind: { type: 'categorical', domain: ['lane', 'card'] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    w: { type: 'quantitative', domain: [0, 600], default: 140 },
                    h: { type: 'quantitative', domain: [0, 600], default: 70 },
                },
                nesting: nestingTable,
            },
        },
        data: {
            nodes: [
                { id: 'todo', label: 'To do', kind: 'lane', x: 18, y: 80, w: 140, h: 70 },
                { id: 'doing', label: 'Doing', kind: 'lane', x: 50, y: 80, w: 140, h: 70 },
                { id: 'done', label: 'Done', kind: 'lane', x: 82, y: 80, w: 140, h: 70 },
                { id: 'a', label: 'Write survey', kind: 'card', x: 18, y: 80, w: 120, h: 28 },
                { id: 'b', label: 'Recruit', kind: 'card', x: 18, y: 70, w: 120, h: 28 },
                { id: 'c', label: 'Pilot study', kind: 'card', x: 18, y: 60, w: 120, h: 28 },
                { id: 'd', label: 'Ethics form', kind: 'card', x: 50, y: 80, w: 120, h: 28 },
                { id: 'e', label: 'Literature', kind: 'card', x: 82, y: 80, w: 120, h: 28 },
            ],
            nesting: [['a', 'todo'], ['b', 'todo'], ['c', 'todo'], ['d', 'doing'], ['e', 'done']].map(([child, parent]) => ({ child, parent })),
        },
        constraints: [constraints.contain({ parent: lane, child: (d) => d.kind === 'card' })],
        layout: [
            layout.hierarchy.contain({ padding: { top: 30, right: 10, bottom: 10, left: 10 }, fit: true }),
            layout.column({ gap: 6 }),
        ],
        marks: [plot.rect({
            edits: moveAndNest(),
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
        })],
    });
    /** The cards of a lane, top first. */
    const laneOf = (el, id) => el.getData().nesting.filter((r) => r.parent === id).map((r) => r.child)
        .sort((p, q) => boxOf(el, p).y - boxOf(el, q).y);
    /** No two cards overlap, and each sits inside its lane. */
    const tidy = (el) => {
        const rows = el.getData();
        const cards = rows.nodes.filter((d) => d.kind === 'card').map((d) => boxOf(el, d.id));
        const overlap = cards.some((a, i) => cards.slice(i + 1).some((b) =>
            a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5));
        const outside = rows.nesting.some((r) => {
            const c = boxOf(el, r.child), l = boxOf(el, r.parent);
            return c.x < l.x - 0.5 || c.x + c.width > l.x + l.width + 0.5 || c.y < l.y - 0.5 || c.y + c.height > l.y + l.height + 0.5;
        });
        return !overlap && !outside;
    };

    it('reorders a lane when a card is dropped above another, opening the slot mid-drag', async () => {
        const el = mount(spec());
        await tick();
        const survey = centreOf(el, 'a');
        const mid = await dragTo(el, 'c', { x: survey.x, y: survey.y - 14 }, () => centreOf(el, 'a'));
        expect(laneOf(el, 'todo')).toEqual(['c', 'a', 'b']);
        // Mid-drag, the card below is drawn a slot lower; the data waited.
        expect(mid.y).toBeGreaterThan(survey.y + 10);
        expect(tidy(el)).toBe(true);
    });

    it('puts a card dropped in another lane in the nearest slot, and the emptied lane takes its schema default', async () => {
        const el = mount(spec());
        await tick();
        const lit = centreOf(el, 'e');
        // Below Literature's centre and inside Done: a fitted lane ends 10px under its last card.
        await dragTo(el, 'd', { x: lit.x, y: lit.y + 20 });
        expect(laneOf(el, 'done')).toEqual(['e', 'd']);
        expect(tidy(el)).toBe(true);
        const doing = el.getData().nodes.find((d) => d.id === 'doing');
        expect([doing.w, doing.h]).toEqual([140, 70]);
    });

    it('moves a card to the lane it is dropped in, and every lane keeps its top-left', async () => {
        const el = mount(spec());
        await tick();
        const lanes = ['todo', 'doing', 'done'];
        const before = lanes.map((id) => boxOf(el, id));
        const doing = before[1];
        await dragTo(el, 'a', { x: doing.x + 30, y: doing.y + doing.height - 6 });
        expect(parentOf(el, 'a')).toBe('doing');
        lanes.forEach((id, k) => {
            expect(boxOf(el, id).x).toBeCloseTo(before[k].x, 2);
            expect(boxOf(el, id).y).toBeCloseTo(before[k].y, 2);
        });
    });
});

describe('a pack of circles in two sets', () => {
    const spec = () => ({
        width: 560, height: 340, margins: { top: 24, right: 16, bottom: 16, left: 16 }, axes: false, motion: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    kind: { type: 'categorical', domain: ['set', 'item'] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    r: { type: 'quantitative', domain: [0, 300], default: 30 },
                },
                nesting: nestingTable,
            },
        },
        data: {
            nodes: [
                { id: 'likely', kind: 'set', x: 28, y: 50, r: 30 },
                { id: 'unlikely', kind: 'set', x: 72, y: 50, r: 30 },
                { id: 'a', kind: 'item', x: 28, y: 50, r: 22 },
                { id: 'b', kind: 'item', x: 28, y: 50, r: 16 },
                { id: 'c', kind: 'item', x: 28, y: 50, r: 18 },
                { id: 'd', kind: 'item', x: 28, y: 50, r: 14 },
                { id: 'e', kind: 'item', x: 72, y: 50, r: 20 },
                { id: 'f', kind: 'item', x: 72, y: 50, r: 15 },
            ],
            nesting: [['a', 'likely'], ['b', 'likely'], ['c', 'likely'], ['d', 'likely'], ['e', 'unlikely'], ['f', 'unlikely']]
                .map(([child, parent]) => ({ child, parent })),
        },
        constraints: [constraints.contain({ parent: (d) => d.kind === 'set', child: (d) => d.kind === 'item' })],
        layout: [layout.hierarchy.contain({ padding: 6, fit: true }), layout.pack({ gap: 3 })],
        marks: [plot.point({
            edits: moveAndNest(),
            channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 'r', scale: null } },
        })],
    });

    it('holds the set aimed at still mid-drag, and the dropped circle joins it beside the one it was dropped on', async () => {
        const el = mount(spec());
        await tick();
        const snow = centreOf(el, 'e'), hail = centreOf(el, 'f');
        const before = el.getData().nodes.find((d) => d.id === 'e');
        const mid = await dragTo(el, 'a', { x: snow.x + 4, y: snow.y + 4 }, () => [centreOf(el, 'e'), centreOf(el, 'f')]);
        const still = (p, q) => Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5;
        expect(still(mid[0], snow)).toBe(true);
        expect(still(mid[1], hail)).toBe(true);
        expect(parentOf(el, 'a')).toBe('unlikely');
        const items = el.getData().nesting.filter((r) => r.parent === 'unlikely').map((r) => r.child);
        const circles = items.map((id) => ({ ...centreOf(el, id), r: el.getData().nodes.find((d) => d.id === id).r }));
        const apart = circles.every((p, i) => circles.slice(i + 1).every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r - 0.5));
        expect(apart).toBe(true);
        const after = el.getData().nodes.find((d) => d.id === 'e');
        expect(after.x).toBeCloseTo(before.x, 2);
        expect(after.y).toBeCloseTo(before.y, 2);
    });
});

describe('boxes packed by angle in a fixed board', () => {
    const spec = () => ({
        width: 560, height: 340, margins: { top: 16, right: 16, bottom: 16, left: 16 }, axes: false, motion: false,
        lock: (d, i, table) => table === 'nodes' && d.kind === 'board',
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    kind: { type: 'categorical', domain: ['board', 'goal', 'item'] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    w: { type: 'quantitative', domain: [0, 600] },
                    h: { type: 'quantitative', domain: [0, 400] },
                },
                nesting: nestingTable,
            },
        },
        data: {
            nodes: [
                { id: 'board', kind: 'board', x: 50, y: 50, w: 520, h: 300 },
                { id: 'price', kind: 'goal', x: 50, y: 48, w: 96, h: 40 },
                { id: 'a', kind: 'item', x: 18, y: 78, w: 84, h: 32 },
                { id: 'b', kind: 'item', x: 84, y: 76, w: 84, h: 32 },
                { id: 'c', kind: 'item', x: 14, y: 22, w: 64, h: 32 },
                { id: 'd', kind: 'item', x: 86, y: 18, w: 72, h: 32 },
                { id: 'e', kind: 'item', x: 52, y: 10, w: 84, h: 32 },
            ],
            nesting: ['price', 'a', 'b', 'c', 'd', 'e'].map((child) => ({ child, parent: 'board' })),
        },
        constraints: [constraints.contain({ parent: (d) => d.kind === 'board' })],
        layout: [layout.hierarchy.contain(), layout.pack({ keep: 'angle', gap: 6 })],
        marks: [plot.rect({
            edits: moveAndNest(),
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
        })],
    });

    it('slides a card dropped right of the middle one in to touch it, at the same height, and nothing overlaps', async () => {
        const el = mount(spec());
        await tick();
        const price = centreOf(el, 'price');
        await dragTo(el, 'c', { x: price.x + 200, y: price.y });
        const cards = ['price', 'a', 'b', 'c', 'd', 'e'].map((id) => ({ id, ...centreOf(el, id), hw: boxOf(el, id).width / 2, hh: boxOf(el, id).height / 2 }));
        const gap = (p, q) => Math.max(Math.abs(p.x - q.x) - p.hw - q.hw, Math.abs(p.y - q.y) - p.hh - q.hh);
        const fuel = cards.find((d) => d.id === 'c'), mid = cards.find((d) => d.id === 'price');
        expect(fuel.x).toBeGreaterThan(mid.x);
        expect(Math.abs(fuel.y - mid.y)).toBeLessThan(2);
        expect(Math.abs(gap(fuel, mid) - 6)).toBeLessThan(1);
        expect(cards.every((p, i) => cards.slice(i + 1).every((q) => gap(p, q) > 6 - 0.5))).toBe(true);
    });
});
