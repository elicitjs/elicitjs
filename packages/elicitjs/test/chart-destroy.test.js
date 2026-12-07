// @vitest-environment jsdom
// chart.destroy() on a shared dataset takes back everything the chart put there:
// the `change` / `select` / `hover` listeners added through chart.on(), and the
// undo history's hold on it as the layout owner.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings, onWarning } from '../src/index.js';
import { createHistory } from '../src/core/engine/history.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => setWarnings(true));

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
