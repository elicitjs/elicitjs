// @vitest-environment jsdom
// The keyboard on a canvas: a Tab stop inside the <canvas> for each focusable mark,
// with the same role, name and keys as the SVG mark, and the focus traced in the drawing.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount, mountCanvas } from './helpers.js';

setWarnings(false);
afterEach(() => { vi.restoreAllMocks(); });

// jsdom re-decides `:focus-visible` from the last event it saw. A browser shows the
// focus after a key and not after a press: model that (as ui-selected.test.js does).
let keyLast = false;
beforeEach(() => {
    keyLast = false;
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(/** @this {Element} */ function (s) {
        return s === ':focus-visible' ? this === document.activeElement && keyLast : matches.call(this, s);
    });
    const key = () => { keyLast = true; }, press = () => { keyLast = false; };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', press, true);
    return () => {
        document.removeEventListener('keydown', key, true);
        document.removeEventListener('pointerdown', press, true);
    };
});

const bars = (extra = {}) => ({
    width: 300, height: 200, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
    schema: { k: { type: 'categorical', domain: ['a', 'b', 'c'] }, v: { type: 'quantitative', domain: [0, 100] } },
    data: [{ k: 'a', v: 40 }, { k: 'b', v: 80 }, { k: 'c', v: 20 }],
    marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
    ...extra,
});
const dots = (extra = {}) => ({
    width: 300, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
    data: [{ x: 2, y: 5 }, { x: 8, y: 5 }],
    marks: [plot.point({ edits: [edit.select()], channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    ...extra,
});
const press = (el, key, more = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
const tabTo = (el) => { press(document.activeElement, 'Tab'); el.focus(); };
const described = (els) => els.map((el) => ['tabindex', 'role', 'aria-label'].map((a) => el.getAttribute(a)));

describe('keyboard stops on a canvas', () => {
    it('are the ones SVG has: same order, role and name', async () => {
        for (const spec of [bars, dots]) {
            const svg = mount(spec());
            const { stops } = mountCanvas(spec());
            await tick();
            const marks = [...svg.dom().querySelectorAll('.mark[tabindex]')];
            expect(marks.length).toBeGreaterThan(1);
            expect(described(stops())).toEqual(described(marks));
        }
    });

    it('a chart with nothing to edit has none', async () => {
        const { stops } = mountCanvas(bars({ marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })] }));
        await tick();
        expect(stops()).toEqual([]);
    });

    it('an arrow key steps the value, and the focus stays on the row', async () => {
        const { chart, stops } = mountCanvas(bars());
        await tick();
        const b = stops()[1];
        tabTo(b);
        expect(press(b, 'ArrowUp')).toBe(false); // handled: the page does not scroll
        press(b, 'ArrowUp');
        await tick();
        expect(chart.getData().map((d) => d.v)).toEqual([40, 82, 20]);
        expect(document.activeElement).toBe(b);
        expect(b.getAttribute('aria-label')).toContain('82');
        press(b, 'ArrowDown', { shiftKey: true });
        expect(chart.getData()[1].v).toBeCloseTo(72, 6);
    });

    it('Enter and Space click a clickable mark, once for a held key', async () => {
        const { chart, stops } = mountCanvas(dots());
        await tick();
        press(stops()[1], 'Enter');
        expect(chart.getSelection()).toBe(1);
        press(stops()[1], 'Enter', { repeat: true });
        expect(chart.getSelection()).toBe(1);
        press(stops()[0], ' ');
        expect(chart.getSelection()).toBe(0);
    });

    it('a screen reader presses a mark with a click, which is no click on the plane', async () => {
        const { chart, stops } = mountCanvas(dots({
            marks: [plot.point({ edits: [edit.select(), edit.create()], channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        }));
        await tick();
        stops()[1].click();
        expect(chart.getSelection()).toBe(1);
        expect(chart.getData()).toHaveLength(2);
    });

    it('follow the rows: a new one, a removed one, and the focus with them', async () => {
        const { chart, stops } = mountCanvas(bars());
        await tick();
        const [a] = stops();
        tabTo(a);
        chart.setData([{ k: 'a', v: 40 }, { k: 'b', v: 80 }]);
        await tick();
        expect(stops()).toHaveLength(2);
        expect(stops()[0]).toBe(a);
        expect(document.activeElement).toBe(a);
        chart.setData([{ k: 'a', v: 40 }, { k: 'b', v: 80 }, { k: 'c', v: 5 }]);
        await tick();
        expect(stops()).toHaveLength(3);
        expect(document.activeElement).toBe(a);
    });

    it('go with the chart', async () => {
        const { chart, canvas } = mountCanvas(bars());
        await tick();
        chart.destroy();
        expect(canvas().children).toHaveLength(0);
    });
});

describe('the focus on a canvas', () => {
    // The outline of a bar is the one `rect` stroked over the marks' own.
    const rects = (calls) => calls.filter((c) => c[0] === 'rect').length;

    it('is traced around the mark while the keyboard holds it', async () => {
        const { stops, painted } = mountCanvas(bars());
        await tick();
        const atRest = rects(painted());
        tabTo(stops()[0]);
        expect(rects(painted())).toBe(atRest + 1);
        stops()[0].blur();
        expect(rects(painted())).toBe(atRest);
    });

    it('is the browser\'s own ring when there is no outline to trace', async () => {
        const { stops, painted } = mountCanvas(bars({ effects: { hovered: false } }));
        await tick();
        tabTo(stops()[0]);
        expect(painted().filter((c) => c[0] === 'drawFocusIfNeeded').map((c) => c[1])).toEqual([stops()[0]]);
    });

    it('focusOutline: false draws neither', async () => {
        const { stops, painted } = mountCanvas(bars({ focusOutline: false }));
        await tick();
        const atRest = rects(painted());
        tabTo(stops()[0]);
        expect(rects(painted())).toBe(atRest);
        expect(painted().some((c) => c[0] === 'drawFocusIfNeeded')).toBe(false);
    });

    it('a press focuses the mark without showing it, and a press elsewhere takes it away', async () => {
        const { chart, stops, painted, point } = mountCanvas(bars());
        await tick();
        const atRest = rects(painted());
        point('pointerdown', 140, 150);
        point('pointerup', 140, 150);
        await tick();
        expect(document.activeElement).toBe(stops()[1]);
        point('pointerleave', 400, 400);
        await tick();
        expect(rects(painted())).toBe(atRest);
        // The arrows go on from the pressed mark.
        press(stops()[1], 'ArrowUp');
        expect(chart.getData()[1].v).toBeCloseTo(81, 6);
        point('pointerdown', 4, 4);
        expect(document.activeElement).toBe(document.body);
    });
});
