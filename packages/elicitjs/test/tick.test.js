// @vitest-environment jsdom
// plot.tick: a row with no category draws no tick.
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

describe('tick', () => {
    it('draws nothing for a row with no category', async () => {
        const el = await mount({
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 40 }, { k: null, v: 80 }],
            marks: [plot.tickY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        });
        expect(nodesOf(el, 'line').filter((n) => n.data).map((n) => n.index)).toEqual([0]);
    });
});
