// @vitest-environment jsdom
// Two marks on one scale that state different scales (or channel types): the
// first is used, and now it says so.
import { describe, it, expect } from 'vitest';
import * as d3 from 'd3';
import { plot } from '../src/index.js';
import { mount, captureWarnings } from './helpers.js';

const schema = {
    x: { type: 'quantitative', domain: [1, 100] },
    y: { type: 'quantitative', domain: [1, 100] },
    g: { type: 'categorical', domain: ['a', 'b'] },
};
const data = [{ x: 10, y: 10, g: 'a' }, { x: 50, y: 50, g: 'b' }];
const chart = (marks, extra = {}) => mount({ width: 200, height: 150, schema, data, marks, ...extra });
const mismatches = (lines) => lines.filter((l) => l.includes('scale-mismatch'));

describe('conflicting scale on one axis', () => {
    it('warns, and keeps the first scale', () => {
        let el;
        const lines = captureWarnings(() => {
            el = chart([
                plot.point({ id: 'a', channels: { x: { field: 'x', scale: 'log' }, y: 'y' } }),
                plot.line({ id: 'b', channels: { x: { field: 'x', scale: 'linear' }, y: 'y' } }),
            ]);
        });
        expect(mismatches(lines)).toEqual([
            '[elicit] scale-mismatch: marks "a" and "b" share channel "x" but state different scales ("log", "linear"). Using the first: "log".',
        ]);
        // The fallback is unchanged: a log scale.
        const x = el.scale('x');
        expect(x.encode(10) - x.encode(1)).toBeCloseTo(x.encode(100) - x.encode(10));
    });

    it('warns on a ScaleSpec whose keys go unused', () => {
        const lines = captureWarnings(() => chart([
            plot.point({ id: 'a', channels: { x: { field: 'x', scale: 'log' }, y: 'y' } }),
            plot.point({ id: 'b', channels: { x: { field: 'x', scale: { type: 'log', base: 2 } }, y: 'y' } }),
        ]));
        expect(mismatches(lines)).toHaveLength(1);
    });

    it('warns on a non-positional bucket (same channel and field)', () => {
        const lines = captureWarnings(() => chart([
            plot.point({ channels: { x: 'x', y: 'y', fill: { field: 'g', scale: { scheme: 'tableau10' } } } }),
            plot.point({ channels: { x: 'x', y: 'y', fill: { field: 'g', scale: { scheme: 'set2' } } } }),
        ]));
        expect(mismatches(lines)).toEqual([
            '[elicit] scale-mismatch: marks point() and point() share channel "fill" but state different scales ({"scheme":"tableau10"}, {"scheme":"set2"}). Using the first: {"scheme":"tableau10"}.',
        ]);
    });

    it('warns on two different d3 scales', () => {
        const lines = captureWarnings(() => chart([
            plot.point({ channels: { x: { field: 'x', scale: d3.scaleLinear() }, y: 'y' } }),
            plot.point({ channels: { x: { field: 'x', scale: d3.scaleLog() }, y: 'y' } }),
        ]));
        expect(mismatches(lines)).toHaveLength(1);
    });

    it('does not warn on one stated scale, the same scale twice, or a subset of the first', () => {
        const lines = captureWarnings(() => {
            chart([
                plot.point({ channels: { x: { field: 'x', scale: 'log' }, y: 'y' } }),
                plot.line({ channels: { x: 'x', y: 'y' } }),
            ]);
            chart([
                plot.point({ channels: { x: { field: 'x', scale: { type: 'log', range: [0, 180] } }, y: 'y' } }),
                plot.line({ channels: { x: { field: 'x', scale: { type: 'log', range: [0, 180] } }, y: 'y' } }),
            ]);
            chart([
                plot.point({ channels: { x: { field: 'x', scale: { type: 'log', base: 2 } }, y: 'y' } }),
                plot.line({ channels: { x: { field: 'x', scale: 'log' }, y: 'y' } }),
            ]);
        });
        expect(mismatches(lines)).toEqual([]);
    });

    it('does not warn when spec.scales sets what the marks disagree on', () => {
        let el;
        const lines = captureWarnings(() => {
            el = chart([
                plot.point({ channels: { x: { field: 'x', scale: 'log' }, y: 'y' } }),
                plot.line({ channels: { x: { field: 'x', scale: 'linear' }, y: 'y' } }),
            ], { scales: { x: { type: 'sqrt' } } });
        });
        expect(mismatches(lines)).toEqual([]);
        const x = el.scale('x');
        expect(x.encode(25) - x.encode(0)).toBeCloseTo(x.encode(100) - x.encode(25));
    });
});

describe('conflicting channel type on one axis', () => {
    it('warns, and keeps the first type', () => {
        let el;
        const lines = captureWarnings(() => {
            el = chart([
                plot.point({ id: 'a', channels: { x: { field: 'x', type: 'ordinal' }, y: 'y' } }),
                plot.point({ id: 'b', channels: { x: { field: 'x', type: 'quantitative' }, y: 'y' } }),
            ]);
        });
        expect(mismatches(lines)).toEqual([
            '[elicit] scale-mismatch: marks "a" and "b" share channel "x" but state different types (ordinal, quantitative). Using the first: ordinal.',
        ]);
        expect(el.scale('x').kind).not.toBe('continuous');
    });

    it('does not warn on the same type twice', () => {
        const lines = captureWarnings(() => chart([
            plot.point({ channels: { x: { field: 'x', type: 'quantitative' }, y: 'y' } }),
            plot.point({ channels: { x: { field: 'x', type: 'quantitative' }, y: 'y' } }),
        ]));
        expect(mismatches(lines)).toEqual([]);
    });
});
