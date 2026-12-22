// @vitest-environment jsdom
// Phase 3: actor-attributed changes & history, actor-aware lock predicates,
// true dirty/touched cell tracking, exchange(chart), delta ops, and readiness predicates.
import { describe, it, expect } from 'vitest';
import { Elicit, compile, setWarnings } from '../src/index.ts';
import { exchange } from '../src/agent/index.ts';
import { attach, tick } from './helpers.js';

const SHARES_SPEC = {
    width: 420,
    height: 240,
    title: 'Split 100 points',
    caption: 'Drag a bar.',
    data: [
        { cat: 'A', n: 50 },
        { cat: 'B', n: 50 },
    ],
    schema: {
        cat: { type: 'categorical', domain: ['A', 'B'], key: true },
        n: [0, 100],
    },
    constraints: [{ type: 'maintainSum', total: 100, field: 'n', strategy: 'redistribute' }],
    marks: [{
        type: 'barY',
        channels: {
            x: 'cat',
            y: { field: 'n', edit: { type: 'move', name: 'share' } },
        },
    }],
};

describe('actor attribution and touched tracking on core Dataset/Chart', () => {
    it('passes ChangeInfo { actor, step, source } to change listeners and preserves undo', async () => {
        const chart = Elicit(compile(SHARES_SPEC));
        attach(chart);
        await tick();

        /** @type {Array<{ actor: string, step: number, source: string }>} */
        const events = [];
        chart.on('change', (_data, info) => events.push({ actor: info.actor, step: info.step, source: info.source }));

        chart.set('n', 70, { index: 0 });
        expect(events.at(-1)).toEqual({ actor: 'person', step: 1, source: 'set' });

        chart.set('n', 60, { index: 0, actor: 'agent' });
        expect(events.at(-1)).toEqual({ actor: 'agent', step: 2, source: 'set' });

        expect(chart.undo()).toBe(true);
        expect(events.at(-1)).toMatchObject({ actor: 'agent', source: 'undo' });
        expect(chart.getData()[0].n).toBeCloseTo(70, 4);

        expect(chart.undo()).toBe(true);
        expect(events.at(-1)).toMatchObject({ actor: 'person', source: 'undo' });
        expect(chart.getData()[0].n).toBeCloseTo(50, 4);

        chart.destroy();
    });

    it('tracks touched cells even when returned to seed, and restores on undo', async () => {
        const chart = Elicit(compile(SHARES_SPEC));
        attach(chart);
        await tick();

        expect(chart.getTouched()).toEqual([]);

        // Person moves A from 50 -> 70, then back to 50.
        chart.set('n', 70, { index: 0 });
        expect(chart.getTouched().some((t) => t.key === 'A' && t.fields.includes('n') && t.actor === 'person')).toBe(true);

        chart.set('n', 50, { index: 0 });
        // Still tracked as touched even though value matches seed again!
        expect(chart.getTouched().some((t) => t.key === 'A' && t.fields.includes('n'))).toBe(true);

        // Undo twice returns to initial untouched state.
        chart.undo();
        chart.undo();
        expect(chart.getTouched()).toEqual([]);

        chart.destroy();
    });

    it('enforces actor-aware lock predicates compiled from JSON expr', async () => {
        setWarnings(false);
        const chart = Elicit(compile({
            width: 360,
            height: 220,
            data: [
                { id: 'p1', by: 'person', v: 30 },
                { id: 'a1', by: 'agent', v: 60 },
            ],
            schema: {
                id: { type: 'categorical', domain: ['p1', 'a1'], key: true, open: true },
                by: ['person', 'agent'],
                v: [0, 100],
            },
            lock: { expr: 'datum.by != actor' },
            marks: [{
                type: 'barY',
                channels: {
                    x: 'id',
                    y: { field: 'v', edit: { type: 'move', name: 'val' } },
                },
            }],
        }));
        attach(chart);
        await tick();

        // Person cannot edit agent's row, can edit own row.
        expect(chart.set('v', 80, { index: 1, actor: 'person' })).toBe(false);
        expect(chart.getData()[1].v).toBe(60);
        expect(chart.set('v', 45, { index: 0, actor: 'person' })).toBe(true);
        expect(chart.getData()[0].v).toBe(45);

        // Agent CAN edit its own row, CANNOT edit person's row.
        expect(chart.set('v', 85, { index: 1, actor: 'agent' })).toBe(true);
        expect(chart.getData()[1].v).toBe(85);
        expect(chart.set('v', 10, { index: 0, actor: 'agent' })).toBe(false);
        expect(chart.getData()[0].v).toBe(45);

        // Also works through exchange(chart).apply({ control }) inside an agent transaction.
        const ex = exchange(chart);
        const okAgent = ex.apply({ control: 'val', index: 'a1', set: 75 }, { actor: 'agent' });
        expect(okAgent.ok).toBe(true);
        expect(chart.getData()[1].v).toBeCloseTo(75, 1);

        ex.destroy();
        chart.destroy();
        setWarnings(true);
    });
});

