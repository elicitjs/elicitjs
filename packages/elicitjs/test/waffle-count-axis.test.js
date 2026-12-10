// @vitest-environment jsdom
// A waffle's count axis: drawn only when asked for, with ticks in data units.
import { describe, it, expect } from 'vitest';
import { plot, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

const cats = ['apples', 'bananas', 'oranges', 'pears'];
// The /marks/waffle fruit counts: one cell is 10, the domain runs to 320.
async function fruit(axes) {
    const el = mount({
        width: 460, height: 300, motion: false,
        margins: { top: 16, right: 12, bottom: 28, left: 44 },
        ...(axes ? { axes } : {}),
        data: [{ cat: 'apples', value: 210 }, { cat: 'bananas', value: 200 }, { cat: 'oranges', value: 310 }, { cat: 'pears', value: 40 }],
        schema: { cat: { type: 'categorical', domain: cats }, value: { type: 'quantitative', domain: [0, 320] } },
        scales: { x: { type: 'band' } },
        marks: [plot.waffleY({ fill: '#50AEB7', unit: 10, channels: { x: { field: 'cat' }, count: { field: 'value' } } })],
    });
    await tick();
    return el;
}
const numericTicks = (el) => [...el.dom().querySelectorAll('svg text')]
    .map((t) => t.textContent.trim()).filter((t) => /^\d+$/.test(t)).map(Number);

describe('the count axis', () => {
    it('draws when asked for, with ticks in data units rather than cell ordinals', async () => {
        const ticks = numericTicks(await fruit({ count: true }));
        expect(ticks.length).toBeGreaterThan(0);
        expect(Math.max(...ticks)).toBeGreaterThan(32);
    });

    it('is absent when nobody asks for it', async () => {
        expect(numericTicks(await fruit())).toEqual([]);
    });
});
