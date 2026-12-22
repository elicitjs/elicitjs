// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { compile, edit, plot, widgets } from '../src/index.ts';
import { mount, tick } from './helpers.js';

const budget = () => widgets.allocation({
    question: 'Budget?', options: ['Housing', 'Food', 'Travel', 'Savings'],
    labels: true, value: [40, 20, 20, 20], step: 1,
});
const items = chart => chart.semantics().groups[0].items;

describe('chart.semantics()', () => {
    it('describes one object per category and the same actions across renderers', async () => {
        const svg = mount(budget());
        const canvas = mount({ ...budget(), renderer: 'canvas' });
        await tick();
        const view = svg.semantics();
        expect(canvas.semantics()).toEqual(view);
        expect(view.label).toBe('Budget?');
        expect(view.groups[0].summary).toContainEqual({ field: 'share', total: 100, min: 20, max: 40 });
        for (const chart of [svg, canvas]) {
            const rows = items(chart);
            expect(rows.map(i => i.label)).toEqual(['Housing', 'Food', 'Travel', 'Savings']);
            expect(rows[0].actions).toHaveLength(1);
            const [action] = rows[0].actions;
            expect(action).toMatchObject({ name: null, operation: 'set', available: true,
                parameters: [{ channel: 'y', field: 'share', domain: [0, 100] }] });
            const control = chart.control(action);
            expect(control.perform(50)).toEqual({ status: 'accepted', requested: 50, applied: 50 });
            expect(chart.getData().map(d => d.share)).toEqual([50, 17, 17, 16]);
            expect(control.perform(50).status).toBe('unchanged');
            chart.undo();
            expect(chart.getData().map(d => d.share)).toEqual([40, 20, 20, 20]);
            chart.redo();
            expect(items(chart)[0].values.find(v => v.field === 'share').value).toBe(50);
        }
    });
    it('uses JSON labels, units, reading order, selection and visible fields', async () => {
        const chart = mount(compile({
            title: 'Forecast', accessibility: { description: 'Estimate sales', tables: {
                data: { label: 'Years', labelField: 'year', orderBy: 'year', fields: ['year', 'sales'] },
            } },
            schema: { year: 'ordinal', sales: { type: 'quantitative', label: 'Revenue', unit: 'USD' }, secret: 'quantitative' },
            data: [{ year: '2031', sales: 20, secret: 98 }, { year: '2030', sales: 10, secret: 99 }],
            marks: [{ type: 'barY', channels: { x: { field: 'year' }, y: { field: 'sales' } } }],
        }));
        await tick();
        chart.select(1);
        const view = chart.semantics();
        expect(view).toMatchObject({ label: 'Forecast', description: 'Estimate sales', diagnostics: [] });
        expect(view.groups[0].items[0]).toMatchObject({ label: '2030', index: 1, selected: true });
        expect(items(chart)[0].values[1]).toMatchObject({ label: 'Revenue', formattedValue: '10 USD' });
        expect(JSON.stringify(view)).not.toContain('secret');
        view.groups[0].items[0].values[1].value = 999;
        expect(items(chart)[0].values[1].value).toBe(10);
    });
    it('keeps stage and lock gates on unnamed edits', async () => {
        const chart = mount({ ...widgets.allocation({ stage: 1 }), lock: d => d.cat === 'B', stageLabels: ['Look', 'Adjust'] });
        await tick();
        const h = chart.control(items(chart)[0].actions[0]);
        expect(h.perform(45).status).toBe('rejected');
        chart.nextStage();
        expect(chart.semantics().stageLabel).toBe('Adjust');
        expect(items(chart)[1].locked).toBe(true);
        expect(chart.control(items(chart)[1].actions[0]).perform(45).status).toBe('rejected');
        expect(h.perform(45).status).toBe('accepted');
    });
    it('addresses individual placements and follows a declared key across reordering', async () => {
        const move = edit.move();
        const chart = mount({
            schema: { id: { type: 'categorical', key: true }, a: [0, 100], b: [0, 100] },
            data: [{ id: 'A', a: 10, b: 25 }, { id: 'B', a: 15, b: 20 }],
            marks: [plot.point({ channels: { x: { field: 'a', edit: move }, y: { field: 'b', edit: move } } })],
        });
        await tick();
        const [x, y] = chart.edits({ index: 1 });
        expect(x.id).not.toBe(y.id);
        const control = chart.control(y);
        const id = items(chart)[1].id;
        chart.setData(chart.getData().reverse());
        expect(items(chart)[0].id).toBe(id);
        control.set(50);
        expect(chart.getData()[0]).toEqual({ id: 'B', a: 15, b: 50 });
        chart.setData([{ id: 'C', a: 10, b: 15 }]);
        expect(control.perform(30).status).toBe('rejected');
        expect(chart.getData()[0].b).toBe(15);
    });
    it('refuses unkeyed replacements and foreign descriptors', async () => {
        const chart = mount(budget()), other = mount(budget());
        await tick();
        const [action] = chart.edits({ index: 0 });
        const control = chart.control(action);
        chart.setData(chart.getData().slice(1));
        expect(control.perform(20).status).toBe('rejected');
        expect(other.control(action).perform(20).status).toBe('rejected');
    });
    it('offers choice domains before an answer exists and settles through the probe', async () => {
        const single = mount(widgets.likert({ options: ['A', 'B'] }));
        const multi = mount(widgets.multipleChoice({ options: ['A', 'B'], maxChoices: 1 }));
        const slider = mount(widgets.slider({ step: 5 }));
        await tick();
        for (const chart of [single, multi]) {
            const [action] = chart.semantics().actions;
            expect(action.parameters[0].domain).toEqual(['A', 'B']);
            expect(chart.control(action).perform('B').status).toBe('accepted');
            expect(chart.getData()).toEqual([{ choice: 'B' }]);
        }
        expect(multi.control(multi.semantics().actions[0]).perform('A').status).toBe('rejected');
        expect(slider.control(slider.semantics().actions[0]).perform(42)).toMatchObject({ status: 'adjusted', applied: 40 });
    });
});

