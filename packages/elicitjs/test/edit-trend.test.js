// @vitest-environment jsdom
// edit.trend.slope(): turns a trend about its anchor, writing the columns it declares.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, attach, captureWarnings } from './helpers.js';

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

// A left/bottom frame (the /marks/trend example): x and y in [0, 20] over a 300x200
// plot, the intercept handle on the y axis and one probe grip.
describe('trend handles stay in the frame', () => {
    const W = 300, H = 200;
    const frame = (row, { grip = 'probe', domain = [0, 20] } = {}) => {
        const el = Elicit({
            width: W, height: H, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain },
                y: { type: 'quantitative', domain: [0, 20] },
                intercept: { type: 'quantitative' },
                slope: { type: 'quantitative' },
            },
            data: [row],
            marks: [plot.trend({ id: 'line', grip, channels: {
                intercept: { field: 'intercept', edit: edit.trend.intercept() },
                slope: { field: 'slope', edit: edit.trend.slope() },
            } })],
        });
        attach(el);
        return el;
    };
    const grips = (el) => [...el.dom().querySelectorAll('circle.mark')].map((c) => ({ ...c.__data__ }));
    const px = (x) => (x / 20) * W;
    const py = (y) => H - (y / 20) * H;
    const drag = (el, node, x, y) => {
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x, y });
        el.emit({ type: 'dragend', node, x, y });
    };

    it('draws every grip inside the plot, whatever the line', async () => {
        for (const row of [
            { intercept: 2, slope: 0.5 }, { intercept: 15, slope: 1 }, { intercept: 25, slope: -1 },
            { intercept: -5, slope: 8 }, { intercept: 30, slope: -40 }, { intercept: 10, slope: 0 },
        ]) {
            for (const grip of ['probe', 'end']) {
                const el = frame(row, { grip });
                await tick();
                const gs = grips(el);
                expect(gs.length, JSON.stringify({ row, grip })).toBeGreaterThan(0);
                for (const g of gs) {
                    expect(g.cx, JSON.stringify({ row, grip, g: g.channel })).toBeGreaterThanOrEqual(-0.5);
                    expect(g.cx).toBeLessThanOrEqual(W + 0.5);
                    expect(g.cy, JSON.stringify({ row, grip, g: g.channel })).toBeGreaterThanOrEqual(-0.5);
                    expect(g.cy).toBeLessThanOrEqual(H + 0.5);
                }
                el.destroy();
            }
        }
    });

    it('puts a grip whose point is off the plot on the line, nearest that point', async () => {
        // y = 15 + x leaves the top at x = 5, short of the probe at x = 20.
        const el = frame({ intercept: 15, slope: 1 });
        await tick();
        const probe = grips(el).find((g) => g.channel === 'slope');
        // On the line, and in by the grip's own size from the top edge.
        expect(20 - (probe.cy / H) * 20).toBeCloseTo(15 + probe.at, 6);
        expect(probe.at).toBeLessThan(5);
        expect(probe.cy).toBeLessThan(15);
    });

    it('a probe grip reaches any slope: the line turns about the intercept handle through the pointer', async () => {
        const el = frame({ intercept: 15, slope: 1 });
        await tick();
        const probe = grips(el).find((g) => g.channel === 'slope');
        // Through (2, 19) from the pivot (0, 15): slope 2, past the old cap (20 - 15) / 20.
        drag(el, probe, px(2), py(19));
        const { intercept, slope } = el.getData()[0];
        expect(slope).toBeCloseTo(2, 6);
        expect(intercept).toBeCloseTo(15, 6);
        // And down past horizontal.
        drag(el, grips(el).find((g) => g.channel === 'slope'), px(10), py(5));
        expect(el.getData()[0].slope).toBeCloseTo(-1, 6);
        expect(el.getData()[0].intercept).toBeCloseTo(15, 6);
    });

    it('an intercept handle off the plot sits on the line, and dragging it puts the line under the pointer', async () => {
        // y = 25 - x is above the plot at x = 0 and enters it at x = 5.
        const el = frame({ intercept: 25, slope: -1 });
        await tick();
        const handle = grips(el).find((g) => g.channel === 'intercept');
        expect(handle.at).toBeGreaterThan(4.9);
        expect(handle.cy).toBeGreaterThanOrEqual(0);
        drag(el, handle, handle.cx, py(10));
        const { intercept, slope } = el.getData()[0];
        expect(slope).toBe(-1);
        expect(intercept + slope * handle.at).toBeCloseTo(10, 6);
    });

    it('a slope drag turns about where the intercept handle is drawn', async () => {
        const el = frame({ intercept: 25, slope: -1 }, { grip: 'end' });
        await tick();
        const pivot = grips(el).find((g) => g.channel === 'intercept');
        const grip = grips(el).find((g) => g.channel === 'slope');
        const before = 25 - pivot.at;
        drag(el, grip, px(18), py(2));
        const { intercept, slope } = el.getData()[0];
        expect(intercept + slope * pivot.at).toBeCloseTo(before, 6);
    });

    it('a line that misses the plot keeps its intercept handle on the edge, to pull it back', async () => {
        const el = frame({ intercept: 40, slope: 0 });
        await tick();
        const gs = grips(el);
        expect(gs.map((g) => g.channel)).toEqual(['intercept']);
        expect(gs[0].cy).toBe(0);
        drag(el, gs[0], gs[0].cx, py(12));
        expect(el.getData()[0].intercept).toBeCloseTo(12, 6);
    });
});

