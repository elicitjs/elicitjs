// @vitest-environment jsdom
// Sweeps: a stroke across a mark paints every row it crosses.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

setWarnings(false);

describe('move({ pick: "sweep" }) on bars', () => {
    it('paints the bar under the pointer', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 20 }, { k: 'b', v: 20 }, { k: 'c', v: 20 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move({ pick: 'sweep' }) } } })],
        });
        attach(el);
        await tick();
        // Inner plot 280x180; bar b spans the middle third; value 80 sits at y=36.
        el.emit({ type: 'dragstart', x: 140, y: 36 });
        el.emit({ type: 'drag', x: 141, y: 36 });
        el.emit({ type: 'dragend', x: 141, y: 36 });
        const vs = el.getData().map((d) => d.v);
        expect(vs[1]).toBeGreaterThan(70);
        expect(vs[0]).toBe(20);
        expect(vs[2]).toBe(20);
    });
});

describe('a fast sweep over bars', () => {
    it('paints every bar it crossed between two pointer events', async () => {
        const cats = ['a', 'b', 'c', 'd', 'e'];
        const el = Elicit({
            width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { k: { type: 'categorical', domain: cats }, v: { type: 'quantitative', domain: [0, 100] } },
            data: cats.map((k) => ({ k, v: 20 })),
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move({ pick: 'sweep' }) } } })],
        });
        attach(el);
        await tick();
        // One jump from the first bar to the last, at value 80 (y = 200 - 160).
        el.emit({ type: 'dragstart', x: 20, y: 40 });
        el.emit({ type: 'drag', x: 280, y: 40 });
        el.emit({ type: 'dragend', x: 280, y: 40 });
        const vs = el.getData().map((d) => d.v);
        expect(vs.every((v) => v > 70)).toBe(true);
    });
});

describe('a mark-level edit.line.sweep()', () => {
    it('sweeps y and warns that no channel was named', async () => {
        setWarnings(true);
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const el = Elicit({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 0, y: 20 }, { x: 1, y: 20 }, { x: 2, y: 20 }],
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.line.sweep()] })],
        });
        attach(el);
        await tick();
        expect(spy.mock.calls.some((c) => /names no channel/.test(String(c[0])))).toBe(true);
        spy.mockRestore();
        setWarnings(false);
        el.emit({ type: 'dragstart', x: 150, y: 36 });
        el.emit({ type: 'drag', x: 151, y: 36 });
        el.emit({ type: 'dragend', x: 151, y: 36 });
        expect(el.getData()[1].y).toBeGreaterThan(70);
    });

    it('warns when handles: false leaves a sweep nothing to target', async () => {
        setWarnings(true);
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 0, y: 20 }, { x: 1, y: 20 }],
            marks: [plot.areaY({ handles: false, channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.line.sweep() } } })],
        });
        attach(el);
        await tick();
        expect(spy.mock.calls.some((c) => /handles: false/.test(String(c[0])))).toBe(true);
        spy.mockRestore();
        setWarnings(false);
    });
});

describe('a sweep over a band that runs along y', () => {
    it('paints the row under the pointer on an x1/x2 edge', async () => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: {
                t: { type: 'quantitative', domain: [0, 4] },
                lo: { type: 'quantitative', domain: [0, 100] },
                hi: { type: 'quantitative', domain: [0, 100] },
            },
            data: [0, 1, 2, 3, 4].map((t) => ({ t, lo: 20, hi: 80 })),
            marks: [plot.areaX({ channels: {
                y: { field: 't' },
                x1: { field: 'lo', edit: edit.line.sweep() },
                x2: { field: 'hi', edit: edit.line.sweep() },
            } })],
        });
        attach(el);
        await tick();
        // t = 3 is y = 100; hi = 80 is x = 320. Pull that edge in to 60.
        el.emit({ type: 'dragstart', x: 310, y: 100 });
        el.emit({ type: 'drag', x: 240, y: 100 });
        el.emit({ type: 'dragend', x: 240, y: 100 });
        expect(el.getData().map((d) => d.hi)).toEqual([80, 80, 80, 60, 80]);
        expect(el.getData().every((d) => d.lo === 20)).toBe(true);
    });

    it('matches move({ pick: "sweep" }) by not forcing guide: true by default', () => {
        expect(edit.line.sweep().guide).toBeNull();
        expect(edit.move({ pick: 'sweep' }).guide).toBeNull();
        expect(edit.line.sweep({ guide: true }).guide).toBe(true);
    });
});
