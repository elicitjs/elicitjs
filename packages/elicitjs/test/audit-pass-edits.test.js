// @vitest-environment jsdom
// Regressions from the interaction-model audit: one test per fix.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { createCompute } from '../src/core/engine/compute.js';
import { normalizeSchema } from '../src/core/schema.js';
import { sameRows, UNVERIFIED } from '../src/edit/shared.js';
import { driverFor } from '../src/edit/drivers/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

/** Run `fn` with warnings on and return the messages it logged. */
function warnings(fn) {
    setWarnings(true);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { fn(); } finally {
        setWarnings(false);
    }
    const out = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    return out;
}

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
    document.body.appendChild(el.dom());
    return { el, changes };
}

describe('the selection follows its row', () => {
    const mount = () => scatter([edit.select(), edit.remove({ name: 'rm', gesture: 'dblclick' })]);

    it('moves to the row\'s new index when a row above it is removed', async () => {
        const { el } = mount();
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select(1);
        el.control('rm', 0).fire();
        expect(el.getSelection()).toBe(0);
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        // The index a listener holds is stale, so it is told.
        expect(heard[heard.length - 1]).toEqual([0, [0]]);
    });

    it('is dropped when its own row is removed', async () => {
        const { el } = mount();
        await tick();
        const heard = [];
        el.select(1);
        el.on('select', (first, all) => heard.push([first, all]));
        el.control('rm', 1).fire();
        expect(el.getSelection()).toBe(null);
        expect(el.getSelectionAll()).toEqual([]);
        expect(heard).toEqual([[null, []]]);
    });

    it('stays on the row through undo and redo', async () => {
        const { el } = mount();
        await tick();
        el.select(1);
        el.control('rm', 0).fire();
        el.undo();
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        expect(el.getSelection()).toBe(1);
        el.redo();
        expect(el.getData()[el.getSelection()]).toMatchObject({ x: 10 });
        expect(el.getSelection()).toBe(0);
    });

    it('keeps its index while the row is only rewritten', async () => {
        const { el } = scatter([edit.select(), edit.move({ channels: ['x', 'y'] })]);
        await tick();
        el.select(2);
        const node = nodeOf(el, 'circle.mark', 2);
        el.emit({ type: 'dragstart', node, x: 360, y: 40 });
        el.emit({ type: 'drag', node, x: 300, y: 100 });
        el.emit({ type: 'dragend', node, x: 300, y: 100 });
        expect(el.getData()[2]).toMatchObject({ x: 75, y: 75 });
        expect(el.getSelectionAll()).toEqual([2]);
    });
});

describe('the selection API checks its index in one place', () => {
    it('toggleSelection refuses a row that is not there', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        let moved;
        const out = warnings(() => { moved = [el.toggleSelection(99), el.toggleSelection(1.5), el.toggleSelection(-1)]; });
        expect(moved).toEqual([false, false, false]);
        expect(heard).toEqual([]);
        expect(el.getSelectionAll()).toEqual([]);
        expect(out.some((m) => /toggleSelection\(99\)/.test(m))).toBe(true);
    });

    it('select treats a fraction as no row', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        el.select(0);
        el.select(1.5);
        expect(el.getSelectionAll()).toEqual([]);
        el.select([2, 0.5]);
        expect(el.getSelectionAll()).toEqual([2]);
    });

    it('reports the event\'s rows in the order getSelectionAll does', async () => {
        const { el } = scatter([edit.select()]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select([2, 0]);
        expect(heard[heard.length - 1][1]).toEqual(el.getSelectionAll());
        expect(el.getSelectionAll()).toEqual([0, 2]);
    });
});

