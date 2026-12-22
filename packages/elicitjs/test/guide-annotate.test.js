// @vitest-environment jsdom
// guides.annotate and an edit's guide: { annotate }: an annotation beside the plot (or inside
// it) with a line to what it is about.
import { describe, it, expect, vi } from 'vitest';
import { plot, edit, guides } from '../src/index.js';
import { compile } from '../src/json/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const MARGINS = { top: 16, right: 16, bottom: 32, left: 40 };
const bars = (opts = {}, guide) => ({
    width: 400, height: 260, motion: false, margins: MARGINS,
    schema: { city: { type: 'categorical', domain: ['Lima', 'Oslo', 'Pune'] }, rain: { type: 'quantitative', domain: [0, 100] } },
    data: [{ city: 'Lima', rain: 12 }, { city: 'Oslo', rain: 64 }, { city: 'Pune', rain: 78 }],
    marks: [plot.barY({ id: 'bars', channels: { x: { field: 'city' }, y: { field: 'rain', edit: edit.move({ guide }) } } })],
    ...opts,
});

/** The annotation's text node, by its text. */
const textOf = (chart, match) => [...chart.dom().querySelectorAll('text')].find((t) => match.test(t.textContent));
/** The dot at the end of the annotation's line, in plot pixels. */
const dotOf = (chart) => {
    const c = [...chart.dom().querySelectorAll('circle')].find((n) => n.__data__ && n.__data__.guide);
    return c ? { x: c.__data__.cx, y: c.__data__.cy } : null;
};
const bar = (chart, i) => chart.scene({ mark: 'bars', index: i })[0];

