// @vitest-environment jsdom
// layout.dodge keeps every row clear of the others at any row count, and a
// settled layout run again on its own output moves nothing. Rows that cannot fit
// in the room they have warn.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, layout, onWarning, setWarnings } from '../src/index.js';

const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

/** `n` rows scattered over a `w` x `h` plot, the same every run. */
function scattered(n, w, h) {
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    return Array.from({ length: n }, (_, i) => ({ id: `r${i}`, x: 20 + rand() * (w - 40), y: 20 + rand() * (h - 40) }));
}

/** A chart of 30 x 20 cards that dodge by 8 px, its settled rows, and the warning codes it raised. */
function chart(data, w, h) {
    const codes = [];
    const off = onWarning((x) => codes.push(x.code));
    const el = Elicit({
        width: w, height: h, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema: { id: { type: 'key' }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        data,
        marks: [plot.rect({ channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 30, scale: null }, height: { value: 20, scale: null } } })],
        layout: [layout.dodge({ gap: 8 })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    const rows = el.getData();
    off();
    return { rows, codes };
}

/** Pairs of cards closer than the gap, past a rounding allowance. */
function overlapping(rows) {
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
            if (Math.abs(rows[i].x - rows[j].x) < 38 - 0.05 && Math.abs(rows[i].y - rows[j].y) < 28 - 0.05) n++;
        }
    }
    return n;
}

describe('layout.dodge with many rows', () => {
    for (const [n, w, h] of [[81, 500, 400], [150, 500, 400], [300, 900, 700]]) {
        it(`clears ${n} rows in ${w} x ${h}, and settles them for good`, () => {
            const first = chart(scattered(n, w, h), w, h);
            expect(overlapping(first.rows)).toBe(0);
            expect(first.codes).toEqual([]);
            const second = chart(first.rows, w, h);
            second.rows.forEach((row, i) => {
                expect(Math.abs(row.x - first.rows[i].x)).toBeLessThan(0.05);
                expect(Math.abs(row.y - first.rows[i].y)).toBeLessThan(0.05);
            });
        });
    }

    it('warns when the rows cannot fit in the plot', () => {
        const { rows, codes } = chart(scattered(300, 500, 400), 500, 400);
        expect(overlapping(rows)).toBeGreaterThan(0);
        expect(codes).toContain('degraded-drawing');
    });
});