describe('a direct edit\'s `when` under a raised plane', () => {
    // The nearest move raises the plane, so a press on a mark arrives with no node.
    // The create keeps a plane edit live, so nothing falls back to the mark.
    const mount = (when) => scatter([
        edit.move({ channels: ['x', 'y'], when }),
        edit.create({ gesture: 'dblclick' }),
        edit.move({ channels: ['x', 'y'], pick: 'nearest', when: edit.when.shift }),
    ]);

    it('is asked about the row under the pointer', async () => {
        const { el } = mount((ctx) => ctx.datum.x > 20);
        await tick();
        expect(() => {
            el.emit({ type: 'hover', x: 200, y: 200 });
            el.emit({ type: 'dragstart', x: 200, y: 200 });
            el.emit({ type: 'drag', x: 240, y: 200 });
            el.emit({ type: 'dragend', x: 240, y: 200 });
            el.emit({ type: 'click', x: 200, y: 200 });
        }).not.toThrow();
        expect(el.getData()[0].x).toBe(60);
    });

    it('sees the row\'s index', async () => {
        const { el } = mount((ctx) => ctx.index === 0);
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 200 });
        el.emit({ type: 'drag', x: 240, y: 200 });
        el.emit({ type: 'dragend', x: 240, y: 200 });
        expect(el.getData()[0].x).toBe(60);
    });
});

describe('a click edit does not take a press from the plane', () => {
    it('a sweep still starts on a handle that is also selectable', async () => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 0, y: 50 }, { x: 50, y: 50 }, { x: 100, y: 50 }],
            marks: [plot.line({
                channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.line.sweep() } },
                edits: [edit.select()],
            })],
        });
        document.body.appendChild(el.dom());
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 200 });
        el.emit({ type: 'drag', x: 200, y: 300 });
        el.emit({ type: 'dragend', x: 200, y: 300 });
        expect(el.getData()[1].y).toBe(25);
        // The click that follows a still press reaches the mark as before.
        el.emit({ type: 'click', x: 200, y: 300 });
        expect(el.getSelection()).toBe(1);
    });

    it('a nearest move still starts on a point that is also selectable', async () => {
        const { el } = scatter([edit.move({ channels: ['x', 'y'], pick: 'nearest' }), edit.select()]);
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 200 });
        el.emit({ type: 'drag', x: 260, y: 200 });
        el.emit({ type: 'dragend', x: 260, y: 200 });
        expect(el.getData()[0].x).toBe(65);
    });
});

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
        document.body.appendChild(el.dom());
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
        document.body.appendChild(el.dom());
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
        document.body.appendChild(el.dom());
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

describe('a sweep over a band that runs along y', () => {
    it('paints the row under the pointer on an x1/x2 edge', async () => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                t: { type: 'quantitative', domain: [0, 4] },
                lo: { type: 'quantitative', domain: [0, 100] },
                hi: { type: 'quantitative', domain: [0, 100] },
            },
            data: [0, 1, 2, 3, 4].map((t) => ({ t, lo: 20, hi: 80 })),
            marks: [plot.areaX({ channels: {
                y: { field: 't' },
                x1: { field: 'lo', edit: edit.line.sweep() },
                x2: { field: 'hi', edit: edit.line.sweep() },
            } })],
        });
        document.body.appendChild(el.dom());
        await tick();
        // t = 3 is y = 100; hi = 80 is x = 320. Pull that edge in to 60.
        el.emit({ type: 'dragstart', x: 310, y: 100 });
        el.emit({ type: 'drag', x: 240, y: 100 });
        el.emit({ type: 'dragend', x: 240, y: 100 });
        expect(el.getData().map((d) => d.hi)).toEqual([80, 80, 80, 60, 80]);
        expect(el.getData().every((d) => d.lo === 20)).toBe(true);
    });
});

describe('a probe click that settles two marks', () => {
    it('advances the stage once', async () => {
        const stages = [];
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            stage: 0,
            schema: {
                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] },
                s: { type: 'quantitative', domain: [0, 40] },
            },
            data: [{ x: 50, y: 50, s: 10 }],
            marks: [
                plot.point({ channels: { x: { field: 'x', edit: edit.move({ pick: 'probe', stage: 0 }) }, y: { value: 100 } } }),
                plot.point({ channels: { y: { field: 'y', edit: edit.move({ pick: 'probe', stage: 0 }) }, x: { value: 100 } } }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's', edit: edit.resize({ pick: 'probe', stage: 1 }) } } }),
            ],
        });
        document.body.appendChild(el.dom());
        el.on('stage', (s) => stages.push(s));
        await tick();
        el.emit({ type: 'hover', x: 120, y: 120 });
        el.emit({ type: 'click', x: 120, y: 120 });
        // Both stage-0 edits settled on the one click.
        expect(el.getData()[0]).toMatchObject({ x: 30, y: 70 });
        expect(el.getStage()).toBe(1);
        expect(stages).toEqual([1]);
    });
});