describe('exchange(chart): co-authoring, delta ops, readback and readiness', () => {
    it('supports optimistic concurrency (baseRev), control ops, single-step undo, and true-touched readback', async () => {
        const chart = Elicit(compile(SHARES_SPEC));
        attach(chart);
        await tick();

        const ex = exchange(chart, {
            title: 'Split 100 points',
            chartId: 'c123',
            readiness: {
                requireTouched: ['n'],
                expr: "sum(data, 'n') == 100",
            },
        });

        expect(ex.rev).toBe(0);
        expect(ex.lastActor).toBe('seed');
        expect(ex.readiness().ready).toBe(false);

        const log = [];
        ex.on('change', (ev) => log.push({ rev: ev.rev, actor: ev.actor, ready: ev.readiness.ready }));

        // Person drags A -> 70, then back to 50.
        chart.control('share', 0).set(70);
        chart.control('share', 0).set(50);
        expect(ex.rev).toBe(2);
        expect(ex.readiness().ready).toBe(true);

        // Readback knows A & B were touched by person even though values returned to 50/50.
        const rb = ex.readback({ submitted: true });
        expect(rb.structuredContent.unchanged).toBe(0);

        // Stale write is refused.
        const stale = ex.apply({ control: 'share', index: 'A', set: 80 }, { actor: 'agent', baseRev: 0 });
        expect(stale.ok).toBe(false);
        expect(stale.stale).toBe(true);
        expect(chart.getData()[0].n).toBeCloseTo(50, 2);

        // Fresh write succeeds at current rev, tagged as agent.
        const fresh = ex.apply({ control: 'share', index: 'A', set: 80 }, { actor: 'agent', baseRev: ex.rev });
        expect(fresh.ok).toBe(true);
        expect(fresh.stale).toBe(false);
        expect(ex.lastActor).toBe('agent');
        expect(chart.getData()[0].n).toBeCloseTo(80, 1);
        expect(chart.getData()[1].n).toBeCloseTo(20, 1);

        // Undo reverts the agent edit while keeping the person's prior undo history intact.
        expect(chart.undo()).toBe(true);
        expect(chart.getData()[0].n).toBeCloseTo(50, 1);
        expect(chart.canUndo()).toBe(true);

        // Events captured actor attribution cleanly.
        expect(log.some((e) => e.actor === 'person')).toBe(true);
        expect(log.some((e) => e.actor === 'agent')).toBe(true);

        ex.destroy();
        chart.destroy();
    });

    it('applies multi-table add/set/remove delta ops atomically as one undo step and enforces refs', async () => {
        const chart = Elicit(compile({
            width: 480,
            height: 300,
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        x: [0, 100],
                        y: [0, 100],
                    },
                    links: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                    },
                },
            },
            data: {
                nodes: [
                    { id: 'a', label: 'Alpha', x: 20, y: 50 },
                    { id: 'b', label: 'Beta', x: 80, y: 50 },
                ],
                links: [{ source: 'a', target: 'b' }],
            },
            marks: [
                { type: 'link' },
                { type: 'node', channels: { x: 'x', y: 'y', text: 'label' } },
            ],
        }));
        attach(chart);
        await tick();

        const ex = exchange(chart, {
            readiness: { minRows: { nodes: 3, links: 2 } },
        });
        expect(ex.readiness().ready).toBe(false);

        // Agent adds node 'c', renames 'b', and connects 'b' -> 'c' in ONE atomic undoable turn.
        const res = ex.apply([
            { op: 'add', table: 'nodes', row: { id: 'c', label: 'Gamma', x: 50, y: 80 } },
            { op: 'set', table: 'nodes', key: 'b', values: { label: 'Beta (updated)' } },
            { op: 'add', table: 'links', row: { source: 'b', target: 'c' } },
        ], { actor: 'agent', baseRev: ex.rev });

        expect(res.ok).toBe(true);
        expect(res.applied).toBe(3);
        expect(ex.readiness().ready).toBe(true);
        expect(chart.getData().nodes).toHaveLength(3);
        expect(chart.getData().nodes[1].label).toBe('Beta (updated)');
        expect(chart.getData().links).toHaveLength(2);

        // Single undo reverts all 3 ops at once!
        expect(chart.undo()).toBe(true);
        expect(chart.getData().nodes).toHaveLength(2);
        expect(chart.getData().nodes[1].label).toBe('Beta');
        expect(chart.getData().links).toHaveLength(1);

        // Removing a node drops its dangling links via enforceRefs.
        const rem = ex.apply({ op: 'remove', table: 'nodes', key: 'b' }, { actor: 'agent' });
        expect(rem.ok).toBe(true);
        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['a']);
        expect(chart.getData().links).toEqual([]);

        ex.destroy();
        chart.destroy();
    });

    it('describes commit actions for host-rendered toolbars', async () => {
        const chart = Elicit(compile({
            widget: { type: 'causalMap', question: 'Causes', factors: ['A', 'B'], links: [] },
        }));
        attach(chart);
        await tick();

        const ex = exchange(chart);
        const desc = ex.describe();
        expect(desc.tables).toContain('factors');
        expect(desc.actions.some((a) => a.name === 'addFactor')).toBe(true);
        expect(desc.actions.some((a) => a.name === 'removeFactor')).toBe(true);

        ex.destroy();
        chart.destroy();
    });

    it('wraps a ChartGroup from Elicit.charts(), tags edits by chart id, and routes control ops to the matching chart', async () => {
        const group = Elicit.charts(compile({
            schema: {
                cat: { type: 'categorical', key: true, domain: ['A', 'B'] },
                cost: { type: 'quantitative', domain: [0, 100] },
                impact: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { cat: 'A', cost: 40, impact: 50 },
                { cat: 'B', cost: 60, impact: 70 },
            ],
            charts: [
                {
                    id: 'cost-bars',
                    marks: [{ type: 'bar', channels: { x: 'cat', y: { field: 'cost', edit: { type: 'move', name: 'setCost' } } } }],
                },
                {
                    id: 'impact-dots',
                    marks: [{ type: 'point', channels: { x: 'cost', y: { field: 'impact', edit: { type: 'move', name: 'setImpact' } } } }],
                },
            ],
        }));
        for (const c of Object.values(group.charts)) attach(c);
        await tick();

        const ex = exchange(group, { title: 'Cost vs impact' });
        const desc = ex.describe();
        expect(desc.charts).toEqual(['cost-bars', 'impact-dots']);
        expect(desc.edits.some((e) => e.name === 'setCost' && e.chart === 'cost-bars')).toBe(true);
        expect(desc.edits.some((e) => e.name === 'setImpact' && e.chart === 'impact-dots')).toBe(true);

        const res = ex.apply([
            { control: 'setCost', chart: 'cost-bars', index: 'A', set: 55 },
            { control: 'setImpact', index: 'B', set: 85 },
        ], { actor: 'agent', baseRev: ex.rev });
        expect(res.ok).toBe(true);
        expect(res.applied).toBe(2);
        expect(group.dataset.getData()[0].cost).toBeCloseTo(55, 5);
        expect(group.dataset.getData()[1].impact).toBeCloseTo(85, 5);
        expect(ex.readback().content[0].text).toMatch(/row "A": cost 40 → 55/);

        ex.destroy();
        group.destroy();
    });

    it('describes and runs create, remove, discrete set, and lock-gated selection actions on a custom mark spec', async () => {
        setWarnings(false);
        const spec = {
            width: 480,
            height: 300,
            title: 'Project risks',
            schema: {
                id: { type: 'categorical', key: true, open: true },
                label: { type: 'categorical', open: true },
                likelihood: [0, 100],
                impact: [0, 100],
                severity: { type: 'categorical', domain: ['low', 'medium', 'high'] },
                by: ['person', 'agent'],
            },
            data: [
                { id: 'r1', label: 'Locked risk', likelihood: 30, impact: 40, severity: 'low', by: 'agent' },
            ],
            lock: { expr: 'datum.by != actor' },
            marks: [{
                type: 'point',
                channels: {
                    x: { field: 'likelihood', edit: { type: 'move' } },
                    y: { field: 'impact', edit: { type: 'move' } },
                    fill: { field: 'severity', edit: { type: 'set', name: 'setSeverity', gesture: 'commit' } },
                },
                edits: [
                    { type: 'select' },
                    { type: 'editText', name: 'inlineLabel' },
                    {
                        type: 'create',
                        name: 'addRisk',
                        gesture: 'commit',
                        defaults: { label: 'New risk', severity: 'medium', by: 'person' },
                    },
                    { type: 'remove', name: 'removeRisk', gesture: 'commit' },
                ],
            }],
        };

        const chart = Elicit(compile(spec));
        attach(chart);
        await tick();

        const ex = exchange(chart, { spec });
        const initial = ex.describe();

        // editText is excluded from host toolbar actions.
        expect(initial.actions.some((a) => a.name === 'inlineLabel')).toBe(false);

        const addAct = initial.actions.find((a) => a.name === 'addRisk');
        const remAct = initial.actions.find((a) => a.name === 'removeRisk');
        const setAct = initial.actions.find((a) => a.name === 'setSeverity');
        expect(addAct).toMatchObject({ kind: 'create', label: 'Add risk', scope: 'chart', enabled: true, tone: 'default' });
        expect(remAct).toMatchObject({ kind: 'remove', label: 'Remove risk', scope: 'selection', enabled: false, tone: 'danger', op: null });
        expect(setAct).toMatchObject({ kind: 'set', label: 'Severity', scope: 'selection', enabled: false, choices: ['low', 'medium', 'high'], op: null });

        // Firing the plane create action via apply() places a new row at a free spot without manual x/y.
        const added = ex.apply(addAct.op, { actor: 'person' });
        expect(added.ok).toBe(true);
        expect(chart.getData()).toHaveLength(2);
        expect(chart.getData()[1].label).toBe('New risk');
        expect(chart.getData()[1].severity).toBe('medium');

        // Subscribing to select receives updated action availability.
        const selectEvents = [];
        ex.on('select', (ev) => selectEvents.push(ev));

        // Selecting row 0 (locked by agent) keeps remove & set disabled for the person.
        chart.select(0);
        expect(selectEvents).toHaveLength(1);
        expect(ex.describe().actions.find((a) => a.name === 'removeRisk').enabled).toBe(false);
        expect(ex.describe().actions.find((a) => a.name === 'setSeverity').enabled).toBe(false);

        // Selecting row 1 (owned by person) enables both remove & set with current value and choices.
        chart.select(1);
        const afterSelect = ex.describe();
        const setEnabled = afterSelect.actions.find((a) => a.name === 'setSeverity');
        const remEnabled = afterSelect.actions.find((a) => a.name === 'removeRisk');
        expect(setEnabled).toMatchObject({ enabled: true, selected: 1, value: 'medium', choices: ['low', 'medium', 'high'] });
        expect(remEnabled).toMatchObject({ enabled: true, selected: 1, op: { control: 'removeRisk', index: 1, fire: true } });

        // Applying set updates the cell as person; applying remove deletes row 1; undo reverts cleanly.
        const setRes = ex.apply({ ...setEnabled.op, set: 'high' }, { actor: 'person' });
        expect(setRes.ok).toBe(true);
        expect(chart.getData()[1].severity).toBe('high');

        const remRes = ex.apply(remEnabled.op, { actor: 'person' });
        expect(remRes.ok).toBe(true);
        expect(chart.getData()).toHaveLength(1);

        expect(chart.undo()).toBe(true);
        expect(chart.getData()).toHaveLength(2);
        expect(chart.getData()[1].severity).toBe('high');

        ex.destroy();
        chart.destroy();
        setWarnings(true);
    });

    it('describes stage navigation actions and preserves actor attribution on setStage', async () => {
        const spec = {
            width: 420,
            height: 240,
            stageLabels: ['Draw forecast', 'Refine', 'Done'],
            schema: {
                q: { type: 'categorical', domain: ['Q1', 'Q2'], key: true },
                v: [0, 100],
            },
            data: [
                { q: 'Q1', v: 40 },
                { q: 'Q2', v: 60 },
            ],
            marks: [{
                type: 'barY',
                channels: {
                    x: 'q',
                    y: { field: 'v', edit: { type: 'move', stage: 0 } },
                },
                edits: [{ type: 'move', channels: ['y'], stage: 1 }],
            }],
        };

        const chart = Elicit(compile(spec));
        attach(chart);
        await tick();

        const ex = exchange(chart, { spec });
        const actors = [];
        ex.on('change', (ev) => actors.push({ actor: ev.actor, stage: ev.stage }));

        const d0 = ex.describe();
        expect(d0.stages).toEqual({
            current: 0,
            count: 3,
            labels: ['Draw forecast', 'Refine', 'Done'],
            canPrev: false,
            canNext: true,
        });
        const prev0 = d0.actions.find((a) => a.id === 'stage:prev');
        const next0 = d0.actions.find((a) => a.id === 'stage:next');
        expect(prev0).toMatchObject({ kind: 'stage', enabled: false, op: null });
        expect(next0).toMatchObject({ kind: 'stage', label: 'Next: Refine', enabled: true, tone: 'primary', op: { op: 'setStage', stage: 1 } });

        const step1 = ex.apply(next0.op, { actor: 'person' });
        expect(step1.ok).toBe(true);
        expect(actors.at(-1)).toEqual({ actor: 'person', stage: 1 });
        expect(ex.describe().stages).toMatchObject({ current: 1, canPrev: true, canNext: true });

        const next1 = ex.describe().actions.find((a) => a.id === 'stage:next');
        expect(next1.label).toBe('Next: Done');
        ex.apply(next1.op, { actor: 'agent' });
        expect(actors.at(-1)).toEqual({ actor: 'agent', stage: 2 });
        expect(ex.describe().stages).toMatchObject({ current: 2, canPrev: true, canNext: false });

        ex.destroy();
        chart.destroy();
    });
});
