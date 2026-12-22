// @vitest-environment jsdom
// edit.brushSelect: marquee/lasso/1D selection across scales, and moving selected rows together.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, elements, edit, layout, compile, recorder, setWarnings } from '../src/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

// 400 x 400 plot with no margins: x in [0,100] -> px = 4*x, y in [0,100] -> py = 400 - 4*y.
function scatter(edits, extra = {}, data) {
    return mount({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
        },
        data: data || [
            { id: 'a', x: 20, y: 80 }, // px: (80, 80)
            { id: 'b', x: 30, y: 70 }, // px: (120, 120)
            { id: 'c', x: 80, y: 20 }, // px: (320, 320)
            { id: 'd', x: 90, y: 10 }, // px: (360, 360)
        ],
        marks: [plot.point({ channels: { x: 'x', y: 'y' }, size: 6, edits })],
        ...extra,
    });
}

function bars(edits, extra = {}) {
    return mount({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
            val: { type: 'quantitative', domain: [0, 100] },
        },
        data: [
            { cat: 'A', val: 30 },
            { cat: 'B', val: 50 },
            { cat: 'C', val: 70 },
            { cat: 'D', val: 40 },
        ],
        marks: [plot.barY({ channels: { x: 'cat', y: 'val' }, edits })],
        ...extra,
    });
}

