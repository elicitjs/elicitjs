// @vitest-environment jsdom
// Precise link ends, as data: where the link mark's side and offset channels name
// fields, `connect` and `rewire` record where on a node's edge an end was dropped.
//
//   a port dot     that side, offset null
//   an edge        the nearest side and the offset of the nearest outline point,
//                  snapped to the middle and the quarter points when close
//   the body       null side, null offset: the end follows `dock`
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { dock } from '../src/plot/linkDock.js';
import { snapOffset } from '../src/edit/network.js';
import { attach, tick } from './helpers.js';

const spec = normalizeSchema({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative', domain: [0, 400] },
            y: { type: 'quantitative', domain: [0, 300] },
        },
        links: {
            role: 'links',
            directed: true,
            fields: {
                source: { type: 'source' },
                target: { type: 'target' },
                fromSide: { type: 'categorical', domain: ['top', 'right', 'bottom', 'left'] },
                toSide: { type: 'categorical', domain: ['top', 'right', 'bottom', 'left'] },
                fromAt: { type: 'quantitative', domain: [-0.5, 0.5] },
                toAt: { type: 'quantitative', domain: [-0.5, 0.5] },
            },
        },
    },
});
// Boxes 80 x 40 about each node's position: b's top runs x 260..340 at y 80.
const nodes = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }, { id: 'c', x: 300, y: 250 }];
const nodeBox = (row) => ({ cx: row.x, cy: row.y, hw: 40, hh: 20 });

function ctxFor(e, { pointer, links = [], session, nodePorts = null, channels, index, node, preview = false, box = nodeBox, scales = {} }) {
    return {
        schemaSpec: spec, tables: { nodes, links }, table: 'links', data: links,
        schema: spec.tables.links.fields,
        datum: index != null ? links[index] : undefined, index, node: node || null,
        pointer, scales, width: 400, height: 300, session,
        nodeBox: box, nodePorts, targetChannels: channels, markChannels: channels || {},
        preview, edit: e, channels: [],
    };
}
const placed = {
    sourceSide: { field: 'fromSide' }, targetSide: { field: 'toSide' },
    sourceOffset: { field: 'fromAt' }, targetOffset: { field: 'toAt' },
};
const sidesOnly = { sourceSide: { field: 'fromSide' }, targetSide: { field: 'toSide' } };
const allPorts = () => ({ top: 'both', right: 'both', bottom: 'both', left: 'both' });

