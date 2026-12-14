// @vitest-environment jsdom
// widgets.swimlanes: the lanes, where steps are placed, and a drag across lanes.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const lanes = ['Support', { name: 'Engineering', color: 'blue' }];
const steps = [
    { id: 'report', label: 'Report a bug', lane: 'Support', kind: 'terminal' },
    { id: 'triage', label: 'Triage', lane: 'Support' },
    { id: 'fix', label: 'Fix', lane: 'Engineering' },
    { id: 'ok', label: 'Fixed?', lane: 'QA', kind: 'decision' },
];
const links = [{ source: 'report', target: 'triage' }, { source: 'triage', target: 'fix' }, { source: 'fix', target: 'ok' }];

describe('widgets.swimlanes', () => {
    it('lists the lanes, adds one a step names, and places steps along the flow, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.swimlanes({ question: 'Who does what?', lanes, steps, links }));
            ui.attach(chart, widgets.swimlanes.ui(chart));
            await tick();
            expect(chart.scale('y').domain).toEqual(['Support', 'Engineering', 'QA']);
            const rows = chart.getData().steps;
            const xs = rows.map((d) => d.x);
            expect([...xs].sort((a, b) => a - b)).toEqual(xs);
            expect(rows.map((d) => d.kind)).toEqual(['terminal', 'step', 'step', 'decision']);
        });
        expect(lines).toEqual([]);
    });

    it('runs down the page with direction "down"', async () => {
        const chart = mount(widgets.swimlanes({ lanes, steps, links, direction: 'down' }));
        await tick();
        expect(chart.scale('x').domain).toEqual(['Support', 'Engineering', 'QA']);
        const ys = chart.getData().steps.map((d) => d.y);
        expect([...ys].sort((a, b) => b - a)).toEqual(ys);
    });

    it('hands a step to another lane with a drag across', async () => {
        const chart = mount(widgets.swimlanes({ lanes, steps, links }));
        await tick();
        const b = chart.scene({ mark: 'step' }).find((v) => v.datum && v.datum.id === 'triage').box;
        const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        const to = { x: from.x, y: chart.scale('y').encode('Engineering') };
        chart.emit({ type: 'dragstart', ...from });
        chart.emit({ type: 'drag', ...to });
        chart.emit({ type: 'dragend', ...to });
        await wait(260);
        expect(chart.getData().steps.find((d) => d.id === 'triage').lane).toBe('Engineering');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'swimlanes', lanes, steps, links } });
        expect(spec.data.steps).toHaveLength(4);
    });
});
