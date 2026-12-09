// @vitest-environment jsdom
// The SVG renderer's inline text editor, opened by a mark's double click.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount, captureWarnings } from './helpers.js';

setWarnings(false);

const spec = {
    width: 320, height: 220, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] }, t: { type: 'categorical' } },
    data: [{ x: 1, y: 50, t: 'hello' }],
    marks: [plot.sticker({ channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't', edit: edit.editText() } } })],
};

/** A board: notes you type into, and a click on empty space makes one. */
const board = (typing = {}, sticker = {}) => ({
    width: 360, height: 240, axes: false,
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] }, t: { type: 'categorical', open: true } },
    data: [{ x: 30, y: 50, t: 'hello' }],
    marks: [plot.sticker({
        ...sticker,
        edits: [edit.editText({ multiline: true, ...typing }), edit.create({ defaults: { t: 'new' } })],
        channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' }, ...(sticker.channels || {}) },
    })],
});

/** Double-click the node that carries `editText`. */
function openEditor(chart) {
    const target = [...chart.dom().querySelectorAll('.mark')].find((el) => el.__data__ && el.__data__.editText);
    expect(target).toBeTruthy();
    target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    return chart.dom().querySelector('foreignObject.text-editor');
}

const fieldOf = (fo) => fo.querySelector('input, textarea');
const typeInto = (field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
};
const box = (chart) => {
    const r = [...chart.dom().querySelectorAll('rect.mark')].find((el) => el.__data__ && el.__data__.editText);
    return { w: +r.getAttribute('width'), h: +r.getAttribute('height') };
};
/** A whole press at a point of the empty plane: pointer, mouse and click events. */
function pressPlane(chart, { double = false } = {}) {
    const plane = chart.dom().querySelector('rect.plane');
    const at = { bubbles: true, cancelable: true, clientX: 300, clientY: 200 };
    const one = (detail) => {
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
            plane.dispatchEvent(new MouseEvent(type, { ...at, detail }));
        }
    };
    one(1);
    if (double) {
        one(2);
        plane.dispatchEvent(new MouseEvent('dblclick', { ...at, detail: 2 }));
    }
}

describe('the SVG inline text editor', () => {
    it('opens on a double click, seeded with the text, and Escape closes it', async () => {
        const chart = mount(spec);
        await tick();
        const fo = openEditor(chart);
        expect(fo).toBeTruthy();
        const field = fieldOf(fo);
        expect(field.value).toBe('hello');
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(chart.getData()[0].t).toBe('hello');
    });

    it('Enter commits the typed value to the row', async () => {
        const chart = mount(spec);
        await tick();
        const field = fieldOf(openEditor(chart));
        field.value = 'bye';
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(chart.getData()[0].t).toBe('bye');
    });

    it('destroy() with an editor open removes it, throws nothing and commits nothing', async () => {
        let changes = 0;
        const chart = mount({ ...spec, onChange: () => { changes++; } });
        await tick();
        const field = fieldOf(openEditor(chart));
        typeInto(field, 'half typed');
        expect(() => chart.destroy()).not.toThrow();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(changes).toBe(0);
    });

    it('a press outside commits the text and makes no node', async () => {
        const chart = mount(board());
        await tick();
        typeInto(fieldOf(openEditor(chart)), 'typed');
        pressPlane(chart);
        await tick();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(chart.getData().map((d) => d.t)).toEqual(['typed']);
        // The next press is the chart's again.
        await new Promise((r) => setTimeout(r, 600));
        pressPlane(chart);
        await tick();
        expect(chart.getData().length).toBe(2);
    });

    it('a double-click outside commits the text and makes no node', async () => {
        const chart = mount(board());
        await tick();
        typeInto(fieldOf(openEditor(chart)), 'typed');
        pressPlane(chart, { double: true });
        await tick();
        expect(chart.getData().map((d) => d.t)).toEqual(['typed']);
    });

    it('draws the draft live: the box follows the text, nothing is written, Esc restores', async () => {
        const chart = mount(board());
        await tick();
        const before = box(chart);
        const field = fieldOf(openEditor(chart));
        typeInto(field, 'a much longer note that has to wrap onto several lines of the box');
        const typing = box(chart);
        expect(typing.h).toBeGreaterThan(before.h);
        expect(chart.getData()[0].t).toBe('hello');
        // It wraps where the label does: no wider than the note may grow (maxWidth 160).
        expect(typing.w).toBeLessThanOrEqual(160);
        expect(+chart.dom().querySelector('foreignObject.text-editor').getAttribute('width')).toBeLessThanOrEqual(160 + 6);
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await tick();
        expect(box(chart)).toEqual(before);
        expect(chart.getData()[0].t).toBe('hello');
    });

    it('a sticker wraps as a textarea, and a single line commits on Enter', async () => {
        const chart = mount(spec);
        await tick();
        const field = fieldOf(openEditor(chart));
        expect(field.tagName.toLowerCase()).toBe('textarea');
        typeInto(field, 'one\ntwo');
        expect(field.value).toBe('one two');
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.getData()[0].t).toBe('one two');
    });

    it('grow: a pinned height is a floor, so the text never spills', async () => {
        const long = 'a long note that needs many more lines than the pinned height has room for';
        const chart = mount({ ...board({}, { channels: { height: { value: 40 } } }), data: [{ x: 30, y: 50, t: long }] });
        await tick();
        expect(box(chart).h).toBeGreaterThan(40);
    });

    it('scroll: the box keeps its pinned size while typing, and the text is clipped at rest', async () => {
        const pinned = { channels: { height: { value: 60 } } };
        const chart = mount(board({ overflow: 'scroll' }, pinned));
        await tick();
        const before = box(chart);
        expect(before.h).toBe(60);
        const field = fieldOf(openEditor(chart));
        typeInto(field, 'a long note that needs many more lines than the pinned height has room for');
        expect(box(chart).h).toBe(60);
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
        await tick();
        expect(box(chart).h).toBe(60);
        const label = [...chart.dom().querySelectorAll('text.mark')][0].__data__;
        expect(label.lines.length).toBe(label.clipLines);
        expect(label.lines[label.lines.length - 1].endsWith('…')).toBe(true);
        expect(label.text.startsWith('a long note')).toBe(true);
    });

    it('a hover-lit label hands its double-click to the box beneath', async () => {
        const chart = mount({ ...board(), effects: { hovered: { others: { opacity: 0.5 } } } });
        await tick();
        const label = chart.dom().querySelector('text.mark');
        expect(label.__data__.hoverable).toBe(true);
        label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        await tick();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBeTruthy();
        expect(chart.getData().length).toBe(1);
    });

    it('warns on an overflow it does not take', () => {
        const lines = captureWarnings(() => edit.editText({ overflow: 'shrink' }));
        expect(lines.join('\n')).toMatch(/overflow/);
    });
});
