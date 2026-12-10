// @vitest-environment jsdom
// `place` on a network layout, driven by a drag: under place: 'all' a drop re-lays
// every row in the same undo step; under place: 'new' nothing but the dragged row moves.
// The charts are the /marks/network/layouts examples.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit } from '../src/index.js';
import { mount, tick } from './helpers.js';

const fields = {
    id: { type: 'categorical', key: true, open: true },
    label: { type: 'categorical', open: true },
    x: { type: 'quantitative', domain: [0, 100] },
    y: { type: 'quantitative', domain: [0, 100] },
};
const frame = { margins: { top: 16, right: 16, bottom: 16, left: 16 }, axes: false, motion: false };
const sticker = () => plot.sticker({
    cornerRadius: 8,
    channels: {
        x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
        y: { field: 'y' },
        text: { field: 'label' },
    },
});

/** Drag a node by its label from its centre to `to` (chart pixels). */
async function dragTo(el, table, id, to) {
    const i = el.getData()[table].findIndex((d) => d.id === id);
    const node = el.scene({ table, index: i }).find((v) => v.box && v.type !== 'text');
    const from = node.center;
    el.emit({ type: 'dragstart', node, ...from });
    for (let k = 1; k <= 6; k++) el.emit({ type: 'drag', node, x: from.x + (to.x - from.x) * k / 6, y: from.y + (to.y - from.y) * k / 6 });
    el.emit({ type: 'dragend', node, ...to });
    await tick();
}
const centreOf = (el, table, id) => el.scene({ table, index: el.getData()[table].findIndex((d) => d.id === id) }).find((v) => v.box && v.type !== 'text').center;
const rowsOf = (el, table) => Object.fromEntries(el.getData()[table].map((d) => [d.id, d]));

describe("layout.network.tree with place: 'all'", () => {
    const spec = () => ({
        width: 560, height: 440, ...frame,
        schema: {
            structure: 'network',
            tables: {
                ideas: { role: 'nodes', fields },
                branches: { tree: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        },
        data: {
            ideas: [
                { id: 'trip', label: 'Trip', x: 50, y: 50 },
                { id: 'travel', label: 'Travel', x: 20, y: 80 },
                { id: 'stay', label: 'Stay', x: 80, y: 85 },
                { id: 'acts', label: 'Activities', x: 25, y: 20 },
                { id: 'flights', label: 'Flights', x: 45, y: 90 },
                { id: 'train', label: 'Train', x: 8, y: 55 },
                { id: 'hotel', label: 'Hotel', x: 95, y: 55 },
                { id: 'hike', label: 'Hiking', x: 50, y: 15 },
                { id: 'museum', label: 'Museums', x: 8, y: 8 },
            ],
            branches: [['trip', 'travel'], ['trip', 'stay'], ['trip', 'acts'], ['travel', 'flights'], ['travel', 'train'],
                ['stay', 'hotel'], ['acts', 'hike'], ['acts', 'museum']].map(([source, target]) => ({ source, target })),
        },
        layout: [layout.network.tree({ direction: 'right', gap: 8, place: 'all' })],
        marks: [plot.link({ stroke: '#7D8B99' }), sticker()],
    });

    it('swaps two siblings when one is dropped below the other, and one undo takes back the drop and the re-layout', async () => {
        const el = mount(spec());
        await tick();
        const before = rowsOf(el, 'ideas');
        expect(before.hike.y).toBeGreaterThan(before.museum.y);
        const museum = centreOf(el, 'ideas', 'museum');
        await dragTo(el, 'ideas', 'hike', { x: museum.x, y: museum.y + 40 });
        const after = rowsOf(el, 'ideas');
        expect(after.hike.y).toBeLessThan(after.museum.y);
        expect(after.hike.x).toBeCloseTo(after.museum.x, 2);
        // Re-laid, not left where it was dropped: the parent sits midway between them.
        expect((after.hike.y + after.museum.y) / 2).toBeCloseTo(after.acts.y, 2);
        el.undo();
        const undone = rowsOf(el, 'ideas');
        expect(undone.hike.y).toBe(before.hike.y);
        expect(undone.museum.y).toBe(before.museum.y);
    });
});

describe("layout.network.force with place: 'new'", () => {
    const spec = () => ({
        width: 560, height: 360, ...frame,
        schema: {
            structure: 'network',
            tables: {
                concepts: { role: 'nodes', fields },
                relations: { role: 'links', directed: false, fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        },
        // Three concepts are placed; the rest arrive with no position.
        data: {
            concepts: [
                { id: 'co2', label: 'CO2', x: 50, y: 55 },
                { id: 'temp', label: 'Temperature', x: 75, y: 55 },
                { id: 'emis', label: 'Emissions', x: 25, y: 55 },
                { id: 'energy', label: 'Energy' },
                { id: 'forest', label: 'Forests' },
                { id: 'ocean', label: 'Oceans' },
            ],
            relations: [['energy', 'emis'], ['emis', 'co2'], ['forest', 'co2'], ['co2', 'temp'], ['temp', 'ocean'], ['ocean', 'co2']]
                .map(([source, target]) => ({ source, target })),
        },
        layout: [layout.network.force({ length: 80 })],
        marks: [plot.link({ stroke: '#7D8B99' }), sticker()],
    });

    it('moves the dragged node and nothing else', async () => {
        const el = mount(spec());
        await tick();
        const before = el.getData().concepts;
        const ocean = centreOf(el, 'concepts', 'ocean');
        await dragTo(el, 'concepts', 'forest', { x: ocean.x, y: ocean.y - 60 });
        const after = el.getData().concepts;
        expect(after.find((d) => d.id === 'forest').y).not.toBe(before.find((d) => d.id === 'forest').y);
        const others = after.filter((d, i) => d.id !== 'forest' && (d.x !== before[i].x || d.y !== before[i].y));
        expect(others.map((d) => d.id)).toEqual([]);
    });
});
