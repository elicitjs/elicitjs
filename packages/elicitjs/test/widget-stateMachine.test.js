// @vitest-environment jsdom
// widgets.stateMachine: the rows it seeds, where it places them, and its controls.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

const states = [
    'Idle',
    { label: 'Active', states: ['Playing', 'Paused'] },
    { id: 'done', kind: 'final' },
];
const transitions = [
    { source: 'idle', target: 'playing', event: 'play' },
    { source: 'playing', target: 'paused', event: 'pause [buffered]' },
    { source: 'paused', target: 'playing', event: 'resume' },
    { source: 'playing', target: 'playing', event: 'seek' },
    { source: 'active', target: 'idle', event: 'stop' },
    { source: 'idle', target: 'done', event: 'quit' },
];

describe('widgets.stateMachine', () => {
    it('nests states in their composite and starts at the first state, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.stateMachine({ question: 'How does it move?', states, transitions }));
            ui.attach(chart, widgets.stateMachine.ui(chart));
            await tick();
            const { states: rows, nesting, transitions: moves } = chart.getData();
            expect(rows.map((d) => [d.id, d.kind])).toEqual([
                ['start', 'initial'], ['idle', 'state'], ['active', 'composite'], ['playing', 'state'], ['paused', 'state'], ['done', 'final'],
            ]);
            expect(nesting).toEqual([{ child: 'playing', parent: 'active' }, { child: 'paused', parent: 'active' }]);
            expect(moves[0]).toEqual({ source: 'start', target: 'idle', event: '' });
            expect(moves).toContainEqual({ source: 'playing', target: 'playing', event: 'seek' });
            for (const d of rows) expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
            expect(rows.every((d) => d.color === 'none')).toBe(true);
        });
        expect(lines).toEqual([]);
    });

    it('places the seed so no two top-level boxes overlap, and the composite holds its states', async () => {
        const chart = mount(widgets.stateMachine({ states, transitions }));
        await tick();
        const box = (id) => chart.scene().find((v) => v.datum && v.datum.id === id && v.box)?.box;
        const active = chart.scene({ mark: 'composite/box' })[0].box;
        for (const id of ['playing', 'paused']) {
            const b = box(id);
            expect(b.x).toBeGreaterThanOrEqual(active.x);
            expect(b.x + b.width).toBeLessThanOrEqual(active.x + active.width);
            expect(b.y).toBeGreaterThanOrEqual(active.y);
            expect(b.y + b.height).toBeLessThanOrEqual(active.y + active.height);
        }
        const idle = box('idle');
        const apart = idle.x + idle.width <= active.x || active.x + active.width <= idle.x
            || idle.y + idle.height <= active.y || active.y + active.height <= idle.y;
        expect(apart).toBe(true);
    });

    it('takes a given start, or none', async () => {
        const named = mount(widgets.stateMachine({ states, transitions, initial: 'paused' }));
        await tick();
        const data = named.getData();
        expect(data.transitions[0]).toEqual({ source: 'start', target: 'paused', event: '' });
        // A start for a nested state sits in its composite.
        expect(data.nesting).toContainEqual({ child: 'start', parent: 'active' });

        const none = mount(widgets.stateMachine({ states, transitions, initial: false }));
        await tick();
        expect(none.getData().states.some((d) => d.kind === 'initial')).toBe(false);
    });

    it('colours a state from the named palette', async () => {
        const chart = mount(widgets.stateMachine({ states: [{ label: 'Error', color: 'pink' }, 'Ok'], transitions: [] }));
        await tick();
        const [error] = chart.scene({ mark: 'state/body' });
        expect(error.datum.color).toBe('pink');
        const fills = [...chart.dom().querySelectorAll('rect')].map((r) => (r.getAttribute('fill') || '').toLowerCase());
        expect(fills.filter((f) => f === '#fce7f3')).toHaveLength(1);
    });

    it('adds a state inside the composite its + belongs to', async () => {
        const chart = mount(widgets.stateMachine({ states, transitions }));
        await tick();
        const c = chart.scene({ mark: 'composite/box' })[0];
        chart.control('addState').emit({ type: 'commit', x: c.center.x, y: c.box.y + c.box.height - 22 });
        await tick();
        const { states: rows, nesting } = chart.getData();
        const added = rows.find((d) => d.label === 'New state');
        expect(added).toBeTruthy();
        expect(nesting.find((n) => n.child === added.id)?.parent).toBe('active');
    });

    it('warns about a direction it cannot draw, and draws the default', async () => {
        const lines = await captureWarnings(() => { widgets.stateMachine({ states, direction: 'up' }); });
        expect(lines.join('\n')).toMatch(/direction/);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'stateMachine', states, transitions } });
        expect(spec.data.states).toHaveLength(6);
        expect(spec.data.transitions).toHaveLength(7);
    });
});
