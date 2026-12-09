// @vitest-environment jsdom
// plot.bar: it needs a band for its categories, and a value axis that is not one.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };
const cats = { c: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } };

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

describe('a bar needs a band', () => {
    it('warns when its category axis is continuous', async () => {
        const { seen } = await mountWarned({
            schema: xy, data: [{ x: 1, y: 50 }],
            marks: [plot.barY({ channels: at })],
        });
        expect(seen.some((w) => /bar\(\).*"x" scale is continuous/.test(w))).toBe(true);
    });
    it('warns when its value axis is a band', async () => {
        const { seen } = await mountWarned({
            schema: { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } },
            data: [{ c: 'a', d: 'u' }],
            marks: [plot.bar({ channels: { x: { field: 'c' }, y: { field: 'd' } } })],
        });
        expect(seen.some((w) => /bar\(\): the value axis "y" is a band/.test(w))).toBe(true);
    });
    it('is quiet with no category channel (one stacked bar)', async () => {
        const { seen } = await mountWarned({
            schema: { k: { type: 'categorical', domain: ['p', 'q'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'p', v: 30 }, { k: 'q', v: 20 }],
            marks: [plot.barX({ channels: { x: { field: 'v' }, stack: { field: 'k' } } })],
        });
        expect(seen).toEqual([]);
    });
    it('is quiet on a categorical axis', async () => {
        const { seen } = await mountWarned({
            schema: cats, data: [{ c: 'a', v: 40 }],
            marks: [plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' } } })],
        });
        expect(seen).toEqual([]);
    });
});
