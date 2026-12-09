// @vitest-environment jsdom
// Swimlanes: a link from a step in the first lane to a step in the third crosses the
// lane between them, which holds neither end, keeping off the step in it and inside
// the plot. No lane spans less than the plot, so there is no way round. An empty lane
// is crossed too, where the chart says which rows may hold others.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit, constraints } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const lane = (d) => d.kind === 'lane';
const step = (d) => d.kind === 'step';
const spec = (extra = {}) => ({
    ...base(),
    ...extra,
});
const base = () => ({
    width: 600, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true },
                kind: { type: 'categorical', domain: ['lane', 'step'] },
                x: { type: 'quantitative', domain: [0, 600] }, y: { type: 'quantitative', domain: [0, 300] },
                w: { type: 'quantitative' }, h: { type: 'quantitative' },
            },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
            flows: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        nodes: [
            { id: 'l1', kind: 'lane', x: 300, y: 50, w: 600, h: 100 },
            { id: 'l2', kind: 'lane', x: 300, y: 150, w: 600, h: 100 },
            { id: 'l3', kind: 'lane', x: 300, y: 250, w: 600, h: 100 },
            { id: 'a', kind: 'step', x: 100, y: 50, w: 80, h: 40 },
            { id: 'b', kind: 'step', x: 300, y: 150, w: 80, h: 40 },
            { id: 'c', kind: 'step', x: 500, y: 250, w: 80, h: 40 },
        ],
        nesting: [{ child: 'a', parent: 'l1' }, { child: 'b', parent: 'l2' }, { child: 'c', parent: 'l3' }],
        flows: [{ source: 'a', target: 'c' }],
    },
    layout: [layout.hierarchy.contain({ padding: 4 })],
    marks: [
        plot.rect({ id: 'lane', where: lane, channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } } }),
        plot.rect({
            id: 'step', where: step, edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })],
            channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
        }),
        plot.link({ id: 'flow', table: 'flows', curve: 'orthogonal' }),
    ],
});

const through = (route, b) => route.slice(1).some((q, i) => {
    const p = route[i];
    return Math.min(p[0], q[0]) < b.x + b.width && Math.max(p[0], q[0]) > b.x
        && Math.min(p[1], q[1]) < b.y + b.height && Math.max(p[1], q[1]) > b.y;
});

const inPlot = (route) => {
    for (const [x, y] of route) {
        expect(x).toBeGreaterThanOrEqual(-0.01);
        expect(x).toBeLessThanOrEqual(600.01);
        expect(y).toBeGreaterThanOrEqual(-0.01);
        expect(y).toBeLessThanOrEqual(300.01);
    }
};

describe('a link across a lane that holds neither end', () => {
    it('crosses it, keeps off the step in it, stays in the plot, and says nothing', async () => {
        let el;
        const warnings = captureWarnings(() => { el = mount(spec()); });
        await tick();
        expect(warnings).toEqual([]);
        const line = el.scene({ mark: 'flow', index: 0 }).find((v) => v.route);
        expect(line).toBeTruthy();
        const box = (id) => el.scene({ table: 'nodes', index: el.getData().nodes.findIndex((d) => d.id === id) })
            .find((v) => v.box && v.type === 'rect').box;
        expect(through(line.route, box('l2'))).toBe(true);
        expect(through(line.route, box('b'))).toBe(false);
        inPlot(line.route);
    });

    it('crosses it when it is empty, where the chart says a lane may hold steps', async () => {
        const emptied = base();
        emptied.data.nodes = emptied.data.nodes.filter((d) => d.id !== 'b');
        emptied.data.nesting = emptied.data.nesting.filter((r) => r.child !== 'b');
        let el;
        const warnings = captureWarnings(() => {
            el = mount({ ...emptied, constraints: [constraints.contain({ parent: lane, child: step })] });
        });
        await tick();
        expect(warnings).toEqual([]);
        const line = el.scene({ mark: 'flow', index: 0 }).find((v) => v.route);
        const l2 = el.scene({ table: 'nodes', index: 1 }).find((v) => v.box && v.type === 'rect').box;
        expect(through(line.route, l2)).toBe(true);
        inPlot(line.route);
    });
});