describe('pick: "nearest"', () => {
    it('a drag that grabbed nothing at its press picks nothing up on the way', async () => {
        const { el, changes } = scatter([edit.move({ channels: ['x', 'y'], pick: 'nearest', threshold: 30 })]);
        await tick();
        // Row 0 is at (200, 200). Press 150px away, then drag through it.
        el.emit({ type: 'dragstart', x: 50, y: 200 });
        el.emit({ type: 'drag', x: 120, y: 200 });
        el.emit({ type: 'drag', x: 185, y: 200 });
        el.emit({ type: 'drag', x: 300, y: 300 });
        el.emit({ type: 'dragend', x: 300, y: 300 });
        expect(el.getData()[0]).toMatchObject({ x: 50, y: 50 });
        expect(changes.length).toBe(0);
    });

    it('a press within the threshold still grabs, and a click still finds the nearest', async () => {
        const { el } = scatter([
            edit.move({ channels: ['x', 'y'], pick: 'nearest', threshold: 30 }),
            edit.remove({ pick: 'nearest', threshold: 30 }),
        ]);
        await tick();
        el.emit({ type: 'dragstart', x: 210, y: 200 });
        el.emit({ type: 'drag', x: 260, y: 200 });
        el.emit({ type: 'dragend', x: 260, y: 200 });
        expect(el.getData()[0].x).toBe(65);
        el.emit({ type: 'click', x: 45, y: 355 });
        expect(el.getData().length).toBe(2);
    });
});

describe('cycle() on a channel with no list of values', () => {
    it('warns and writes nothing on a continuous size', async () => {
        let el;
        const out = warnings(() => {
            ({ el } = scatter([], {}, { size: { field: 's', edit: edit.cycle() } }));
        });
        await tick();
        const clicked = warnings(() => {
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
        });
        expect(el.getData()[0].s).toBe(12);
        expect(el.canUndo()).toBe(false);
        expect([...out, ...clicked].filter((m) => /cycle\(\)/.test(m)).length).toBe(1);
    });

    it('still steps through a declared list, and stays quiet', async () => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] },
                g: { type: 'categorical', domain: ['p', 'q', 'r'] },
            },
            data: [{ x: 50, y: 50, g: 'p' }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { field: 'g', edit: edit.cycle() } } })],
        });
        document.body.appendChild(el.dom());
        await tick();
        const out = warnings(() => {
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
        });
        expect(el.getData()[0].g).toBe('q');
        expect(out.filter((m) => /cycle\(\)/.test(m))).toEqual([]);
    });
});

describe('toggle on a temporal slot', () => {
    it('a second click on the slot takes the row back', async () => {
        const el = Elicit({
            width: 400, height: 100, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { d: { type: 'temporal', domain: [new Date(2020, 0, 1), new Date(2020, 0, 5)] } },
            data: [],
            marks: [plot.point({ channels: { x: { field: 'd' }, y: { value: 50 } }, edits: [edit.toggle({ channels: ['x'] })] })],
        });
        document.body.appendChild(el.dom());
        await tick();
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(1);
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(0);
    });
});

describe('edit.view.zoom', () => {
    it('keeps minSpan inside the limit', async () => {
        const el = Elicit({
            width: 430, height: 400, margins: { top: 0, right: 0, bottom: 20, left: 30 },
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 50, y: 50 }],
            view: { edits: [edit.view.zoom({ channels: ['x'], minSpan: 20 })] },
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        document.body.appendChild(el.dom());
        await tick();
        // Zoom in hard about the left edge.
        for (let i = 0; i < 12; i++) el.emit({ type: 'wheel', x: 0, y: 100, deltaY: -100 });
        const [lo, hi] = el.getSchema().x.domain;
        expect(lo).toBeGreaterThanOrEqual(0);
        expect(hi - lo).toBeCloseTo(20, 6);
    });
});

