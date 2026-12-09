// @vitest-environment jsdom
// The edit guards: an edit on a channel its scale cannot invert is reported, and
// a valid edit is not.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { warnDeadEditChannels } from '../src/core/guards.js';
import { tick, attach, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

describe('dead-edit warning', () => {
    it('names the scale it tested, not the bare-channel alias', () => {
        const scales = {
            fill: { type: 'linear', invertible: true },
            'fill\u0000mood': { type: 'ordinal', invertible: false },
        };
        const feature = { type: 'point', id: 'p', channels: { fill: { field: 'mood' } } };
        const seen = captureWarnings(() => {
            warnDeadEditChannels(feature, [/** @type {any} */ ({ type: 'move', inverts: true, channels: ['fill'] })], /** @type {any} */ (scales));
        });
        expect(seen.length).toBe(1);
        expect(seen[0]).toContain('(ordinal)');
    });
});

describe('a valid edit is not reported', () => {
    it('slide on a sequential fill is not reported as a dead channel', async () => {
        const seen = await captureWarnings(async () => {
            const el = Elicit({
                width: 300, height: 200,
                schema: { k: { type: 'categorical', domain: ['a'] }, n: { type: 'quantitative', domain: [0, 100] } },
                data: [{ k: 'a', n: 30 }],
                marks: [plot.point({ channels: { x: { field: 'k' }, y: { value: 50 }, fill: { field: 'n', scale: { scheme: 'blues' }, edit: edit.slide({ axis: 'x' }) } } })],
            });
            attach(el);
            await tick();
        });
        expect(seen).toEqual([]);
    });
    it('an axis edit beside a nearest move is not a duplicate plane edit', async () => {
        const seen = await captureWarnings(async () => {
            const el = Elicit({
                width: 300, height: 200,
                schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
                data: [{ x: 1, y: 1 }],
                axes: { x: { edit: edit.axis.scale() }, y: {} },
                marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move({ pick: 'nearest' }) } } })],
            });
            attach(el);
            await tick();
        });
        expect(seen).toEqual([]);
    });
});

describe('slide on a colour ramp', () => {
    it('keeps inverts: "domain", so the dead-channel guard stays quiet', async () => {
        expect(edit.slide({ axis: 'x' }).inverts).toBe('domain');
        setWarnings(true);
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const el = Elicit({
            width: 200, height: 200, axes: false,
            schema: { f: { type: 'quantitative', domain: [-1, 1] } },
            data: [{ f: 0 }],
            marks: [plot.point({ channels: {
                size: { value: 40 },
                fill: { field: 'f', scale: { type: 'diverging', range: ['red', 'yellow', 'green'] },
                        edit: edit.slide({ axis: 'x' }) },
            } })],
        });
        attach(el);
        await tick();
        const dead = spy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('cannot be inverted'));
        spy.mockRestore();
        setWarnings(false);
        expect(dead).toEqual([]);
    });
});
