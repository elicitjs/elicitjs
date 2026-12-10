// @vitest-environment jsdom
// The `ui` controls show for the selected row as well as the hovered one, stay
// while keyboard focus is inside them, and a press on the layer's own buttons
// does not hide them. jsdom does no layout and has no touch: a finger is a
// pointer event with a button down and `pointerType: 'touch'`.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Elicit, ui, edit, plot, setWarnings } from '../src/index.js';
import { flowSpec, px, steps, frame, linger, fire } from './ui-fixtures.js';
import { tick, attach } from './helpers.js';

// The UI's linger and frame throttle run on timers: fake them, so a test waits no real time.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); });

afterEach(() => { setWarnings(true); });
async function mount(spec, parts) {
    const el = Elicit(spec);
    attach(el);
    await tick();
    ui.attach(el, parts);
    return el;
}
const S = steps();
const grips = (el) => [...el.dom().querySelectorAll('.elicit-ui-handle:not([hidden])')];
const buttons = (el) => [...el.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-button')];
const at = (g) => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(g.style.transform); return m ? { x: +m[1], y: +m[2] } : null; };
const step = (row) => ({ table: 'steps', index: row });
const key = (target, k, init = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }));
// Focus from the keyboard: a Tab, then the focus lands.
const tabTo = (target) => { key(document.activeElement || document.body, 'Tab'); target.focus(); };

// jsdom re-decides `:focus-visible` from whichever event it saw last. A browser
// keeps it: focus shows as the keyboard's after a key, and as the pointer's
// after a press. Model that for these tests.
const realMatches = Element.prototype.matches;
let keyboardLast = false;
const onKey = () => { keyboardLast = true; };
const onPress = () => { keyboardLast = false; };
beforeEach(() => {
    keyboardLast = false;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('mousedown', onPress, true);
    Element.prototype.matches = function matches(selector) {
        if (selector === ':focus-visible') return this === document.activeElement && keyboardLast;
        return realMatches.call(this, selector);
    };
});
afterEach(() => {
    Element.prototype.matches = realMatches;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onPress, true);
    document.removeEventListener('mousedown', onPress, true);
});

/** A pointer event from a finger: a button down, `pointerType: 'touch'`. */
function touch(target, type, point, init = {}) {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, buttons: type === 'pointerup' ? 0 : 1, ...init });
    Object.defineProperty(e, 'pointerType', { value: 'touch' });
    Object.defineProperty(e, 'pointerId', { value: 7 });
    target.dispatchEvent(e);
    return e;
}

// Three bars of a width the grips set, side by side, with a selecting click.
const boxes = (edits = [edit.select()]) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        w: { type: 'quantitative', domain: [20, 100] },
        x: { type: 'quantitative', domain: [0, 100] },
        y: { type: 'quantitative', domain: [0, 100] },
    },
    data: [{ w: 40, x: 20, y: 50 }, { w: 40, x: 50, y: 50 }, { w: 40, x: 80, y: 50 }],
    marks: [plot.rect({ id: 'box', height: 40, edits, channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: { range: [20, 100] } } } })],
});
// Row i's centre in inner pixels. Each box is 40px wide: row 0 spans x 60..100.
const centre = (i) => ({ x: [80, 200, 320][i], y: 150 });