describe('edit.trend.slope', () => {
    const mount = (channels) => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [-10, 10] },
                y: { type: 'quantitative', domain: [-10, 10] },
                a: { type: 'quantitative' },
                b: { type: 'quantitative' },
            },
            data: [{ a: 2, b: 0 }],
            marks: [plot.trend({ id: 'line', anchor: 5, channels })],
        });
        document.body.appendChild(el.dom());
        return el;
    };

    it('declares both columns it writes, its own first', async () => {
        const el = mount({ intercept: { field: 'a' }, slope: { field: 'b', edit: edit.trend.slope({ name: 'turn' }) } });
        await tick();
        const [turn] = el.edits({ mark: 'line' });
        expect(turn.channels).toEqual(['slope', 'intercept']);
        expect(turn.fields).toEqual(['b', 'a']);
        // Rotating about x = 5 moves the intercept to hold the pivot's value (2).
        const node = nodeOf(el, 'circle.mark', 1);
        expect(node.channel).toBe('slope');
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: 400, y: 0 });
        el.emit({ type: 'dragend', node, x: 400, y: 0 });
        const { a, b } = el.getData()[0];
        expect(b).toBeCloseTo(8 / 5, 6);
        expect(a + b * 5).toBeCloseTo(2, 6);
    });

    it('writes the slope alone when the intercept is pinned', async () => {
        const el = mount({ intercept: { datum: 2 }, slope: { field: 'b', edit: edit.trend.slope() } });
        await tick();
        const [turn] = el.edits({ mark: 'line' });
        expect(turn.fields).toEqual(['b']);
        const node = nodeOf(el, 'circle.mark', 1);
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: 400, y: 0 });
        el.emit({ type: 'dragend', node, x: 400, y: 0 });
        expect(Object.keys(el.getData()[0]).sort()).toEqual(['a', 'b']);
        expect(el.getData()[0].a).toBe(2);
        expect(el.getData()[0].b).not.toBe(0);
    });
});

describe('the context an edit hands its constraints', () => {
    it('names every column a multi-channel edit writes', () => {
        const schemaSpec = normalizeSchema({ x: { type: 'quantitative' }, y: { type: 'quantitative' } });
        const table = schemaSpec.primary;
        const chart = /** @type {any} */ ({
            tables: { [table]: [{ x: 1, y: 2 }] }, scales: {}, innerWidth: 100, innerHeight: 100, effectiveMargins: {},
        });
        const feature = { id: 'm', table, channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { value: 'red' } } };
        const seen = [];
        const { runEdit } = createCompute(chart, /** @type {any} */ ({
            schemaSpec, seedSchemaSpec: schemaSpec, ui: { session: {}, preview: null }, featureNodes: {},
            hierarchyNodes: null, layoutTables: [], layoutTableFor: () => null, boxHosts: [],
            fitAxesAt: () => ({ x: false, y: false }), markContainsGate: null,
            tableOf: () => chart.tables[table], targetTableOf: () => table, isLockedIn: () => null,
            checkRows: (name, rows, context) => { seen.push(context); return rows; },
            nodeBoxRule: () => null, nodePortsRule: null, containsRule: null, channelsDrawing: () => null,
            settleNodes: () => {}, settledNodes: () => [], heldStill: () => null, activeEdits: () => [],
            selectionPrimary: () => null, commitSelectionEdit: () => false,
            recordHistory: () => {}, notifyChange: () => {}, applyResize: () => {},
        }));
        const write = edit.custom((ctx) => ({ ...ctx.datum, x: 3.3, y: 33.3 }), { channels: ['x', 'y', 'fill'] });
        expect(runEdit(feature, write, { type: 'drag', x: 0, y: 0 }, 0)).toBe(true);
        // `field` is still the first column; `fields` is all of them, and only
        // those the mark binds to a field.
        expect(seen[0].field).toBe('x');
        expect(seen[0].fields).toEqual(['x', 'y']);
        expect(chart.tables[table][0]).toEqual({ x: 3.3, y: 33.3 });
    });
});

