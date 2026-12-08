// @vitest-environment jsdom
// `ds.set` on a locked row refuses the write and says so. The context menu,
// which writes through it, lists a locked row's values without letting one be picked.
import { describe, it, expect } from 'vitest';
import { Elicit, ui } from '../src/index.js';
import { flowSpec, px, steps, fire } from './ui-fixtures.js';
import { attach, tick, captureWarnings } from './helpers.js';

const spec = {
    schema: { n: { type: 'quantitative', domain: [0, 100] } },
    data: [{ n: 10 }, { n: 20 }],
    lock: 'seed',
};

describe('ds.set on a locked row', () => {
    it('writes nothing, returns false and warns write-refused', () => {
        const ds = Elicit.dataset(spec);
        let done;
        const w = captureWarnings(() => { done = ds.set('n', 50, { index: 0 }); });
        expect(done).toBe(false);
        expect(ds.getData()).toEqual([{ n: 10 }, { n: 20 }]);
        expect(ds.canUndo()).toBe(false);
        expect(w.filter((m) => /write-refused/.test(m))).toHaveLength(1);
        expect(w.join('\n')).toMatch(/row 0 of "data" is locked, so nothing is written/);
    });

    it('does not warn when the row is not locked, or the value is the one it holds', () => {
        const open = Elicit.dataset({ ...spec, lock: undefined });
        const locked = Elicit.dataset(spec);
        const w = captureWarnings(() => {
            expect(open.set('n', 50, { index: 0 })).toBe(true);
            expect(locked.set('n', 10, { index: 0 })).toBe(false);
        });
        expect(w).toEqual([]);
    });
});

describe('ui.contextMenu on a locked row', () => {
    const S = steps();
    const rowsOf = (el) => [...el.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')];

    it('lists the values, disabled, and a click writes nothing and warns nothing', async () => {
        const el = Elicit(flowSpec({ extra: { lock: 'seed' } }));
        attach(el);
        await tick();
        ui.attach(el, [ui.contextMenu({ items: [{ channel: 'fill', label: 'Kind' }] })]);
        fire(el.dom(), 'contextmenu', px(S[0]));
        expect(rowsOf(el).map((r) => r.textContent)).toEqual(['a', 'b', 'c']);
        expect(rowsOf(el).every((r) => r.getAttribute('aria-disabled') === 'true')).toBe(true);
        const w = captureWarnings(() => rowsOf(el).find((r) => r.textContent === 'c').click());
        expect(w).toEqual([]);
        expect(el.getData().steps[0].kind).toBe('a');
    });

    it('leaves them enabled on a row that is not locked', async () => {
        const el = Elicit(flowSpec());
        attach(el);
        await tick();
        ui.attach(el, [ui.contextMenu({ items: [{ channel: 'fill', label: 'Kind' }] })]);
        fire(el.dom(), 'contextmenu', px(S[0]));
        expect(rowsOf(el).some((r) => r.hasAttribute('aria-disabled'))).toBe(false);
    });
});