describe('ui.handles on the selected row', () => {
    it('shows the grips of the selected row with no pointer, and hides them when the selection clears', async () => {
        const el = await mount(flowSpec(), [ui.handles({ on: { mark: 'note' } })]);
        expect(grips(el)).toHaveLength(0);
        el.select(step(1));
        expect(grips(el)).toHaveLength(2);
        // Row 1's box spans x 240..360: the left grip sits on its bottom-left corner,
        // a little out, clear of the ports.
        expect(at(grips(el)[0]).x).toBeCloseTo(240, -1);
        el.select(null);
        expect(grips(el)).toHaveLength(0);
    });

    it('with several rows selected, uses the lowest', async () => {
        const el = await mount(flowSpec(), [ui.handles({ on: { mark: 'note' } })]);
        el.select([step(2), step(1)]);
        expect(at(grips(el)[0]).x).toBeCloseTo(240, -1);
    });

    it('hover wins while it lasts; when it ends the grips go back to the selected row', async () => {
        const el = await mount(flowSpec(), [ui.handles({ on: { mark: 'note' } })]);
        el.select(step(1));
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        // Row 0's box spans x 30..130.
        expect(at(grips(el)[0]).x).toBeCloseTo(30, -1);
        fire(el.dom(), 'pointermove', { x: 390, y: 290 });
        await frame();
        expect(at(grips(el)[0]).x).toBeCloseTo(240, -1);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        fire(el.dom(), 'pointerleave');
        expect(at(grips(el)[0]).x).toBeCloseTo(240, -1);
    });

    it('a row a click selects gets its grips, and a finger drags them', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        const node = el.dom().querySelectorAll('rect.mark')[1];
        expect(node).toBeTruthy();
        fire(node, 'click', centre(1));
        expect(el.getSelection()).toBe(1);
        expect(grips(el)).toHaveLength(2);
        // A finger lands on the chart and lifts: the grips stay on the selected row.
        touch(el.dom().querySelector('svg'), 'pointermove', { x: 10, y: 10 });
        await frame();
        fire(el.dom(), 'pointerleave');
        expect(grips(el)).toHaveLength(2);
        const right = grips(el)[1];
        expect(at(right).x).toBeCloseTo(220, 4);
        touch(right, 'pointerdown', { x: 220, y: 150 });
        touch(right, 'pointermove', { x: 221, y: 150 });
        await frame();
        touch(right, 'pointermove', { x: 240, y: 150 });
        touch(right, 'pointerup', { x: 240, y: 150 });
        expect(el.getData()[1].w).toBeCloseTo(60, 4);
    });

    it('a drag on the chart hides the hovered row\'s grips and keeps the selected row\'s', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        el.select(2);
        fire(el.dom(), 'pointermove', centre(0));
        await frame();
        expect(at(grips(el)[0]).x).toBeCloseTo(60, 4);
        fire(el.dom().querySelector('svg'), 'pointermove', centre(0), { buttons: 1 });
        await frame();
        expect(at(grips(el)[0]).x).toBeCloseTo(300, 4);
    });

    it('keeps the grips while keyboard focus is in them: Tab between grips, step with the arrow keys', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        fire(el.dom(), 'pointermove', centre(0));
        await frame();
        const [left, right] = grips(el);
        tabTo(left);
        // The pointer goes to another row, then off the chart: the grips stay put.
        fire(el.dom(), 'pointermove', centre(2));
        await frame();
        fire(el.dom(), 'pointerleave');
        expect(grips(el)).toHaveLength(2);
        expect(at(left).x).toBeCloseTo(60, 4);
        tabTo(right);
        await tick();
        expect(grips(el)).toHaveLength(2);
        key(right, 'ArrowRight');
        expect(el.getData()[0].w).toBeCloseTo(44, 4);
        key(right, 'ArrowRight');
        expect(el.getData()[0].w).toBeCloseTo(48, 4);
        // Focus leaves: nothing is hovered or selected, so the grips go.
        right.blur();
        await tick();
        expect(grips(el)).toHaveLength(0);
    });

    it('a grip a mouse pressed keeps focus but the grips still follow the pointer', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        fire(el.dom(), 'pointermove', centre(0));
        await frame();
        const left = grips(el)[0];
        fire(left, 'pointerdown', { x: 60, y: 150 });
        left.focus();
        fire(left, 'pointerup', { x: 60, y: 150 });
        fire(el.dom(), 'pointermove', centre(2));
        await frame();
        expect(at(grips(el)[0]).x).toBeCloseTo(300, 4);
        fire(el.dom(), 'pointerleave');
        expect(grips(el)).toHaveLength(0);
    });

    it('when focus leaves, the grips go back to the selected row', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        el.select(2);
        fire(el.dom(), 'pointermove', centre(0));
        await frame();
        tabTo(grips(el)[0]);
        fire(el.dom(), 'pointerleave');
        el.select(1);
        expect(at(grips(el)[0]).x).toBeCloseTo(60, 4);
        grips(el)[0].blur();
        await tick();
        expect(at(grips(el)[0]).x).toBeCloseTo(180, 4);
    });

    it('the selected row\'s grips are in the tab order', async () => {
        const el = await mount(boxes(), [ui.handles()]);
        el.select(0);
        const shown = grips(el);
        expect(shown).toHaveLength(2);
        expect(shown.every((g) => g.tabIndex === 0 && !g.disabled && !g.closest('[hidden]'))).toBe(true);
    });
});