describe('one arrow key is one step of the edit', () => {
    // The plot is 400px wide, so a step is 4px of pointer travel (40 with Shift).
    const key = (el, dx, dy, extra = {}) =>
        el.emit({ type: 'nudge', node: nodeOf(el, 'circle.mark', 0), dx, dy, ...extra });

    it('a relative slide moves by the step, and back', async () => {
        const { el, changes } = scatter([], {}, { size: { field: 's', edit: edit.slide() } });
        await tick();
        key(el, 1, 0);
        // 4px of a 120px track over a domain of 28.
        expect(el.getData()[0].s).toBeCloseTo(12 + (4 / 120) * 28, 6);
        expect(changes.length).toBe(1);
        key(el, -1, 0);
        expect(el.getData()[0].s).toBeCloseTo(12, 6);
        // Up and down are not its axis.
        key(el, 0, -1);
        expect(changes.length).toBe(2);
    });

    it('a relative move moves by the step', async () => {
        const { el } = scatter([edit.move({ channels: ['x', 'y'], mode: 'relative' })]);
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 50 });
        key(el, 0, -1);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 51 });
        key(el, -1, 0, { coarse: true });
        expect(el.getData()[0].x).toBeCloseTo(41, 6);
    });

    it('a resize grows and shrinks by the step instead of collapsing', async () => {
        const { el } = scatter([], {}, { size: { field: 's', edit: edit.resize() } });
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0].s).toBeCloseTo(12.28, 6);
        key(el, 0, -1);
        expect(el.getData()[0].s).toBeCloseTo(12.56, 6);
        key(el, -1, 0);
        key(el, 0, 1);
        expect(el.getData()[0].s).toBeCloseTo(12, 6);
    });

    it('an absolute slide steps from its value, not the middle of its track', async () => {
        const { el } = scatter(
            [], {}, { size: { field: 's', edit: edit.slide({ mode: 'absolute' }) } }, [{ x: 50, y: 50, s: 5 }]
        );
        await tick();
        key(el, 1, 0);
        // 4px of a 240px track over a domain of 28.
        expect(el.getData()[0].s).toBeCloseTo(5 + (4 / 240) * 28, 6);
        key(el, -1, 0);
        expect(el.getData()[0].s).toBeCloseTo(5, 6);
    });

    it('each key is one undo entry', async () => {
        for (const made of [
            () => scatter([], {}, { size: { field: 's', edit: edit.slide() } }),
            () => scatter([edit.move({ channels: ['x', 'y'], mode: 'relative' })]),
            () => scatter([], {}, { size: { field: 's', edit: edit.resize() } }),
            () => scatter([edit.move({ channels: ['x', 'y'] })], {}, { size: { field: 's', edit: edit.slide() } }),
        ]) {
            const { el, changes } = made();
            await tick();
            const before = JSON.stringify(el.getData());
            key(el, 1, 0);
            key(el, 1, 0);
            expect(changes.length).toBeGreaterThanOrEqual(2);
            expect(el.undo()).toBe(true);
            expect(el.undo()).toBe(true);
            expect(el.canUndo()).toBe(false);
            expect(JSON.stringify(el.getData())).toBe(before);
        }
    });

    it('an absolute move and a band step are as they were', async () => {
        const { el, changes } = scatter([edit.move({ channels: ['x', 'y'] })]);
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 50 });
        key(el, 0, 1, { coarse: true });
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 40 });
        expect(changes.length).toBe(2);

        const band = Elicit({
            width: 400, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c', 'd'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.point({ channels: { x: { field: 'k', edit: edit.move() }, y: { field: 'v' } } })],
        });
        document.body.appendChild(band.dom());
        await tick();
        key(band, 1, 0);
        expect(band.getData()[0].k).toBe('b');
        key(band, 1, 0, { coarse: true });
        expect(band.getData()[0].k).toBe('c');
        key(band, -1, 0);
        expect(band.getData()[0].k).toBe('b');
    });

    it('`when` still chooses between the edits on a mark', async () => {
        const { el } = scatter([
            edit.move({ channels: ['x', 'y'], when: edit.when.noShift }),
            edit.resize({ channels: ['size'], when: edit.when.shift }),
        ]);
        await tick();
        key(el, 1, 0, { rawEvent: { shiftKey: false } });
        expect(el.getData()[0]).toMatchObject({ x: 51, s: 12 });
        key(el, 1, 0, { coarse: true, rawEvent: { shiftKey: true } });
        expect(el.getData()[0].x).toBe(51);
        expect(el.getData()[0].s).toBeCloseTo(14.8, 6);
        expect(el.undo()).toBe(true);
        expect(el.undo()).toBe(true);
        expect(el.canUndo()).toBe(false);
    });
});

