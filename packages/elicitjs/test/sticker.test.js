// @vitest-environment jsdom
// plot.sticker: the box is sized from the string it draws, and its label ink reads
// on the body.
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

describe('sticker format', () => {
    it('sizes the box from the string it draws', async () => {
        const schema = { ...xy, t: { type: 'categorical' } };
        const widthOf = async (o) => {
            const el = await mount({ schema, data: [{ x: 1, y: 50, t: 'ab' }], marks: [plot.sticker({ minWidth: 0, maxWidth: 400, ...o, channels: { ...at, text: { field: 't' } } })] });
            return nodesOf(el, 'rect')[0].width;
        };
        const plain = await widthOf({});
        const formatted = await widthOf({ format: (v) => `${v} and a much longer formatted label` });
        expect(formatted).toBeGreaterThan(plain * 3);
    });
});

describe('sticker label ink', () => {
    const schema = { ...xy, t: { type: 'categorical' } };
    const inkOf = async (theme, fill) => {
        const el = await mount({ schema, theme, data: [{ x: 1, y: 50, t: 'ab' }], marks: [plot.sticker({ fill, channels: { ...at, text: { field: 't' } } })] });
        return nodesOf(el, 'text')[0].fill;
    };
    it('keeps the theme\'s ink while it reads on the body, and turns dark on a light body', async () => {
        expect(await inkOf({ marks: { text: { fill: '#374151' } } }, '#EDF7F8')).toBe('#374151');
        // A dark theme's light text on a light sticker does not read.
        expect(await inkOf({ marks: { text: { fill: '#EAF0F4' } } }, '#EDF7F8')).toBe('#1f2937');
        expect(await inkOf({ marks: { text: { fill: '#EAF0F4' } } }, '#1D4467')).toBe('#EAF0F4');
        expect(await inkOf({ marks: { text: { fill: '#111111' } } }, '#132536')).toBe('#f9fafb');
    });
    it('reads a body coloured by a field through its scale', async () => {
        const el = await mount({
            schema: { ...schema, k: { type: 'categorical', domain: ['a'] } }, theme: { marks: { text: { fill: '#EAF0F4' } } },
            data: [{ x: 1, y: 50, t: 'ab', k: 'a' }],
            marks: [plot.sticker({ channels: { ...at, text: { field: 't' }, fill: { field: 'k', scale: { range: ['#FDE8B0'] } } } })],
        });
        expect(nodesOf(el, 'text')[0].fill).toBe('#1f2937');
    });
});
