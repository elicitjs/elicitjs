// @vitest-environment jsdom
// layout.custom places rows: it changes them through `write` and `shift` only.
// An array it returns is refused, so it can never drop a row, a column or a lock.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, layout, onWarning, setWarnings } from '../src/index.js';
import { attach, mount, tick, captureWarnings } from './helpers.js';

// setWarnings also forgets which warnings were already printed.
afterEach(() => { setWarnings(true); });

const data = () => [
    { id: 'a', x: 50, y: 60, v: 1 }, { id: 'b', x: 200, y: 250, v: 2 }, { id: 'c', x: 300, y: 140, v: 3 },
];
/** A chart with one custom layout, and the warning codes it raised. */
function chart(fn, extra = {}) {
    const codes = [];
    const off = onWarning((w) => codes.push(w.code));
    const el = Elicit({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: { id: { type: 'key' }, x: { type: 'quantitative' }, y: { type: 'quantitative' }, v: { type: 'quantitative' } },
        data: data(),
        marks: [plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 40, scale: null }, height: { value: 20, scale: null } } })],
        layout: [layout.custom(fn)],
        ...extra,
    });
    attach(el);
    const rows = el.getData();
    off();
    return { rows, codes };
}

describe('layout.custom', () => {
    it('refuses a returned array that drops rows', () => {
        const { rows, codes } = chart(({ rows }) => rows.filter((d) => d.id !== 'b'));
        expect(rows).toEqual(data());
        expect(codes).toContain('write-refused');
    });

    it('refuses a returned array that drops columns', () => {
        const { rows, codes } = chart(({ rows }) => rows.map((d) => ({ x: d.x + 1 })));
        expect(rows).toEqual(data());
        expect(codes).toContain('write-refused');
    });

    it('refuses a reordered array, so a locked row is not duplicated', () => {
        const { rows } = chart(({ rows }) => [...rows].reverse(), { lock: (d) => d.id === 'a' });
        expect(rows.map((d) => d.id)).toEqual(['a', 'b', 'c']);
    });

    it('keeps what write() did before the array was returned', () => {
        const { rows } = chart(({ rows, write }) => { write(1, { y: 10 }); return rows.slice(0, 1); });
        expect(rows).toEqual([data()[0], { ...data()[1], y: 10 }, data()[2]]);
    });

    it('takes write and shift without a warning', () => {
        const { rows, codes } = chart(({ write, shift }) => { write(0, { y: 10 }); shift(2, 5, 0); });
        expect(rows.map((d) => [d.x, d.y, d.v])).toEqual([[50, 10, 1], [200, 250, 2], [305, 140, 3]]);
        expect(codes).toEqual([]);
    });
});

describe('a layout.custom function that throws', () => {
    const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

    it('a function that throws warns and leaves the rows alone', async () => {
        const data = [{ x: 10, y: 10 }, { x: 60, y: 60 }];
        let el;
        const seen = await captureWarnings(async () => {
            el = mount({
                ...frame,
                schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
                data,
                marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
                layout: [layout.custom(({ write, boxes }) => {
                    write(0, { x: 99 });
                    for (const box of boxes) box.cx = 0;
                })],
            });
            await tick();
        });
        expect(el.getData()).toEqual(data);
        expect(seen.some((m) => /layout\.custom\(\).*threw/.test(m))).toBe(true);
    });
});
