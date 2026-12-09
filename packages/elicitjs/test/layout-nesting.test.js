// @vitest-environment jsdom
// Lists inside nodes: `stretch` on layout.column / layout.row, and a network layout
// over nested rows (links lifted to the rows it places, containers as blocks, room
// for link labels). Each layout of its own output moves nothing.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit } from '../src/index.js';
import { layered } from '../src/core/graph/layered.js';
import { mount, tick, captureWarnings } from './helpers.js';

// x and y run in pixels (y down); w and h are pixels.
const box = { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w' }, height: { field: 'h' } };
const entity = (d) => d.kind === 'entity';
const field = (d) => d.kind === 'field';

const schema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            kind: { type: 'categorical', domain: ['entity', 'field'] },
            x: { type: 'quantitative', domain: [0, 900] }, y: { type: 'quantitative', domain: [400, 0] },
            w: { type: 'quantitative' }, h: { type: 'quantitative' },
        },
        nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' }, label: { type: 'categorical', open: true } } },
    },
};

/** Three tables of fields; links between fields of different tables. */
const model = ({ labels = false, place = 'new', positions = false } = {}) => {
    const tables = { users: ['id', 'email', 'name'], orders: ['id', 'user_id', 'total', 'placed'], items: ['id', 'order_id', 'sku'] };
    const nodes = [];
    const nesting = [];
    Object.entries(tables).forEach(([t, cols], k) => {
        nodes.push({ id: t, kind: 'entity', x: positions ? 100 + k * 200 : null, y: positions ? 150 : null, w: 60, h: 40 });
        cols.forEach((c, j) => {
            // Natural widths differ; stretch makes them one.
            nodes.push({ id: `${t}.${c}`, kind: 'field', x: null, y: null, w: 60 + 10 * j, h: 20 });
            nesting.push({ child: `${t}.${c}`, parent: t });
        });
    });
    const links = [
        { source: 'users.id', target: 'orders.user_id', label: labels ? 'places many orders' : '' },
        { source: 'orders.id', target: 'items.order_id', label: labels ? 'holds' : '' },
        { source: 'orders.user_id', target: 'orders.id', label: '' },
    ];
    return {
        width: 900, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema,
        data: { nodes, nesting, links },
        marks: [
            plot.rect({ id: 'table', where: entity, channels: box, edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })] }),
            plot.rect({ id: 'row', where: field, channels: box }),
            plot.link({ id: 'rel', table: 'links', channels: { text: { field: 'label' } } }),
        ],
        layout: [
            layout.hierarchy.contain({ where: entity, padding: { top: 24, right: 0, bottom: 0, left: 0 }, fit: true }),
            layout.column({ gap: 0, stretch: true }),
            layout.network.layered({ table: 'links', direction: 'right', where: entity, place, gap: 24, rankGap: 40 }),
        ],
    };
};
const byId = (el) => Object.fromEntries(el.getData().nodes.map((d) => [d.id, d]));
const left = (d) => d.x - d.w / 2;
const right = (d) => d.x + d.w / 2;

describe('layout.column({ stretch })', () => {
    it('makes every row as wide as its fitted container, which fits the widest row', async () => {
        const el = mount(model());
        await tick();
        const r = byId(el);
        for (const [t, widest] of [['users', 80], ['orders', 90], ['items', 80]]) {
            const fields = Object.values(r).filter((d) => d.id.startsWith(`${t}.`));
            for (const f of fields) {
                expect(f.w).toBeCloseTo(widest, 6);
                expect(left(f)).toBeCloseTo(left(r[t]), 6);
                expect(right(f)).toBeCloseTo(right(r[t]), 6);
            }
            expect(r[t].w).toBeCloseTo(widest, 6);
            expect(r[t].h).toBeCloseTo(24 + 20 * fields.length, 6);
        }
    });

    it('stretches to an unfitted container\'s inner width', async () => {
        const spec = model({ positions: true });
        spec.layout = [
            layout.hierarchy.contain({ where: entity, padding: 10, fit: 'y' }),
            layout.column({ gap: 2, stretch: true }),
        ];
        spec.data.nodes.forEach((d) => { if (d.kind === 'entity') d.w = 150; });
        const el = mount(spec);
        await tick();
        const r = byId(el);
        expect(r['users.email'].w).toBeCloseTo(130, 6);
        expect(left(r['users.email'])).toBeCloseTo(left(r.users) + 10, 6);
    });

    it('stretches heights in a row', async () => {
        const spec = model({ positions: true });
        spec.layout = [
            layout.hierarchy.contain({ where: entity, padding: 5, fit: 'x' }),
            layout.row({ gap: 4, stretch: true }),
        ];
        spec.data.nodes.forEach((d) => { if (d.kind === 'entity') d.h = 60; });
        const el = mount(spec);
        await tick();
        expect(byId(el)['orders.total'].h).toBeCloseTo(50, 6);
    });

    it('warns when nothing binds a width it can write', async () => {
        const spec = model({ positions: true });
        spec.marks[1] = plot.point({ id: 'row', where: field, channels: { x: box.x, y: box.y, size: { fn: (d, i) => 4 + (i % 3) } } });
        const lines = await captureWarnings(async () => { mount(spec); await tick(); });
        expect(lines.some((m) => m.includes('ignored-option') && m.includes('stretch: true'))).toBe(true);
    });
});

