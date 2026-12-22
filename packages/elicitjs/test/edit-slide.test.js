// @vitest-environment jsdom
// edit.slide(): which way a slide grows.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

const quiet = () => setWarnings(false);

describe('slide on x', () => {
    it('increases to the right by default', async () => {
        quiet();
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.point({ size: 10, channels: { x: { value: 140 }, y: { field: 'k' }, size: { field: 'v', edit: edit.slide({ axis: 'x', extent: 100, name: 's' }) } } })],
        });
        attach(el);
        await tick();
        const c = el.dom().querySelector('circle.mark');
        const x = +c.getAttribute('cx'), y = +c.getAttribute('cy');
        el.emit({ type: 'dragstart', node: null, x, y });
        // Drive through the node: a direct drag.
        const node = { ...c.__data__ };
        el.emit({ type: 'dragstart', node, x, y });
        el.emit({ type: 'drag', node, x: x + 50, y });
        el.emit({ type: 'dragend', node, x: x + 50, y });
        expect(el.getData()[0].v).toBeGreaterThan(50);
    });
});

describe('slide on a temporal field', () => {
    const lo = new Date(2020, 0, 1).getTime(), hi = new Date(2021, 0, 1).getTime();
    const mid = new Date(2020, 6, 2);
    // A 400 x 400 plot with no margins; the slide runs along x over the date field `t`.
    function dated(mode) {
        quiet();
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                t: { type: 'temporal', domain: [new Date(lo), new Date(hi)] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ t: mid, y: 50 }],
            marks: [plot.point({ size: 10, channels: { x: { value: 200 }, y: { field: 'y' }, fill: { field: 't', edit: edit.slide({ mode, extent: 100 }) } } })],
        });
        attach(el);
        return el;
    }
    const nodeOf = (el) => ({ ...el.dom().querySelector('circle.mark').__data__ });

    it('a relative drag starts from the value and writes a Date', async () => {
        const el = dated('relative');
        await tick();
        const node = nodeOf(el);
        el.emit({ type: 'dragstart', node, x: 200, y: 200 });
        el.emit({ type: 'drag', node, x: 210, y: 200 });
        el.emit({ type: 'dragend', node, x: 210, y: 200 });
        const t = el.getData()[0].t;
        expect(t).toBeInstanceOf(Date);
        expect(t.getTime()).toBeCloseTo(mid.getTime() + (10 / 100) * (hi - lo), -3);
    });

    it('an arrow key steps a relative slide from the value', async () => {
        const el = dated('relative');
        await tick();
        el.emit({ type: 'nudge', node: nodeOf(el), dx: 1, dy: 0 });
        const t = el.getData()[0].t;
        expect(t).toBeInstanceOf(Date);
        expect(t.getTime()).toBeCloseTo(mid.getTime() + (4 / 100) * (hi - lo), -3);
    });

    it('an arrow key steps an absolute slide from the value', async () => {
        const el = dated('absolute');
        await tick();
        el.emit({ type: 'nudge', node: nodeOf(el), dx: 1, dy: 0 });
        const t = el.getData()[0].t;
        expect(t).toBeInstanceOf(Date);
        // 4px of a 200px track.
        expect(t.getTime()).toBeCloseTo(mid.getTime() + (4 / 200) * (hi - lo), -3);
    });
});

describe('slide({ pick: "slide" }) proximity mode', () => {
    it('supports hover catchment, nearest drag, and keyboard nudge via targetsRow', async () => {
        quiet();
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                s: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ x: 25, y: 50, s: 20 }, { x: 75, y: 50, s: 50 }],
            marks: [plot.point({
                channels: {
                    x: { field: 'x' },
                    y: { field: 'y' },
                    size: { field: 's', edit: edit.slide({ pick: 'slide', extent: 100, threshold: 40, name: 'sz' }) },
                },
            })],
        });
        attach(el);
        await tick();
        // Hover near point 0 (x=75, y=100) draws a catchment ring.
        el.emit({ type: 'hover', x: 90, y: 100 });
        const rings = [...el.dom().querySelectorAll('circle')].filter((c) => c.__data__ && c.__data__.guide && c.__data__.r === 40);
        expect(rings.length).toBe(1);
        // Drag from near point 0 right by 30px -> raises s by 30.
        el.emit({ type: 'dragstart', x: 90, y: 100 });
        el.emit({ type: 'drag', x: 120, y: 100 });
        el.emit({ type: 'dragend', x: 120, y: 100 });
        expect(el.getData()[0].s).toBeCloseTo(50, 5);
        expect(el.getData()[1].s).toBe(50);
        // Arrow nudge reaches row 1 because slideDriver declares targetsRow: true.
        const c1 = [...el.dom().querySelectorAll('circle.mark')][1];
        expect(c1.getAttribute('tabindex')).toBe('0');
        el.emit({ type: 'nudge', node: { ...c1.__data__ }, dx: 1, dy: 0 });
        expect(el.getData()[1].s).toBeGreaterThan(50);
    });
});
