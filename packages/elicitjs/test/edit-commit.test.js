// @vitest-environment jsdom
// A commit that changes nothing fires no change and leaves no undo step.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { sameRows } from '../src/edit/shared.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('a commit that changes nothing', () => {
    it('compares rows by value, a Date by its time', () => {
        const d = new Date(2020, 0, 1);
        expect(sameRows([{ a: 1, d }], [{ a: 1, d: new Date(d.getTime()) }])).toBe(true);
        expect(sameRows([{ a: 1, d }], [{ a: 1, d: new Date(d.getTime() + 1) }])).toBe(false);
        expect(sameRows([{ a: 1 }], [{ a: 1 }, { a: 1 }])).toBe(false);
        expect(sameRows([{ a: [1, { b: 2 }] }], [{ a: [1, { b: 2 }] }])).toBe(true);
    });

    it('a drag held at the domain edge fires no change and leaves no undo step', async () => {
        const changes = [];
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 100 }, { k: 'b', v: 80 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
            onChange: (d) => changes.push(d),
        });
        attach(el);
        await tick();
        const node = nodeOf(el, 'rect.mark', 0);
        el.emit({ type: 'dragstart', node, x: 50, y: 0 });
        for (const y of [-10, -20, -30]) el.emit({ type: 'drag', node, x: 50, y });
        el.emit({ type: 'dragend', node, x: 50, y: -30 });
        expect(changes.length).toBe(0);
        expect(el.canUndo()).toBe(false);
    });

    it('a drag inside one band fires no change', async () => {
        const changes = [];
        const el = Elicit({
            width: 400, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c', 'd'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.point({ channels: { x: { field: 'k', edit: edit.move() }, y: { field: 'v' } } })],
            onChange: (d) => changes.push(d),
        });
        attach(el);
        await tick();
        const node = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'dragstart', node, x: 50, y: 100 });
        for (let x = 51; x <= 60; x++) el.emit({ type: 'drag', node, x, y: 100 });
        el.emit({ type: 'dragend', node, x: 60, y: 100 });
        expect(changes.length).toBe(0);
        expect(el.canUndo()).toBe(false);
        // A real move in the same stroke is still one change and one undo step.
        el.emit({ type: 'dragstart', node, x: 50, y: 100 });
        el.emit({ type: 'drag', node, x: 55, y: 100 });
        el.emit({ type: 'drag', node, x: 150, y: 100 });
        el.emit({ type: 'drag', node, x: 155, y: 100 });
        el.emit({ type: 'dragend', node, x: 155, y: 100 });
        expect(el.getData()[0].k).toBe('b');
        expect(changes.length).toBe(1);
        el.undo();
        expect(el.getData()[0].k).toBe('a');
        expect(el.canUndo()).toBe(false);
    });

    it('a temporal value held at the domain edge fires no change', async () => {
        const changes = [];
        const end = new Date(2020, 0, 5);
        const el = Elicit({
            width: 400, height: 100, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { d: { type: 'temporal', domain: [new Date(2020, 0, 1), end] } },
            data: [{ d: end }],
            marks: [plot.point({ channels: { x: { field: 'd', edit: edit.move() }, y: { value: 50 } } })],
            onChange: (d) => changes.push(d),
        });
        attach(el);
        await tick();
        const node = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'dragstart', node, x: 400, y: 50 });
        el.emit({ type: 'drag', node, x: 420, y: 50 });
        el.emit({ type: 'drag', node, x: 440, y: 50 });
        el.emit({ type: 'dragend', node, x: 440, y: 50 });
        expect(changes.length).toBe(0);
        expect(el.canUndo()).toBe(false);
    });

    it('a probe click that names no row commits nothing', async () => {
        const { el, changes } = scatter([edit.move({ channels: ['x', 'y'], pick: 'probe', threshold: 20 })]);
        await tick();
        el.emit({ type: 'hover', x: 300, y: 100 });
        el.emit({ type: 'click', x: 300, y: 100 });
        expect(changes.length).toBe(0);
        expect(el.canUndo()).toBe(false);
    });

    it('a probe click on the value already held still settles the stage', async () => {
        const { el, changes } = scatter(
            [], { stage: 0 }, { x: { field: 'x', edit: edit.move({ pick: 'probe', stage: 0 }) } }, [{ x: 50, y: 50, s: 12 }]
        );
        await tick();
        el.emit({ type: 'hover', x: 200, y: 200 });
        el.emit({ type: 'click', x: 200, y: 200 });
        expect(changes.length).toBe(0);
        expect(el.getStage()).toBe(1);
    });
});

describe('a drag is one undo entry', () => {
    it('however many commits its ticks made', async () => {
        const changes = [];
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            data: [{ x: 'A', y: 20 }, { x: 'B', y: 45 }],
            schema: { x: { type: 'categorical', domain: ['A', 'B'] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.bar({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
            onChange: () => changes.push(1),
        });
        attach(el);
        await tick();
        const node = nodeOf(el, 'rect.mark');
        // The bar's top is at 400 - 4 * 20 = 320; drag it up 60px.
        el.emit({ type: 'dragstart', node, x: 100, y: 322 });
        for (let k = 1; k <= 12; k++) el.emit({ type: 'drag', node, x: 100, y: 322 - k * 5 });
        el.emit({ type: 'dragend', node, x: 100, y: 262 });
        expect(el.getData()[0].y).not.toBe(20);
        expect(changes.length).toBeGreaterThan(1);
        el.undo();
        expect(el.getData()[0].y).toBeCloseTo(20, 2);
        expect(el.canUndo()).toBe(false);
    });
});