it('uses one focus stop per waffle count, including zero and row boundaries', async () => {
    const chart = mount({
        schema: { cat: ['A', 'B'], n: [0, 100] },
        data: [{ cat: 'A', n: 10 }, { cat: 'B', n: 0 }],
        marks: [plot.waffleY({ multiple: 10,
            channels: { x: { field: 'cat' }, count: { field: 'n', edit: edit.waffle.fill() } } })],
    });
    await tick();
    const stops = chart.dom().querySelectorAll('[tabindex="0"]');
    expect(stops).toHaveLength(2);
    expect(stops[0].getAttribute('role')).toBe('group');
    expect(stops[0].getAttribute('aria-label')).toContain('n 10');
    stops[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(chart.getData()[0].n).toBe(11);
    const control = chart.control(chart.edits()[0]);
    expect(control.perform(0).applied).toBe(0);
    expect(control.perform(100).applied).toBe(100);
    chart.undo();
    expect(chart.getData()[0].n).toBe(0);
});

it('reads ranking cards by rank and keeps each label with its action', async () => {
    const chart = mount(widgets.ranking({ options: ['Rent', 'Food', 'Travel'] }));
    await tick();
    const first = items(chart)[0];
    expect(first.label).toBe('Rent');
    expect(chart.control(first.actions[0]).perform(2).status).toBe('accepted');
    expect(items(chart).map(d => d.label)).toEqual(['Food', 'Rent', 'Travel']);
    expect(items(chart)[1].id).toBe(first.id);
});

it('keeps hidden rows, context rows and unencoded columns out of the answer', async () => {
    const chart = mount({
        schema: { x: [0, 10], y: [0, 10], secret: 'categorical' },
        data: [{ x: 1, y: 2, secret: 'hidden' }, { x: 2, y: 3, secret: 'private' }, { x: 3, y: 4, secret: 'context' }],
        context: d => d.x === 3,
        marks: [plot.point({ where: d => d.x !== 1, channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    await tick();
    expect(items(chart)).toHaveLength(1);
    expect(items(chart)[0].index).toBe(1);
    expect(JSON.stringify(chart.semantics())).not.toMatch(/hidden|secret|private|context/);
});

it('keeps link endpoints and their referenced table in the reading order', async () => {
    const chart = mount({
        schema: { structure: 'network', tables: {
            nodes: { id: { type: 'categorical', key: true }, x: [0, 100], y: [0, 100] },
            links: { source: 'source', target: 'target' },
        } },
        data: {
            nodes: [{ id: 'A', x: 10, y: 20 }, { id: 'B', x: 80, y: 90 }],
            links: [{ source: 'A', target: 'B' }],
        },
        marks: [plot.link(), plot.node({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    await tick();
    const links = chart.semantics().groups.find(g => g.table === 'links');
    expect(links.items[0].values.map(v => [v.field, v.value, v.references])).toEqual([
        ['source', 'A', { table: 'nodes', field: 'id' }],
        ['target', 'B', { table: 'nodes', field: 'id' }],
    ]);
});

it('reports a click action and keeps the explicit focus ring opt-out', async () => {
    const chart = mount({
        schema: { x: [0, 100], y: [0, 100] }, focusOutline: false,
        data: [{ x: 50, y: 75 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.select()] })],
    });
    await tick();
    const dot = chart.dom().querySelector('circle.mark');
    expect(dot.getAttribute('role')).toBe('button');
    expect(dot.style.outline).toBe('none');
    const [action] = items(chart)[0].actions;
    expect(action.operation).toBe('fire');
    expect(chart.control(action).perform().status).toBe('accepted');
    expect(items(chart)[0].selected).toBe(true);
});
