// @vitest-environment jsdom
// Two guards the Diagrams page tripped: dragging a fitted container by its title
// (the size is the box's, not the title's), and click-to-create edits on several
// marks over one table, which a commit-only edit never is.
import { describe, it, expect } from 'vitest';
import { plot, layout, edit } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const group = (d) => d.kind === 'group';
const card = (d) => d.kind === 'card';
const drag = edit.move({ channels: ['x', 'y'], mode: 'relative' });

const schema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            kind: { type: 'categorical', domain: ['group', 'card'] },
            name: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 600] },
            y: { type: 'quantitative', domain: [0, 400] },
            w: { type: 'quantitative', domain: [0, 600], default: 100 },
            h: { type: 'quantitative', domain: [0, 600], default: 30 },
        },
        nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
    },
};
const data = {
    nodes: [
        { id: 'g', kind: 'group', name: 'Group', x: 200, y: 300, w: 120, h: 80 },
        { id: 'a', kind: 'card', name: 'a', w: 100, h: 30 },
    ],
    nesting: [{ child: 'a', parent: 'g' }],
};
const sized = { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } };

describe('dragging a fitted container by its title', () => {
    it('moves it, and does not say the title binds no size', async () => {
        const el = mount({
            width: 600, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema, data,
            layout: [layout.hierarchy.contain({ where: group, padding: { top: 24, right: 10, bottom: 10, left: 10 }, fit: true }), layout.column()],
            marks: [
                plot.rect({ id: 'box', where: group, edits: [drag], channels: sized }),
                plot.text({ id: 'title', where: group, dy: -30, edits: [drag], channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'name' } } }),
                plot.rect({ id: 'card', where: card, channels: sized }),
            ],
        });
        await tick();
        const node = el.scene({ mark: 'title', index: 0 })[0];
        const x0 = el.getData().nodes[0].x;
        const lines = captureWarnings(() => {
            el.emit({ type: 'dragstart', node: { index: 0, featureId: 'title' }, x: node.center.x, y: node.center.y });
            el.emit({ type: 'drag', node: { index: 0, featureId: 'title' }, x: node.center.x + 20, y: node.center.y });
            el.emit({ type: 'dragend', node: { index: 0, featureId: 'title' }, x: node.center.x + 20, y: node.center.y });
        });
        expect(lines.filter((l) => l.includes('`fit`'))).toEqual([]);
        expect(el.getData().nodes[0].x).toBeCloseTo(x0 + 20, 3);
    });
});

describe('creates on several marks over one table', () => {
    const chart = (gesture) => mount({
        width: 600, height: 400, axes: false, schema, data,
        marks: [
            plot.rect({ id: 'box', where: group, edits: [edit.create({ name: 'addGroup', gesture, defaults: { kind: 'group' } })], channels: sized }),
            plot.rect({ id: 'card', where: card, edits: [edit.create({ name: 'addCard', gesture, defaults: { kind: 'card' } })], channels: sized }),
        ],
    });
    const conflicts = (lines) => lines.filter((l) => l.includes('edit-conflict'));

    it('is no conflict when each is commit-only: only its name fires it', async () => {
        const lines = await captureWarnings(async () => { chart('commit'); await tick(); });
        expect(conflicts(lines)).toEqual([]);
    });

    it('still is when a click fires both', async () => {
        const lines = await captureWarnings(async () => { chart('click'); await tick(); });
        expect(conflicts(lines).length).toBe(1);
    });
});
