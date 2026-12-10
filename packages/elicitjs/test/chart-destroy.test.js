// @vitest-environment jsdom
// chart.destroy(): a destroyed chart draws and takes nothing more, and on a shared
// dataset it takes back everything it put there: the `change` / `select` / `hover`
// listeners added through chart.on(), and the undo history's hold on it as the layout owner.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { Elicit, plot, edit, ui, setWarnings, onWarning } from '../src/index.js';
import { createHistory } from '../src/core/engine/history.js';
import { flowSpec } from './ui-fixtures.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

afterEach(() => setWarnings(true));
afterEach(() => { vi.unstubAllGlobals(); });

const barSpec = (extra = {}) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        cat: { type: 'categorical', domain: ['a', 'b', 'c'] },
        n: { type: 'quantitative', domain: [0, 100] },
        g: { type: 'categorical', domain: ['p', 'q', 'r'] },
    },
    data: [{ cat: 'a', n: 10, g: 'p' }, { cat: 'b', n: 20, g: 'q' }, { cat: 'c', n: 30, g: 'r' }],
    marks: [plot.barY({
        id: 'bars',
        channels: {
            x: { field: 'cat' },
            y: { field: 'n', edit: edit.move({ name: 'drag' }) },
            fill: { field: 'g', edit: edit.cycle({ name: 'cyc' }) },
        },
        edits: [edit.select({ name: 'sel' }), edit.remove({ name: 'rm', gesture: 'dblclick', stage: 1 })],
    })],
    ...extra,
});

const schema = { v: { type: 'quantitative', domain: [0, 10] } };
const mark = () => plot.point({ channels: { x: { field: 'v', edit: edit.move() } } });

describe('chart.destroy()', () => {
    it('removes the listeners it added to a shared dataset through chart.on()', async () => {
        setWarnings(false);
        const ds = Elicit.dataset({ schema, data: [{ v: 1 }, { v: 2 }] });
        const gone = ds.chart({ marks: [mark()] });
        const kept = ds.chart({ marks: [mark()] });
        const calls = { change: 0, select: 0, hover: 0, kept: 0, dataset: 0 };
        for (const type of ['change', 'select', 'hover']) gone.on(type, () => calls[type]++);
        kept.on('change', () => calls.kept++);
        ds.on('change', () => calls.dataset++);
        await tick();
        gone.destroy();
        ds.set('v', 5, { index: 0 });
        ds.select(1);
        ds.hover(0);
        expect(calls).toEqual({ change: 0, select: 0, hover: 0, kept: 1, dataset: 1 });
        kept.destroy();
    });

    it('leaves the unsubscribe chart.on() returned working', async () => {
        setWarnings(false);
        const ds = Elicit.dataset({ schema, data: [{ v: 1 }] });
        const c = ds.chart({ marks: [mark()] });
        let n = 0;
        const off = c.on('change', () => n++);
        expect(off()).toBe(true);
        ds.set('v', 4, { index: 0 });
        expect(n).toBe(0);
        c.destroy();
    });

    it('attaches nothing, without a warning, when chart.on() is called after destroy', async () => {
        const ds = Elicit.dataset({ schema, data: [{ v: 1 }] });
        const c = ds.chart({ marks: [mark()] });
        await tick();
        c.destroy();
        const warned = [];
        const offWarning = onWarning((w) => warned.push(w.code));
        let n = 0;
        const off = c.on('change', () => n++);
        c.on('render', () => n++);
        ds.set('v', 4, { index: 0 });
        offWarning();
        expect(n).toBe(0);
        expect(off()).toBe(false);
        expect(warned).toEqual([]);
    });
});

describe('a destroyed chart is inert', () => {
    it('destroy() before the first frame cancels it', async () => {
        const el = Elicit(barSpec());
        attach(el);
        el.destroy();
        await tick();
        expect(el.dom().querySelector('svg')).toBeNull();
        el.dom().remove();
    });

    it('draws nothing more, clears its stage listeners, and warns for a call that would drive it', async () => {
        const el = mount(barSpec());
        await tick();
        let stages = 0;
        let renders = 0;
        el.on('stage', () => { stages++; });
        el.destroy();
        el.on('render', () => { renders++; });
        const w = await captureWarnings(() => {
            el.setStage(1);
            el.nextStage();
            el.control('drag', 0).set(77);
            el.emit({ type: 'click', x: 10, y: 10 });
        });
        expect(el.getStage()).toBe(0);
        expect(stages).toBe(0);
        expect(renders).toBe(0);
        expect(el.getData()[0].n).toBe(10);
        for (const call of ['setStage', 'nextStage', 'control', 'emit']) {
            expect(w.some((m) => m.includes(`chart.${call}()`) && m.includes('destroyed'))).toBe(true);
        }
        // The dataset is not the chart's to end: it still takes a write.
        expect(el.set('n', 5, { index: 1 })).toBe(true);
        expect(() => el.destroy()).not.toThrow();
    });

    it('a live chart warns for none of it', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await captureWarnings(() => {
            el.setStage(1);
            el.control('drag', 0).set(77);
            el.emit({ type: 'click', x: 10, y: 10 });
        });
        expect(w).toEqual([]);
        expect(el.getData()[0].n).toBe(77);
    });

    it('cancels the pending reflow frame', async () => {
        let resized = () => {};
        vi.stubGlobal('ResizeObserver', class {
            constructor(cb) { resized = cb; }
            observe() {}
            disconnect() {}
        });
        const asked = [];
        const cancelled = [];
        vi.stubGlobal('requestAnimationFrame', () => { asked.push(asked.length + 100); return asked[asked.length - 1]; });
        vi.stubGlobal('cancelAnimationFrame', (id) => { cancelled.push(id); });
        const el = Elicit(barSpec({ responsive: 'reflow' }));
        attach(el);
        await tick();
        // The frame the resize asks for, told apart from any the motion clock asked for.
        const before = asked.length;
        resized();
        expect(asked).toHaveLength(before + 1);
        el.destroy();
        expect(cancelled).toContain(asked[before]);
        el.dom().remove();
    });

    it('ui.attach on it warns and attaches nothing', async () => {
        const el = mount(flowSpec());
        await tick();
        el.destroy();
        let built = 0;
        const w = await captureWarnings(() => { ui.attach(el, [ui.custom(() => { built++; })]); });
        expect(built).toBe(0);
        expect(el.dom().querySelector('.elicit-ui')).toBeNull();
        expect(w.some((m) => m.includes('ui.attach') && m.includes('destroyed'))).toBe(true);
    });
});

describe('chart.destroyed', () => {
    it('is false until destroy() runs, and read-only', async () => {
        const el = mount(barSpec());
        expect(el.destroyed).toBe(false);
        el.destroy();
        expect(el.destroyed).toBe(true);
        expect(el.dom().hasAttribute('data-elicit-destroyed')).toBe(false);
        expect(() => { 'use strict'; el.destroyed = false; }).toThrow();
    });
});

describe('history', () => {
    it('forgets a detached chart as the layout owner of its snapshots', () => {
        const hook = { snapshot: () => null, restore: () => {} };
        const state = { tables: { data: [{ v: 1 }] }, contextRows: {} };
        const layout = { owner: hook };
        const h = createHistory(state, {
            schemaSpec: { tables: { data: { fields: {} } } }, charts: [], layout,
            isContextRow: () => false, notifyChange: () => {}, update: () => {},
        });
        h.recordHistory(hook);
        state.tables = { data: [{ v: 2 }] };
        h.forget(hook);
        layout.owner = null;
        h.undo();
        expect(layout.owner).toBe(null);
    });
});
