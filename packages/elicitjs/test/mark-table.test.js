// @vitest-environment jsdom
// `table` on an ordinary mark: a barY drawing, and editing, a network's links table.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { mount, tick } from './helpers.js';

// The schema page's bar of link weights.
const spec = () => ({
    width: 380, height: 220, margins: { top: 20, right: 16, bottom: 34, left: 44 },
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            links: {
                source: { type: 'source' },
                target: { type: 'target' },
                strength: { type: 'quantitative', domain: [0, 1] },
            },
        },
    },
    data: {
        nodes: [{ id: 'a', x: 20, y: 70 }, { id: 'b', x: 70, y: 82 }, { id: 'c', x: 78, y: 26 }],
        links: [
            { source: 'a', target: 'b', strength: 0.9 },
            { source: 'b', target: 'c', strength: 0.3 },
            { source: 'c', target: 'a', strength: 0.6 },
        ],
    },
    marks: [
        plot.barY({
            table: 'links',
            channels: { x: { field: 'source' }, y: { field: 'strength', edit: edit.move({ channels: ['y'] }) } },
        }),
    ],
});

describe('a bar mark on the links table', () => {
    it('draws a bar per link row, and a drag writes the links table only', async () => {
        const el = mount(spec());
        await tick();
        const before = el.getData();
        const bars = el.scene().filter((v) => v.type === 'rect' && v.table === 'links');
        expect(bars).toHaveLength(3);
        const bar = bars.find((v) => v.index === 0);
        const top = { x: bar.center.x, y: bar.box.y + 6 };
        el.emit({ type: 'dragstart', node: bar, x: top.x, y: top.y, rawEvent: {} });
        el.emit({ type: 'drag', node: bar, x: top.x, y: top.y + 40, rawEvent: {} });
        el.emit({ type: 'dragend', node: bar, x: top.x, y: top.y + 40, rawEvent: {} });
        const after = el.getData();
        expect(after.links[0].strength).toBeLessThan(0.9);
        expect(after.links.slice(1)).toEqual(before.links.slice(1));
        expect(after.nodes).toEqual(before.nodes);
    });
});
