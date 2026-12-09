// @vitest-environment jsdom
// A card dropped in a fitted column (the Diagrams page's architecture diagram).
// The column lays its cards out from the group's top-left, so the group keeps that
// corner: a drop in place moves nothing, a drop within the group moves only cards,
// and a group that gains or loses a card changes only its size.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit, constraints } from '../src/index.js';
import { mount, tick } from './helpers.js';

const group = (d) => d.kind === 'group';
const card = (d) => d.kind !== 'group';

const spec = () => ({
    width: 600, height: 300, margins: { top: 12, right: 12, bottom: 12, left: 12 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                kind: { type: 'categorical', domain: ['group', 'service'] },
                title: { type: 'categorical', open: true },
                // In percent, as on the page, so a row's pixels are not whole numbers.
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                w: { type: 'quantitative', domain: [0, 600], default: 150 },
                h: { type: 'quantitative', domain: [0, 600], default: 80 },
            },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
            links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        nodes: [
            { id: 'clients', kind: 'group', title: 'Clients', x: 12.85, y: 63.3, w: 148, h: 80 },
            { id: 'web', kind: 'service', title: 'Web app', w: 124, h: 44 },
            { id: 'mobile', kind: 'service', title: 'Mobile app', w: 124, h: 44 },
            { id: 'backend', kind: 'group', title: 'Backend', x: 50, y: 75.2, w: 148, h: 80 },
            { id: 'auth', kind: 'service', title: 'Auth', w: 124, h: 44 },
            { id: 'orders', kind: 'service', title: 'Orders', w: 124, h: 44 },
            { id: 'payments', kind: 'service', title: 'Payments', w: 124, h: 44 },
            { id: 'data', kind: 'group', title: 'Data', x: 87.15, y: 75.2, w: 148, h: 80 },
            { id: 'redis', kind: 'service', title: 'Redis', w: 124, h: 44 },
            { id: 'postgres', kind: 'service', title: 'Postgres', w: 124, h: 44 },
        ],
        nesting: [['web', 'clients'], ['mobile', 'clients'], ['auth', 'backend'], ['orders', 'backend'], ['payments', 'backend'], ['redis', 'data'], ['postgres', 'data']]
            .map(([child, parent]) => ({ child, parent })),
        links: [{ source: 'clients', target: 'backend' }, { source: 'auth', target: 'redis' }],
    },
    constraints: [constraints.contain({ parent: group })],
    layout: [
        layout.hierarchy.contain({ where: group, padding: { top: 30, right: 12, bottom: 12, left: 12 }, fit: true }),
        layout.column({ gap: 10, stretch: true }),
    ],
    marks: [
        plot.rect({
            id: 'group', where: group, cornerRadius: 10,
            edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })],
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
        }),
        plot.composite({
            id: 'card', where: card, channels: { x: { field: 'x' }, y: { field: 'y' } },
            parts: [
                plot.rect({
                    cornerRadius: 6,
                    edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()],
                    channels: { x: { field: 'x' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                }),
                plot.text({ fontSize: 12, channels: { text: { field: 'title' } } }),
            ],
        }),
        plot.link({ table: 'links', curve: 'orthogonal' }),
    ],
});

const indexOf = (el, id) => el.getData().nodes.findIndex((d) => d.id === id);
/** The box a row draws, in the chart's pixels. */
const boxOf = (el, id) => {
    const v = el.scene({ table: 'nodes', index: indexOf(el, id) })
        .filter((s) => s.box && s.type === 'rect')
        .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
    return { x: v.box.x, y: v.box.y, width: v.box.width, height: v.box.height };
};
const expectBox = (got, want) => {
    for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(got[k] - want[k])).toBeLessThan(0.01);
};
/** Press a card's body, move it by (dx, dy) in a few steps, and release. */
async function drag(el, id, dx, dy) {
    const i = indexOf(el, id);
    const node = el.scene({ table: 'nodes', index: i }).find((s) => s.type === 'rect' && s.box);
    const x = node.box.x + 20, y = node.box.y + node.box.height / 2;
    el.emit({ type: 'dragstart', node, x, y });
    for (let k = 1; k <= 4; k++) el.emit({ type: 'drag', node, x: x + (dx * k) / 4, y: y + (dy * k) / 4 });
    el.emit({ type: 'dragend', node, x: x + dx, y: y + dy });
    await tick();
}
const parentOf = (el, id) => (el.getData().nesting.find((r) => r.child === id) || {}).parent;

describe('a card dropped in a fitted column', () => {
    it('moves nothing when dropped where it started', async () => {
        const el = mount(spec());
        await tick();
        const before = Object.fromEntries(['backend', 'auth', 'orders', 'payments', 'clients', 'data'].map((id) => [id, boxOf(el, id)]));
        await drag(el, 'orders', 0, 0);
        await drag(el, 'orders', 6, 4);
        for (const [id, box] of Object.entries(before)) expectBox(boxOf(el, id), box);
    });

    it('snaps a card to its new slot, and its group stays exactly where it was', async () => {
        const el = mount(spec());
        await tick();
        const g = boxOf(el, 'backend');
        const auth = boxOf(el, 'auth');
        const orders = boxOf(el, 'orders');
        await drag(el, 'auth', 0, 60);
        expectBox(boxOf(el, 'backend'), g);
        expectBox(boxOf(el, 'auth'), orders);
        expectBox(boxOf(el, 'orders'), auth);
    });

    it('keeps the top-left of a group a card leaves, and of the group it joins', async () => {
        const el = mount(spec());
        await tick();
        const clients = boxOf(el, 'clients');
        const web = boxOf(el, 'web');
        // Out of its group, onto nothing: the group shrinks from its bottom, and the
        // card left behind takes the top slot.
        await drag(el, 'web', 0, 150);
        expect(parentOf(el, 'web')).toBeUndefined();
        const after = boxOf(el, 'clients');
        expectBox({ ...after, height: clients.height }, clients);
        expect(clients.height - after.height).toBeCloseTo(54, 2);
        expectBox(boxOf(el, 'mobile'), web);

        // Into another group, a little right of its cards: it grows from its
        // top-left, the card snaps into line, and the group it left closes up.
        const data = boxOf(el, 'data');
        const backend = boxOf(el, 'backend');
        const redis = boxOf(el, 'redis');
        await drag(el, 'orders', redis.x - boxOf(el, 'orders').x + 9, 0);
        expect(boxOf(el, 'orders').x).toBeCloseTo(redis.x, 2);
        expect(parentOf(el, 'orders')).toBe('data');
        const d = boxOf(el, 'data');
        expectBox({ ...d, height: data.height }, data);
        expect(d.height - data.height).toBeCloseTo(54, 2);
        const b = boxOf(el, 'backend');
        expectBox({ ...b, height: backend.height }, backend);
        expect(backend.height - b.height).toBeCloseTo(54, 2);
        // No other group moves.
        expectBox(boxOf(el, 'clients'), after);
    });

    it('settles to the same drawing again', async () => {
        const el = mount(spec());
        await tick();
        await drag(el, 'web', 0, 150);
        await drag(el, 'payments', 0, -60);
        const rows = el.getData();
        const boxes = rows.nodes.map((d) => boxOf(el, d.id));
        el.setData(rows);
        await tick();
        rows.nodes.forEach((d, i) => expectBox(boxOf(el, d.id), boxes[i]));
    });
});