describe('edit.brushSelect', () => {
    it('selects points inside a 2D rect brush, updates live, and clears on empty click', async () => {
        const el = scatter([edit.brushSelect(), edit.move(['x', 'y'])]);
        await tick();

        // Drag a box from (50, 50) to (160, 160) covering points 0 (80,80) and 1 (120,120).
        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'drag', x: 160, y: 160 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // While dragging, the brush guide rect is drawn.
        const guidesDuring = [...el.dom().querySelectorAll('rect')].filter((r) => r.__data__ && r.__data__.guide);
        expect(guidesDuring.length).toBeGreaterThan(0);

        el.emit({ type: 'dragend', x: 160, y: 160 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // After release, the brush guide rect is removed.
        const guidesAfter = [...el.dom().querySelectorAll('rect')].filter((r) => r.__data__ && r.__data__.guide);
        expect(guidesAfter.length).toBe(0);

        // Clicking empty space clears the selection.
        el.emit({ type: 'click', x: 200, y: 200 });
        expect(el.getSelectionAll()).toEqual([]);
    });

    it('selects points inside a freehand lasso polygon', async () => {
        const el = scatter([edit.brushSelect({ shape: 'lasso' })]);
        await tick();

        // Draw a triangle around point 0 (80,80) and point 1 (120,120), excluding 2 and 3.
        el.emit({ type: 'dragstart', x: 40, y: 40 });
        el.emit({ type: 'drag', x: 180, y: 40 });
        el.emit({ type: 'drag', x: 150, y: 180 });
        el.emit({ type: 'drag', x: 40, y: 150 });
        // Lasso overlay path should be drawn mid-drag.
        const pathsDuring = [...el.dom().querySelectorAll('path')].filter((p) => p.__data__ && p.__data__.guide);
        expect(pathsDuring.length).toBeGreaterThan(0);
        el.emit({ type: 'dragend', x: 40, y: 40 });

        expect(el.getSelectionAll()).toEqual([0, 1]);
    });

    it('selects bars with a 1D x-band brush on a categorical band scale', async () => {
        const el = bars([edit.brushSelect({ shape: 'x' }), edit.move('y')]);
        await tick();

        // Four bars span 0..400 (~100px each): brushing x in [10, 190] covers bars A (0) and B (1) regardless of y.
        el.emit({ type: 'dragstart', x: 10, y: 10 });
        el.emit({ type: 'drag', x: 190, y: 20 });
        el.emit({ type: 'dragend', x: 190, y: 20 });

        expect(el.getSelectionAll()).toEqual([0, 1]);
    });

    it('selects horizontal bars with a 1D y-band brush', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                val: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { cat: 'A', val: 30 },
                { cat: 'B', val: 50 },
                { cat: 'C', val: 70 },
                { cat: 'D', val: 40 },
            ],
            marks: [plot.barX({ channels: { y: 'cat', x: 'val' }, edits: [edit.brushSelect({ shape: 'y' })] })],
        });
        await tick();

        // y-band runs bottom-to-top ([400, 0]): brushing y in [205, 390] covers A (0) and B (1).
        el.emit({ type: 'dragstart', x: 350, y: 205 });
        el.emit({ type: 'drag', x: 360, y: 390 });
        el.emit({ type: 'dragend', x: 360, y: 390 });

        expect(el.getSelectionAll()).toEqual([0, 1]);
    });

    it('works across temporal and log scales', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                date: { type: 'temporal', domain: [new Date('2024-01-01'), new Date('2024-12-31')] },
                v: { type: 'quantitative', domain: [1, 1000] },
            },
            data: [
                { date: new Date('2024-02-01'), v: 10 },
                { date: new Date('2024-06-01'), v: 100 },
                { date: new Date('2024-11-01'), v: 500 },
            ],
            marks: [plot.point({
                channels: { x: 'date', y: { field: 'v', scale: 'log' } },
                size: 6,
                edits: [edit.brushSelect()],
            })],
        });
        await tick();

        // Brush left half of the chart (x in [0, 220], y in [0, 400]) -> hits points 0 and 1.
        el.emit({ type: 'dragstart', x: 0, y: 0 });
        el.emit({ type: 'drag', x: 220, y: 400 });
        el.emit({ type: 'dragend', x: 220, y: 400 });

        expect(el.getSelectionAll()).toEqual([0, 1]);
    });

    it('adds to selection with Shift-drag (multi: true) and preserves base when brush shrinks', async () => {
        const el = scatter([edit.brushSelect()]);
        await tick();

        // First brush selects [0, 1].
        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'drag', x: 160, y: 160 });
        el.emit({ type: 'dragend', x: 160, y: 160 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // Shift-brush expands to cover 2 and 3, then shrinks to cover only 2.
        el.emit({ type: 'dragstart', x: 300, y: 300, rawEvent: { shiftKey: true } });
        el.emit({ type: 'drag', x: 380, y: 380, rawEvent: { shiftKey: true } });
        expect(el.getSelectionAll()).toEqual([0, 1, 2, 3]);
        el.emit({ type: 'drag', x: 340, y: 340, rawEvent: { shiftKey: true } });
        expect(el.getSelectionAll()).toEqual([0, 1, 2]);
        el.emit({ type: 'dragend', x: 340, y: 340, rawEvent: { shiftKey: true } });
        expect(el.getSelectionAll()).toEqual([0, 1, 2]);
    });

    it('honours live: false, clear: false, exclusive: false, and skips locked rows', async () => {
        const el = scatter([edit.brushSelect({ live: false, clear: false, exclusive: false })], {
            lock: (d) => d.id === 'a',
        });
        await tick();

        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'drag', x: 160, y: 160 });
        // live: false -> nothing selected until dragend.
        expect(el.getSelectionAll()).toEqual([]);
        el.emit({ type: 'dragend', x: 160, y: 160 });
        // Row 0 ('a') is locked, so only row 1 is selected.
        expect(el.getSelectionAll()).toEqual([1]);

        // exclusive: false -> next plain brush adds row 2 without dropping row 1.
        el.emit({ type: 'dragstart', x: 300, y: 300 });
        el.emit({ type: 'dragend', x: 340, y: 340 });
        expect(el.getSelectionAll()).toEqual([1, 2]);

        // clear: false -> empty click leaves selection intact.
        el.emit({ type: 'click', x: 200, y: 200 });
        expect(el.getSelectionAll()).toEqual([1, 2]);
    });

    it('warns on invalid shape or pick and falls back cleanly', () => {
        const lines = captureWarnings(() => {
            const bad = edit.brushSelect(/** @type {any} */ ({ shape: 'circle', pick: 'nearest' }));
            expect(bad.pick).toBe('brushSelect');
            expect(/** @type {any} */ (bad).shape).toBe('rect');
        });
        expect(lines.some((l) => l.includes('edit.brushSelect({ shape })'))).toBe(true);
        expect(lines.some((l) => l.includes('edit.brushSelect() takes pick'))).toBe(true);
    });

    it('compiles from JSON and round-trips through recorder', () => {
        const rec = recorder();
        const spec = {
            width: 300, height: 200,
            data: [{ x: 10, y: 20 }],
            schema: { x: [0, 100], y: [0, 100] },
            marks: [rec.plot.point({
                channels: { x: 'x', y: 'y' },
                edits: [rec.edit.brushSelect({ shape: 'lasso', multi: true })],
            })],
        };
        const built = compile(spec);
        const e = built.marks[0].edits[0];
        expect(e.type).toBe('brushSelect');
        expect(/** @type {any} */ (e).shape).toBe('lasso');
        expect(e.pick).toBe('brushSelect');
    });
});

