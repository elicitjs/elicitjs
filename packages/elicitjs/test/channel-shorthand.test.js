// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { plot, edit, elements, compile, recorder } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const number = { type: 'quantitative', domain: [0, 100] };
const schema = { year: number, estimate: number, group: { type: 'categorical', domain: ['A', 'B'] } };
const data = [{ year: 10, estimate: 75, group: 'B' }];
const channels = { x: 'year', y: 'estimate', fill: 'group' };
const explicit = (map) => Object.fromEntries(Object.entries(map).map(([k, field]) => [k, { field }]));

describe('a string in a channel map names a field', () => {
    it('keeps literal and function style options and explicit channel precedence', () => {
        const input = Object.freeze({ ...channels, size: { value: 8 } });
        const mark = plot.point({ channels: input, fill: 'red', stroke: 'group', opacity: () => 0.4 });
        expect(mark.channels).toMatchObject({
            ...explicit(channels), size: { value: 8 }, stroke: { value: 'group' }, opacity: { fn: expect.any(Function) },
        });
        expect(input.x).toBe('year');
    });

    it('runs the usual raw, pixel, offset, span, series and placement rules', () => {
        for (const [factory, map] of [
            [plot.text, { x: 'year', text: 'group' }],
            [plot.rect, { x: 'year', width: 'w', cornerRadius: 'radius' }],
            [plot.barY, { x: 'cat', xOffset: 'group', y1: 'min', y2: 'max', stack: 'layer' }],
            [plot.line, { series: 'id', x: 'year', y: 'estimate' }],
            [plot.link, { sourceSide: 'from', targetSide: 'to' }],
            [elements.axisRadial, { x: 'year', y: 'estimate' }],
        ]) {
            expect(factory({ channels: map }).channels).toEqual(factory({ channels: explicit(map) }).channels);
        }
    });

    it('inherits fields in a composite and preserves a local frame', () => {
        const parts = plot.composite({
            channels: { x: 'year', y: 'estimate', fill: 'group' },
            parts: [plot.point({ channels: { x: { frame: 0 }, y: { frame: 0 } } })],
        });
        expect(parts[0].channels.x.field).toBe('year');
        expect(parts.at(-1).channels.fill.field).toBe('group');
    });

    it('records the author spelling, then compiles to ordinary channel descriptors', () => {
        const r = recorder();
        const { json } = r.toJSON({ schema, data, marks: [
            r.plot.point({ channels, edits: [r.edit.move({ name: 'drag', channels: ['x', 'y'] })] }),
        ] });
        expect(json.marks[0].channels).toEqual(channels);
        expect(json.marks[0].edits[0].channels).toEqual(['x', 'y']);
        expect(compile(json).marks[0].channels).toMatchObject(explicit(channels));
        expect(json.marks[0].channels).toEqual(channels);
    });

    it('draws and edits like the long form, including when rows arrive later', async () => {
        const options = { schema, axes: false, motion: false };
        const chart = mount(compile({ ...options, marks: [{ type: 'point', channels,
            edits: [{ type: 'move', name: 'drag', channels: ['x', 'y'] }] }] }));
        const reference = mount({ ...options, data, marks: [plot.point({ channels: explicit(channels),
            edits: [edit.move({ name: 'drag', channels: ['x', 'y'] })] })] });
        await tick();
        expect(chart.scene()).toHaveLength(0);
        chart.setData(data);
        await tick();
        const point = c => c.dom().querySelector('circle.mark');
        for (const key of ['cx', 'cy', 'fill']) expect(point(chart).getAttribute(key)).toEqual(point(reference).getAttribute(key));
        expect(chart.control('drag').accepts()).toEqual(reference.control('drag').accepts());
        chart.control('drag').set({ x: 25, y: 50 });
        expect(chart.getData()[0].year).toBeCloseTo(25);
        expect(chart.getData()[0].estimate).toBeCloseTo(50);
        expect(chart.undo()).toBe(true);
        expect(chart.getData()).toEqual(data);
    });

    it('reports an undeclared field rather than guessing a literal', async () => {
        const seen = await captureWarnings(async () => {
            mount({ schema, data, marks: [plot.point({ channels: { ...channels, fill: 'gruop' } })] });
            await tick();
        });
        expect(seen.some(m => m.includes('unknown-column') && m.includes('gruop'))).toBe(true);
    });
});
