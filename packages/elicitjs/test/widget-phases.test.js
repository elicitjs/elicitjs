// @vitest-environment jsdom
// widgets.phases: discrete phases, task movement, reordering, optional links, and dark mode.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
import { seedPhases } from '../src/widgets/phases.ts';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const phases = ['Audit', 'Build', 'Verify'];
const tasks = [
    { id: 'tokens', label: 'Audit tokens', phase: 'Audit', status: 'done' },
    { id: 'cards', label: 'Unify cards', phase: 'Audit', status: 'doing' },
    { id: 'arch', label: 'Build architecture', phase: 'Build', after: 'cards' },
    { id: 'test', label: 'Run tests', phase: 'Verify', after: 'arch' },
];

const boxOf = (chart, mark, i) => chart.scene({ mark }).find((v) => v.index === i).box;
const drag = async (chart, from, to) => {
    chart.emit({ type: 'dragstart', x: from.x, y: from.y });
    chart.emit({ type: 'drag', x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    chart.emit({ type: 'drag', x: to.x, y: to.y });
    chart.emit({ type: 'dragend', x: to.x, y: to.y });
    await wait(260);
};

describe('widgets.phases', () => {
    it('seeds discrete phases, tasks in order, and optional links, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.phases({ question: 'Plan by phase?', phases, tasks }));
            ui.attach(chart, widgets.phases.ui(chart));
            await tick();
            const data = chart.getData();
            expect(chart.scale('x').domain).toEqual(['Audit', 'Build', 'Verify']);
            expect(data.tasks.map((d) => [d.id, d.phase, d.order, d.status])).toEqual([
                ['tokens', 'Audit', 1, 'done'],
                ['cards', 'Audit', 2, 'doing'],
                ['arch', 'Build', 3, 'todo'],
                ['test', 'Verify', 4, 'todo'],
            ]);
            expect(data.links).toEqual([
                { source: 'cards', target: 'arch' },
                { source: 'arch', target: 'test' },
            ]);
        });
        expect(lines).toEqual([]);
    });

    it('works cleanly with no relationships at all and infers unnamed phases', async () => {
        const { phaseNames, rows, links } = seedPhases(['Plan'], [
            'Scope',
            { label: 'Ship', phase: 'Launch' },
        ]);
        expect(phaseNames).toEqual(['Plan', 'Launch']);
        expect(rows.map((d) => [d.label, d.phase])).toEqual([['Scope', 'Plan'], ['Ship', 'Launch']]);
        expect(links).toEqual([]);

        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.phases({ phases: ['Plan', 'Ship'], tasks: ['A', { label: 'B', phase: 'Ship' }] }));
            await tick();
            expect(chart.getData().links).toEqual([]);
            expect(chart.scene({ mark: 'task/bar' })).toHaveLength(2);
        });
        expect(lines).toEqual([]);
    });

    it('moves a task to another phase by dragging horizontally and reorders vertically', async () => {
        const chart = mount(widgets.phases({ phases, tasks }));
        await tick();
        const bar0 = boxOf(chart, 'task/bar', 0);
        const buildX = chart.scale('x').encode('Build');
        await drag(chart, { x: bar0.x + bar0.width / 2, y: bar0.y + bar0.height / 2 }, { x: buildX, y: bar0.y + bar0.height / 2 });
        expect(chart.getData().tasks[0].phase).toBe('Build');

        const barMoved = boxOf(chart, 'task/bar', 0);
        const bar2 = boxOf(chart, 'task/bar', 2);
        await drag(chart, { x: barMoved.x + barMoved.width / 2, y: barMoved.y + barMoved.height / 2 }, { x: barMoved.x + barMoved.width / 2, y: bar2.y + bar2.height / 2 });
        expect(chart.getData().tasks[0].order).toBe(3);
    });

    it('edits a task label inline and renames a phase across every task', async () => {
        const chart = mount(widgets.phases({ phases, tasks }));
        await tick();
        const bar = chart.dom().querySelector('rect.mark');
        bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        const field = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
        expect(field).toBeTruthy();
        field.value = 'Audit dark mode';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.getData().tasks[0].label).toBe('Audit dark mode');

        // Rename phase on top axis
        const header = [...chart.dom().querySelectorAll('text')].find((t) => t.textContent === 'Audit');
        header.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        const phaseField = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
        phaseField.value = 'Discover';
        phaseField.dispatchEvent(new Event('input', { bubbles: true }));
        phaseField.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.scale('x').domain[0]).toBe('Discover');
        expect(chart.getData().tasks[0].phase).toBe('Discover');
        expect(chart.getData().tasks[1].phase).toBe('Discover');
    });

    it('wraps long names on a narrow board and reserves the same space for each status', async () => {
        const label = 'Redesign the architecture for the new billing and notification services';
        const chart = mount(widgets.phases({ phases, width: 480, tasks: [{ label }, 'Check'] }));
        await tick();
        const first = boxOf(chart, 'task/bar', 0);
        const second = boxOf(chart, 'task/bar', 1);
        expect(first.height).toBeGreaterThan(second.height);
        expect(first.y + first.height).toBeLessThan(second.y);
        chart.set('status', 'done', { table: 'tasks', index: 0 });
        await tick();
        expect(boxOf(chart, 'task/bar', 0)).toEqual(first);
    });

    it('grows the board on a long inline edit and restores its size on undo', async () => {
        const chart = mount(widgets.phases({ phases, tasks }));
        await tick();
        const before = chart.dom().style.height;
        const bar = chart.dom().querySelector('rect.mark');
        bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        const field = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
        field.value = 'Review all components for contrast in light mode and dark mode before shipping';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(parseFloat(chart.dom().style.height)).toBeGreaterThan(parseFloat(before));
        expect(boxOf(chart, 'task/bar', 0).height).toBeGreaterThan(boxOf(chart, 'task/bar', 1).height);
        chart.undo();
        await tick();
        expect(chart.dom().style.height).toBe(before);
        expect(chart.getData().tasks[0].label).toBe('Audit tokens');
    });

    it('adds a task in the clicked phase and row, shifting tasks below down', async () => {
        const chart = mount(widgets.phases({ phases, tasks }));
        await tick();
        const second = boxOf(chart, 'task/bar', 1);
        chart.control('addTask').emit({ type: 'commit', x: chart.scale('x').encode('Build'), y: second.y + second.height / 2 });
        await tick();
        const rows = chart.getData().tasks;
        const added = rows.find((d) => d.label === 'New task');
        expect(added).toMatchObject({ phase: 'Build', order: 2, status: 'todo' });
        expect(rows.find((d) => d.id === 'cards').order).toBe(3);
    });

    it('renders cleanly in dark mode and compiles from JSON', async () => {
        const chart = mount(widgets.phases({ phases, tasks, theme: 'dark' }));
        await tick();
        expect(chart.dom().querySelector('svg')).toBeTruthy();
        const spec = compile({ widget: { type: 'phases', phases, tasks } });
        expect(spec.data.tasks).toHaveLength(4);
        expect(spec.data.links).toHaveLength(2);
    });
});
