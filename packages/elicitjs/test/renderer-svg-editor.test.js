// @vitest-environment jsdom
// The SVG renderer's inline text editor, opened by a mark's double click.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

const spec = {
    width: 320, height: 220, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] }, t: { type: 'categorical' } },
    data: [{ x: 1, y: 50, t: 'hello' }],
    marks: [plot.sticker({ channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't', edit: edit.editText() } } })],
};

/** Double-click the node that carries `editText`. */
function openEditor(chart) {
    const target = [...chart.dom().querySelectorAll('.mark')].find((el) => el.__data__ && el.__data__.editText);
    expect(target).toBeTruthy();
    target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    return chart.dom().querySelector('foreignObject.text-editor');
}

describe('the SVG inline text editor', () => {
    it('opens on a double click, seeded with the text, and Escape closes it', async () => {
        const chart = mount(spec);
        await tick();
        const fo = openEditor(chart);
        expect(fo).toBeTruthy();
        const field = fo.querySelector('input');
        expect(field.value).toBe('hello');
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(chart.getData()[0].t).toBe('hello');
    });

    it('Enter commits the typed value to the row', async () => {
        const chart = mount(spec);
        await tick();
        const field = openEditor(chart).querySelector('input');
        field.value = 'bye';
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await tick();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
        expect(chart.getData()[0].t).toBe('bye');
    });

    it('destroy() removes an open editor', async () => {
        const chart = mount(spec);
        await tick();
        expect(openEditor(chart)).toBeTruthy();
        chart.destroy();
        expect(chart.dom().querySelector('foreignObject.text-editor')).toBe(null);
    });
});
