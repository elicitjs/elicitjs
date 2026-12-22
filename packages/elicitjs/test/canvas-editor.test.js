// @vitest-environment jsdom
// Typing into a mark on a canvas: the same editor as SVG (renderers/editor.ts), laid
// over the canvas. What the editor does with the text is tested in renderer-svg-editor.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.ts';
import { tick, mountCanvas } from './helpers.js';

setWarnings(false);
afterEach(() => { vi.restoreAllMocks(); });

const board = (extra = {}, edits = []) => ({
    width: 360, height: 240, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] }, t: { type: 'categorical', open: true } },
    data: [{ x: 30, y: 50, t: 'hello' }],
    marks: [plot.sticker({
        edits: [edit.editText({ multiline: true }), ...edits],
        channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } },
    })],
    ...extra,
});
const field = (chart) => /** @type {any} */ (chart.dom().querySelector('.text-editor textarea, .text-editor input'));
const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
const key = (el, k, more = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
const texts = (calls) => calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);

async function open(spec = board()) {
    const on = mountCanvas(spec);
    await tick();
    on.point('dblclick', 108, 120);
    return on;
}

describe('the text editor on a canvas', () => {
    it('opens on a double click, over text that is no longer drawn', async () => {
        const { chart, painted } = await open();
        expect(field(chart).value).toBe('hello');
        expect(document.activeElement).toBe(field(chart));
        expect(texts(painted())).toEqual([]);
    });

    it('Escape writes nothing and draws the text again', async () => {
        const { chart, painted } = await open();
        type(field(chart), 'half typed');
        key(field(chart), 'Escape');
        await tick();
        expect(field(chart)).toBe(null);
        expect(chart.getData()[0].t).toBe('hello');
        expect(texts(painted())).toEqual(['hello']);
        // Nothing of it is left around the canvas.
        expect(chart.dom().querySelector('.canvas-overlay')).toBe(null);
    });

    it('draws the draft live: the box grows with the text, and a commit writes it', async () => {
        const { chart, nodes } = await open();
        const height = () => nodes().find((n) => n.type === 'rect' && n.editText).height;
        const before = height();
        type(field(chart), 'a much longer note that has to wrap onto several lines of the box');
        expect(height()).toBeGreaterThan(before);
        expect(chart.getData()[0].t).toBe('hello');
        key(field(chart), 'Enter', { ctrlKey: true });
        await tick();
        expect(chart.getData()[0].t).toMatch(/^a much longer note/);
    });

    it('a press outside commits and does nothing else', async () => {
        const { chart, point } = await open(board({}, [edit.create({ defaults: { t: 'new' } })]));
        type(field(chart), 'typed');
        for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) point(t, 300, 200);
        await tick();
        expect(chart.getData().map((d) => d.t)).toEqual(['typed']);
    });

    it('a double click on a hover-lit label types into the box beneath', async () => {
        const { chart } = await open(board({ effects: { hovered: { others: { opacity: 0.5 } } } }));
        expect(field(chart)).not.toBe(null);
    });

    it('opens under a raised plane, where the marks take no pointer', async () => {
        const { chart } = await open(board({}, [edit.move({ pick: 'nearest', channels: ['x', 'y'] })]));
        expect(field(chart)).not.toBe(null);
    });

    it('destroy() with it open commits nothing and leaves nothing', async () => {
        const onChange = vi.fn();
        const { chart } = await open(board({ onChange }));
        type(field(chart), 'half typed');
        chart.destroy();
        expect(field(chart)).toBe(null);
        expect(onChange).not.toHaveBeenCalled();
    });
});