describe('guides.annotate', () => {
    it('keeps a band of the margin on its side, past the axes, and sits in it', async () => {
        const plain = mount(bars());
        await tick();
        const withNote = mount(bars({ guides: [guides.annotate('Drag a bar to your guess', { side: 'right' })] }));
        await tick();
        const before = plain.metrics().margins.right, after = withNote.metrics().margins.right;
        expect(after).toBeGreaterThan(before + 40);
        const t = textOf(withNote, /Drag a bar/);
        expect(t).toBeTruthy();
        // Past the plot's right edge and the author's own margin.
        expect(t.__data__.x).toBeGreaterThan(withNote.metrics().innerWidth + MARGINS.right);
    });

    it('is measured in the font it is drawn in: the theme\'s, else the page\'s', async () => {
        // A context whose letters are twice as wide in "Wide".
        vi.resetModules();
        const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
            const c = { font: '', measureText: (/** @type {string} */ s) => ({ width: s.length * (/Wide/.test(c.font) ? 8 : 4) }) };
            return /** @type {any} */ (c);
        });
        document.body.style.fontFamily = 'Wide';
        try {
            const E = await import('../src/index.js');
            const band = async (opts) => {
                const chart = E.Elicit(bars({ guides: [E.guides.annotate('Drag a bar', { side: 'right' })], ...opts }));
                document.body.appendChild(chart.dom());
                await tick();
                const { right } = chart.metrics().margins;
                chart.destroy();
                return right;
            };
            const page = await band({});
            const themed = await band({ theme: { font: { family: 'Narrow' } } });
            // Ten letters, 4px wider each, and the 6% spare.
            expect(page - themed).toBeCloseTo(10 * 4 * 1.06, 1);
        } finally {
            document.body.style.fontFamily = '';
            spy.mockRestore();
            vi.resetModules();
        }
    });

    it('points at a row: the line ends on the bar side facing the annotation', async () => {
        const chart = mount(bars({ guides: [guides.annotate('This one', { at: { mark: 'bars', index: 1 }, side: 'top' })] }));
        await tick();
        const b = bar(chart, 1).box;
        const dot = dotOf(chart);
        expect(dot.x).toBeCloseTo(b.x + b.width / 2, 1);
        expect(dot.y).toBeCloseTo(b.y, 1);
    });

    it('with no index, points at the piece nearest its side', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Drag', { at: { mark: 'bars' }, side: 'right' })] }));
        await tick();
        const b = bar(chart, 2).box;
        expect(dotOf(chart).x).toBeCloseTo(b.x + b.width, 1);
    });

    it('points at a point in data values', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Half', { at: { x: 'Oslo', y: 50 }, side: 'inside' })] }));
        await tick();
        const x = chart.scale('x').encode('Oslo'), y = chart.scale('y').encode(50);
        const dot = dotOf(chart);
        expect(dot.x).toBeCloseTo(x, 1);
        expect(dot.y).toBeCloseTo(y, 1);
        // Inside: no band is kept.
        expect(chart.metrics().margins.right).toBe(MARGINS.right);
    });

    it('until-used: gone once an edit of what it points at changed the data', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Drag a bar', { at: { mark: 'bars' }, show: 'until-used' })] }));
        await tick();
        expect(textOf(chart, /Drag a bar/)).toBeTruthy();
        const node = bar(chart, 0);
        chart.emit({ type: 'dragstart', node, x: node.center.x, y: node.center.y });
        chart.emit({ type: 'drag', node, x: node.center.x, y: node.center.y - 30 });
        chart.emit({ type: 'dragend', node, x: node.center.x, y: node.center.y - 30 });
        await tick();
        expect(textOf(chart, /Drag a bar/)).toBeFalsy();
        // Its band stays, so the plot does not jump.
        expect(chart.metrics().margins.right).toBeGreaterThan(MARGINS.right);
    });

    it('steps aside while the pointer is on something it can act on, and comes back', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Drag a bar')] }));
        await tick();
        const node = bar(chart, 1);
        chart.emit({ type: 'pointerover', node });
        await tick();
        expect(textOf(chart, /Drag a bar/)).toBeFalsy();
        chart.emit({ type: 'pointerout', node });
        await tick();
        expect(textOf(chart, /Drag a bar/)).toBeTruthy();
    });

    it('stays when yield is false', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Drag a bar', { yield: false })] }));
        await tick();
        chart.emit({ type: 'pointerover', node: bar(chart, 1) });
        await tick();
        expect(textOf(chart, /Drag a bar/)).toBeTruthy();
    });

    it('hover: only while the pointer is on the chart', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Your guess', { show: 'hover', yield: false })] }));
        await tick();
        expect(textOf(chart, /Your guess/)).toBeFalsy();
        chart.emit({ type: 'pointermove', x: 10, y: 10 });
        await tick();
        expect(textOf(chart, /Your guess/)).toBeTruthy();
        chart.emit({ type: 'pointerleave' });
        await tick();
        expect(textOf(chart, /Your guess/)).toBeFalsy();
    });

    it('wraps at its width', async () => {
        const chart = mount(bars({ guides: [guides.annotate('Drag any bar up or down to the share you expect next year', { width: 80 })] }));
        await tick();
        const t = textOf(chart, /Drag any/);
        expect(t.__data__.lines.length).toBeGreaterThan(2);
    });

    it('compiles from JSON with its text as a key', async () => {
        const spec = compile({
            width: 400, height: 260, motion: false, margins: MARGINS,
            schema: { city: { type: 'categorical', domain: ['Lima', 'Oslo'] }, rain: { type: 'quantitative', domain: [0, 100] } },
            data: [{ city: 'Lima', rain: 12 }, { city: 'Oslo', rain: 64 }],
            marks: [{ type: 'barY', id: 'bars', channels: { x: { field: 'city' }, y: { field: 'rain' } } }],
            guides: [{ type: 'annotate', text: 'From JSON', at: { mark: 'bars', index: 0 }, side: 'left' }],
        });
        const chart = mount(spec);
        await tick();
        expect(textOf(chart, /From JSON/)).toBeTruthy();
        expect(chart.metrics().margins.left).toBeGreaterThan(MARGINS.left);
    });

    it('warns on a mark the chart does not have, and on a bad side', async () => {
        const warnings = await captureWarnings(async () => {
            mount(bars({ guides: [guides.annotate('Hm', { at: { mark: 'nope' }, side: 'middle' })] }));
            await tick();
        });
        expect(warnings.some((w) => w.includes('unknown-name'))).toBe(true);
        expect(warnings.some((w) => w.includes('invalid-value'))).toBe(true);
    });
});

describe('an edit\'s guide: { annotate }', () => {
    it('true says the gesture, pointed at the edit\'s mark', async () => {
        const chart = mount(bars({}, { annotate: true }));
        await tick();
        expect(textOf(chart, /^Drag$/)).toBeTruthy();
        const b = bar(chart, 2).box;
        expect(dotOf(chart).x).toBeCloseTo(b.x + b.width, 1);
    });

    it('takes its text and options, and an at with no mark points into the edit\'s mark', async () => {
        const chart = mount(bars({}, { annotate: { text: 'Set Oslo', at: { index: 1 }, side: 'top', show: 'until-used' } }));
        await tick();
        expect(textOf(chart, /Set Oslo/)).toBeTruthy();
        const b = bar(chart, 1).box;
        expect(dotOf(chart).x).toBeCloseTo(b.x + b.width / 2, 1);
        const node = bar(chart, 0);
        chart.emit({ type: 'dragstart', node, x: node.center.x, y: node.center.y });
        chart.emit({ type: 'drag', node, x: node.center.x, y: node.center.y - 30 });
        chart.emit({ type: 'dragend', node, x: node.center.x, y: node.center.y - 30 });
        await tick();
        expect(textOf(chart, /Set Oslo/)).toBeFalsy();
    });
});
