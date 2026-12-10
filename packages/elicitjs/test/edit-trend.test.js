// @vitest-environment jsdom
// edit.trend.slope(): turns a trend about its anchor, writing the columns it declares.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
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

// The /marks/trend examples: inner plot 310x256 over x, y in [-10, 10].
const trendSchema = {
    x: { type: 'quantitative', domain: [-10, 10] },
    y: { type: 'quantitative', domain: [-10, 10] },
    intercept: { type: 'quantitative' },
    slope: { type: 'quantitative' },
};
const trendChart = (channels, data = [{ intercept: 2, slope: 0.5 }]) => {
    const el = Elicit({
        width: 360, height: 300, motion: false, margins: { top: 16, right: 16, bottom: 28, left: 34 },
        schema: trendSchema, data, marks: [plot.trend({ channels })],
    });
    attach(el);
    return el;
};
const dragNode = (el, node, dx, dy) => {
    el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
    el.emit({ type: 'drag', node, x: node.cx + dx, y: node.cy + dy });
    el.emit({ type: 'dragend', node, x: node.cx + dx, y: node.cy + dy });
};

describe('a trend with no edit', () => {
    it('writes nothing when its line is dragged', async () => {
        const el = trendChart({ intercept: { field: 'intercept' }, slope: { field: 'slope' } });
        await tick();
        const before = JSON.stringify(el.getData());
        const line = { ...el.dom().querySelector('line, path').__data__ };
        el.emit({ type: 'dragstart', node: line, x: 155, y: 128 });
        el.emit({ type: 'drag', node: line, x: 155, y: 83 });
        el.emit({ type: 'dragend', node: line, x: 155, y: 83 });
        el.emit({ type: 'dragstart', x: 155, y: 128 });
        el.emit({ type: 'drag', x: 155, y: 83 });
        el.emit({ type: 'dragend', x: 155, y: 83 });
        expect(JSON.stringify(el.getData())).toBe(before);
    });
});

describe('edit.trend.intercept', () => {
    it('moves the intercept and holds the slope, staged first', async () => {
        const el = trendChart({
            intercept: { field: 'intercept', edit: edit.trend.intercept({ stage: 0 }) },
            slope: { field: 'slope', edit: edit.trend.slope({ stage: 1 }) },
        }, [{ intercept: 0, slope: 0.6 }]);
        await tick();
        dragNode(el, nodeOf(el, 'circle.mark', 0), 0, -40);
        const row = el.getData()[0];
        expect(row.intercept).not.toBe(0);
        expect(Math.abs(row.slope - 0.6)).toBeLessThan(1e-9);
    });
});

describe('a trend\'s end grips', () => {
    it('draw beside the intercept handle, and swing the line past what a pinned handle reaches, up to a clamp', async () => {
        // The "swing the line" example, with its slope clamp.
        const el = Elicit({
            width: 340, height: 300, motion: false, margins: { top: 16, right: 16, bottom: 28, left: 40 },
            schema: trendSchema, data: [{ intercept: 0, slope: 0.6 }],
            constraints: [constraints.clamp({ field: 'slope', min: -20, max: 20 })],
            marks: [plot.trend({ channels: {
                intercept: { field: 'intercept', edit: edit.trend.intercept() },
                slope: { field: 'slope', edit: edit.trend.slope() },
            } })],
        });
        attach(el);
        await tick();
        expect(el.dom().querySelectorAll('circle').length).toBe(3);
        const pivot = nodeOf(el, 'circle.mark', 0);
        const grip = nodeOf(el, 'circle.mark', 1);
        const highY = 256 * 0.05;
        el.emit({ type: 'dragstart', node: grip, x: grip.cx, y: grip.cy });
        el.emit({ type: 'drag', node: grip, x: pivot.cx + 12, y: highY });
        expect(el.getData()[0].slope).toBeGreaterThan(2);
        el.emit({ type: 'drag', node: grip, x: pivot.cx - 12, y: highY });
        el.emit({ type: 'dragend', node: grip, x: pivot.cx - 12, y: highY });
        const flipped = el.getData()[0].slope;
        expect(flipped).toBeLessThan(-2);
        expect(Math.abs(flipped)).toBeLessThanOrEqual(20 + 1e-9);
    });
});
