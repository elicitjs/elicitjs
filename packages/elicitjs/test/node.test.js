// @vitest-environment jsdom
// plot.node: `dx` and `dy` are label channels, as on text, and never reach the dot.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const frame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
/** @param {any} el @param {string} selector */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('node takes dx and dy as label channels', () => {
    const xy = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } };
    const at = { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } };

    /** @param {any} options */
    async function offsets(options) {
        const el = mount({ ...frame, schema: { ...xy, o: { type: 'quantitative' } }, data: [{ x: 5, y: 5, t: 'hi', o: 12 }], marks: [plot.node(options)] });
        await tick();
        const [dot] = nodesOf(el, 'circle');
        const [label] = nodesOf(el, 'text');
        return { dx: label.x - dot.cx, dy: label.y - dot.cy };
    }

    it('defaults dy to -16', async () => {
        expect(await offsets({ channels: at })).toEqual({ dx: 0, dy: -16 });
    });

    it('as a shorthand, a channel, a function or a field', async () => {
        expect(await offsets({ dx: 4, dy: 20, channels: at })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ channels: { ...at, dx: { value: 4 }, dy: { value: 20 } } })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ dx: () => 4, dy: () => 20, channels: at })).toEqual({ dx: 4, dy: 20 });
        expect(await offsets({ channels: { ...at, dx: { field: 'o' }, dy: { field: 'o' } } })).toEqual({ dx: 12, dy: 12 });
    });

    it('the shorthand is read, with no warning', () => {
        const seen = captureWarnings(() => plot.node({ dy: 20, dx: 4, channels: at }));
        expect(seen).toEqual([]);
    });

    it('dy does not reach the dot', () => {
        const parts = /** @type {any[]} */ (plot.node({ dy: 20, dx: 4, channels: at }));
        const dot = parts.find((p) => p.type === 'point');
        expect(dot.channels.dy).toBeUndefined();
        expect(dot.channels.dx).toBeUndefined();
    });
});
