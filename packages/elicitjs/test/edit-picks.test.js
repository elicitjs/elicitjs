// @vitest-environment jsdom
// One rule for every edit: an edit receives a node it `grabs`, whether a press
// lands on it, a proximity driver finds it, a keyboard step or `chart.control`
// names its row. A pick or gesture the edit cannot honour warns and is dropped.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings, onWarning } from '../src/index.js';
import { drivers } from '../src/edit/drivers/index.js';
import { BUILTIN_PICKS } from '../src/edit/shared.js';
import { tick, attach } from './helpers.js';

afterEach(() => setWarnings(false));

/** Run `fn` with warnings on and return the records' codes and messages. */
function warningsOf(fn) {
    setWarnings(true);
    /** @type {string[]} */
    const out = [];
    const off = onWarning((w) => { out.push(`${w.code}: ${w.message}`); });
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { fn(); } finally { off(); spy.mockRestore(); setWarnings(false); }
    return out;
}

const box = { width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false };
const stackSchema = {
    c: { type: 'categorical', domain: ['a'] },
    k: { type: 'categorical', domain: ['p', 'q', 'r', 's'] },
    v: { type: 'quantitative', domain: [0, 100] },
};
const stackRows = () => [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }, { c: 'a', k: 'r', v: 10 }];

/** @param {any} e */
function stackedBar(e) {
    const el = Elicit({
        ...box, schema: stackSchema, data: stackRows(),
        marks: [plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } }, edits: [e] })],
    });
    attach(el);
    return el;
}
/** @param {any} el */
const nodesOf = (el, sel) => [...el.dom().querySelectorAll(sel)].map((n) => n.__data__);
/** @param {any} el */
const boundaries = (el) => nodesOf(el, 'circle').filter((n) => n && n.edge);
/** @param {any} el @param {any} a @param {any} b */
function drag(el, a, b) {
    el.emit({ type: 'dragstart', ...a });
    el.emit({ type: 'drag', ...b });
    el.emit({ type: 'dragend', ...b });
}
const total = (/** @type {any[]} */ rows) => rows.reduce((s, d) => s + d.v, 0);

describe('the built-in picks', () => {
    it('are the registered drivers, plus direct', () => {
        expect([...BUILTIN_PICKS].sort()).toEqual(['direct', ...drivers.map((d) => d.name)].sort());
    });
});

describe('stack edits under a proximity pick', () => {
    it('stack.edge({ pick: "nearest" }) drags the boundary nearest the press', async () => {
        const el = stackedBar(edit.stack.edge({ pick: 'nearest' }));
        await tick();
        const [, second] = boundaries(el);
        // 12px beside the q|r boundary handle, then up.
        drag(el, { x: second.cx + 12, y: second.cy }, { x: second.cx + 12, y: second.cy - 30 });
        const rows = el.getData();
        expect(rows[0].v).toBe(30);
        expect(rows[1].v).toBeGreaterThan(20);
        expect(rows[2].v).toBeLessThan(10);
        expect(total(rows)).toBeCloseTo(60, 6);
    });

    it('stack.cut({ pick: "nearest" }) cuts the segment under the pointer', async () => {
        const el = stackedBar(edit.stack.cut({ pick: 'nearest' }));
        await tick();
        const top = nodesOf(el, 'rect.mark').find((n) => n.index === 2);
        el.emit({ type: 'click', x: top.x + top.width / 2, y: top.y + top.height / 2 });
        const rows = el.getData();
        expect(rows.length).toBe(4);
        expect(total(rows)).toBeCloseTo(60, 6);
        // The other segments are untouched.
        expect(rows.filter((d) => d.k === 'p')[0].v).toBe(30);
        expect(rows.filter((d) => d.k === 'q')[0].v).toBe(20);
    });

    it('stack.cut({ pick: "probe" }) previews a ghost on hover and commits on click', async () => {
        const el = stackedBar(edit.stack.cut({ pick: 'probe' }));
        await tick();
        const top = nodesOf(el, 'rect.mark').find((n) => n.index === 2);
        const px = top.x + top.width / 2, py = top.y + top.height / 2;
        el.emit({ type: 'hover', x: px, y: py });
        const ghosts = nodesOf(el, 'rect').filter((n) => n && n.ghost);
        expect(ghosts.length).toBeGreaterThan(0);
        expect(el.getData().length).toBe(3);
        el.emit({ type: 'click', x: px, y: py });
        expect(el.getData().length).toBe(4);
    });

    it('stack.merge({ pick: "nearest" }) merges at the boundary nearest the dblclick', async () => {
        const el = stackedBar(edit.stack.merge({ pick: 'nearest' }));
        await tick();
        const [first] = boundaries(el);
        el.emit({ type: 'dblclick', x: first.cx + 10, y: first.cy });
        expect(el.getData().map((d) => d.v)).toEqual([50, 10]);
    });

    it('a pie boundary takes nearest too', async () => {
        const el = Elicit({
            ...box, schema: stackSchema, data: stackRows(),
            marks: [plot.arc({ outerRadius: 80, channels: { theta: { field: 'v' }, stack: { field: 'k' } }, edits: [edit.stack.edge({ pick: 'nearest' })] })],
        });
        attach(el);
        await tick();
        const [first] = boundaries(el);
        // Press beside the handle and swing a little around the centre.
        drag(el, { x: first.cx + 6, y: first.cy + 6 }, { x: first.cx + 30, y: first.cy + 30 });
        const rows = el.getData();
        expect(rows[0].v).not.toBe(30);
        expect(total(rows)).toBeCloseTo(60, 6);
    });
});