// ── Breaking round, Section D ────────────────────────────────────────────────

describe('edit.scale.categories reports one type', () => {
    it('three edits of type scale.categories, told apart by action', () => {
        const made = edit.scale.categories();
        expect(made.map((e) => e.type)).toEqual(['scale.categories', 'scale.categories', 'scale.categories']);
        expect(made.map((e) => e.action)).toEqual(['add', 'rename', 'remove']);
        expect(made.map((e) => e.gesture)).toEqual(['commit', 'commit', 'click']);
    });
});

describe('per-edit options warn on an edit that ignores them', () => {
    /** Mount each edit on its own chart, let it render, and return the warnings. */
    async function warnedFor(edits) {
        setWarnings(true);
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            for (const e of edits) scatter([e]);
            await tick();
        } finally { setWarnings(false); }
        const out = spy.mock.calls.map((c) => String(c[0]));
        spy.mockRestore();
        return out;
    }
    it('defaults, into, inline, multiline and spans are not universal', async () => {
        const w = await warnedFor([
            edit.move({ defaults: { s: 3 } }),
            edit.resize({ channels: ['size'], into: 'new' }),
            edit.set({ channels: ['x'], inline: true }),
            edit.remove({ multiline: true }),
            edit.slide({ channels: ['x'], spans: true }),
        ]);
        for (const [type, key] of [['move', 'defaults'], ['resize', 'into'], ['set', 'inline'], ['remove', 'multiline'], ['slide', 'spans']]) {
            expect(w.some((m) => m.includes(`${type}()`) && m.includes(`\`${key}\``) && m.includes('not an option')), key).toBe(true);
        }
    });
    it('the edits that read them take them silently', async () => {
        const w = await warnedFor([
            edit.create({ defaults: { s: 3 } }),
            edit.toggle({ defaults: { s: 3 } }),
            edit.editText({ channels: ['x'], multiline: true, inline: true }),
            edit.brushSpan({ spans: true }),
            edit.custom(() => undefined, { inline: true, into: 'new', defaults: {}, spans: true, multiline: true }),
        ]);
        expect(w.filter((m) => m.includes('not an option'))).toEqual([]);
    });
    it('no built-in factory trips its own vocabulary', () => {
        const families = Object.entries(edit).filter(([k, v]) => k !== 'when' && v && typeof v === 'object');
        const all = [
            ...Object.entries(edit).filter(([k, v]) => typeof v === 'function' && k !== 'custom').map(([, f]) => f),
            ...families.flatMap(([, fam]) => Object.values(fam)),
        ];
        for (const f of all) {
            for (const e of [f({})].flat()) {
                const driver = driverFor(e);
                const known = new Set((driver && driver.options) || []);
                const stamped = (e[UNVERIFIED] || []).filter((k) => !known.has(k));
                expect(stamped, e.type).toEqual([]);
            }
        }
    });
});

describe('one primary selection: the lowest index', () => {
    it('getSelection, the select event and ctx.selection agree, whatever the order rows were picked', async () => {
        let seen;
        const { el } = scatter([
            edit.select({ multi: true }),
            edit.custom((ctx) => { seen = ctx.selection; return undefined; }, { name: 'peek', gesture: 'commit' }),
        ]);
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select(2);
        el.toggleSelection(0);
        expect(el.getSelection()).toBe(0);
        expect(el.getSelectionAll()).toEqual([0, 2]);
        expect(heard[heard.length - 1]).toEqual([0, [0, 2]]);
        el.control('peek', 1).set(1);
        expect(seen).toBe(0);
    });
});

