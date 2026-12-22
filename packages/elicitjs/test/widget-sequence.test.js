// @vitest-environment jsdom
// widgets.sequence: the rows it seeds, the activations, and its edits.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
import { activations } from '../src/widgets/sequence.ts';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const participants = [{ name: 'User', kind: 'actor' }, 'App', { name: 'DB', kind: 'database' }];
const messages = [
    { source: 'User', target: 'App', label: 'open' },
    { source: 'App', target: 'DB', label: 'read' },
    { source: 'DB', target: 'App', label: 'rows', kind: 'reply' },
    { source: 'App', target: 'App', label: 'render', kind: 'async' },
    { source: 'App', target: 'User', label: 'page', kind: 'reply' },
];

const boxOf = (chart, mark, i) => chart.scene({ mark }).find((v) => v.index === i).box;
const drag = async (chart, from, to) => {
    chart.emit({ type: 'dragstart', x: from.x, y: from.y });
    chart.emit({ type: 'drag', x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    chart.emit({ type: 'drag', x: to.x, y: to.y });
    chart.emit({ type: 'dragend', x: to.x, y: to.y });
    await wait(260);
};

describe('widgets.sequence', () => {
    it('seeds participants and messages in order, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.sequence({ question: 'How does a page load?', participants, messages: [...messages, { source: 'App', target: 'Cache', label: 'warm' }] }));
            ui.attach(chart, widgets.sequence.ui(chart));
            await tick();
            const data = chart.getData();
            // A name only a message uses is added at the right.
            expect(data.participants.map((d) => [d.name, d.kind])).toEqual([
                ['User', 'actor'], ['App', 'participant'], ['DB', 'database'], ['Cache', 'participant'],
            ]);
            expect(data.messages.map((d) => d.order)).toEqual([1, 2, 3, 4, 5, 6]);
            expect(data.messages[2]).toEqual({ source: 'DB', target: 'App', label: 'rows', kind: 'reply', order: 3 });
            expect(chart.scale('x').domain).toEqual(['User', 'App', 'DB', 'Cache']);
        });
        expect(lines).toEqual([]);
    });

    it('draws each message between its lifelines, top to bottom, and a loop for one to itself', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const x = (name) => chart.scale('x').encode(name);
        const open = chart.scene({ mark: 'message/line' }).find((v) => v.index === 0).box;
        expect(open.x).toBeCloseTo(x('User'), 5);
        expect(open.x + open.width).toBeCloseTo(x('App'), 5);
        const ys = [0, 1, 2, 4].map((i) => boxOf(chart, 'message/hit', i).y);
        expect([...ys].sort((a, b) => a - b)).toEqual(ys);
        expect(chart.scene({ mark: 'message/loop' }).map((v) => v.index)).toEqual([3]);
        // The label sits between the two lifelines.
        const label = boxOf(chart, 'message/label', 0);
        expect(label.x + label.width / 2).toBeCloseTo((x('User') + x('App')) / 2, 0);
    });

    it('only draws activation bars when requested', async () => {
        const plain = mount(widgets.sequence({ participants, messages }));
        const detailed = mount(compile({ widget: { type: 'sequence', participants, messages, showActivations: true } }));
        await tick();
        const bars = (chart) => chart.dom().querySelectorAll('rect[width="7"][rx="3.5"]');
        expect(bars(plain)).toHaveLength(0);
        expect(bars(detailed)).toHaveLength(2);
    });

    it('starts an activation at a call and ends it at the reply', () => {
        expect(activations(messages.map((m, i) => ({ kind: 'sync', ...m, order: i + 1 })))).toEqual([
            { name: 'DB', from: 2, to: 3, depth: 0 },
            // App's call is never answered by a reply from App, so it runs to App's last message.
            { name: 'App', from: 1, to: 5, depth: 0 },
        ]);
    });

    it('moves a message down the order with a drag', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const first = boxOf(chart, 'message/hit', 0);
        const third = boxOf(chart, 'message/hit', 2);
        await drag(chart, { x: first.x + first.width / 2, y: first.y + first.height / 2 }, { x: first.x + first.width / 2, y: third.y + third.height / 2 });
        expect(chart.getData().messages.map((d) => [d.label, d.order])).toEqual([
            ['open', 3], ['read', 1], ['rows', 2], ['render', 4], ['page', 5],
        ]);
    });

    it('moves a message end to another lifeline', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const end = boxOf(chart, 'message/target', 0);
        const from = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
        await drag(chart, from, { x: chart.scale('x').encode('DB'), y: from.y });
        expect(chart.getData().messages[0]).toMatchObject({ source: 'User', target: 'DB' });
    });

    it('adds a message where you click, from that lifeline to the next, and moves the rest down', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const second = boxOf(chart, 'message/hit', 1);
        chart.control('addMessage').emit({ type: 'commit', x: chart.scale('x').encode('App'), y: second.y + second.height / 2 });
        await tick();
        const rows = chart.getData().messages;
        expect(rows.find((d) => d.label === 'message')).toEqual({ source: 'App', target: 'DB', label: 'message', kind: 'sync', order: 2 });
        expect(rows.find((d) => d.label === 'read').order).toBe(3);
    });

    it('adds a participant with a name of its own, and reverses a message', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        chart.control('addParticipant').emit({ type: 'commit', x: 10, y: 10 });
        await tick();
        expect(chart.getData().participants.at(-1)).toEqual({ name: 'Participant 4', kind: 'participant', color: 'none' });
        expect(chart.scale('x').domain).toEqual(['User', 'App', 'DB', 'Participant 4']);
        chart.control('reverse', 0).fire();
        await tick();
        expect(chart.getData().messages[0]).toMatchObject({ source: 'App', target: 'User' });
    });

    it('removes a participant and its messages from the card and undoes both', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        expect(chart.dom().textContent).not.toContain('×');
        chart.control('removeParticipant', 2).fire();
        await tick();
        expect(chart.scale('x').domain).toEqual(['User', 'App']);
        expect(chart.getData().messages.map((m) => m.label)).toEqual(['open', 'render', 'page']);
        chart.undo();
        await tick();
        expect(chart.getData().participants).toHaveLength(3);
        expect(chart.getData().messages).toHaveLength(5);
    });

    it('renames a participant from the axis in every row, and draws no + there', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const texts = [...chart.dom().querySelectorAll('text')];
        expect(texts.some((t) => t.textContent === '＋')).toBe(false);
        const label = texts.find((t) => t.textContent === 'App');
        label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        const field = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
        field.value = 'Server';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        const data = chart.getData();
        expect(data.participants.map((d) => d.name)).toEqual(['User', 'Server', 'DB']);
        expect(data.messages[0]).toMatchObject({ source: 'User', target: 'Server' });
    });

    it('keeps lifelines solid, dashes replies meaningfully, and edits message labels inline', async () => {
        const chart = mount(widgets.sequence({ participants, messages }));
        await tick();
        const lifelines = [...chart.dom().querySelectorAll('line')].filter((l) => l.getAttribute('y1') === '-6');
        expect(lifelines.length).toBe(3);
        expect(lifelines.every((l) => !l.getAttribute('stroke-dasharray'))).toBe(true);
        const lines = [...chart.dom().querySelectorAll('line.mark')].filter((l) => l.__data__ && l.__data__.featureId === 'message/line');
        const reply = lines.find((l) => l.__data__.data.kind === 'reply');
        const sync = lines.find((l) => l.__data__.data.kind === 'sync');
        expect(reply.getAttribute('stroke-dasharray')).toBeTruthy();
        expect(sync.getAttribute('stroke-dasharray')).toBeFalsy();

        const hit = [...chart.dom().querySelectorAll('rect.mark')].find((r) => r.__data__ && r.__data__.featureId === 'message/hit' && r.__data__.index === 0);
        hit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        const field = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
        expect(field).toBeTruthy();
        field.value = 'load page';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.getData().messages[0].label).toBe('load page');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'sequence', participants, messages, autonumber: true } });
        expect(spec.data.messages).toHaveLength(5);
    });
});