describe('a network layout over nested rows', () => {
    it('places the tables by the links between their fields, each with its rows', async () => {
        const el = mount(model());
        await tick();
        const r = byId(el);
        // users -> orders -> items, left to right, clear of each other.
        expect(left(r.orders)).toBeGreaterThan(right(r.users));
        expect(left(r.items)).toBeGreaterThan(right(r.orders));
        // Rows sit in their tables.
        for (const t of ['users', 'orders', 'items']) {
            for (const f of Object.values(r).filter((d) => d.id.startsWith(`${t}.`))) {
                expect(f.y - f.h / 2).toBeGreaterThanOrEqual(r[t].y - r[t].h / 2 + 24 - 1e-6);
                expect(f.y + f.h / 2).toBeLessThanOrEqual(r[t].y + r[t].h / 2 + 1e-6);
            }
        }
    });

    it('moves nothing when it runs again on its own output', async () => {
        for (const place of ['new', 'all']) {
            const el = mount(model({ place, labels: true }));
            await tick();
            const first = el.getData().nodes;
            // A commit runs every layout again.
            el.setData({ ...el.getData(), nodes: first.map((d) => ({ ...d })) });
            await tick();
            const again = el.getData().nodes;
            again.forEach((d, i) => {
                for (const k of ['x', 'y', 'w', 'h']) expect(d[k]).toBeCloseTo(first[i][k], 6);
            });
        }
    });

    it('places the top-level rows as blocks when it has no where', async () => {
        const spec = model();
        spec.layout[2] = layout.network.layered({ table: 'links', direction: 'right' });
        const el = mount(spec);
        await tick();
        const r = byId(el);
        expect(left(r.orders)).toBeGreaterThan(right(r.users));
        expect(left(r.items)).toBeGreaterThan(right(r.orders));
    });

    it('lifts no link in a chart that draws no containers', async () => {
        const spec = model({ place: 'all' });
        // The tree is only data here: no contain layout, no column.
        spec.layout = [layout.network.layered({ table: 'links', direction: 'right', where: entity, place: 'all' })];
        const el = mount(spec);
        await tick();
        const r = byId(el);
        // No link joins two tables, so all three share the first rank.
        expect(r.orders.x).toBeCloseTo(r.users.x, 6);
        expect(r.items.x).toBeCloseTo(r.users.x, 6);
    });

    it('leaves room in a rank gap for the labels of the links across it', async () => {
        const gapOf = async (labels) => {
            const el = mount(model({ labels }));
            await tick();
            const r = byId(el);
            return left(r.orders) - right(r.users);
        };
        const plain = await gapOf(false);
        const labelled = await gapOf(true);
        expect(plain).toBeCloseTo(40, 6);
        expect(labelled).toBeGreaterThan(60);
    });

    it('carries a dragged table\'s rows', async () => {
        const el = mount(model());
        await tick();
        const before = byId(el);
        const t = before.orders;
        const node = el.scene({ mark: 'table', index: 4 })[0];
        expect(node.datum.id).toBe('orders');
        el.emit({ type: 'dragstart', node, x: t.x, y: t.y - t.h / 2 + 6 });
        el.emit({ type: 'drag', node, x: t.x + 30, y: t.y - t.h / 2 + 46 });
        el.emit({ type: 'dragend', node, x: t.x + 30, y: t.y - t.h / 2 + 46 });
        await tick();
        const after = byId(el);
        expect(after.orders.x - before.orders.x).toBeCloseTo(30, 6);
        expect(after['orders.total'].x - before['orders.total'].x).toBeCloseTo(30, 6);
        expect(after['orders.total'].y - before['orders.total'].y).toBeCloseTo(40, 6);
        // The other tables stay.
        expect(after.users.x).toBeCloseTo(before.users.x, 6);
    });
});

