// @vitest-environment jsdom
// edit.duplicate: Alt+drag (by default) clones a mark with its data and drags the copy.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, layout, constraints, compile, recorder, setWarnings } from '../src/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

function scatter(edits, extra = {}, data) {
    return mount({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            group: { type: 'categorical', domain: ['A', 'B'] },
        },
        data: data || [
            { x: 20, y: 80, group: 'A', note: 'first' }, // px: (80, 80)
            { x: 50, y: 50, group: 'B', note: 'second' }, // px: (200, 200)
        ],
        marks: [plot.point({ channels: { x: 'x', y: 'y', fill: 'group' }, size: 8, edits })],
        ...extra,
    });
}

describe('edit.duplicate', () => {
    it('Alt+drag clones the mark with all its data and leaves the original untouched alongside edit.move', async () => {
        const el = scatter([edit.move(['x', 'y']), edit.duplicate()]);
        await tick();

        const n0 = nodeOf(el, 'circle', 0);
        // Alt+drag right by +80px (+20 x) and down by +40px (-10 y).
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        // Nothing created yet on dragstart.
        expect(el.getData().length).toBe(2);

        el.emit({ type: 'drag', node: n0, x: 120, y: 100, rawEvent: { altKey: true } });
        expect(el.getData().length).toBe(3);

        // Subsequent drag tick updates the SAME copy rather than appending another.
        el.emit({ type: 'drag', node: n0, x: 160, y: 120, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 160, y: 120, rawEvent: { altKey: true } });

        const rows = el.getData();
        expect(rows.length).toBe(3);
        // Original row is untouched.
        expect(rows[0]).toEqual({ x: 20, y: 80, group: 'A', note: 'first' });
        // Copy kept group and note, and moved to (40, 70).
        expect(rows[2].group).toBe('A');
        expect(rows[2].note).toBe('first');
        expect(rows[2].x).toBeCloseTo(40, 5);
        expect(rows[2].y).toBeCloseTo(70, 5);

        // One undo removes the entire duplicate in a single step.
        el.undo();
        expect(el.getData().length).toBe(2);
        expect(el.getData()[0]).toEqual({ x: 20, y: 80, group: 'A', note: 'first' });
    });

    it('Alt+click without dragging creates nothing, and plain drag still runs edit.move', async () => {
        const el = scatter([edit.move(['x', 'y']), edit.duplicate()]);
        await tick();

        const n0 = nodeOf(el, 'circle', 0);
        // Alt+press + release without moving.
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        expect(el.getData().length).toBe(2);

        // Plain drag moves row 0 without duplicating.
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: false } });
        el.emit({ type: 'drag', node: n0, x: 120, y: 80, rawEvent: { altKey: false } });
        el.emit({ type: 'dragend', node: n0, x: 120, y: 80, rawEvent: { altKey: false } });
        expect(el.getData().length).toBe(2);
        expect(el.getData()[0].x).toBeCloseTo(30, 5);
    });

    it('applies defaults overrides on top of the cloned datum', async () => {
        const el = scatter([edit.duplicate({ defaults: { group: 'B', note: 'copy' } })]);
        await tick();

        const n0 = nodeOf(el, 'circle', 0);
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: n0, x: 120, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 120, y: 80, rawEvent: { altKey: true } });

        expect(el.getData().length).toBe(3);
        expect(el.getData()[2]).toMatchObject({ group: 'B', note: 'copy' });
        expect(el.getData()[2].x).toBeCloseTo(30, 5);
        expect(el.getData()[2].y).toBeCloseTo(80, 5);
    });

    it('mints a fresh unique key when the schema declares a key field', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                id: { type: 'categorical', key: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ id: 'p1', x: 20, y: 50, tag: 'keep' }],
            marks: [plot.point({ channels: { x: 'x', y: 'y' }, size: 8, edits: [edit.duplicate()] })],
        });
        await tick();

        const n0 = nodeOf(el, 'circle', 0);
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 200, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: n0, x: 160, y: 200, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 160, y: 200, rawEvent: { altKey: true } });

        const rows = el.getData();
        expect(rows.length).toBe(2);
        expect(rows[0].id).toBe('p1');
        expect(rows[1].id).toBeTruthy();
        expect(rows[1].id).not.toBe('p1');
        expect(rows[1].tag).toBe('keep');
        expect(rows[1].x).toBeCloseTo(40, 5);
    });

    it('duplicates extent rects preserving span width and without empty-extent warnings', async () => {
        let el;
        const lines = captureWarnings(() => {
            el = mount({
                width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
                schema: {
                    x1: { type: 'quantitative', domain: [0, 100] },
                    x2: { type: 'quantitative', domain: [0, 100] },
                    y1: { type: 'quantitative', domain: [0, 100] },
                    y2: { type: 'quantitative', domain: [0, 100] },
                    label: { type: 'categorical' },
                },
                data: [{ x1: 10, x2: 30, y1: 20, y2: 40, label: 'box' }],
                marks: [plot.rect({
                    channels: { x1: 'x1', x2: 'x2', y1: 'y1', y2: 'y2' },
                    edits: [edit.duplicate()],
                })],
            });
        });
        expect(lines).toEqual([]);
        await tick();

        const r0 = nodeOf(el, 'rect.mark', 0);
        el.emit({ type: 'dragstart', node: r0, x: r0.x + 10, y: r0.y + 10, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: r0, x: r0.x + 90, y: r0.y + 10, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: r0, x: r0.x + 90, y: r0.y + 10, rawEvent: { altKey: true } });

        const rows = el.getData();
        expect(rows.length).toBe(2);
        expect(rows[0]).toMatchObject({ x1: 10, x2: 30, y1: 20, y2: 40 });
        expect(rows[1].x1).toBeCloseTo(30, 5);
        expect(rows[1].x2).toBeCloseTo(50, 5);
        expect(rows[1].label).toBe('box');
    });

    it('duplicates a bar across categories and values on a band + linear chart', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                val: { type: 'quantitative', domain: [0, 100] },
                tag: { type: 'categorical', domain: ['base', 'other'] },
            },
            data: [{ cat: 'A', val: 40, tag: 'base' }],
            marks: [plot.barY({
                channels: { x: 'cat', y: 'val' },
                edits: [edit.move('y'), edit.duplicate()],
            })],
        });
        await tick();

        const b0 = nodeOf(el, 'rect.mark', 0);
        // Alt+drag right by +100px (A -> B) and up by -40px (+10 value).
        el.emit({ type: 'dragstart', node: b0, x: b0.x + b0.width / 2, y: b0.y, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: b0, x: b0.x + b0.width / 2 + 100, y: b0.y - 40, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: b0, x: b0.x + b0.width / 2 + 100, y: b0.y - 40, rawEvent: { altKey: true } });

        const rows = el.getData();
        expect(rows.length).toBe(2);
        expect(rows[0]).toEqual({ cat: 'A', val: 40, tag: 'base' });
        expect(rows[1].cat).toBe('B');
        expect(rows[1].val).toBeCloseTo(50, 5);
        expect(rows[1].tag).toBe('base');
    });

    it('duplicates all selected marks together when Alt+dragging a selected mark', async () => {
        const el = scatter([edit.brushSelect(), edit.move(['x', 'y']), edit.duplicate()]);
        await tick();

        el.select([0, 1]);
        const n0 = nodeOf(el, 'circle', 0);
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: n0, x: 120, y: 120, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 120, y: 120, rawEvent: { altKey: true } });

        const rows = el.getData();
        expect(rows.length).toBe(4);
        // Originals untouched.
        expect(rows[0]).toMatchObject({ x: 20, y: 80, note: 'first' });
        expect(rows[1]).toMatchObject({ x: 50, y: 50, note: 'second' });
        // Both copies shifted by (+10, -10).
        expect(rows[2].x).toBeCloseTo(30, 5);
        expect(rows[2].y).toBeCloseTo(70, 5);
        expect(rows[2].note).toBe('first');
        expect(rows[3].x).toBeCloseTo(60, 5);
        expect(rows[3].y).toBeCloseTo(40, 5);
        expect(rows[3].note).toBe('second');

        // Single undo removes both copies.
        el.undo();
        expect(el.getData().length).toBe(2);
    });

    it('supports custom when predicates (when.shift and when: null) and mode: "absolute"', async () => {
        const el = scatter([edit.duplicate({ when: edit.when.shift, mode: 'absolute' })]);
        await tick();

        const n0 = nodeOf(el, 'circle', 0);
        // Alt does not fire when overridden to shift.
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: n0, x: 240, y: 240, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 240, y: 240, rawEvent: { altKey: true } });
        expect(el.getData().length).toBe(2);

        // Shift+drag duplicates and jumps to absolute pointer (60, 40).
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { shiftKey: true } });
        el.emit({ type: 'drag', node: n0, x: 240, y: 240, rawEvent: { shiftKey: true } });
        el.emit({ type: 'dragend', node: n0, x: 240, y: 240, rawEvent: { shiftKey: true } });
        expect(el.getData().length).toBe(3);
        expect(el.getData()[2].x).toBeCloseTo(60, 5);
        expect(el.getData()[2].y).toBeCloseTo(40, 5);

        // when: null duplicates on plain drag.
        const elPlain = scatter([edit.duplicate({ when: null })]);
        await tick();
        const p0 = nodeOf(elPlain, 'circle', 0);
        elPlain.emit({ type: 'dragstart', node: p0, x: 80, y: 80 });
        elPlain.emit({ type: 'drag', node: p0, x: 120, y: 80 });
        elPlain.emit({ type: 'dragend', node: p0, x: 120, y: 80 });
        expect(elPlain.getData().length).toBe(3);
    });

    it('respects constraints.count reject and replace strategies cleanly', async () => {
        const elReject = scatter([edit.duplicate()], {
            constraints: [constraints.count({ max: 2, strategy: 'reject' })],
        });
        await tick();
        const n0 = nodeOf(elReject, 'circle', 0);
        elReject.emit({ type: 'dragstart', node: n0, x: 80, y: 80, rawEvent: { altKey: true } });
        elReject.emit({ type: 'drag', node: n0, x: 120, y: 80, rawEvent: { altKey: true } });
        elReject.emit({ type: 'drag', node: n0, x: 160, y: 80, rawEvent: { altKey: true } });
        elReject.emit({ type: 'dragend', node: n0, x: 160, y: 80, rawEvent: { altKey: true } });
        // Rejected cleanly; existing rows untouched.
        expect(elReject.getData().length).toBe(2);
        expect(elReject.getData()[0]).toMatchObject({ x: 20, y: 80 });
        expect(elReject.getData()[1]).toMatchObject({ x: 50, y: 50 });

        const elReplace = scatter([edit.duplicate()], {
            constraints: [constraints.count({ max: 2, strategy: 'replace' })],
        });
        await tick();
        const r0 = nodeOf(elReplace, 'circle', 0);
        elReplace.emit({ type: 'dragstart', node: r0, x: 80, y: 80, rawEvent: { altKey: true } });
        elReplace.emit({ type: 'drag', node: r0, x: 120, y: 80, rawEvent: { altKey: true } });
        elReplace.emit({ type: 'drag', node: r0, x: 160, y: 80, rawEvent: { altKey: true } });
        elReplace.emit({ type: 'dragend', node: r0, x: 160, y: 80, rawEvent: { altKey: true } });
        // Row 0 replaced; the copy lives at the end and tracked to x = 40.
        expect(elReplace.getData().length).toBe(2);
        expect(elReplace.getData()[1].note).toBe('first');
        expect(elReplace.getData()[1].x).toBeCloseTo(40, 5);
    });

    it('keyboard nudge moves the mark and never duplicates it', async () => {
        const el = scatter([edit.move(['x', 'y']), edit.duplicate()]);
        await tick();
        const n0 = nodeOf(el, 'circle', 0);
        el.emit({ type: 'nudge', node: n0, dx: 1, dy: 0, coarse: false });
        expect(el.getData().length).toBe(2);
        expect(el.getData()[0].x).toBeGreaterThan(20);
    });

    it('warns on invalid mode or pick and compiles cleanly from JSON', () => {
        const lines = captureWarnings(() => {
            const bad = edit.duplicate(/** @type {any} */ ({ mode: 'fast', pick: 'nearest' }));
            expect(bad.pick).toBe('direct');
            expect(/** @type {any} */ (bad).mode).toBe('relative');
        });
        expect(lines.some((l) => l.includes('edit.duplicate({ mode })'))).toBe(true);
        expect(lines.some((l) => l.includes('edit.duplicate() takes pick'))).toBe(true);

        const rec = recorder();
        const spec = {
            width: 300, height: 200,
            data: [{ x: 10, y: 20 }],
            schema: { x: [0, 100], y: [0, 100] },
            marks: [rec.plot.point({
                channels: { x: 'x', y: 'y' },
                edits: [rec.edit.duplicate({ defaults: { tag: 'copy' } })],
            })],
        };
        const built = compile(spec);
        const e = built.marks[0].edits[0];
        expect(e.type).toBe('duplicate');
        expect(e.when).toBe(edit.when.alt);
    });

    it('duplicates a hierarchy leaf out of a container to root, or into another container on drop', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        role: 'nodes',
                        fields: {
                            id: { type: 'categorical', key: true },
                            kind: { type: 'categorical', domain: ['group', 'item'] },
                            x: { type: 'quantitative', domain: [0, 100] },
                            y: { type: 'quantitative', domain: [0, 100] },
                            w: { type: 'quantitative', default: 100 },
                            h: { type: 'quantitative', default: 100 },
                        },
                    },
                    nest: {
                        role: 'links',
                        nesting: true,
                        fields: {
                            parent: { type: 'parent' },
                            child: { type: 'child' },
                        },
                    },
                },
            },
            data: {
                nodes: [
                    { id: 'c1', kind: 'group', x: 25, y: 75, w: 120, h: 120 },
                    { id: 'c2', kind: 'group', x: 75, y: 25, w: 120, h: 120 },
                    { id: 'a', kind: 'item', x: 25, y: 75, w: 20, h: 20 },
                ],
                nest: [{ parent: 'c1', child: 'a' }],
            },
            layout: [layout.hierarchy.contain({ padding: 12 })],
            marks: [
                plot.rect({
                    table: 'nodes',
                    contains: (d) => d.kind === 'group',
                    channels: { x: 'x', y: 'y', width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                    edits: [edit.move(['x', 'y'], { mode: 'relative' }), edit.hierarchy.nest(), edit.duplicate()],
                }),
            ],
        });
        await tick();

        // 1. Alt+drag leaf `a` from inside c1 out to empty space (320, 80): copy lands at root!
        const aNode = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 2);
        el.emit({ type: 'dragstart', node: aNode, x: aNode.x + 10, y: aNode.y + 10, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: aNode, x: aNode.x + 15, y: aNode.y + 10, rawEvent: { altKey: true } }); // first tick still inside c1!
        el.emit({ type: 'drag', node: aNode, x: 320, y: 80, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: aNode, x: 320, y: 80, rawEvent: { altKey: true } });

        const afterRoot = el.getData();
        expect(afterRoot.nodes.length).toBe(4);
        const copy1 = afterRoot.nodes[3];
        expect(copy1.id).not.toBe('a');
        // Original stays in c1; copy1 is NOT trapped in c1.
        expect(afterRoot.nest.find((r) => r.child === 'a')?.parent).toBe('c1');
        expect(afterRoot.nest.find((r) => r.child === copy1.id)).toBeUndefined();

        // 2. Alt+drag leaf `a` and drop inside c2: copy2 joins c2!
        const c2Node = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 1);
        const aNode2 = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 2);
        const dropX = c2Node.x + c2Node.width / 2;
        const dropY = c2Node.y + c2Node.height / 2;
        el.emit({ type: 'dragstart', node: aNode2, x: aNode2.x + 10, y: aNode2.y + 10, rawEvent: { altKey: true } });
        el.emit({ type: 'drag', node: aNode2, x: dropX, y: dropY, rawEvent: { altKey: true } });
        el.emit({ type: 'dragend', node: aNode2, x: dropX, y: dropY, rawEvent: { altKey: true } });

        const afterNest = el.getData();
        expect(afterNest.nodes.length).toBe(5);
        const copy2 = afterNest.nodes[4];
        expect(afterNest.nest.find((r) => r.child === copy2.id)?.parent).toBe('c2');
    });
});
