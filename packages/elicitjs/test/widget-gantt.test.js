// @vitest-environment jsdom
// widgets.gantt: the dates it seeds, how a drag moves a task, and its controls.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { seedTasks, pushFollowers, dateOf } from '../src/widgets/gantt.js';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const DAY = 86400000;
const day = (s) => new Date(`${s}T00:00:00Z`);
const tasks = [
    { id: 'plan', label: 'Plan', section: 'Design', start: '2026-03-02', days: 4, progress: 0.5 },
    { id: 'mock', label: 'Mockups', after: 'plan', days: 3 },
    { id: 'build', label: 'Build the app', section: 'Build', after: 'mock', days: 6 },
    { id: 'ship', label: 'Ship', after: 'build', milestone: true },
];

const boxOf = (chart, mark, i) => chart.scene({ mark }).find((v) => v.index === i).box;
const drag = async (chart, from, to) => {
    chart.emit({ type: 'dragstart', x: from.x, y: from.y });
    chart.emit({ type: 'drag', x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    chart.emit({ type: 'drag', x: to.x, y: to.y });
    chart.emit({ type: 'dragend', x: to.x, y: to.y });
    await wait(260);
};
const dates = (chart) => chart.getData().tasks.map((d) => [d.id, d.start.toISOString().slice(0, 10), d.end.toISOString().slice(0, 10)]);

describe('widgets.gantt', () => {
    it('reads dates, runs a task after what it waits for, and keeps the section above', () => {
        expect(dateOf('2026-03-02')).toEqual(day('2026-03-02'));
        expect(dateOf('not a date')).toBe(null);
        const { rows, links } = seedTasks(tasks);
        expect(rows.map((d) => [d.id, d.section, d.start, d.end, d.order])).toEqual([
            ['plan', 'Design', day('2026-03-02'), day('2026-03-06'), 1],
            ['mock', 'Design', day('2026-03-06'), day('2026-03-09'), 2],
            ['build', 'Build', day('2026-03-09'), day('2026-03-15'), 3],
            ['ship', 'Build', day('2026-03-15'), day('2026-03-15'), 4],
        ]);
        expect(rows[3].milestone).toBe(true);
        expect(links).toEqual([{ source: 'plan', target: 'mock' }, { source: 'mock', target: 'build' }, { source: 'build', target: 'ship' }]);
    });

    it('draws a bar per task, a diamond per milestone and a dependency per link, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.gantt({ question: 'When is each part done?', tasks, today: '2026-03-05' }));
            ui.attach(chart, widgets.gantt.ui(chart));
            await tick();
            expect(chart.scene({ mark: 'task/bar' }).map((v) => v.index)).toEqual([0, 1, 2]);
            expect(chart.scene({ mark: 'task/milestone' }).map((v) => v.index)).toEqual([3]);
            expect(new Set(chart.scene({ mark: 'dependency' }).map((v) => v.index)).size).toBe(3);
            // A bar runs from its start to its end.
            const x = chart.scale('x');
            const plan = boxOf(chart, 'task/bar', 0);
            expect(plan.x).toBeCloseTo(x.encode(day('2026-03-02')), 5);
            expect(plan.x + plan.width).toBeCloseTo(x.encode(day('2026-03-06')), 5);
        });
        expect(lines).toEqual([]);
    });

    it('moves a task by whole days, and pushes the tasks after it', async () => {
        const chart = mount(widgets.gantt({ tasks }));
        await tick();
        const x = chart.scale('x');
        const bar = boxOf(chart, 'task/bar', 0);
        const from = { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 };
        // Two days and a bit later.
        const by = x.encode(day('2026-03-04')) - x.encode(day('2026-03-02')) + 3;
        await drag(chart, from, { x: from.x + by, y: from.y });
        expect(dates(chart)).toEqual([
            ['plan', '2026-03-04', '2026-03-08'],
            ['mock', '2026-03-08', '2026-03-11'],
            ['build', '2026-03-11', '2026-03-17'],
            ['ship', '2026-03-17', '2026-03-17'],
        ]);
    });

    it('moves one end with a drag on that edge, never past the other', async () => {
        const chart = mount(widgets.gantt({ tasks }));
        await tick();
        const x = chart.scale('x');
        const edge = boxOf(chart, 'task/end', 2);
        const from = { x: edge.x, y: edge.y + 2 };
        await drag(chart, from, { x: x.encode(day('2026-03-17')), y: from.y });
        expect(dates(chart)[2]).toEqual(['build', '2026-03-09', '2026-03-17']);
        // The milestone after it moves with it.
        expect(dates(chart)[3]).toEqual(['ship', '2026-03-17', '2026-03-17']);
        await drag(chart, { x: x.encode(day('2026-03-17')), y: from.y }, { x: x.encode(day('2026-03-05')), y: from.y });
        const [, start, end] = dates(chart)[2];
        expect(end >= start).toBe(true);
    });

    it('pushes only the tasks after the one that moved', () => {
        const rows = [
            { id: 'a', start: day('2026-01-01'), end: day('2026-01-05') },
            { id: 'b', start: day('2026-01-03'), end: day('2026-01-04') },
            { id: 'c', start: day('2026-01-04'), end: day('2026-01-06') },
        ];
        const out = pushFollowers(rows, [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }], 0);
        expect(out[1].start).toEqual(day('2026-01-05'));
        expect(+out[1].end - +out[1].start).toBe(DAY);
        expect(out[2].start).toEqual(day('2026-01-06'));
        // Moving a follower leaves what it follows where it is.
        expect(pushFollowers(rows, [{ source: 'a', target: 'b' }], 1)).toEqual(rows);
    });

    it('adds a task on the day and in the row you click', async () => {
        const chart = mount(widgets.gantt({ tasks }));
        await tick();
        const x = chart.scale('x');
        const second = boxOf(chart, 'task/bar', 1);
        chart.control('addTask').emit({ type: 'commit', x: x.encode(day('2026-03-10')) + 4, y: second.y + second.height / 2 });
        await tick();
        const rows = chart.getData().tasks;
        const added = rows.find((d) => d.label === 'New task');
        expect(added).toMatchObject({ id: 'task-5', section: 'Design', order: 2, milestone: false });
        expect(added.start).toEqual(day('2026-03-10'));
        expect(rows.find((d) => d.id === 'mock').order).toBe(3);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'gantt', tasks, today: '2026-03-05' } });
        expect(spec.data.tasks).toHaveLength(4);
        expect(spec.data.dependencies).toHaveLength(3);
    });
});