describe('layered, pure', () => {
    const boxes = [{ cx: 0, cy: 0, hw: 20, hh: 10 }, { cx: 0, cy: 100, hw: 20, hh: 10 }, { cx: 60, cy: 100, hw: 20, hh: 10 }];
    it('widens a rank gap to fit the longest label in it, plus an arm each side', () => {
        const plain = layered(boxes, [[0, 1], [0, 2]], { rankGap: 30 });
        expect(plain[1].y - plain[0].y).toBeCloseTo(10 + 30 + 10, 6);
        const tall = layered(boxes, [[0, 1], [0, 2]], { rankGap: 30, labels: [{ w: 40, h: 50 }, null] });
        expect(tall[1].y - tall[0].y).toBeCloseTo(10 + 50 + 16 + 10, 6);
    });
    it('keeps labels on links side by side a gap apart', () => {
        const pts = layered(boxes, [[0, 1], [0, 2]], { gap: 10, labels: [{ w: 100, h: 12 }, { w: 100, h: 12 }] });
        // The two targets sit at least a label's width (plus gap) apart, so the labels clear.
        expect(Math.abs(pts[2].x - pts[1].x)).toBeGreaterThanOrEqual(110 - 1e-6);
    });

    // The flowchart on /diagrams: a spine with two side branches and a loop back.
    const ids = ['start', 'stock', 'supplier', 'pack', 'address', 'contact', 'ship', 'end'];
    const drawn = { start: [0, 0], stock: [0, 90], supplier: [240, 90], pack: [0, 200], address: [0, 300], contact: [240, 300], ship: [0, 400], end: [0, 480] };
    const flow = [['start', 'stock'], ['stock', 'pack'], ['stock', 'supplier'], ['supplier', 'pack'], ['pack', 'address'],
        ['address', 'ship'], ['address', 'contact'], ['contact', 'pack'], ['ship', 'end']].map(([a, b]) => [ids.indexOf(a), ids.indexOf(b)]);
    const flowBoxes = ids.map((id) => ({ cx: drawn[id][0], cy: drawn[id][1], hw: 60, hh: 18 }));
    it('keeps a spine drawn straight in one line, the branches off to one side', () => {
        for (const labels of [undefined, flow.map((_, k) => ([1, 2, 5, 6].includes(k) ? { w: 24, h: 14 } : null))]) {
            const pts = layered(flowBoxes, flow, { labels });
            const spine = ['start', 'stock', 'pack', 'address', 'ship', 'end'].map((id) => pts[ids.indexOf(id)].x);
            for (const x of spine) expect(x).toBeCloseTo(spine[0], 6);
            expect(pts[ids.indexOf('supplier')].x).toBeGreaterThan(spine[0]);
            expect(pts[ids.indexOf('contact')].x).toBeGreaterThan(spine[0]);
        }
    });
    it('moves nothing when laid out again from its own drawing', () => {
        const once = layered(flowBoxes, flow);
        const twice = layered(flowBoxes.map((b, i) => ({ ...b, cx: once[i].x, cy: once[i].y })), flow);
        twice.forEach((p, i) => { expect(p.x).toBeCloseTo(once[i].x, 6); expect(p.y).toBeCloseTo(once[i].y, 6); });
    });
    it('centres a node over a diamond it splits into when nothing is drawn yet', () => {
        const box = { cx: 0, cy: 0, hw: 30, hh: 10 };
        const at = [box, { ...box, cx: 7 }, { ...box, cx: 3 }, { ...box, cx: 11 }];
        const pts = layered(at, [[0, 1], [0, 2], [1, 3], [2, 3]]);
        expect(pts[0].x).toBeCloseTo((pts[1].x + pts[2].x) / 2, 6);
        expect(pts[3].x).toBeCloseTo(pts[0].x, 6);
    });
});
