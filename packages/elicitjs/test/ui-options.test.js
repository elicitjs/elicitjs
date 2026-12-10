// @vitest-environment jsdom
// The options of a `ui` part: the keys each part and `ctx` helper reads (a key outside
// them warns `unknown-option` and is ignored), the `on` SceneQuery and a placement.
import { describe, it, expect } from 'vitest';
import { Elicit, ui } from '../src/index.js';
import { flowSpec, px, steps, frame, fire } from './ui-fixtures.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

async function chartOf(spec = flowSpec()) {
    const el = attach(Elicit(spec));
    await tick();
    return el;
}

/** The one warning `fn` gives. */
function onlyWarning(fn) {
    const lines = captureWarnings(fn);
    expect(lines.length, lines.join('\n')).toBe(1);
    return lines[0];
}

describe('nested part options', () => {
    it('ui.actions: a key its `on` query does not have', () => {
        let part;
        const line = onlyWarning(() => { part = ui.actions({ on: { marks: 'note' } }); });
        expect(line).toBe('[elicit] unknown-option: ui.actions on({ marks: … }) is not an option this SceneQuery reads, so it is ignored. SceneQuery options are: channel, index, mark, side, table.');
        expect(part.type).toBe('actions');
    });

    it('ui.actions: a key an item does not have', () => {
        const line = onlyWarning(() => ui.actions({ items: [{ icon: 'trash', lable: 'Remove', edit: 'delete' }] }));
        expect(line).toContain('unknown-option: ui.actions item({ lable: … })');
    });

    it('ui.handles: a key its `on` query does not have', () => {
        const line = onlyWarning(() => ui.handles({ on: { mak: 'note' } }));
        expect(line).toContain('unknown-option: ui.handles on({ mak: … })');
    });

    it('ui.contextMenu: a key an entry, or its `on` query, does not have', () => {
        const lines = captureWarnings(() => ui.contextMenu({ items: [{ lable: 'x' }, { label: 'y', on: { marks: 'note' } }] }));
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain('unknown-option: ui.contextMenu item({ lable: … })');
        expect(lines[1]).toContain('unknown-option: ui.contextMenu item on({ marks: … })');
    });

    it('ui.contextMenu: the entries a function gives are checked when it is called', async () => {
        const el = await chartOf();
        ui.attach(el, [ui.contextMenu({ items: () => [{ label: 'Mine', onSelct: () => {} }] })]);
        const line = onlyWarning(() => fire(el.dom(), 'contextmenu', { x: 380, y: 280 }));
        expect(line).toContain('unknown-option: ui.contextMenu item({ onSelct: … })');
        // The row is still offered, as it was.
        expect(el.dom().querySelector('.elicit-ui-menu').textContent).toContain('Mine');
    });

    it('ui.network: a key its `menu` or `edits` does not have', () => {
        const lines = captureWarnings(() => ui.network({ menu: { chanel: 'fill' }, edits: { conect: 'link' } }));
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain('unknown-option: ui.network menu({ chanel: … })');
        expect(lines[1]).toContain('unknown-option: ui.network edits({ conect: … })');
    });

    it('ui.attach: a key `motion` does not have, and the default fade stands', async () => {
        const el = await chartOf();
        let line;
        const lines = captureWarnings(() => { ui.attach(el, [], { motion: { duraton: 400 } }); });
        [line] = lines;
        expect(lines).toHaveLength(1);
        expect(line).toContain('unknown-option: ui.attach motion({ duraton: … })');
        const layer = el.dom().querySelector('.elicit-ui');
        expect(layer.hasAttribute('data-motion')).toBe(true);
        expect(layer.style.getPropertyValue('--elicit-ui-motion')).toBe('150ms');
    });
});

describe('the ctx helpers', () => {
    it('ctx.button, ctx.menu, ctx.drag and ctx.capture warn on a key they do not read', async () => {
        const el = await chartOf();
        const lines = await captureWarnings(async () => {
            ui.attach(el, [ui.custom((ctx) => {
                const btn = ctx.button({ icon: 'plus', lable: 'Add' });
                ctx.place(btn, { x: 10, y: 10 });
                ctx.drag(btn, { onStart: () => {} });
                ctx.capture({ up: () => {} });
                ctx.menu([{ label: 'A', onClick: () => {} }], { x: 5, y: 5 });
            })]);
            await tick();
        });
        expect(lines).toEqual([
            expect.stringContaining('unknown-option: ctx.button({ lable: … })'),
            expect.stringContaining('unknown-option: ctx.drag handlers({ onStart: … })'),
            expect.stringContaining('unknown-option: ctx.capture handlers({ up: … })'),
            expect.stringContaining('unknown-option: ctx.menu item({ onClick: … })'),
        ]);
    });

    it('ctx.place warns on an unknown key or `at`, and sits at the centre as before', async () => {
        const el = await chartOf();
        /** @type {HTMLElement[]} */
        const els = [];
        const lines = await captureWarnings(async () => {
            ui.attach(el, [ui.custom((ctx) => {
                const a = ctx.layer.ownerDocument.createElement('div');
                const b = ctx.layer.ownerDocument.createElement('div');
                ctx.place(a, { x: 10, y: 10 }, { at: 'middle', ofset: 4 });
                ctx.place(b, { x: 10, y: 10 }, { at: 'center' });
                els.push(a, b);
            })]);
            await tick();
        });
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain('unknown-option: ctx.place placement({ ofset: … })');
        expect(lines[1]).toBe('[elicit] invalid-value: ctx.place(el, anchor, { at }) is one of "center", "top", "right", "bottom", "left", "top-left", "top-right", "bottom-left", "bottom-right", got "middle". Using "center".');
        expect(els[0].style.transform).toBe(els[1].style.transform);
    });

    it('a placement function is checked on the first placement that states anything', async () => {
        const el = await chartOf();
        let calls = 0;
        const lines = await captureWarnings(async () => {
            ui.attach(el, [ui.custom((ctx) => {
                const a = ctx.layer.ownerDocument.createElement('div');
                ctx.place(a, { x: 10, y: 10 }, () => (++calls > 1 ? { side: 'top' } : {}));
                ctx.refresh();
                ctx.refresh();
            })]);
            await tick();
        });
        expect(lines).toEqual([expect.stringContaining('unknown-option: ctx.place placement({ side: … })')]);
    });
});

