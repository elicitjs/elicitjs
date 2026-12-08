// @vitest-environment jsdom
// A focused mark is a button: Enter and Space click it, so a keyboard user can
// select a row, or run any other click edit, without a pointer.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

async function chart() {
    const el = Elicit({
        width: 300, height: 200, axes: false, motion: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 2, y: 5 }, { x: 8, y: 5 }],
        marks: [plot.point({ edits: [edit.select()], channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    return el;
}
const press = (node, key, more = {}) => node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));

describe('Enter and Space on a focused mark', () => {
    for (const key of ['Enter', ' ']) {
        it(`${key === ' ' ? 'Space' : key} selects the row`, async () => {
            const el = await chart();
            const dots = [...el.dom().querySelectorAll('circle.mark')];
            expect(dots[1].getAttribute('role')).toBe('button');
            const taken = !press(dots[1], key);
            expect(el.getSelection()).toBe(1);
            // The key is handled, so Space does not scroll the page.
            expect(taken).toBe(true);
        });
    }

    it('a held key is one click', async () => {
        const el = await chart();
        const dot = el.dom().querySelectorAll('circle.mark')[0];
        press(dot, 'Enter');
        expect(el.getSelection()).toBe(0);
        // A second click on a selected row would clear it; a repeat is not one.
        press(el.dom().querySelectorAll('circle.mark')[0], 'Enter', { repeat: true });
        expect(el.getSelection()).toBe(0);
    });
});
