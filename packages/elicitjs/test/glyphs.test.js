// @vitest-environment jsdom
// Glyph presets (composite, sticker, node, face): which part takes the tip and the
// label typography.
import { describe, it, expect, beforeEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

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

describe('tip on a glyph', () => {
    beforeEach(() => { setWarnings(false); });
    const one = (features) => features.filter((f) => f.tip === true).map((f) => f.id);
    it('composite gives it to its shaped part', () => {
        const parts = plot.composite({ id: 'g', tip: true, parts: [plot.text({ channels: at }), plot.point({ channels: at })] });
        expect(one(parts)).toEqual(['g/1']);
    });
    it('sticker gives it to the box', () => {
        expect(one(plot.sticker({ tip: true, channels: { ...at, text: { field: 't' } } }))).toEqual(['sticker/body']);
    });
    it('node gives it to the dot', () => {
        expect(one(plot.node({ tip: true, channels: { ...at, text: { field: 't' } } }))).toEqual(['node/dot']);
    });
    it('face gives it to the head (the box draws only a hit node)', () => {
        expect(one(plot.face({ tip: true }))).toEqual(['face/head']);
    });
    it('and the tooltip is drawn over the glyph', async () => {
        const tipOver = async (spec, x, y) => {
            const el = await mount(spec);
            el.emit({ type: 'pointermove', x, y });
            return [...el.dom().querySelectorAll('.guide-front-layer text')].map((t) => t.textContent).join(' ');
        };
        const schema = { ...xy, t: { type: 'categorical' } };
        const note = { schema, data: [{ x: 1.5, y: 50, t: 'remember' }], marks: [plot.sticker({ tip: ['t'], channels: { ...at, text: { field: 't' } } })] };
        expect(await tipOver(note, 150, 100)).toMatch(/remember/);
        const mood = {
            schema: { valence: { type: 'quantitative', domain: [-1, 1] }, arousal: { type: 'quantitative', domain: [-1, 1] } },
            data: [{ valence: 0.25, arousal: 0 }],
            marks: [plot.face({ tip: ['valence'] })],
        };
        expect(await tipOver(mood, 150, 100)).toMatch(/0\.25/);
    });
});

describe('label typography on a preset', () => {
    beforeEach(() => { setWarnings(false); });
    const type = { fontWeight: 'bold', fontStyle: 'italic', fontFamily: 'serif' };
    const labelOf = (el) => nodesOf(el, 'text').find((n) => n.text === 'hello');
    it('sticker gives it to the label', async () => {
        const el = await mount({
            schema: xy, data: [{ x: 1, y: 50, t: 'hello' }],
            marks: [plot.sticker({ ...type, channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } } })],
        });
        expect(labelOf(el)).toMatchObject(type);
    });
    it('node gives it to the label', async () => {
        const el = await mount({
            schema: xy, data: [{ x: 1, y: 50, t: 'hello' }],
            marks: [plot.node({ ...type, channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } } })],
        });
        expect(labelOf(el)).toMatchObject(type);
    });
});
