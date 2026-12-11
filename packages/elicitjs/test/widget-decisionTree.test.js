// @vitest-environment jsdom
// widgets.decisionTree: the rows it seeds from a nested tree, the tree layout,
// and the controls its UI preset adds (a branch, a kind, removal).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, wait, captureWarnings } from './helpers.js';

// The UI's linger and frame throttle run on timers: fake them.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); });

const tree = {
    label: 'Launch?',
    children: [
        { branch: 'Launch', label: 'Demand', kind: 'chance', children: [{ branch: 'High', label: 'Profit' }, { branch: 'Low', label: 'Loss' }] },
        { branch: 'Wait', label: 'Loss' },
    ],
};

const nodes = (chart) => chart.getData().nodes;
const links = (chart) => chart.getData().links;
const indexOf = (chart, id) => nodes(chart).findIndex((n) => n.id === id);
const shapeOf = (chart, id) => chart.scene({ table: 'nodes', index: indexOf(chart, id) }).find((v) => /\/shape$/.test(v.mark));
/** Dispatch a mouse event at a point in the chart's inner pixels. */
const fire = (chart, type, at) => {
    const c = chart.toClient(at);
    chart.dom().dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y }));
};
const menuRows = (chart) => [...chart.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')];
const menuOn = (chart, id) => { fire(chart, 'contextmenu', shapeOf(chart, id).center); return menuRows(chart); };
const pick = (chart, id, label) => menuOn(chart, id).find((r) => r.textContent === label).click();

async function draw(opts = { tree }) {
    const chart = mount(widgets.decisionTree(opts));
    await tick();
    ui.attach(chart, widgets.decisionTree.ui(chart), { motion: true });
    return chart;
}

describe('widgets.decisionTree', () => {
    it('builds from a nested tree with its preset attached, and no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = await draw({ question: 'Should we launch?', tree });
            // Reading order, each node before its children; a repeated label gets a number.
            expect(nodes(chart).map((n) => [n.id, n.label, n.kind])).toEqual([
                ['launch', 'Launch?', 'decision'],
                ['demand', 'Demand', 'chance'],
                ['profit', 'Profit', 'outcome'],
                ['loss', 'Loss', 'outcome'],
                ['loss-2', 'Loss', 'outcome'],
            ]);
            expect(links(chart)).toEqual([
                { source: 'launch', target: 'demand', label: 'Launch' },
                { source: 'demand', target: 'profit', label: 'High' },
                { source: 'demand', target: 'loss', label: 'Low' },
                { source: 'launch', target: 'loss-2', label: 'Wait' },
            ]);
        });
        expect(lines).toEqual([]);
    });

    it('places every node, each child right of its parent and its branches in order', async () => {
        const chart = await draw();
        for (const n of nodes(chart)) expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
        const at = (id) => nodes(chart)[indexOf(chart, id)];
        for (const l of links(chart)) expect(at(l.target).x).toBeGreaterThan(at(l.source).x);
        // The first branch is on top (y up).
        expect(at('demand').y).toBeGreaterThan(at('loss-2').y);
        expect(at('profit').y).toBeGreaterThan(at('loss').y);
        // One mark per kind.
        expect(chart.scene({ mark: 'chance/shape' }).map((v) => v.index)).toEqual([1]);
        expect(chart.scene({ mark: 'outcome/shape' })).toHaveLength(3);
    });

    it('starts from one decision when no tree is given', async () => {
        const chart = await draw({});
        expect(nodes(chart).map((n) => [n.id, n.kind])).toEqual([['decision', 'decision']]);
        expect(links(chart)).toEqual([]);
    });

    it('warns about a kind it does not know, and takes the default', () => {
        const lines = captureWarnings(() => {
            const spec = widgets.decisionTree({ tree: { label: 'A', kind: 'maybe', children: [{ label: 'B' }] } });
            expect(spec.data.nodes.map((n) => n.kind)).toEqual(['decision', 'outcome']);
        });
        expect(lines.join('\n')).toMatch(/invalid-value.*"maybe"/);
    });

    it('adds a branch to a new outcome from the + beside a node, as one undo step', async () => {
        const chart = await draw();
        fire(chart, 'pointermove', shapeOf(chart, 'demand').center);
        await wait(40);
        const plus = [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-button')]
            .find((b) => b.getAttribute('aria-label') === 'Add a branch');
        plus.click();
        await tick();
        expect(nodes(chart)).toHaveLength(6);
        const added = nodes(chart)[5];
        expect(added).toMatchObject({ kind: 'outcome', label: 'Outcome' });
        // Linked from the node, as its last branch, and placed right of it.
        expect(links(chart)[4]).toEqual({ source: 'demand', target: added.id, label: '' });
        const at = (id) => nodes(chart)[indexOf(chart, id)];
        expect(added.x).toBeGreaterThan(at('demand').x);
        expect(added.y).toBeLessThan(at('loss').y);
        chart.undo();
        expect(nodes(chart)).toHaveLength(5);
        expect(links(chart)).toHaveLength(4);
    });

    it('turns an outcome that grows a branch into a decision', async () => {
        const chart = await draw();
        pick(chart, 'loss-2', 'Add a branch');
        await tick();
        expect(nodes(chart)[indexOf(chart, 'loss-2')].kind).toBe('decision');
        expect(links(chart).filter((l) => l.source === 'loss-2')).toHaveLength(1);
        chart.undo();
        expect(nodes(chart)[indexOf(chart, 'loss-2')].kind).toBe('outcome');
    });

    it('sets a node\'s kind from the menu', async () => {
        const chart = await draw();
        const rows = menuOn(chart, 'demand');
        expect(rows.map((r) => r.textContent)).toEqual(['Add a branch', 'Decision', 'Chance', 'Outcome', 'Remove']);
        pick(chart, 'loss', 'Chance');
        await tick();
        expect(nodes(chart)[indexOf(chart, 'loss')].kind).toBe('chance');
        expect(chart.scene({ mark: 'chance/shape' })).toHaveLength(2);
    });

    it('removes a node with the branches under it, and never the root', async () => {
        const chart = await draw();
        pick(chart, 'demand', 'Remove');
        await tick();
        expect(nodes(chart).map((n) => n.id)).toEqual(['launch', 'loss-2']);
        expect(links(chart)).toEqual([{ source: 'launch', target: 'loss-2', label: 'Wait' }]);
        expect(menuOn(chart, 'launch').map((r) => r.textContent)).not.toContain('Remove');
    });

    it('takes a dragged node to its new place among its siblings, and draws no link', async () => {
        const chart = await draw();
        const v = shapeOf(chart, 'loss-2');
        const above = shapeOf(chart, 'demand').center.y - 30;
        chart.emit({ type: 'dragstart', node: v, x: v.center.x, y: v.center.y });
        chart.emit({ type: 'drag', node: v, x: v.center.x, y: above });
        chart.emit({ type: 'dragend', node: v, x: v.center.x, y: above });
        await tick();
        const at = (id) => nodes(chart)[indexOf(chart, id)];
        expect(at('loss-2').y).toBeGreaterThan(at('demand').y);
        expect(at('loss-2').x).toBeCloseTo(at('demand').x, 5);
        expect(links(chart)).toHaveLength(4);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'decisionTree', question: 'Launch?', tree } });
        expect(spec.data.nodes).toHaveLength(5);
        expect(spec.data.links).toHaveLength(4);
    });

    it('comes along with the JSON recorder, so a recorded tree still has its controls', async () => {
        const { recorder } = await import('../src/index.js');
        expect(recorder().widgets.decisionTree.ui).toBe(widgets.decisionTree.ui);
    });
});
