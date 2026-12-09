// @vitest-environment jsdom
// Colour follows the measure, and a scale is one encoding: two marks colouring by
// two fields get two scales, two sets of colours and two legend keys.
import { describe, it, expect } from 'vitest';
import { color } from 'd3';
import { plot, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

// The /scales ordered-vs-unordered example.
async function chart() {
    const el = mount({
        width: 420, height: 210, motion: false,
        margins: { top: 14, right: 14, bottom: 26, left: 30 },
        schema: {
            q: { type: 'categorical', domain: ['Q1', 'Q2', 'Q3', 'Q4'] },
            agree: { type: 'ordinal', domain: ['disagree', 'neutral', 'agree', 'strongly agree'] },
            team: { type: 'categorical', domain: ['north', 'south', 'east'] },
        },
        data: [
            { q: 'Q1', agree: 'disagree', team: 'north' },
            { q: 'Q2', agree: 'neutral', team: 'south' },
            { q: 'Q3', agree: 'agree', team: 'north' },
            { q: 'Q4', agree: 'strongly agree', team: 'east' },
        ],
        legends: true,
        marks: [
            plot.point({ size: 13, channels: { x: { field: 'q' }, y: { value: 60 }, fill: { field: 'agree' } } }),
            plot.point({ size: 13, channels: { x: { field: 'q' }, y: { value: 110 }, fill: { field: 'team' } } }),
        ],
    });
    await tick();
    return el;
}
const lum = (c) => { const { r, g, b } = color(c).rgb(); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const monotonic = (v) => v.every((x, i) => i === 0 || x <= v[i - 1] + 1) || v.every((x, i) => i === 0 || x >= v[i - 1] - 1);

describe('colour by measure', () => {
    it('ramps an ordinal field in lightness and spreads a categorical one', async () => {
        const fills = [...(await chart()).dom().querySelectorAll('circle.mark')].map((c) => c.getAttribute('fill'));
        const ord = fills.slice(0, 4).map(lum), cat = fills.slice(4, 8).map(lum);
        expect(ord.length).toBe(4);
        expect(monotonic(ord)).toBe(true);
        expect(cat.length).toBe(4);
        expect(monotonic(cat)).toBe(false);
    });

    it('gives two encodings on one channel disjoint colours and a legend key each', async () => {
        const el = await chart();
        const fills = [...el.dom().querySelectorAll('circle.mark')].map((c) => color(c.getAttribute('fill')).formatHex());
        const a = new Set(fills.slice(0, 4));
        expect(fills.slice(4, 8).every((c) => !a.has(c))).toBe(true);
        const swatches = [...el.dom().querySelectorAll('rect.bg-rect')]
            .filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none');
        expect(swatches.length).toBe(7);
    });
});
