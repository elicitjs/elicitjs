// @vitest-environment jsdom
// plot.text: `wrap: true` breaks a long label by words at the plot width.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('text wrap: true', () => {
    const schema = { ...xy, t: { type: 'categorical' } };
    const label = (t) => mount({ schema, data: [{ x: 1, y: 50, t }], marks: [plot.text({ wrap: true, channels: { ...at, text: { field: 't' } } })] });
    it('leaves a label that fits the plot on one line', async () => {
        expect(nodesOf(await label('hello world'), 'text')[0].lines).toBeUndefined();
    });
    it('wraps a long one by words, at the plot width', async () => {
        const [node] = nodesOf(await label('a label long enough to run past the plot '.repeat(4).trim()), 'text');
        expect(node.lines.length).toBeGreaterThan(1);
        expect(node.lines.every((l) => l.includes(' '))).toBe(true);
    });
});

describe('text over a span', () => {
    const schema = { lo: { type: 'quantitative', domain: [0, 3] }, hi: { type: 'quantitative', domain: [0, 3] }, y: xy.y, t: { type: 'categorical' } };
    it('sits at the middle of x1 and x2', async () => {
        const el = await mount({ schema, data: [{ lo: 0, hi: 2, y: 50, t: 'mid' }], marks: [plot.text({ channels: { x1: { field: 'lo' }, x2: { field: 'hi' }, y: { field: 'y' }, text: { field: 't' } } })] });
        const [node] = nodesOf(el, 'text');
        expect(node.x).toBeCloseTo(100, 5);
        expect(node.y).toBeCloseTo(100, 5);
    });
    it('draws nothing for a row with neither end', async () => {
        const el = await mount({ schema, data: [{ lo: null, hi: null, y: 50, t: 'gone' }, { lo: 1, hi: 3, y: 50, t: 'kept' }], marks: [plot.text({ channels: { x1: { field: 'lo' }, x2: { field: 'hi' }, y: { field: 'y' }, text: { field: 't' } } })] });
        expect(nodesOf(el, 'text').map((n) => n.text)).toEqual(['kept']);
    });
});
