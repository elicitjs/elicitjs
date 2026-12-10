// @vitest-environment jsdom
// Colour scales: continuous schemes keep every stop, and a constant colour takes no palette slot.
import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { createScale } from '../src/core/scales.js';
import { schemeRange } from '../src/core/encoding.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

describe('continuous colour schemes', () => {
    it('a named scheme on a sequential scale keeps its interior colours', () => {
        const range = schemeRange('viridis', 'sequential', 2);
        expect(range.length).toBeGreaterThan(2);
        const s = createScale({ channel: 'fill', type: 'sequential', domain: [0, 1] }, range);
        expect(d3.color(s(0.5)).formatHex()).toBe(d3.color(d3.interpolateViridis(0.5)).formatHex());
    });
    it('a three-stop range on a sequential scale passes through its middle stop', () => {
        const s = createScale({ channel: 'fill', type: 'sequential', domain: [0, 10] }, ['#000000', '#ff0000', '#ffffff']);
        expect(d3.color(s(5)).formatHex()).toBe('#ff0000');
    });
    it('a diverging scheme keeps its neutral at the pivot', () => {
        const range = schemeRange('rdbu', 'diverging', 2);
        const s = createScale({ channel: 'fill', type: 'diverging', domain: [-1, 1] }, range);
        expect(d3.color(s(0)).formatHex()).toBe(d3.color(d3.interpolateRdBu(0.5)).formatHex());
    });
    it('a linear scale given a long colour range spreads its domain over every stop', () => {
        const s = createScale({ channel: 'fill', type: 'linear', domain: [0, 1] }, ['#000000', '#ff0000', '#ffffff']);
        expect(d3.color(s(0.5)).formatHex()).toBe('#ff0000');
    });
});

describe('a named scheme on a log colour scale', () => {
    it('keeps the interior colours, spread by decade', () => {
        const range = schemeRange('viridis', 'log', 2);
        expect(range.length).toBe(9);
        const s = createScale({ channel: 'fill', type: 'log', domain: [1, 1e4] }, range);
        expect(d3.color(s(100)).formatHex()).toBe(d3.color(d3.interpolateViridis(0.5)).formatHex());
    });
});

describe('palette rotation', () => {
    it('a constant stroke on one mark takes no scheme slot from the next', async () => {
        const el = Elicit({
            width: 300, height: 200,
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 10] }, s: { type: 'categorical', domain: ['a', 'b'] } },
            data: [{ x: 0, y: 1, s: 'a' }, { x: 1, y: 2, s: 'a' }, { x: 0, y: 3, s: 'b' }, { x: 1, y: 4, s: 'b' }],
            marks: [
                plot.lineY({ stroke: 'white', strokeWidth: 6, channels: { x: { field: 'x' }, y: { field: 'y' }, series: { field: 's' } } }),
                plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y' }, stroke: { field: 's' } } }),
            ],
        });
        attach(el);
        await tick();
        const paths = [...el.dom().querySelectorAll('path.mark-line')];
        const strokes = new Set(paths.map((p) => p.getAttribute('stroke')).filter((c) => c && c !== 'white'));
        // tableau10 (the default palette) starts with #4e79a7; Dark2 would give #1b9e77.
        expect([...strokes].some((c) => /4e79a7/i.test(c))).toBe(true);
        expect([...strokes].some((c) => /1b9e77/i.test(c))).toBe(false);
    });
});
