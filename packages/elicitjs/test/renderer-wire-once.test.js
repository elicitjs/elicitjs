// @vitest-environment jsdom
// The SVG renderer binds a mark's listeners when the node is first drawn, not on
// every frame. They read the node's datum when they fire, so a redrawn node
// still answers for the row it shows now.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { Elicit, plot, edit } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); vi.restoreAllMocks(); });

async function chart(data = [{ x: 2, y: 5 }, { x: 8, y: 5 }]) {
    const el = Elicit({
        width: 300, height: 200, axes: false, motion: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data,
        marks: [plot.point({ edits: [edit.select(), edit.move({ channels: ['x', 'y'] })], channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    return el;
}
const dots = (el) => [...el.dom().querySelectorAll('circle.mark')];
const enter = (node) => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

describe('mark listeners are bound once', () => {
    it('a redraw adds and removes no listener on a mark', async () => {
        const el = await chart();
        const add = vi.spyOn(SVGElement.prototype, 'addEventListener');
        const remove = vi.spyOn(SVGElement.prototype, 'removeEventListener');
        el.setData([{ x: 3, y: 4 }, { x: 7, y: 6 }]);
        await tick();
        const onMarks = (spy) => spy.mock.contexts.filter((n) => n.classList && n.classList.contains('mark')).length;
        expect(onMarks(add)).toBe(0);
        expect(onMarks(remove)).toBe(0);
    });

    it('a redrawn node answers for the row it shows now', async () => {
        const el = await chart();
        el.setData([{ x: 3, y: 4 }, { x: 7, y: 6 }]);
        await tick();
        enter(dots(el)[1]);
        expect(el.getSelection()).toBe(1);
        // The keyboard still moves it.
        dots(el)[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        expect(el.getData()[1].x).toBeGreaterThan(7);
    });

    it('a node drawn later is wired too', async () => {
        const el = await chart();
        el.setData([{ x: 2, y: 5 }, { x: 8, y: 5 }, { x: 5, y: 2 }]);
        await tick();
        expect(dots(el)).toHaveLength(3);
        enter(dots(el)[2]);
        expect(el.getSelection()).toBe(2);
    });

    it('destroy leaves the marks inert', async () => {
        const el = await chart();
        const dot = dots(el)[0];
        el.destroy();
        mounted.length = 0;
        expect(dot.__wired).toBeUndefined();
        expect(dot.getAttribute('tabindex')).toBe(null);
    });
});
