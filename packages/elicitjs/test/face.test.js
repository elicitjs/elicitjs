// @vitest-environment jsdom
// plot.face: its paint options reach every part.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('face paint', () => {
    it('opacity fades every part', async () => {
        const el = await mount({
            schema: { valence: { type: 'quantitative', domain: [-1, 1] }, arousal: { type: 'quantitative', domain: [-1, 1] } },
            data: [{ valence: 0, arousal: 0 }],
            marks: [plot.face({ opacity: 0.3 })],
        });
        const drawn = nodesOf(el, 'circle, ellipse, line, path').filter((n) => !n.hit && n.stroke !== 'transparent');
        expect(drawn.length).toBeGreaterThan(4);
        expect(new Set(drawn.map((n) => n.opacity))).toEqual(new Set([0.3]));
    });
});
