// @vitest-environment jsdom
// edit.waffle.fill on a waffle of dots: a click fills up to the clicked cell, and a
// hover traces the filled cells.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.ts';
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
    it('traces the filled cells once, from any cell of the row', async () => {
        const el = await dots();
        // An empty cell: the trace is still the row's nine filled dots.
        const node = cells(el)[15].__data__;
        el.emit({ type: 'hover', x: node.cx, y: node.cy });
        await tick();
        const outlines = [...el.dom().querySelectorAll('svg .effect')];
        expect(outlines.length).toBe(1);
        expect(outlines[0].tagName).toBe('path');
        const pts = outlines[0].getAttribute('d').match(/-?[\d.]+,-?[\d.]+/g).map((p) => p.split(',').map(Number));
        const span = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
        // Nine filled dots, three across: three cells each way, not the 20-cell block.
        const cell = 2 * Number(cells(el)[0].getAttribute('r'));
        expect(span(0)).toBeCloseTo(cell * 3, 0);
        expect(span(1)).toBeCloseTo(cell * 3, 0);
    });
});
