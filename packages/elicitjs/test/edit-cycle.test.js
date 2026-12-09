// @vitest-environment jsdom
// edit.cycle(): steps a channel through its list of values, and warns where there is none.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

/** Run `fn` with warnings on and return the messages it logged. */
function warnings(fn) {
    setWarnings(true);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try { fn(); } finally {
        setWarnings(false);
    }
    const out = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    return out;
}

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('cycle() on a channel with no list of values', () => {
    it('warns and writes nothing on a continuous size', async () => {
        let el;
        const out = warnings(() => {
            ({ el } = scatter([], {}, { size: { field: 's', edit: edit.cycle() } }));
        });
        await tick();
        const clicked = warnings(() => {
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
        });
        expect(el.getData()[0].s).toBe(12);
        expect(el.canUndo()).toBe(false);
        expect([...out, ...clicked].filter((m) => /cycle\(\)/.test(m)).length).toBe(1);
    });

    it('still steps through a declared list, and stays quiet', async () => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] },
                g: { type: 'categorical', domain: ['p', 'q', 'r'] },
            },
            data: [{ x: 50, y: 50, g: 'p' }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { field: 'g', edit: edit.cycle() } } })],
        });
        attach(el);
        await tick();
        const out = warnings(() => {
            el.emit({ type: 'click', node: nodeOf(el, 'circle.mark', 0), x: 200, y: 200 });
        });
        expect(el.getData()[0].g).toBe('q');
        expect(out.filter((m) => /cycle\(\)/.test(m))).toEqual([]);
    });
});