describe('connect: where the target end was dropped', () => {
    const connect = edit.network.connect();
    const drop = (pointer, more = {}) => connect.apply(ctxFor(connect, {
        pointer, session: { fromIndex: 0, fromSide: null }, channels: placed, ...more,
    }));

    it('an edge drop pins the side and the offset of the nearest outline point', () => {
        // 12px right of the top's middle, 3px above it: 0.15 of the side.
        expect(drop({ x: 312, y: 77 }).at(-1)).toMatchObject({ target: 'b', toSide: 'top', toAt: 0.15, fromSide: null, fromAt: null });
        // Just inside the outline counts too.
        expect(drop({ x: 312, y: 83 }).at(-1)).toMatchObject({ toSide: 'top', toAt: 0.15 });
        // Down the right side, a quarter from its middle: clockwise is down.
        expect(drop({ x: 344, y: 111 }).at(-1)).toMatchObject({ toSide: 'right', toAt: 0.25 });
    });

    it('snaps to the middle and the quarter points when close', () => {
        expect(drop({ x: 304, y: 79 }).at(-1).toAt).toBe(0);
        expect(drop({ x: 317, y: 79 }).at(-1).toAt).toBe(0.25);
        expect(drop({ x: 279, y: 79 }).at(-1).toAt).toBe(-0.25);
        // Further off a mark, it keeps the exact place, to a thousandth.
        expect(drop({ x: 309.1, y: 79 }).at(-1).toAt).toBe(0.114);
    });

    it('a body drop writes nulls, and the edge inside stops short of the middle', () => {
        expect(drop({ x: 300, y: 100 }).at(-1)).toMatchObject({ target: 'b', toSide: null, toAt: null });
        // 7px inside: past the edge (6px here: 0.3 of the 20px half-height).
        expect(drop({ x: 312, y: 87 }).at(-1)).toMatchObject({ toSide: null, toAt: null });
    });

    it('a port drop pins the side at the port, offset null', () => {
        expect(drop({ x: 260, y: 100 }, { nodePorts: allPorts }).at(-1)).toMatchObject({ target: 'b', toSide: 'left', toAt: null });
        // Elsewhere on that node's edge, it is an edge drop.
        expect(drop({ x: 312, y: 79 }, { nodePorts: allPorts }).at(-1)).toMatchObject({ toSide: 'top', toAt: 0.15 });
    });

    it('lands only on sides the ports allow', () => {
        const leftIn = () => ({ right: 'out', left: 'in' });
        // By b's top, outside: no side it allows is near, so nothing lands.
        expect(drop({ x: 312, y: 77 }, { nodePorts: leftIn })).toBeUndefined();
        // Inside, by its top: the body.
        expect(drop({ x: 312, y: 83 }, { nodePorts: leftIn }).at(-1)).toMatchObject({ toSide: null, toAt: null });
        // By its left side, below the port: an edge drop there.
        expect(drop({ x: 258, y: 110 }, { nodePorts: leftIn }).at(-1)).toMatchObject({ toSide: 'left', toAt: -0.25 });
    });

    it('records no place without an offset column: an edge drop is a body drop, as before', () => {
        const out = drop({ x: 312, y: 83 }, { channels: sidesOnly }).at(-1);
        expect(out).toMatchObject({ target: 'b', toSide: null });
        // Outside the outline, nothing lands.
        expect(drop({ x: 312, y: 77 }, { channels: sidesOnly })).toBeUndefined();
    });

    it('the preview is the row a release writes', () => {
        const ctx = ctxFor(connect, { pointer: { x: 317, y: 79 }, session: { fromIndex: 0, fromSide: null }, channels: placed, preview: true });
        expect(connect.apply(ctx).at(-1)).toMatchObject({ target: 'b', toSide: 'top', toAt: 0.25 });
    });
});

describe('the threshold is for nodes no mark gives a box', () => {
    const connect = edit.network.connect();
    const px = { encode: (v) => v, invertValue: (v) => v, invertible: true, kind: 'continuous', domain: () => [0, 400], range: () => [0, 400] };
    const drop = (pointer, box) => connect.apply(ctxFor(connect, {
        pointer, session: { fromIndex: 0, fromSide: null }, channels: sidesOnly, box, scales: { x: px, y: px },
    }));

    it('with boxes, a drop lands inside the outline, however large the node', () => {
        const big = (row) => ({ cx: row.x, cy: row.y, hw: 90, hh: 60 });
        expect(drop({ x: 300 + 80, y: 100 + 50 }, big).at(-1)).toMatchObject({ target: 'b' });
        // Outside the outline but near the centre: nothing.
        expect(drop({ x: 300, y: 100 + 25 }, nodeBox)).toBeUndefined();
    });

    it('without a box, the centre within the threshold', () => {
        expect(drop({ x: 300 + 20, y: 100 }, null).at(-1)).toMatchObject({ target: 'b' });
        expect(drop({ x: 300 + 40, y: 100 }, null)).toBeUndefined();
    });
});

describe('rewire: re-placing an end on its own node', () => {
    const rewire = edit.network.rewire();
    const links = [{ source: 'a', target: 'b', fromSide: 'right', toSide: 'left', fromAt: null, toAt: null }];
    const end = { channel: 'target', index: 0 };
    const move = (pointer, more = {}) => rewire.apply(ctxFor(rewire, {
        pointer, links, index: 0, node: end, channels: placed, session: { fromPoint: { x: 260, y: 100 } }, ...more,
    }));

    it('a drop on the same node\'s edge moves the end there', () => {
        expect(move({ x: 300, y: 121 })).toMatchObject({ target: 'b', toSide: 'bottom', toAt: 0 });
        expect(move({ x: 288, y: 121 })).toMatchObject({ toSide: 'bottom', toAt: 0.15 });
    });

    it('a drop on its body makes it automatic again', () => {
        const pinned = [{ ...links[0], toSide: 'top', toAt: 0.25 }];
        expect(move({ x: 300, y: 100 }, { links: pinned })).toMatchObject({ target: 'b', toSide: null, toAt: null });
    });

    it('a press with no travel, or a drop where it already is, writes nothing', () => {
        expect(move({ x: 261, y: 100 })).toBeUndefined();
        const pinned = [{ ...links[0], toSide: 'top', toAt: 0.25 }];
        expect(move({ x: 320, y: 79 }, { links: pinned })).toBeUndefined();
    });

    it('a drop on another node\'s edge re-points the end and places it', () => {
        expect(move({ x: 300, y: 229 })).toMatchObject({ target: 'c', toSide: 'top', toAt: 0 });
    });
});

