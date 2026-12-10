// @vitest-environment jsdom
// edit.waffle.fill on a waffle of dots: a click fills up to the clicked cell, and a
// hover rings the whole block.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

// The /marks/waffle "click a dot" example: circle cells, one cell = 5.
async function dots() {
    const el = mount({
        width: 240, height: 300, motion: false,
        margins: { top: 16, right: 12, bottom: 24, left: 34 },
        data: [{ cat: 'count', value: 45 }],
        schema: {
            cat: { type: 'categorical', domain: ['count'] },
            value: { type: 'quantitative', domain: [0, 100] },
        },
        scales: { x: { type: 'band' } },
        marks: [plot.waffleY({
            fill: '#7DB86B', shape: 'circle', unit: 5, gap: 0,
            channels: { x: { field: 'cat' }, count: { field: 'value', edit: edit.waffle.fill() } },
            edits: [edit.waffle.fill({ channels: ['count'], gesture: 'click' })],
        })],
    });
    await tick();
    return el;
}
const cells = (el) => [...el.dom().querySelectorAll('svg circle.mark')];
const filled = (el) => cells(el).filter((c) => (c.getAttribute('fill') || '').toLowerCase() === '#7db86b').length;

describe('a click on a waffle cell', () => {
    it('sets the count to that cell, and fills value / unit cells', async () => {
        const el = await dots();
        for (const k of [3, 11, 6]) {
            const node = { ...cells(el)[k].__data__ };
            el.emit({ type: 'click', node, x: node.cx, y: node.cy });
            await tick();
            expect(el.getData()[0].value).toBe((k + 1) * 5);
            expect(filled(el)).toBe(k + 1);
        }
    });
});

describe('a waffle hover', () => {
    it('outlines the whole block once, not the first cell', async () => {
        const el = await dots();
        const node = cells(el)[6].__data__;
        el.emit({ type: 'hover', x: node.cx, y: node.cy });
        await tick();
        const outlines = [...el.dom().querySelectorAll('svg rect.effect')];
        const cell = 2 * Number(cells(el)[0].getAttribute('r'));
        expect(outlines.length).toBe(1);
        expect(Number(outlines[0].getAttribute('width'))).toBeGreaterThan(cell * 1.5);
        expect(Number(outlines[0].getAttribute('height'))).toBeGreaterThan(cell * 1.5);
    });
});