describe('the `on` query', () => {
    const S = steps();
    const grips = (el) => [...el.dom().querySelectorAll('.elicit-ui-handle:not([hidden])')];

    it('reads every key of its `on` query without a warning', async () => {
        expect(await captureWarnings(() => { ui.handles({ on: { mark: 'note', index: 1 } }); ui.handles({ on: { mark: 'note' } }); ui.handles(); })).toEqual([]);
    });

    it('ui.handles puts grips only on the rows its query picks', async () => {
        const el = mount(flowSpec());
        await tick();
        ui.attach(el, [ui.handles({ on: { mark: 'note', index: 1 } })]);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        expect(grips(el)).toHaveLength(0);
        fire(el.dom(), 'pointermove', px(S[1]));
        await frame();
        expect(grips(el).length).toBeGreaterThan(0);
    });

    it('a contextMenu item takes a SceneQuery, and a bare string warns', async () => {
        const menuLabels = (el) => [...document.querySelectorAll('.elicit-ui-menu [role="menuitem"]')].map((b) => b.textContent);
        const el = mount(flowSpec());
        await tick();
        ui.attach(el, [ui.contextMenu({ items: [
            { label: 'On the second', on: { mark: 'note', index: 1 }, onSelect: () => {} },
            { label: 'On any note', on: { mark: 'note' }, onSelect: () => {} },
        ] })]);
        fire(el.dom(), 'contextmenu', px(S[0]));
        expect(menuLabels(el)).toEqual(['On any note']);
        const w = await captureWarnings(() => {
            const items = [{ label: 'Old', on: 'note', onSelect: () => {} }];
            const b = mount(flowSpec());
            ui.attach(b, [ui.contextMenu({ items })]);
            return tick().then(() => fire(b.dom(), 'contextmenu', px(S[0])));
        });
        expect(w.some((m) => m.includes('on: { mark: "note" }'))).toBe(true);
    });
});

describe('ui.actions placement', () => {
    it('warns for a placement it does not have and uses the default', async () => {
        const el = mount(flowSpec());
        await tick();
        const item = { icon: 'trash', label: 'Remove', edit: 'delete' };
        const w = await captureWarnings(() => { ui.attach(el, [ui.actions({ on: { mark: 'note' }, placement: 'topright', items: [item] })]); });
        expect(w).toHaveLength(1);
        expect(w[0]).toContain('"topright"');
        fire(el.dom(), 'pointermove', px(steps()[0]));
        await frame();
        // Off the top-right corner, not centred on the mark.
        expect(el.dom().querySelector('.elicit-ui-group').style.transform).toContain('translate(0, -100%)');
        expect(await captureWarnings(() => { ui.actions({ placement: 'bottom-left' }); ui.actions(); })).toEqual([]);
    });
});

describe('valid options', () => {
    it('the parts and helpers say nothing for the keys they read', async () => {
        const el = await chartOf();
        const S = steps();
        const lines = await captureWarnings(async () => {
            ui.attach(el, [
                ui.contextMenu({ items: [
                    { edit: 'add', label: 'Add', icon: 'plus', on: 'plane' },
                    { separator: true },
                    { heading: 'Kind' },
                    { channel: 'fill', mark: 'note', values: ['a', 'b'], label: false },
                    { label: 'Mine', tone: 'danger', disabled: false, onSelect: () => {}, on: { mark: 'note', table: 'steps' } },
                ] }),
                ui.actions({ on: { mark: 'note' }, items: [{ icon: 'trash', label: 'Remove', tone: 'danger', edit: 'delete', show: () => true }, { icon: 'plus', label: 'Mine', onClick: () => {} }], placement: 'top' }),
                ui.handles({ on: { mark: 'note' } }),
                ui.network({ menu: { channel: 'fill' }, edits: { connect: 'link', rewire: 'rewire', reverse: 'reverse', unlink: 'unlink', remove: 'delete', create: 'add' } }),
                ui.custom((ctx) => {
                    const btn = ctx.button({ icon: 'plus', label: 'Add', tone: 'danger', onClick: () => {} });
                    ctx.place(btn, { x: 10, y: 10 }, { at: 'top-left', offset: 4, dx: 1, dy: 2 });
                    ctx.drag(btn, { start() {}, move() {}, end() {}, cancel() {}, click() {} });
                    ctx.menu([{ label: 'A', icon: 'plus', swatch: '#fff', checked: true, disabled: false, tone: 'danger', onSelect() {} }, { separator: true }, { heading: 'H' }], { x: 5, y: 5 });
                }),
            ], { motion: { duration: 100 } });
            await tick();
            fire(el.dom(), 'contextmenu', px(S[0]));
            fire(el.dom(), 'contextmenu', { x: 380, y: 280 });
        });
        expect(lines).toEqual([]);
    });
});