describe('a keyboard step on a stack boundary', () => {
    it('moves the boundary it is on, keeping the total', async () => {
        for (const which of [0, 1]) {
            const el = stackedBar(edit.stack.edge());
            await tick();
            const node = { ...boundaries(el)[which] };
            el.emit({ type: 'nudge', node, dx: 0, dy: -1 });
            const rows = el.getData();
            expect(total(rows)).toBeCloseTo(60, 6);
            // One step up moves value from the segment above to the one below.
            expect(rows[which].v).toBeGreaterThan(stackRows()[which].v);
            expect(rows[which + 1].v).toBeLessThan(stackRows()[which + 1].v);
            expect(rows[which + 1].v).toBeGreaterThan(0);
        }
    });
});

describe('a proximity drag edit takes the arrow keys', () => {
    const schema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } };
    it('its nodes take focus and a step moves the row', async () => {
        const el = Elicit({
            ...box, schema, data: [{ x: 2, y: 50 }, { x: 8, y: 50 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['y'], pick: 'nearest' })] })],
        });
        attach(el);
        await tick();
        const circles = [...el.dom().querySelectorAll('circle.mark')];
        expect(circles.every((c) => c.getAttribute('tabindex') === '0')).toBe(true);
        el.emit({ type: 'nudge', node: { ...circles[1].__data__ }, dx: 0, dy: -1 });
        expect(el.getData()[1].y).toBeGreaterThan(50);
        expect(el.getData()[0].y).toBe(50);
    });
});

describe('a pick the edit cannot honour', () => {
    it('warns and keeps the edit\'s own default', () => {
        /** @type {any} */
        let e;
        const lines = warningsOf(() => { e = edit.move({ pick: 'plane' }); });
        expect(e.pick).toBe('direct');
        expect(lines.some((l) => /edit\.move\(\) takes pick .*"plane"/.test(l))).toBe(true);
    });

    it('line.draw never takes the sweep driver', async () => {
        /** @type {any} */
        let e;
        const lines = warningsOf(() => { e = edit.line.draw({ pick: 'sweep' }); });
        expect(e.pick).toBe('draw');
        expect(lines.some((l) => /line\.draw/.test(l))).toBe(true);
    });

    it('an edit bound to a driver drops an author\'s driver name too', () => {
        warningsOf(() => {
            expect(edit.network.rewire({ pick: 'lasso' }).pick).toBe('direct');
            expect(edit.hierarchy.nest({ pick: 'nearest' }).pick).toBe('direct');
            expect(edit.brushSpan({ pick: 'nearest' }).pick).toBe('brush');
        });
    });

    it('an author\'s driver name passes a row edit, for that driver to serve', () => {
        const lines = warningsOf(() => { expect(edit.move({ pick: 'lasso' }).pick).toBe('lasso'); });
        expect(lines.filter((l) => l.startsWith('ignored-option'))).toEqual([]);
    });

    it('legend and scale edits stay direct', () => {
        warningsOf(() => {
            expect(edit.legend.category({ pick: 'nearest' }).pick).toBe('direct');
            expect(edit.legend.value({ pick: 'nearest' }).pick).toBe('direct');
            expect(edit.scale.categories({ pick: 'nearest' }).every((e) => e.pick === 'direct')).toBe(true);
        });
    });

    it('geo.moveSeries names itself in the warning', () => {
        const lines = warningsOf(() => edit.geo.moveSeries({ pick: 'nearest' }));
        expect(lines.some((l) => l.includes('edit.geo.moveSeries()'))).toBe(true);
    });
});

describe('a gesture the edit cannot honour', () => {
    it('a click edit never runs on every drag tick', () => {
        warningsOf(() => {
            expect(edit.remove({ gesture: 'drag' }).gesture).toBe('click');
            expect(edit.cycle({ gesture: 'drag' }).gesture).toBe('click');
            expect(edit.stack.cut({ gesture: 'drag' }).gesture).toBe('click');
            expect(edit.remove({ gesture: 'dblclick' }).gesture).toBe('dblclick');
        });
    });
});

describe('`grabs` decides which nodes a direct edit acts on', () => {
    it('a press on a segment does not start stack.edge', async () => {
        const el = stackedBar(edit.stack.edge());
        await tick();
        const seg = nodesOf(el, 'rect.mark').find((n) => n.index === 1);
        drag(el, { x: seg.x + seg.width / 2, y: seg.y + 2, node: seg }, { x: seg.x + seg.width / 2, y: seg.y - 30, node: seg });
        expect(el.getData().map((d) => d.v)).toEqual([30, 20, 10]);
    });

    it('a caller\'s `when` cannot widen it', () => {
        const e = edit.stack.edge({ when: () => true });
        expect(e.grabs({ stack: {}, edge: true })).toBe(true);
        expect(e.grabs({ stack: {} })).toBe(false);
    });
});

describe('a probe keeps the row its press took', () => {
    it('commits to that row even when released far away', async () => {
        const schema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } };
        const el = Elicit({
            ...box, schema, data: [{ x: 2, y: 50 }, { x: 8, y: 50 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['y'], pick: 'probe' })] })],
        });
        attach(el);
        await tick();
        const c = nodesOf(el, 'circle.mark')[1];
        drag(el, { x: c.cx, y: c.cy }, { x: c.cx + 60, y: c.cy - 60 });
        expect(el.getData()[1].y).toBeGreaterThan(50);
        expect(el.getData()[0].y).toBe(50);
    });
});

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
        attach(el);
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