describe('reverse keeps each node\'s place', () => {
    it('swaps the offsets with the ends', () => {
        const reverse = edit.network.reverse();
        const links = [{ source: 'a', target: 'b', fromSide: 'right', toSide: 'top', fromAt: 0.1, toAt: -0.25 }];
        const out = reverse.apply(ctxFor(reverse, { pointer: { x: 0, y: 0 }, links, index: 0, channels: placed }));
        expect(out).toMatchObject({ source: 'b', target: 'a', fromSide: 'top', toSide: 'right', fromAt: -0.25, toAt: 0.1 });
    });
});

describe('snapOffset', () => {
    it('snaps within 6px, and within a tenth of a short side', () => {
        const box = { cx: 0, cy: 0, hw: 40, hh: 10 };
        expect(snapOffset(box, 'top', 0.07)).toBe(0);          // 5.6px off on an 80px side
        expect(snapOffset(box, 'top', 0.08)).toBe(0.08);
        // The left side is 20px: a tenth is 2px.
        expect(snapOffset(box, 'left', 0.09)).toBe(0);
        expect(snapOffset(box, 'left', 0.14)).toBe(0.14);
        expect(snapOffset(box, 'left', 0.22)).toBe(0.25);
    });
});

// ── Mounted: the end stays where it was put as the node moves ───────────────
describe('a placed end, drawn', () => {
    const chart = () => Elicit({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true }, label: { type: 'categorical', open: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
                links: { role: 'links', directed: true, fields: spec.tables.links.fields },
            },
        },
        data: { nodes: nodes.map((n) => ({ ...n, label: n.id })), links: [] },
        marks: [
            plot.link({ id: 'flow', channels: placed, edits: [edit.network.rewire({ name: 'rewire' })] }),
            plot.rect({
                id: 'box',
                channels: {
                    x: { field: 'x', scale: null, edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                    y: { field: 'y', scale: null },
                    width: { value: 80 }, height: { value: 40 },
                },
                edits: [edit.network.connect({ name: 'link' })],
            }),
        ],
    });
    const endOf = (el) => el.scene({ mark: 'flow', index: 0, channel: 'target' })[0].center;

    it('connect onto an edge, then move the node: the end keeps its place on the side', async () => {
        const el = attach(chart());
        await tick();
        const c = el.control('link', 0);
        c.begin({ x: 100, y: 100 });
        c.emit({ type: 'drag', x: 317, y: 79 });
        c.end();
        expect(el.getData().links[0]).toMatchObject({ source: 'a', target: 'b', toSide: 'top', toAt: 0.25 });
        await tick();
        // On the top, a quarter right of its middle (backed off by any arrowhead).
        const at = dock({ cx: 300, cy: 100, hw: 40, hh: 20 }, { side: 'top', offset: 0.25 }, { x: 0, y: 0 });
        const before = endOf(el);
        expect(Math.hypot(before.x - at.x, before.y - at.y)).toBeLessThan(12);
        // Moved straight right, the end moves with it and stays on its place.
        el.set('x', 330, { table: 'nodes', index: 1 });
        el.set('x', 130, { table: 'nodes', index: 0 });
        await tick();
        expect(endOf(el).x).toBeCloseTo(before.x + 30, 3);
        expect(endOf(el).y).toBeCloseTo(before.y, 3);
    });
});