describe('ui.actions on the selected row', () => {
    const remove = () => [ui.actions({ on: { mark: 'note' }, items: [{ edit: 'delete', icon: 'trash', label: 'Remove', tone: 'danger' }] })];
    const anchor = (el) => el.dom().querySelector('.elicit-ui-group').style.transform;

    it('shows the buttons of the selected row, and hides them when the selection clears', async () => {
        const el = await mount(flowSpec(), remove());
        el.select(step(1));
        expect(buttons(el)).toHaveLength(1);
        buttons(el)[0].click();
        expect(el.getData().steps.map((r) => r.id)).toEqual(['s1', 's3']);
        el.select(step(0));
        expect(buttons(el)).toHaveLength(1);
        el.select(null);
        expect(buttons(el)).toHaveLength(0);
    });

    it('hover wins, then the buttons go back to the selected row after the linger', async () => {
        const el = await mount(flowSpec(), remove());
        el.select(step(1));
        const selected = anchor(el);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        expect(anchor(el)).not.toBe(selected);
        fire(el.dom(), 'pointermove', { x: 390, y: 290 });
        await frame();
        expect(anchor(el)).not.toBe(selected);
        await linger();
        expect(buttons(el)).toHaveLength(1);
        expect(anchor(el)).toBe(selected);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        fire(el.dom(), 'pointerleave');
        expect(anchor(el)).toBe(selected);
    });

    it('a press that slides on a drag button stays a drag of that button', async () => {
        const el = await mount(flowSpec(), [ui.actions({ on: { mark: 'note' }, items: [{ edit: 'drag', icon: 'grip', label: 'Move' }] })]);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        const b = buttons(el)[0];
        touch(b, 'pointerdown', { x: 100, y: 40 });
        // A wobble under the click distance, with the finger down.
        touch(b, 'pointermove', { x: 101, y: 40 });
        await frame();
        touch(b, 'pointermove', { x: 140, y: 70 });
        touch(b, 'pointerup', { x: 140, y: 70 });
        const row = el.getData().steps[0];
        expect(row.x).toBeCloseTo(30, 4);
        expect(row.y).toBeCloseTo(70, 4);
    });

    it('keeps the buttons while keyboard focus is in them', async () => {
        const el = await mount(flowSpec(), remove());
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        tabTo(buttons(el)[0]);
        fire(el.dom(), 'pointerleave');
        fire(el.dom(), 'pointermove', { x: 390, y: 290 });
        await frame();
        await linger();
        expect(buttons(el)).toHaveLength(1);
        key(buttons(el)[0], 'Enter');
        buttons(el)[0].click();
        expect(el.getData().steps.map((r) => r.id)).toEqual(['s2', 's3']);
    });

    it('when keyboard focus leaves, they hide unless the row is hovered or selected', async () => {
        const el = await mount(flowSpec(), remove());
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        tabTo(buttons(el)[0]);
        fire(el.dom(), 'pointerleave');
        expect(buttons(el)).toHaveLength(1);
        buttons(el)[0].blur();
        await tick();
        expect(buttons(el)).toHaveLength(0);
    });
});

describe('ui.network on the selected row', () => {
    it('a selected link shows its icons; a selected node shows its grips', async () => {
        const el = await mount(flowSpec(), [ui.network({ menu: false })]);
        el.select({ table: 'flows', index: 0 });
        expect(buttons(el).map((b) => b.getAttribute('aria-label'))).toEqual(['Reverse link', 'Add a node in between', 'Remove link']);
        expect(grips(el)).toHaveLength(0);
        el.select(step(2));
        expect(buttons(el)).toHaveLength(0);
        expect(grips(el)).toHaveLength(2);
    });
});
