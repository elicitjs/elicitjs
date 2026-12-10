// @vitest-environment jsdom
// Scale resolution: what a channel's `scale` and `spec.scales` may say, marks that disagree on one
// scale, adopted d3 scales, and a log scale's baseline.
import { describe, it, expect, afterEach } from 'vitest';
import * as d3 from 'd3';
import { plot, setWarnings } from '../src/index.js';
import { resolveScales } from '../src/core/resolve.js';
import { createScale, adoptScale, baselineOf } from '../src/core/scales.js';
import { normalizeSchema } from '../src/core/schema.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const dims = { width: 200, height: 100 };
const point = (channels, extra = {}) => ({ channels, table: 'data', ...extra });
const specOf = (schema) => {
    const schemaSpec = normalizeSchema(schema);
    return { schema: schemaSpec.tables[schemaSpec.primary].fields, schemaSpec };
};

describe('scale resolution', () => {
    const dims = { width: 200, height: 100 };
    const resolve = (schema, channels, extra = {}, rows = [{ x: 5 }]) => {
        const schemaSpec = normalizeSchema(schema);
        let scales;
        const warnings = captureWarnings(() => {
            scales = resolveScales([{ channels, table: 'data' }], { data: rows }, { schema: schemaSpec.tables.data.fields, schemaSpec, ...extra }, dims);
        });
        return { scales, warnings };
    };
    const x100 = { x: { type: 'quantitative', domain: [0, 100] } };

    it('warns on a scale type it does not build', () => {
        const { scales, warnings } = resolve(x100, { x: { field: 'x', scale: 'treshold' } });
        expect(warnings.some((w) => w.includes('scale type "treshold"') && w.includes('channel "x"'))).toBe(true);
        expect(scales.x.type).toBe('linear');
    });

    it('warns on a `domain` inside a scale, naming the schema', () => {
        const onChannel = resolve(x100, { x: { field: 'x', scale: { type: 'linear', domain: [0, 10] } } });
        expect(onChannel.warnings.some((w) => w.includes('inside its `scale`') && w.includes('schema'))).toBe(true);
        expect(onChannel.scales.x.domain()).toEqual([0, 100]);
        const onSpec = resolve(x100, { x: { field: 'x' } }, { scales: { x: { domain: [0, 10] } } });
        expect(onSpec.warnings.some((w) => w.includes('spec.scales.x declares "domain"') && w.includes('schema'))).toBe(true);
    });

    it('warns on a `spec.scales` key no scale reads', () => {
        const { warnings } = resolve(x100, { x1: { field: 'x' } }, { scales: { colour: { scheme: 'blues' }, x1: { nice: true } } });
        expect(warnings.some((w) => w.includes('spec.scales.colour is not read'))).toBe(true);
        expect(warnings.some((w) => w.includes('spec.scales.x1 is not read') && w.includes('scales: { x: … }'))).toBe(true);
    });

    it('warns on a log scale whose domain includes zero', () => {
        expect(resolve(x100, { x: { field: 'x', scale: 'log' } }).warnings.some((w) => w.includes('log scale') && w.includes('symlog'))).toBe(true);
        expect(resolve({ x: { type: 'quantitative', domain: [-5, 5] } }, { x: { field: 'x', scale: 'log' } }).warnings).toHaveLength(1);
    });

    it('stays quiet on valid scales', () => {
        const { warnings } = resolve(
            { x: { type: 'quantitative', domain: [1, 1000] }, k: { type: 'categorical', domain: ['a', 'b'] } },
            { x: { field: 'x', scale: 'log' }, fill: { field: 'k', scale: { scheme: 'tableau10' } }, size: { field: 'x', scale: { type: 'sqrt', range: [2, 9] } } },
            { scales: { x: { nice: true }, fill: { reverse: true }, y: undefined } },
            [{ x: 5, k: 'a' }],
        );
        expect(warnings).toEqual([]);
    });
});

// Two marks on one scale that state different scales (or channel types): the first is used, and
// it says so.
const mismatchSchema = {
    x: { type: 'quantitative', domain: [1, 100] },
    y: { type: 'quantitative', domain: [1, 100] },
    g: { type: 'categorical', domain: ['a', 'b'] },
};
const mismatchData = [{ x: 10, y: 10, g: 'a' }, { x: 50, y: 50, g: 'b' }];
const chart = (marks, extra = {}) => mount({ width: 200, height: 150, schema: mismatchSchema, data: mismatchData, marks, ...extra });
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

