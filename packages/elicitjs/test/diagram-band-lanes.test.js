// @vitest-environment jsdom
// Swimlanes on a band scale (the Diagrams page): the lane is a column on a band y.
// A step dropped on another band takes that lane and sits on its line, the steps of
// a lane keep apart (constraints.spacing by series), and a step made at a point takes
// the lane under it.
import { describe, it, expect } from 'vitest';
import { plot, edit, constraints } from '../src/index.js';
import { mount, tick } from './helpers.js';

const spec = () => ({
    width: 600, height: 300, margins: { top: 12, right: 12, bottom: 12, left: 100 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                label: { type: 'categorical', open: true },
                lane: { type: 'categorical', domain: ['Customer', 'Support', 'Engineering'] },
                x: { type: 'quantitative', domain: [0, 100] },
            },
            flows: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        nodes: [
            { id: 'report', label: 'Report a bug', lane: 'Customer', x: 10 },
            { id: 'triage', label: 'Triage', lane: 'Support', x: 30 },
            { id: 'fix', label: 'Fix and test', lane: 'Engineering', x: 50 },
            { id: 'tell', label: 'Tell the customer', lane: 'Support', x: 70 },
            { id: 'confirm', label: 'Confirm the fix', lane: 'Customer', x: 90 },
        ],
        flows: [['report', 'triage'], ['triage', 'fix'], ['fix', 'tell'], ['tell', 'confirm']].map(([source, target]) => ({ source, target })),
    },
    constraints: [constraints.spacing({ field: 'x', min: 20, series: 'lane' })],
    marks: [
        plot.sticker({
            id: 'step', fontSize: 11, padding: 8, minWidth: 84, maxWidth: 84, minHeight: 44,
            edits: [
                edit.move({ channels: ['x', 'y'], mode: 'relative' }),
                edit.create({ name: 'addStep', gesture: 'commit', defaults: { label: 'New step' } }),
            ],
            channels: {
                x: { field: 'x' },
                y: { field: 'lane', scale: { padding: 0, reverse: true } },
                text: { field: 'label' },
            },
        }),
        plot.link({ id: 'flow', table: 'flows', curve: 'orthogonal' }),
    ],
});

const shapeOf = (el, i) => el.scene({ table: 'nodes', index: i }).find((v) => v.box && v.type !== 'text');

describe('swimlanes on a band scale', () => {
    it('a step dropped on another lane takes it, sits on its line, and keeps apart from the steps there', async () => {
        const el = mount(spec());
        await tick();
        const node = shapeOf(el, 2);
        const from = node.center;
        const triage = shapeOf(el, 1).center;
        const to = { x: triage.x + 20, y: triage.y + 6 };
        el.emit({ type: 'dragstart', node, ...from });
        for (let k = 1; k <= 6; k++) el.emit({ type: 'drag', node, x: from.x + (to.x - from.x) * k / 6, y: from.y + (to.y - from.y) * k / 6 });
        el.emit({ type: 'dragend', node, ...to });
        await tick();
        const rows = el.getData().nodes;
        expect(rows[2].lane).toBe('Support');
        expect(Math.abs(shapeOf(el, 2).center.y - triage.y)).toBeLessThan(1.5);
        expect(Math.abs(rows[2].x - rows[1].x)).toBeGreaterThanOrEqual(20 - 1e-6);
        expect(Math.abs(rows[2].x - rows[3].x)).toBeGreaterThanOrEqual(20 - 1e-6);
    });

    it('a step made at a point takes the lane under it', async () => {
        const el = mount(spec());
        await tick();
        const report = shapeOf(el, 0).box;
        el.control('addStep').emit({ type: 'commit', x: report.x + report.width + 60, y: report.y + report.height / 2 });
        await tick();
        const rows = el.getData().nodes;
        expect(rows).toHaveLength(6);
        expect(rows[5]).toMatchObject({ lane: 'Customer', label: 'New step' });
    });
});
