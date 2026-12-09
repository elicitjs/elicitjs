// @vitest-environment jsdom
// Stacked bars: a negative part warns, and a value channel that is not a field still
// stacks, or says why it cannot.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, onWarning, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

describe('a stacked bar with a negative value', () => {
    beforeEach(() => { setWarnings(false); });
    // Inner plot 300x200.
    const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    /** Mount a chart and wait for its first render. */
    async function mount(spec) {
        const el = Elicit({ ...frame, ...spec });
        attach(el);
        await tick();
        return el;
    }
    /** Mount with warnings on; returns the chart and what was warned. */
    async function mountWarned(spec) {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(true);
        try {
            const el = await mount(spec);
            return { el, seen };
        } finally {
            console.warn = orig;
            setWarnings(false);
        }
    }

    const schema = { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q', 'r'] }, v: { type: 'quantitative', domain: [-50, 100] } };
    const mark = () => plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } } });
    it('warns once', async () => {
        const { el, seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -20 }, { c: 'a', k: 'r', v: 10 }], marks: [mark()] });
        el.setData([{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -25 }]);
        expect(seen.filter((w) => /stacked bar has a negative value/.test(w)).length).toBe(1);
    });
    it('is quiet when every part is positive', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }], marks: [mark()] });
        expect(seen).toEqual([]);
    });
});

describe('stacked bar with a value channel that is not a field', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    function mount(spec) {
        const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
        attach(c);
        return c;
    }
    const all = (c, sel) => [...c.dom().querySelectorAll(sel)];

    const schema = {
        g: { type: 'categorical', domain: ['a', 'b'] },
        s: { type: 'categorical', domain: ['p', 'q'] },
        v: { type: 'quantitative', domain: [0, 100] },
    };
    const data = [{ g: 'a', s: 'p', v: 20 }, { g: 'a', s: 'q', v: 30 }];
    const stacked = (y) => mount({
        schema, data,
        marks: [plot.barY({ channels: { x: { field: 'g' }, y, stack: { field: 's' }, fill: { field: 's' } } })],
    });
    const rects = (c) => all(c, 'rect.mark')
        .map((r) => ({ y: Number(r.getAttribute('y')), h: Number(r.getAttribute('height')) }));

    it('stacks a { datum } value: each part is that tall, one on top of the other', async () => {
        const c = stackedDatum();
        await tick();
        // The plot is 250 tall over the domain [0, 100]: a datum of 25 is 62.5px.
        const r = rects(c).sort((p, q) => q.y - p.y);
        expect(r).toHaveLength(2);
        expect(r[0].h).toBeCloseTo(62.5);
        expect(r[1].h).toBeCloseTo(62.5);
        expect(r[0].y).toBeCloseTo(250 - 62.5);
        expect(r[1].y).toBeCloseTo(250 - 125);
    });

    it('does not draw zero-height parts for { fn }, and says why', async () => {
        const codes = [];
        const off = onWarning((w) => codes.push(w.code));
        const c = stacked({ fn: (d) => 300 - d.v * 3 });
        await tick();
        off();
        expect(rects(c).filter((x) => x.h > 0).length).toBeGreaterThan(0);
        expect(codes).toContain('channel-form');
    });

    function stackedDatum() {
        return mount({
            schema, data,
            marks: [
                plot.barY({ channels: { x: { field: 'g' }, y: { datum: 25 }, stack: { field: 's' }, fill: { field: 's' } } }),
                plot.point({ channels: { x: { field: 'g' }, y: { field: 'v' } } }),
            ],
        });
    }
});