describe('a selected row is named by one shape', () => {
    const network = () => {
        const el = Elicit({
            width: 300, height: 300, axes: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
                    links: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
            data: {
                nodes: [{ id: 'a', x: 1, y: 1 }, { id: 'b', x: 5, y: 5 }, { id: 'c', x: 9, y: 9 }],
                links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
            },
            marks: [
                plot.link({ channels: { source: { field: 'source' }, target: { field: 'target' } } }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
            ],
        });
        document.body.appendChild(el.dom());
        return el;
    };
    it('a primary row is a bare index, another table\'s is { table, index }', async () => {
        const el = network();
        await tick();
        const heard = [];
        el.on('select', (first, all) => heard.push([first, all]));
        el.select([{ table: 'links', index: 1 }, 2, { table: 'nodes', index: 0 }]);
        expect(el.getSelectionAll()).toEqual([0, 2, { table: 'links', index: 1 }]);
        expect(el.getSelection()).toBe(0);
        expect(heard[heard.length - 1]).toEqual([0, [0, 2, { table: 'links', index: 1 }]]);
        el.toggleSelection({ table: 'links', index: 0 });
        el.toggleSelection(0);
        expect(el.getSelectionAll()).toEqual([2, { table: 'links', index: 0 }, { table: 'links', index: 1 }]);
    });
    it('with no primary row selected, the primary is the first other row', async () => {
        const el = network();
        await tick();
        el.select({ table: 'links', index: 1 });
        expect(el.getSelection()).toEqual({ table: 'links', index: 1 });
    });
    it('an unknown table warns', async () => {
        const el = network();
        await tick();
        const w = warnings(() => { el.select({ table: 'edges', index: 0 }); });
        expect(w.some((m) => m.includes('no table "edges"'))).toBe(true);
        const t = warnings(() => { el.toggleSelection({ table: 'edges', index: 0 }); });
        expect(t.some((m) => m.includes('toggleSelection'))).toBe(true);
        expect(el.getSelectionAll()).toEqual([]);
    });
});

describe('a direct edit\'s when is latched for the stroke', () => {
    it('a modifier pressed mid-drag neither starts nor stops an edit', async () => {
        const { el } = scatter([
            edit.move({ channels: ['x', 'y'], when: edit.when.noShift }),
            edit.resize({ channels: ['size'], when: edit.when.shift }),
        ]);
        await tick();
        const node = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'dragstart', node, x: 200, y: 200, rawEvent: { shiftKey: false } });
        el.emit({ type: 'drag', node, x: 240, y: 200, rawEvent: { shiftKey: true } });
        el.emit({ type: 'dragend', node, x: 240, y: 200, rawEvent: { shiftKey: true } });
        expect(el.getData()[0]).toMatchObject({ x: 60, y: 50, s: 12 });
    });
});

describe('rotate writes the row it targeted', () => {
    const dial = (pick) => {
        const el = Elicit({
            width: 200, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { a: { type: 'quantitative', domain: [-90, 90] }, x: { type: 'quantitative', domain: [0, 10] } },
            data: [{ a: 0, x: 2 }, { a: 0, x: 8 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, angle: { field: 'a', scale: { range: [-90, 90] } } }, edits: [edit.rotate({ channels: ['angle'], pick, name: 'turn' })] })],
        });
        document.body.appendChild(el.dom());
        return el;
    };
    it('a row-targeted gesture turns one row', async () => {
        const el = dial('direct');
        await tick();
        const node = nodeOf(el, 'circle.mark', 1);
        el.emit({ type: 'dragstart', node, x: 200, y: 0 });
        el.emit({ type: 'drag', node, x: 200, y: 0 });
        el.emit({ type: 'dragend', node, x: 200, y: 0 });
        const [a, b] = el.getData();
        expect(a.a).toBe(0);
        expect(b.a).not.toBe(0);
    });
    it('a plane gesture with no row turns every row', async () => {
        const el = dial('plane');
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 0 });
        el.emit({ type: 'drag', x: 200, y: 0 });
        el.emit({ type: 'dragend', x: 200, y: 0 });
        const [a, b] = el.getData();
        expect(a.a).not.toBe(0);
        expect(b.a).toBe(a.a);
    });
});

describe('nextStage stops at done', () => {
    it('one past the last stage any edit declares', async () => {
        const { el } = scatter([edit.move({ channels: ['x'], stage: 0 }), edit.move({ channels: ['y'], stage: 1 })]);
        await tick();
        const seen = [];
        el.on('stage', (n) => seen.push(n));
        el.nextStage();
        el.nextStage();
        el.nextStage();
        el.nextStage();
        expect(el.getStage()).toBe(2);
        expect(seen).toEqual([1, 2]);
    });
});