// The band is drawn about x = 0 (its kink), so a spread drag must solve the band's
// edge there, not about the anchor, or the grip jumps off the pointer.
describe('trendBand spread grips follow the pointer', () => {
    const W = 300, H = 200;
    const band = (row) => {
        const el = Elicit({
            width: W, height: H, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [5, 20] },
                y: { type: 'quantitative', domain: [0, 40] },
                a: { type: 'quantitative' }, b: { type: 'quantitative' },
                aSd: { type: 'quantitative' }, bSd: { type: 'quantitative' },
            },
            data: [row],
            marks: [plot.trendBand({ id: 'band', channels: {
                intercept: { field: 'a' }, slope: { field: 'b' },
                interceptSpread: { field: 'aSd', edit: edit.trend.interceptSpread() },
                slopeSpread: { field: 'bSd', edit: edit.trend.slopeSpread() },
            } })],
        });
        attach(el);
        return el;
    };
    const grips = (el) => [...el.dom().querySelectorAll('circle.mark')].map((c) => ({ ...c.__data__ }));
    const drag = (el, node, x, y) => {
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x, y });
        el.emit({ type: 'dragend', node, x, y });
    };

    it('the intercept-spread grip lands where it was dropped', async () => {
        // The anchor is the domain start, x = 5, where bSd adds 5 · 0.2 = 1 to the width.
        const el = band({ a: 10, b: 0.5, aSd: 2, bSd: 0.2 });
        await tick();
        const g = grips(el).find((n) => n.channel === 'interceptSpread');
        drag(el, g, g.cx, g.cy - 30);
        await tick();
        const after = grips(el).find((n) => n.channel === 'interceptSpread');
        expect(after.cy).toBeCloseTo(g.cy - 30, 4);
        expect(el.getData()[0].bSd).toBe(0.2);
    });

    it('a slope-spread grip lands where it was dropped', async () => {
        const el = band({ a: 10, b: 0.5, aSd: 2, bSd: 0.2 });
        await tick();
        const g = grips(el).filter((n) => n.channel === 'slopeSpread').sort((p, q) => q.cx - p.cx)[0];
        drag(el, g, g.cx, g.cy - 20);
        await tick();
        const after = grips(el).filter((n) => n.channel === 'slopeSpread').sort((p, q) => q.cx - p.cx)[0];
        // Pulled in along the edge by its size, so it moves along it a hair as the edge turns.
        expect(Math.abs(after.cy - (g.cy - 20))).toBeLessThan(0.5);
        expect(el.getData()[0].aSd).toBe(2);
    });
});

describe('create on a trend', () => {
    // Inner plot 400x400 over [-10, 10] on both axes.
    const spec = (create, schema = {}) => ({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [-10, 10] },
            y: { type: 'quantitative', domain: [-10, 10] },
            a: { type: 'quantitative' },
            b: { type: 'quantitative' },
            ...schema,
        },
        data: [{ a: 2, b: 0 }],
        marks: [plot.trend({
            channels: { intercept: { field: 'a', edit: edit.trend.intercept() }, slope: { field: 'b' } },
            edits: [create],
        })],
    });
    const mountSpec = (s) => { const el = Elicit(s); attach(el); return el; };

    it('warns and mints nothing when no default seeds the intercept and slope', async () => {
        let el;
        const lines = await captureWarnings(async () => { el = mountSpec(spec(edit.create())); await tick(); });
        const line = lines.find((l) => l.includes('edit-never-fires'));
        expect(line).toBeDefined();
        expect(line).toContain('a, b');
        el.emit({ type: 'click', x: 300, y: 100, rawEvent: {} });
        expect(el.getData()).toEqual([{ a: 2, b: 0 }]);
    });

    it('warns when defaults seed only one of the two', async () => {
        let el;
        const lines = await captureWarnings(async () => { el = mountSpec(spec(edit.create({ defaults: { a: 1 } }))); await tick(); });
        expect(lines.some((l) => l.includes('edit-never-fires') && l.includes('trend'))).toBe(true);
        el.emit({ type: 'click', x: 300, y: 100, rawEvent: {} });
        expect(el.getData()).toHaveLength(1);
    });

    it('mints a second line when defaults seed the intercept and slope', async () => {
        let el;
        const lines = await captureWarnings(async () => { el = mountSpec(spec(edit.create({ defaults: { a: -3, b: 1 } }))); await tick(); });
        expect(lines).toEqual([]);
        const lines0 = el.dom().querySelectorAll('line, path').length;
        el.emit({ type: 'click', x: 300, y: 100, rawEvent: {} });
        await tick();
        const rows = el.getData();
        expect(rows).toHaveLength(2);
        expect(rows[1]).toMatchObject({ a: -3, b: 1 });
        // The new row draws a line of its own.
        expect(el.dom().querySelectorAll('line, path').length).toBeGreaterThan(lines0);
    });

    it('counts a schema default as a seed', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = mountSpec(spec(edit.create({ defaults: { a: 4 } }), { b: { type: 'quantitative', default: 0.5 } }));
            await tick();
        });
        expect(lines).toEqual([]);
        el.emit({ type: 'click', x: 300, y: 100, rawEvent: {} });
        expect(el.getData()[1]).toMatchObject({ a: 4, b: 0.5 });
    });
});
