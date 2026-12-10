// @vitest-environment jsdom
// Diagram and board widgets: the rows they seed, and the controls their UI preset adds.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile, recorder } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const rowsOf = (chart) => chart.getData();

describe('widgets.kanban', () => {
    const columns = [
        { name: 'To do', cards: ['Write survey', 'Recruit'] },
        { name: 'Doing', cards: ['Ethics form'] },
        'Done',
    ];

    it('builds columns holding their cards, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.kanban({ question: 'Where is each task?', columns }));
            ui.attach(chart, widgets.kanban.ui(chart));
            await tick();
            const { nodes, nesting } = rowsOf(chart);
            expect(nodes.filter((d) => d.kind === 'column').map((d) => d.label)).toEqual(['To do', 'Doing', 'Done']);
            expect(nodes.filter((d) => d.kind === 'card')).toHaveLength(3);
            expect(nesting).toEqual([
                { child: 'to-do-1', parent: 'to-do' },
                { child: 'to-do-2', parent: 'to-do' },
                { child: 'doing-1', parent: 'doing' },
            ]);
        });
        expect(lines).toEqual([]);
    });

    it('adds a card inside the column the + belongs to', async () => {
        const chart = mount(widgets.kanban({ columns }));
        await tick();
        const col = chart.scene({ mark: 'column/box' }).find((v) => v.datum.id === 'done');
        chart.control('addCard').emit({ type: 'commit', x: col.center.x, y: col.box.y + col.box.height - 4 });
        await tick();
        const { nodes, nesting } = rowsOf(chart);
        const added = nodes.find((d) => d.kind === 'card' && d.label === 'New card');
        expect(added).toBeTruthy();
        expect(nesting.find((l) => l.child === added.id)?.parent).toBe('done');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'kanban', columns } });
        expect(spec.data.nodes).toHaveLength(6);
    });
});

describe('widgets.dataModel', () => {
    const tables = [
        { name: 'users', fields: [{ name: 'id', type: 'int', key: 'PK' }, 'email'] },
        { name: 'orders', fields: [{ name: 'id', key: 'PK' }, { name: 'user_id', key: 'FK' }] },
    ];
    const relationships = [{ source: 'users.id', target: 'orders.user_id', label: 'places' }];

    it('nests each field in its table and joins fields by "table.field"', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.dataModel({ tables, relationships }));
            ui.attach(chart, widgets.dataModel.ui(chart));
            await tick();
            const { nodes, nesting, links } = rowsOf(chart);
            expect(nodes.filter((d) => d.kind === 'field').map((d) => d.id)).toEqual(['users.id', 'users.email', 'orders.id', 'orders.user_id']);
            expect(nesting.map((l) => l.parent)).toEqual(['users', 'users', 'orders', 'orders']);
            expect(links).toEqual([{ source: 'users.id', target: 'orders.user_id', label: 'places', sourceEnd: 'onlyOne', targetEnd: 'zeroOrMany' }]);
            // The layered layout placed every table.
            for (const d of nodes) expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
        });
        expect(lines).toEqual([]);
    });

    it('adds a field as the last row of the table its + belongs to', async () => {
        const chart = mount(widgets.dataModel({ tables, relationships }));
        await tick();
        const users = chart.scene({ mark: 'table/box' }).find((v) => v.datum.id === 'users');
        chart.control('addField').emit({ type: 'commit', x: users.center.x, y: users.box.y + users.box.height - 3 });
        await tick();
        const { nodes, nesting } = rowsOf(chart);
        const added = nodes.find((d) => d.kind === 'field' && d.name === 'field');
        expect(nesting.find((l) => l.child === added.id)?.parent).toBe('users');
    });
});

describe('widgets.flowchart', () => {
    const steps = [
        { id: 'start', label: 'Start', kind: 'terminal' },
        { id: 'ok', label: 'Ready?', kind: 'decision' },
        'Do it',
    ];
    const links = [{ source: 'start', target: 'ok' }, { source: 'ok', target: 'do-it', label: 'yes' }];

    it('places steps by their links', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.flowchart({ steps, links }));
            ui.attach(chart, widgets.flowchart.ui(chart));
            await tick();
            const rows = rowsOf(chart).steps;
            expect(rows.map((d) => [d.id, d.kind])).toEqual([['start', 'terminal'], ['ok', 'decision'], ['do-it', 'step']]);
            const [start, ok, doIt] = rows.map((d) => d.y);
            expect(start).toBeGreaterThan(ok);
            expect(ok).toBeGreaterThan(doIt);
        });
        expect(lines).toEqual([]);
    });

    it('keeps the positions it is given', async () => {
        const placed = steps.map((s, i) => ({ ...(typeof s === 'string' ? { label: s } : s), x: 20 + i * 30, y: 80 - i * 30 }));
        const chart = mount(widgets.flowchart({ steps: placed, links }));
        await tick();
        expect(rowsOf(chart).steps.map((d) => [d.x, d.y])).toEqual([[20, 80], [50, 50], [80, 20]]);
    });
});

describe('UI presets', () => {
    it('come along with the JSON recorder, so a recorded widget still has its controls', () => {
        const rec = recorder();
        for (const name of ['kanban', 'dataModel', 'flowchart']) expect(rec.widgets[name].ui).toBe(widgets[name].ui);
    });
});