describe('moving multiple selected marks together', () => {
    it('moves all selected scatter points by the same delta and collapses into one undo step', async () => {
        const el = scatter([edit.brushSelect(), edit.move(['x', 'y'])]);
        await tick();

        // Brush points 0 (20,80) and 1 (30,70).
        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'dragend', x: 160, y: 160 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // Drag point 0 right by +40px (+10 x) and down by +40px (-10 y).
        const n0 = nodeOf(el, 'circle', 0);
        el.emit({ type: 'dragstart', node: n0, x: 80, y: 80 });
        el.emit({ type: 'drag', node: n0, x: 120, y: 120 });
        el.emit({ type: 'dragend', node: n0, x: 120, y: 120 });

        const rows = el.getData();
        expect(rows[0].x).toBeCloseTo(30, 5);
        expect(rows[0].y).toBeCloseTo(70, 5);
        expect(rows[1].x).toBeCloseTo(40, 5);
        expect(rows[1].y).toBeCloseTo(60, 5);
        // Unselected points stayed untouched.
        expect(rows[2]).toMatchObject({ x: 80, y: 20 });
        expect(rows[3]).toMatchObject({ x: 90, y: 10 });

        // One undo reverts all selected points at once.
        el.undo();
        expect(el.getData()[0]).toMatchObject({ x: 20, y: 80 });
        expect(el.getData()[1]).toMatchObject({ x: 30, y: 70 });
    });

    it('restores exact positions when dragging back from a domain boundary', async () => {
        const el = scatter([edit.brushSelect(), edit.move(['x', 'y'])]);
        await tick();

        el.select([2, 3]); // x: 80 and 90
        const n2 = nodeOf(el, 'circle', 2);
        el.emit({ type: 'dragstart', node: n2, x: 320, y: 320 });
        // Push past right edge (+80px = +20 -> 90 clamps to 100).
        el.emit({ type: 'drag', node: n2, x: 400, y: 320 });
        expect(el.getData()[2].x).toBeCloseTo(100, 5);
        expect(el.getData()[3].x).toBeCloseTo(100, 5);
        // Drag back to start: both restore cleanly to 80 and 90.
        el.emit({ type: 'drag', node: n2, x: 320, y: 320 });
        el.emit({ type: 'dragend', node: n2, x: 320, y: 320 });
        expect(el.getData()[2].x).toBeCloseTo(80, 5);
        expect(el.getData()[3].x).toBeCloseTo(90, 5);
    });

    it('moves all selected bars together on a categorical x + linear y bar chart', async () => {
        const el = bars([edit.brushSelect({ shape: 'x' }), edit.move('y')]);
        await tick();

        // Select bars A (30) and B (50).
        el.emit({ type: 'dragstart', x: 10, y: 10 });
        el.emit({ type: 'dragend', x: 190, y: 20 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // Drag bar A up by 40px (+10 value).
        const b0 = nodeOf(el, 'rect.mark', 0);
        el.emit({ type: 'dragstart', node: b0, x: b0.x + b0.width / 2, y: b0.y });
        el.emit({ type: 'drag', node: b0, x: b0.x + b0.width / 2, y: b0.y - 40 });
        el.emit({ type: 'dragend', node: b0, x: b0.x + b0.width / 2, y: b0.y - 40 });

        const rows = el.getData();
        expect(rows[0].val).toBeCloseTo(40, 5);
        expect(rows[1].val).toBeCloseTo(60, 5);
        expect(rows[2].val).toBe(70);
        expect(rows[3].val).toBe(40);
    });

    it('shifts selected marks across discrete band categories together', async () => {
        const el = mount({
            width: 400, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                val: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { cat: 'A', val: 50 },
                { cat: 'B', val: 50 },
                { cat: 'D', val: 50 },
            ],
            marks: [plot.point({
                channels: { x: 'cat', y: 'val' },
                size: 8,
                edits: [edit.brushSelect(), edit.move(['x', 'y'])],
            })],
        });
        await tick();

        el.select([0, 1]); // A and B
        const n0 = nodeOf(el, 'circle', 0);
        // Shift right by one category step (~100px).
        el.emit({ type: 'dragstart', node: n0, x: n0.cx, y: n0.cy });
        el.emit({ type: 'drag', node: n0, x: n0.cx + 100, y: n0.cy });
        el.emit({ type: 'dragend', node: n0, x: n0.cx + 100, y: n0.cy });

        expect(el.getData()[0].cat).toBe('B');
        expect(el.getData()[1].cat).toBe('C');
        expect(el.getData()[2].cat).toBe('D');
    });

    it('moves only the grabbed mark when dragging an unselected mark', async () => {
        const el = scatter([edit.brushSelect(), edit.move(['x', 'y'])]);
        await tick();

        el.select([0, 1]);
        const n2 = nodeOf(el, 'circle', 2);
        el.emit({ type: 'dragstart', node: n2, x: 320, y: 320 });
        el.emit({ type: 'drag', node: n2, x: 280, y: 280 });
        el.emit({ type: 'dragend', node: n2, x: 280, y: 280 });

        expect(el.getData()[0]).toMatchObject({ x: 20, y: 80 });
        expect(el.getData()[1]).toMatchObject({ x: 30, y: 70 });
        expect(el.getData()[2].x).toBeCloseTo(70, 5);
        expect(el.getData()[2].y).toBeCloseTo(30, 5);
    });
});

describe('other edits acting on a brushed selection', () => {
    it('changes category on every brushed mark via legend.category() and edit.cycle()', async () => {
        const el = mount({
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                group: { type: 'categorical', domain: ['A', 'B', 'C'] },
            },
            data: [
                { x: 20, y: 80, group: 'A' }, // px: (80, 60)
                { x: 30, y: 70, group: 'B' }, // px: (120, 90)
                { x: 80, y: 20, group: 'A' }, // px: (320, 240)
            ],
            marks: [plot.point({
                size: 8,
                channels: {
                    x: 'x', y: 'y',
                    fill: { field: 'group', edit: edit.cycle() },
                },
                edits: [edit.brushSelect()],
            })],
            elements: [elements.legendColor({ channel: 'fill', edit: edit.legend.category() })],
        });
        await tick();

        // Brush points 0 and 1.
        el.emit({ type: 'dragstart', x: 40, y: 20 });
        el.emit({ type: 'dragend', x: 160, y: 120 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // Click point 0 with edit.cycle(): both brushed points unify to 'B' (next after 'A').
        const n0 = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'click', node: n0, x: n0.cx, y: n0.cy });
        expect(el.getData().map((d) => d.group)).toEqual(['B', 'B', 'A']);

        // Click legend swatch 'C': both brushed points change to 'C', point 2 stays 'A'.
        const swatches = [...el.dom().querySelectorAll('rect')].filter((r) => r.__data__ && r.__data__.category === 'C');
        expect(swatches.length).toBe(1);
        const sw = { ...swatches[0].__data__ };
        el.emit({ type: 'click', node: sw, x: sw.x + 4, y: sw.y + 4 });
        expect(el.getData().map((d) => d.group)).toEqual(['C', 'C', 'A']);
    });

    it('removes all brushed marks in one undo step, while control() removes only its named row', async () => {
        const el = scatter([edit.brushSelect(), edit.remove({ name: 'rm' })]);
        await tick();

        el.emit({ type: 'dragstart', x: 50, y: 50 });
        el.emit({ type: 'dragend', x: 160, y: 160 });
        expect(el.getSelectionAll()).toEqual([0, 1]);

        // Clicking a selected mark removes both selected rows.
        const n0 = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'click', node: n0, x: n0.cx, y: n0.cy });
        expect(el.getData().map((d) => d.id)).toEqual(['c', 'd']);

        // One undo restores both rows.
        el.undo();
        expect(el.getData().map((d) => d.id)).toEqual(['a', 'b', 'c', 'd']);

        // Single-row control('rm', 0) removes only row 0 even when multiple rows are selected.
        el.select([0, 1]);
        el.control('rm', 0).fire();
        expect(el.getData().map((d) => d.id)).toEqual(['b', 'c', 'd']);
    });

    it('slides magnitude on all brushed marks together', async () => {
        const el = mount({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                mag: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { x: 20, y: 80, mag: 20 },
                { x: 30, y: 70, mag: 40 },
                { x: 80, y: 20, mag: 50 },
            ],
            marks: [plot.point({
                channels: {
                    x: 'x', y: 'y',
                    size: { field: 'mag', edit: edit.slide({ axis: 'x', extent: 100 }) },
                },
                edits: [edit.brushSelect()],
            })],
        });
        await tick();

        el.select([0, 1]);
        const n0 = nodeOf(el, 'circle.mark', 0);
        // Slide right by 20px (+20 on [0,100] with extent 100).
        el.emit({ type: 'dragstart', node: n0, x: n0.cx, y: n0.cy });
        el.emit({ type: 'drag', node: n0, x: n0.cx + 20, y: n0.cy });
        el.emit({ type: 'dragend', node: n0, x: n0.cx + 20, y: n0.cy });

        expect(el.getData()[0].mag).toBeCloseTo(40, 5);
        expect(el.getData()[1].mag).toBeCloseTo(60, 5);
        expect(el.getData()[2].mag).toBe(50);
    });
});

