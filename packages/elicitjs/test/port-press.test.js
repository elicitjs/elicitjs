// @vitest-environment jsdom
// A press on a port that holds a link end. The port's dot starts a new link; the
// end is moved by its handle, reached along the link. So the handle gives way to
// the dot while the port's node is lit, and the link's hit path never reaches over
// the node at a port, wherever the link mark paints.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Elicit, plot, edit, ui } from '../src/index.js';
import { mount, tick, attach } from './helpers.js';
import { flowSpec, fire, frame } from './ui-fixtures.js';

// The UI's linger and frame throttle run on timers: fake them, so a test waits no real time.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); });

const spec = () => ({
    width: 400, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true },
                x: { type: 'quantitative', domain: [0, 400] },
                y: { type: 'quantitative', domain: [0, 200] },
            },
            links: {
                directed: true,
                fields: { source: { type: 'source' }, target: { type: 'target' } },
            },
        },
    },
    data: {
        nodes: [{ id: 'a', x: 80, y: 100 }, { id: 'b', x: 300, y: 100 }],
        links: [{ source: 'a', target: 'b' }],
    },
    marks: [
        plot.rect({
            id: 'box',
            width: 80, height: 40,
            channels: {
                x: { field: 'x', scale: null }, y: { field: 'y', scale: null },
                ports: { value: true, edit: edit.network.connect({ name: 'connect' }) },
            },
        }),
        // After the nodes, so its paths paint over them.
        plot.link({ id: 'wire', table: 'links', edits: [edit.network.rewire({ name: 'rewire' })] }),
    ],
});

const handle = (el, end) => el.scene({ mark: 'wire', index: 0, channel: end })[0];
const port = (el, index, side) => el.scene({ table: 'nodes', index, channel: 'port', side })[0];

describe('a press on a port that holds a link end', () => {
    it('the end handle gives way to the dot while the port\'s node is lit', async () => {
        const el = mount(spec());
        await tick();
        // A selected link shows both handles; the dots stay hidden.
        el.select({ table: 'links', index: 0 });
        await tick();
        expect(handle(el, 'source').visible).toBe(true);
        expect(handle(el, 'target').visible).toBe(true);
        expect(port(el, 1, 'left').visible).toBe(false);
        // The target's node lit too: its dot shows and the handle on it does not.
        el.control('connect', { index: 1, channel: 'port', side: 'left' }).emit({ type: 'pointerover' });
        await tick();
        expect(port(el, 1, 'left').visible).toBe(true);
        expect(handle(el, 'target').center).toEqual(port(el, 1, 'left').center);
        expect(handle(el, 'target').visible).toBe(false);
        expect(handle(el, 'source').visible).toBe(true);
    });

    it('the link\'s hit path ends its round cap on the outline at a port', async () => {
        const el = mount(spec());
        await tick();
        const a = handle(el, 'source').center, b = handle(el, 'target').center;
        // The transparent hit path: its first and last points.
        const hit = [...el.dom().querySelectorAll('path')].find((p) => p.getAttribute('stroke') === 'transparent');
        const nums = hit.getAttribute('d').match(/-?[\d.]+/g).map(Number);
        const first = { x: nums[0], y: nums[1] }, last = { x: nums[nums.length - 2], y: nums[nums.length - 1] };
        const width = +hit.getAttribute('stroke-width');
        // Its round cap reaches the outline and no further into the node; at the
        // target the arrowhead's gap already holds it off.
        expect(Math.hypot(first.x - a.x, first.y - a.y)).toBeCloseTo(width / 2, 3);
        expect(Math.hypot(last.x - b.x, last.y - b.y)).toBeGreaterThanOrEqual(width / 2 - 1e-6);
    });
});

describe('ui.network lights a port through its own mark\'s connect', () => {
    it('a port on a node another mark draws stays lit', async () => {
        const s = flowSpec();
        // Row 0 (kind a) is drawn by its own mark, with its own connect.
        const node = (id, where, connect) => plot.sticker({
            id, where,
            edits: [edit.create({ name: `add-${id}`, gesture: 'commit', defaults: { label: 'New' } })],
            channels: {
                x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' },
                width: { field: 'w', scale: { range: [60, 200] } },
                ports: { value: true, edit: edit.network.connect({ name: connect }) },
            },
        });
        s.marks = [s.marks[0], node('note', (d) => d.kind !== 'a', 'link'), node('first', (d) => d.kind === 'a', 'linkFirst')];
        const el = Elicit(s);
        attach(el);
        await tick();
        ui.attach(el, [ui.network({ edits: { connect: 'link', create: 'add-note' } })]);
        // Row 0's right port holds the seeded link, so it offers to detach it.
        const at = el.scene({ mark: 'first', index: 0, channel: 'port', side: 'right' })[0].center;
        fire(el.dom(), 'pointermove', at);
        await frame();
        expect(el.scene({ mark: 'first', index: 0, channel: 'port', side: 'right' })[0].visible).toBe(true);
    });
});