describe('adopted d3 scale', () => {
    it('keeps taking the schema domain after the first resolve', () => {
        const instance = d3.scaleLinear();
        const features = [point({ x: { field: 'x', scale: instance } })];
        const tables = { data: [{ x: 5 }] };
        const first = resolveScales(features, tables, specOf({ x: { type: 'quantitative', domain: [0, 100] } }), dims);
        expect(first.x.domain()).toEqual([0, 100]);
        const second = resolveScales(features, tables, specOf({ x: { type: 'quantitative', domain: [0, 50] } }), dims);
        expect(second.x.domain()).toEqual([0, 50]);
    });

    it('follows el.setDomain on a chart', async () => {
        const el = mount({
            width: 220, height: 120, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 50, y: 5 }],
            marks: [plot.point({ channels: { x: { field: 'x', scale: d3.scaleLinear() }, y: { field: 'y' } } })],
        });
        await tick();
        expect(+el.dom().querySelector('circle').getAttribute('cx')).toBeCloseTo(100, 3);
        el.setDomain('x', [0, 50]);
        expect(+el.dom().querySelector('circle').getAttribute('cx')).toBeCloseTo(200, 3);
    });

    it('picks up new categories on an adopted band scale with an inferred domain', () => {
        const features = [point({ x: { field: 'k', scale: d3.scaleBand().padding(0.3) } })];
        const spec = specOf({ k: { type: 'categorical' } });
        expect(resolveScales(features, { data: [{ k: 'a' }] }, spec, dims).x.domain()).toEqual(['a']);
        const next = resolveScales(features, { data: [{ k: 'a' }, { k: 'b' }] }, spec, dims).x;
        expect(next.domain()).toEqual(['a', 'b']);
        expect(next.padding()).toBeCloseTo(0.3);
    });

    it('leaves a domain the author set, and what they configured, alone', () => {
        const instance = d3.scaleLinear().domain([-6, 0, 6]).clamp(true);
        const features = [point({ x: { field: 'x', scale: instance } })];
        const spec = specOf({ x: { type: 'quantitative', domain: [0, 100] } });
        resolveScales(features, { data: [{ x: 5 }] }, spec, dims);
        const s = resolveScales(features, { data: [{ x: 5 }] }, spec, dims).x;
        expect(s.domain()).toEqual([-6, 0, 6]);
        expect(s.clamp()).toBe(true);
        expect(s.kind).toBe('continuous');
        expect(s.invertible).toBe(true);
    });
});

describe('adoptScale', () => {
    it('applies a declared schema domain even when the instance has d3\'s default [0, 1]', () => {
        const s = adoptScale(d3.scaleLinear(), { domain: [0, 100], declared: true });
        expect(s.domain()).toEqual([0, 100]);
    });
    it('keeps a domain the author set, even a declared one disagrees with', () => {
        const s = adoptScale(d3.scaleLinear().domain([5, 6]), { domain: [0, 100], declared: false });
        expect(s.domain()).toEqual([5, 6]);
        const div = adoptScale(d3.scaleLinear().domain([-6, 0, 6]), { domain: [-6, 6], declared: true });
        expect(div.domain()).toEqual([-6, 0, 6]);
    });
});

describe('baselineOf', () => {
    it('is the range end nearest zero on a log scale', () => {
        const up = createScale({ type: 'log', domain: [1, 1000] }, [100, 0]);
        expect(baselineOf(up)).toBe(100);
        const down = createScale({ type: 'log', domain: [1000, 1] }, [100, 0]);
        expect(baselineOf(down)).toBe(0);
        const across = createScale({ type: 'log', domain: [1, 1000] }, [0, 200]);
        expect(baselineOf(across)).toBe(0);
        // A scale that can place zero is unchanged.
        expect(baselineOf(createScale({ type: 'linear', domain: [-50, 50] }, [100, 0]))).toBe(50);
    });

    it('gives a bar on a log axis a finite rect', async () => {
        const chart = mount({
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, n: { type: 'quantitative', domain: [1, 1000] } },
            data: [{ k: 'a', n: 10 }, { k: 'b', n: 100 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'n', scale: 'log' } } })],
        });
        await tick();
        const bars = chart.scene({ mark: 'bar' }).length ? chart.scene({ mark: 'bar' }) : chart.scene({});
        const boxes = bars.filter((v) => v.box).map((v) => v.box);
        expect(boxes.length).toBeGreaterThan(0);
        for (const b of boxes) expect(Object.values(b).every((n) => typeof n !== 'number' || Number.isFinite(n))).toBe(true);
    });
});