describe('diagrams, links, and hierarchies with brushSelect', () => {
    it('selects across where-split node marks and brushes both nodes and link midpoints simultaneously', async () => {
        const el = mount({
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        role: 'nodes',
                        fields: {
                            id: { type: 'categorical', key: true },
                            kind: { type: 'categorical', domain: ['step', 'decision'] },
                            x: { type: 'quantitative', domain: [0, 100] },
                            y: { type: 'quantitative', domain: [0, 100] },
                        },
                    },
                    links: {
                        role: 'links',
                        fields: {
                            source: { type: 'source' },
                            target: { type: 'target' },
                        },
                    },
                },
            },
            data: {
                nodes: [
                    { id: 'n1', kind: 'step', x: 15, y: 50 },     // px: (60, 150)
                    { id: 'n2', kind: 'decision', x: 85, y: 50 }, // px: (340, 150)
                ],
                links: [{ source: 'n1', target: 'n2' }],
            },
            marks: [
                plot.link({ table: 'links', edits: [edit.brushSelect()] }),
                plot.rect({
                    table: 'nodes',
                    where: (d) => d.kind === 'step',
                    width: 24, height: 24,
                    channels: { x: 'x', y: 'y' },
                    edits: [edit.brushSelect(), edit.move({ channels: ['x', 'y'], mode: 'relative' })],
                }),
                plot.point({
                    table: 'nodes',
                    where: (d) => d.kind === 'decision',
                    size: 12,
                    channels: { x: 'x', y: 'y' },
                    edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })],
                }),
            ],
        });
        await tick();

        // Brush across BOTH the step rect (x=60), the link midpoint (x=200), and the decision point (x=340).
        el.emit({ type: 'dragstart', x: 40, y: 120 });
        el.emit({ type: 'dragend', x: 360, y: 180 });
        expect(el.getSelectionAll()).toEqual([0, 1, { table: 'links', index: 0 }]);

        // Brush ONLY across the middle of the straight link (x=160..240, y=130..170): selects the link by segment intersection!
        el.emit({ type: 'dragstart', x: 160, y: 130 });
        el.emit({ type: 'dragend', x: 240, y: 170 });
        expect(el.getSelectionAll()).toEqual([{ table: 'links', index: 0 }]);
    });

    it('moves a brushed container and its child together without double-shifting via CARRY, and reparents multi-selected siblings via nest', async () => {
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
                    { id: 'c1', kind: 'group', x: 25, y: 75, w: 120, h: 120 }, // container 1 (px 100,100)
                    { id: 'c2', kind: 'group', x: 75, y: 25, w: 120, h: 120 }, // container 2 (px 300,300)
                    { id: 'a', kind: 'item', x: 22, y: 75, w: 20, h: 20 },     // inside c1
                    { id: 'b', kind: 'item', x: 28, y: 75, w: 20, h: 20 },     // inside c1
                ],
                nest: [
                    { parent: 'c1', child: 'a' },
                    { parent: 'c1', child: 'b' },
                ],
            },
            layout: [layout.hierarchy.contain({ padding: 12 })],
            marks: [
                plot.rect({
                    table: 'nodes',
                    contains: (d) => d.kind === 'group',
                    channels: { x: 'x', y: 'y', width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                    edits: [edit.brushSelect(), edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()],
                }),
            ],
        });
        await tick();

        const before = el.getData().nodes.map((d) => ({ ...d }));
        // Select container c1 (0) AND child a (2) — leaving child b (3) unselected.
        el.select([0, 2]);
        const c1Node = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 0);
        // Drag c1 right by +40px (+10 x).
        el.emit({ type: 'dragstart', node: c1Node, x: c1Node.x + c1Node.width / 2, y: c1Node.y + c1Node.height / 2 });
        el.emit({ type: 'drag', node: c1Node, x: c1Node.x + c1Node.width / 2 + 40, y: c1Node.y + c1Node.height / 2 });
        el.emit({ type: 'dragend', node: c1Node, x: c1Node.x + c1Node.width / 2 + 40, y: c1Node.y + c1Node.height / 2 });

        const after = el.getData().nodes;
        // c1, brushed child a, AND unselected child b all shifted by +10 (no double-shift on a!).
        expect(after[0].x - before[0].x).toBeCloseTo(10, 1);
        expect(after[2].x - before[2].x).toBeCloseTo(10, 1);
        expect(after[3].x - before[3].x).toBeCloseTo(10, 1);

        // Now select BOTH leaf siblings a (2) and b (3) and drag them into container c2 (300, 300).
        el.select([2, 3]);
        const aNode = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 2);
        const c2Node = [...el.dom().querySelectorAll('rect.mark')].map((r) => r.__data__).find((d) => d && d.index === 1);
        const dropX = c2Node.x + c2Node.width / 2;
        const dropY = c2Node.y + c2Node.height / 2;
        el.emit({ type: 'dragstart', node: aNode, x: aNode.x + aNode.width / 2, y: aNode.y + aNode.height / 2 });
        el.emit({ type: 'drag', node: aNode, x: dropX, y: dropY });
        el.emit({ type: 'dragend', node: aNode, x: dropX, y: dropY });

        const nestRows = el.getData().nest;
        expect(nestRows.find((r) => r.child === 'a')?.parent).toBe('c2');
        expect(nestRows.find((r) => r.child === 'b')?.parent).toBe('c2');
    });
});
