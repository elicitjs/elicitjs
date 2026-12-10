// @vitest-environment jsdom
// A box-mode composite builds each part one row at a time, inside that row's box.
// The part must still be called as every mark is: a `{ fn }` channel gets
// fn(d, i, data) with the row's real index and the whole table, and build() gets
// the feature as `this` and the engine's context.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

// setWarnings also forgets which warnings were already printed.
afterEach(() => { setWarnings(true); });

const data = () => [{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 3 }];

/** A chart with one composite of the given parts. */
function chart(parts) {
    const el = Elicit({
        width: 300, height: 100, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: { id: { type: 'key' }, v: { type: 'quantitative', domain: [0, 3] } },
        data: data(),
        marks: [plot.composite({ id: 'g', channels: { size: { value: 20 } }, parts })],
    });
    attach(el);
    return el;
}

describe('box-mode composite parts', () => {
    it('call a { fn } channel with the row index and the whole table', async () => {
        const calls = [];
        chart([plot.point({ channels: {
            x: { frame: 0 }, y: { frame: 0 }, size: { value: 4 },
            fill: { fn: (d, i, rows) => { calls.push({ id: d.id, i, n: rows.length, row: rows[i] === d }); return 'red'; } },
        } })]);
        await tick();
        const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
        expect(byId.a).toEqual({ id: 'a', i: 0, n: 3, row: true });
        expect(byId.b).toEqual({ id: 'b', i: 1, n: 3, row: true });
        expect(byId.c).toEqual({ id: 'c', i: 2, n: 3, row: true });
    });

    it('build a part with the feature as `this` and the engine context', async () => {
        const seen = [];
        chart([{
            type: 'probe',
            channels: { x: { frame: 0 } },
            build(rows, scales, w, h, ctx) {
                seen.push({ id: this && this.id, rows: rows.length, tables: !!(ctx && ctx.tables) });
                return [];
            },
        }]);
        await tick();
        expect(seen.length).toBeGreaterThan(0);
        for (const s of seen) expect(s).toEqual({ id: 'g/0', rows: 1, tables: true });
    });
});

describe('a box-mode glyph (/marks/composite#scaling)', () => {
    it('draws its parts in fractions of the box, and a resize on the box leaves the parts\' fields alone', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 480, height: 300, margins: { top: 20, right: 24, bottom: 40, left: 44 }, motion: false,
            axes: { x: {}, y: false },
            data: [{ town: 'Ayr', weight: 26, share: 0.7 }, { town: 'Bede', weight: 58, share: 0.3 }, { town: 'Cara', weight: 40, share: 0.5 }],
            schema: {
                town: { type: 'categorical', domain: ['Ayr', 'Bede', 'Cara'] },
                weight: { type: 'quantitative', domain: [10, 70] },
                share: { type: 'quantitative', domain: [0, 1] },
            },
            marks: [plot.composite({
                id: 'pip',
                channels: { x: { field: 'town' }, size: { field: 'weight', scale: { range: [18, 54] }, edit: edit.resize() } },
                parts: [
                    plot.point({ channels: { size: { frame: 1 }, fill: { value: '#EDF7F8' }, stroke: { value: '#6F8294' } } }),
                    plot.point({ channels: {
                        size: { field: 'share', frame: [0, 0.8], edit: edit.slide({ axis: 'y', increase: 'up' }) },
                        fill: { value: '#50AEB7' },
                    } }),
                ],
            })],
        });
        attach(el);
        await tick();
        const circles = () => [...el.dom().querySelectorAll('circle.mark')].map((c) => c.__data__).filter((n) => n && n.index === 0);
        const outer = circles().find((n) => n.featureId === 'pip/0');
        const inner = circles().find((n) => n.featureId === 'pip/1');
        expect(outer.r).toBeGreaterThan(inner.r);
        // The box's hit circle takes a press on the ring.
        const box = { ...circles().find((n) => n.hit) };
        const before = el.getData()[0];
        const from = { x: box.cx, y: box.cy + (inner.r + outer.r) / 2 };
        el.emit({ type: 'dragstart', node: box, ...from });
        el.emit({ type: 'drag', node: box, x: box.cx, y: box.cy + outer.r * 1.6 });
        el.emit({ type: 'dragend', node: box, x: box.cx, y: box.cy + outer.r * 1.6 });
        await tick();
        const after = el.getData()[0];
        expect(after.weight).toBeGreaterThan(before.weight + 1);
        expect(Math.abs(after.share - before.share)).toBeLessThan(0.02);
    });
});
