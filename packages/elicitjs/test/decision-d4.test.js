// @vitest-environment jsdom
// D4: a declared domain written high-to-low (`[10, 0]`) reverses its axis, alone
// or shared. Fields that disagree on the direction take the first one and warn.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { createScale } from '../src/core/scales.js';
import { mount, tick, captureWarnings } from './helpers.js';

// A 200 x 100 plot with no margins: on y, pixel 0 is the top and 100 the bottom.
const base = (schema, extra = {}) => ({
    width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 },
    axes: false, motion: false,
    schema: { x: { type: 'quantitative', domain: [0, 10] }, ...schema },
    ...extra,
});

describe('a reversed declared domain', () => {
    it('reverses the axis for one field', async () => {
        const el = mount(base({ lo: { type: 'quantitative', domain: [10, 0] } }, {
            data: [{ x: 5, lo: 2 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'lo' } } })],
        }));
        await tick();
        expect(el.scale('y').domain).toEqual([10, 0]);
    });

    it('reverses a shared axis when every field declares it reversed', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [20, 5] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
        }));
        await tick();
        expect(el.scale('y').domain).toEqual([20, 0]);
        // 20 is at the bottom of the plot, 0 at the top.
        expect(el.scale('y').encode(20)).toBeCloseTo(100, 6);
        expect(el.scale('y').encode(0)).toBeCloseTo(0, 6);
    });

    it('takes the first direction and warns when the fields disagree', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = mount(base({
                lo: { type: 'quantitative', domain: [10, 0] },
                hi: { type: 'quantitative', domain: [0, 20] },
            }, {
                data: [{ x: 5, lo: 2, hi: 8 }],
                marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
            }));
            await tick();
        });
        expect(el.scale('y').domain).toEqual([20, 0]);
        expect(lines.some((l) => /invalid-value/.test(l) && /reversed/.test(l))).toBe(true);
    });

    it('a drag on a reversed shared axis writes the value under the pointer, clamped to its ends', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [10, 0] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            marks: [
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'lo' } }, edits: [edit.move({ channels: ['y'], pick: 'nearest' })] }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'hi' } } }),
            ],
        }));
        await tick();
        // y = 2 sits at pixel 20 on [10, 0] over 100 px (0 at the top).
        expect(el.scale('y').encode(2)).toBeCloseTo(20, 6);
        el.emit({ type: 'dragstart', x: 100, y: 20 });
        el.emit({ type: 'drag', x: 100, y: 70 });
        el.emit({ type: 'dragend', x: 100, y: 70 });
        expect(el.getData()[0].lo).toBeCloseTo(7, 6);
        // Past the bottom of the plot: clamped to 10, the bottom end.
        el.emit({ type: 'dragstart', x: 100, y: 70 });
        el.emit({ type: 'drag', x: 100, y: 140 });
        el.emit({ type: 'dragend', x: 100, y: 140 });
        expect(el.getData()[0].lo).toBe(10);
        // The other field is untouched.
        expect(el.getData()[0].hi).toBe(8);
    });

    it('a zoom keeps a reversed axis reversed', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [10, 0] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            view: { edits: [edit.view.zoom({ channels: ['y'] })] },
            marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
        }));
        await tick();
        el.emit({ type: 'wheel', x: 100, y: 50, deltaY: -100, rawEvent: {} });
        const [a, b] = el.scale('y').domain;
        expect(a).toBeGreaterThan(b);
        expect(b - a).toBeGreaterThan(-10);
    });

    it('an axis end drag keeps a reversed axis reversed', () => {
        const scale = createScale({ type: 'linear', domain: [10, 0] }, [0, 100]);
        scale.fields = ['v'];
        // The max handle (value 0, pixel 100), anchored at 10 (pixel 0), dragged to 50 px.
        const r = edit.axis.scale().apply({
            session: { axis: 'x', grabEnd: 'max', anchorPixel: 0, anchorValue: 10, grabPixel: 100, grabValue: 0 },
            channels: [{ name: 'x', field: 'v', scale }],
            pointer: { x: 50, y: 0 },
        });
        expect(r.domains.v).toEqual([10, -10]);
    });
});
