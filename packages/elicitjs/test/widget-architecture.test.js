// @vitest-environment jsdom
// widgets.architecture: the C4 rows it seeds, where it places them, and its menu.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const nodes = [
    { id: 'user', label: 'User', kind: 'person' },
    { id: 'shop', label: 'Shop', nodes: [{ id: 'web', label: 'Web app', technology: 'React' }, { id: 'db', label: 'Orders', kind: 'database' }] },
    { id: 'pay', label: 'Payments', kind: 'system', external: true },
];
const relationships = [
    { source: 'user', target: 'web', label: 'Uses' },
    { source: 'web', target: 'db', label: 'Reads [SQL]' },
    { source: 'web', target: 'pay' },
];
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('widgets.architecture', () => {
    it('seeds nodes, a boundary that holds its nodes, and relationships, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.architecture({ question: 'How does it fit together?', nodes, relationships }));
            ui.attach(chart, widgets.architecture.ui(chart));
            await tick();
            const data = chart.getData();
            expect(data.nodes.map((d) => [d.id, d.kind])).toEqual([
                ['user', 'person'], ['shop', 'boundary'], ['web', 'container'], ['db', 'database'], ['pay', 'system'],
            ]);
            expect(data.nodes[1].technology).toBe('Software System');
            expect(data.nodes[4].external).toBe(true);
            expect(data.nesting).toEqual([{ child: 'web', parent: 'shop' }, { child: 'db', parent: 'shop' }]);
            expect(data.relationships).toHaveLength(3);
        });
        expect(lines).toEqual([]);
    });

    it('places the seed with the boundary round its nodes and nothing overlapping', async () => {
        const chart = mount(widgets.architecture({ nodes, relationships }));
        await tick();
        const box = (id) => chart.scene().find((v) => v.datum && v.datum.id === id && v.box && v.mark !== 'relationship')?.box;
        const shop = chart.scene({ mark: 'boundary/box' })[0].box;
        for (const id of ['web', 'db']) {
            const b = box(id);
            expect(b.x).toBeGreaterThanOrEqual(shop.x);
            expect(b.y).toBeGreaterThanOrEqual(shop.y);
            expect(b.x + b.width).toBeLessThanOrEqual(shop.x + shop.width);
            expect(b.y + b.height).toBeLessThanOrEqual(shop.y + shop.height);
        }
        expect(overlap(box('user'), shop)).toBe(false);
        expect(overlap(box('pay'), shop)).toBe(false);
    });

    it('warns about a key a node does not read', async () => {
        const lines = await captureWarnings(() => { widgets.architecture({ nodes: [{ label: 'A', tech: 'Go' }] }); });
        expect(lines.join('\n')).toMatch(/tech/);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'architecture', nodes, relationships } });
        expect(spec.data.nodes).toHaveLength(5);
        expect(spec.data.nesting).toHaveLength(2);
    });
});
