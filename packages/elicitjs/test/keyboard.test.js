// @vitest-environment jsdom
// The arrow keys: one key is one step of the edit the focused mark carries.
import { describe, it, expect } from 'vitest';
import { color } from 'd3';
import { Elicit, plot, edit, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('SVG keyboard highlight', () => {
    // The last input on a shared jsdom document may have been a pointer press.
    const tabTo = (node) => {
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        node.focus();
    };
    it('uses a shade of each focused mark’s fill by default', async () => {
        const { el } = scatter([edit.move()], {}, { fill: { field: 'x', scale: { range: ['#50aeb7', '#e47c52'] } } });
        await tick();
        const dots = el.dom().querySelectorAll('circle.mark');
        expect(dots[0].getAttribute('fill')).not.toBe(dots[1].getAttribute('fill'));
        for (const dot of dots) {
            tabTo(dot);
            const trace = el.dom().querySelector('.effects-focus circle');
            expect(trace.getAttribute('stroke')).toBe(color(dot.getAttribute('fill')).darker(0.6).formatHex());
            expect(dot.style.outline).toBe('none');
        }
    });

    it('traces just the focused dot with the hover outline, without muting or selecting rows', async () => {
        const { el, changes } = scatter([edit.move()], {
            effects: { hovered: { outline: { color: 'purple', padding: 2 }, others: { opacity: 0.2 } } },
        });
        await tick();
        const [a, b] = el.dom().querySelectorAll('circle.mark');
        const trace = () => el.dom().querySelector('.effects-focus circle');
        tabTo(a);
        expect(a.style.outline).toBe('none');
        expect(trace().getAttribute('stroke')).toBe('purple');
        expect(+trace().getAttribute('r')).toBe(+a.getAttribute('r') + 2);
        expect(b.style.opacity).toBe('');
        tabTo(b);
        expect(trace().getAttribute('cx')).toBe(b.getAttribute('cx'));
        expect(a.style.outline).toBe('');
        expect(el.dom().querySelectorAll('.effect')).toHaveLength(1);
        expect(el.canUndo()).toBe(false);
        expect(changes).toHaveLength(0);
        b.blur();
        expect(trace()).toBeNull();
        expect(b.style.outline).toBe('');
    });

    it.each([
        [{ effects: { hovered: false } }, ''],
        [{ effects: { hovered: { outline: false } } }, ''],
        [{ effects: { hovered: { outline: { width: 0 } } } }, ''],
        [{ effects: { hovered: { outline: { color: 'transparent' } } } }, ''],
        [{ focusOutline: false }, 'none'],
    ])('keeps the fallback or respects a host indicator with %j', async (spec, outline) => {
        const { el } = scatter([edit.move()], spec);
        await tick();
        const dot = el.dom().querySelector('circle.mark');
        tabTo(dot);
        expect(document.activeElement).toBe(dot);
        expect(el.dom().querySelector('.effects-focus .effect')).toBeNull();
        expect(dot.style.outline).toBe(outline);
    });
});

describe('one arrow key is one step of the edit', () => {
    // The plot is 400px wide, so a step is 4px of pointer travel (40 with Shift).
    const key = (el, dx, dy, extra = {}) =>
        el.emit({ type: 'nudge', node: nodeOf(el, 'circle.mark', 0), dx, dy, ...extra });

    it('a relative slide moves by the step, and back', async () => {
        const { el, changes } = scatter([], {}, { size: { field: 's', edit: edit.slide() } });
        await tick();
        key(el, 1, 0);
        // 4px of a 120px track over a domain of 28.
        expect(el.getData()[0].s).toBeCloseTo(12 + (4 / 120) * 28, 6);
        expect(changes.length).toBe(1);
        key(el, -1, 0);
        expect(el.getData()[0].s).toBeCloseTo(12, 6);
        // Up and down are not its axis.
        key(el, 0, -1);
        expect(changes.length).toBe(2);
    });

    it('a relative move moves by the step', async () => {
        const { el } = scatter([edit.move({ channels: ['x', 'y'], mode: 'relative' })]);
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 50 });
        key(el, 0, -1);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 51 });
        key(el, -1, 0, { coarse: true });
        expect(el.getData()[0].x).toBeCloseTo(41, 6);
    });

    it('a resize grows and shrinks by the step instead of collapsing', async () => {
        const { el } = scatter([], {}, { size: { field: 's', edit: edit.resize() } });
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0].s).toBeCloseTo(12.28, 6);
        key(el, 0, -1);
        expect(el.getData()[0].s).toBeCloseTo(12.56, 6);
        key(el, -1, 0);
        key(el, 0, 1);
        expect(el.getData()[0].s).toBeCloseTo(12, 6);
    });

    it('an absolute slide steps from its value, not the middle of its track', async () => {
        const { el } = scatter(
            [], {}, { size: { field: 's', edit: edit.slide({ mode: 'absolute' }) } }, [{ x: 50, y: 50, s: 5 }]
        );
        await tick();
        key(el, 1, 0);
        // 4px of a 240px track over a domain of 28.
        expect(el.getData()[0].s).toBeCloseTo(5 + (4 / 240) * 28, 6);
        key(el, -1, 0);
        expect(el.getData()[0].s).toBeCloseTo(5, 6);
    });

    it('each key is one undo entry', async () => {
        for (const made of [
            () => scatter([], {}, { size: { field: 's', edit: edit.slide() } }),
            () => scatter([edit.move({ channels: ['x', 'y'], mode: 'relative' })]),
            () => scatter([], {}, { size: { field: 's', edit: edit.resize() } }),
            () => scatter([edit.move({ channels: ['x', 'y'] })], {}, { size: { field: 's', edit: edit.slide() } }),
        ]) {
            const { el, changes } = made();
            await tick();
            const before = JSON.stringify(el.getData());
            key(el, 1, 0);
            key(el, 1, 0);
            expect(changes.length).toBeGreaterThanOrEqual(2);
            expect(el.undo()).toBe(true);
            expect(el.undo()).toBe(true);
            expect(el.canUndo()).toBe(false);
            expect(JSON.stringify(el.getData())).toBe(before);
        }
    });

    it('an absolute move and a band step are as they were', async () => {
        const { el, changes } = scatter([edit.move({ channels: ['x', 'y'] })]);
        await tick();
        key(el, 1, 0);
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 50 });
        key(el, 0, 1, { coarse: true });
        expect(el.getData()[0]).toMatchObject({ x: 51, y: 40 });
        expect(changes.length).toBe(2);

        const band = Elicit({
            width: 400, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c', 'd'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.point({ channels: { x: { field: 'k', edit: edit.move() }, y: { field: 'v' } } })],
        });
        attach(band);
        await tick();
        key(band, 1, 0);
        expect(band.getData()[0].k).toBe('b');
        key(band, 1, 0, { coarse: true });
        expect(band.getData()[0].k).toBe('c');
        key(band, -1, 0);
        expect(band.getData()[0].k).toBe('b');
    });

    it('`when` still chooses between the edits on a mark', async () => {
        const { el } = scatter([
            edit.move({ channels: ['x', 'y'], when: edit.when.noShift }),
            edit.resize({ channels: ['size'], when: edit.when.shift }),
        ]);
        await tick();
        key(el, 1, 0, { rawEvent: { shiftKey: false } });
        expect(el.getData()[0]).toMatchObject({ x: 51, s: 12 });
        key(el, 1, 0, { coarse: true, rawEvent: { shiftKey: true } });
        expect(el.getData()[0].x).toBe(51);
        expect(el.getData()[0].s).toBeCloseTo(14.8, 6);
        expect(el.undo()).toBe(true);
        expect(el.undo()).toBe(true);
        expect(el.canUndo()).toBe(false);
    });
});

