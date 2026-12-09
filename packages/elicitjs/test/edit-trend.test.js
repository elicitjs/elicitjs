// @vitest-environment jsdom
// edit.trend.slope(): turns a trend about its anchor, writing the columns it declares.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

describe('edit.trend.slope', () => {
    const mount = (channels) => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [-10, 10] },
                y: { type: 'quantitative', domain: [-10, 10] },
                a: { type: 'quantitative' },
                b: { type: 'quantitative' },
            },
            data: [{ a: 2, b: 0 }],
            marks: [plot.trend({ id: 'line', anchor: 5, channels })],
        });
        attach(el);
        return el;
    };

    it('declares both columns it writes, its own first', async () => {
        const el = mount({ intercept: { field: 'a' }, slope: { field: 'b', edit: edit.trend.slope({ name: 'turn' }) } });
        await tick();
        const [turn] = el.edits({ mark: 'line' });
        expect(turn.channels).toEqual(['slope', 'intercept']);
        expect(turn.fields).toEqual(['b', 'a']);
        // Rotating about x = 5 moves the intercept to hold the pivot's value (2).
        const node = nodeOf(el, 'circle.mark', 1);
        expect(node.channel).toBe('slope');
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: 400, y: 0 });
        el.emit({ type: 'dragend', node, x: 400, y: 0 });
        const { a, b } = el.getData()[0];
        expect(b).toBeCloseTo(8 / 5, 6);
        expect(a + b * 5).toBeCloseTo(2, 6);
    });

    it('writes the slope alone when the intercept is pinned', async () => {
        const el = mount({ intercept: { datum: 2 }, slope: { field: 'b', edit: edit.trend.slope() } });
        await tick();
        const [turn] = el.edits({ mark: 'line' });
        expect(turn.fields).toEqual(['b']);
        const node = nodeOf(el, 'circle.mark', 1);
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: 400, y: 0 });
        el.emit({ type: 'dragend', node, x: 400, y: 0 });
        expect(Object.keys(el.getData()[0]).sort()).toEqual(['a', 'b']);
        expect(el.getData()[0].a).toBe(2);
        expect(el.getData()[0].b).not.toBe(0);
    });
});