describe('the arrow keys on a focused mark', () => {
    const press = (node, key, more = {}) => node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));

    it('a bar steps from its value, Shift takes a coarse step, and each key is one undo entry', async () => {
        const el = Elicit({
            width: 380, height: 260, axes: false,
            data: [{ x: 'A', y: 20 }, { x: 'B', y: 45 }, { x: 'C', y: 30 }, { x: 'D', y: 60 }],
            schema: { x: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [plot.bar({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        const bar = () => el.dom().querySelector('rect.mark');
        expect(bar().getAttribute('tabindex')).toBe('0');
        expect(el.canUndo()).toBe(false);
        for (let i = 0; i < 3; i++) press(bar(), 'ArrowUp');
        expect(el.getData()[0].y).toBeCloseTo(23, 2);
        press(bar(), 'ArrowDown', { shiftKey: true });
        expect(el.getData()[0].y).toBeCloseTo(13, 2);
        el.undo();
        expect(el.getData()[0].y).toBeCloseTo(23, 2);
        for (let i = 0; i < 3; i++) el.undo();
        expect(el.getData()[0].y).toBeCloseTo(20, 2);
        expect(el.canUndo()).toBe(false);
        expect(el.canRedo()).toBe(true);
        el.redo();
        expect(el.getData()[0].y).toBeCloseTo(21, 2);
    });

    it('a point moved on x and y takes focus and steps on both axes', async () => {
        const el = Elicit({
            width: 420, height: 260, focusOutline: true,
            schema: { effort: { type: 'quantitative', domain: [0, 100] }, value: { type: 'quantitative', domain: [0, 100] } },
            data: [{ effort: 25, value: 70 }, { effort: 60, value: 45 }],
            marks: [plot.point({ size: 8, channels: { x: { field: 'effort', edit: edit.move() }, y: { field: 'value', edit: edit.move() } } })],
        });
        attach(el);
        await tick();
        const dot = () => el.dom().querySelector('circle.mark');
        dot().focus();
        expect(document.activeElement).toBe(dot());
        press(dot(), 'ArrowUp');
        expect(el.getData()[0].value).toBeCloseTo(71, 2);
        press(dot(), 'ArrowRight');
        expect(el.getData()[0].effort).toBeCloseTo(26, 2);
    });
});
