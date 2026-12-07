// Every edit that creates a row gives it the table's identity key (`key: true`), the
// way `edit.create` does. A row with `id: null` cannot be a ref target or be selected
// by key.
import { describe, it, expect } from 'vitest';
import { edit } from '../src/index.js';
import { createScale } from '../src/core/scales.js';

const x = createScale({ type: 'linear', domain: [0, 10] }, [0, 100]);
const y = createScale({ type: 'linear', domain: [0, 10] }, [100, 0]);
const channels = [{ name: 'x', field: 'x', scale: x }, { name: 'y', field: 'y', scale: y }];
const schema = {
    id: { type: 'categorical', key: true },
    x: { type: 'quantitative' },
    y: { type: 'quantitative' },
    s: { type: 'categorical' },
};
const data = [{ id: 'Item 1', x: 0, y: 1, s: 0 }];
const keysOf = (rows) => rows.map((r) => r.id);

describe('line.newSeries', () => {
    it('gives every new point its own key', () => {
        const out = edit.line.newSeries({ samples: [0, 5, 10] }).apply({
            channels, scales: { x, y }, pointer: { x: 50, y: 50 }, data, schema, seriesKey: 's',
        });
        expect(keysOf(out)).toEqual(['Item 1', 'Item 2', 'Item 3', 'Item 4']);
    });

    it('adds no key to a table that declares none', () => {
        const { id, ...plain } = schema;
        const out = edit.line.newSeries({ samples: [0, 5] }).apply({
            channels, scales: { x, y }, pointer: { x: 50, y: 50 }, data: [{ x: 0, y: 1, s: 0 }], schema: plain, seriesKey: 's',
        });
        expect(out.every((r) => !('id' in r))).toBe(true);
    });
});

describe('line.draw in domain mode', () => {
    it('gives each new point its own key, and keeps the key of a point it rewrites', () => {
        const draw = edit.line.draw({ samples: [0, 5, 10] });
        const session = { mode: 'draw' };
        const run = (rows, px) => draw.apply({
            channels, scales: { x, y }, marks: [], pointer: { x: px, y: 50 }, data: rows, schema, seriesKey: 's',
            session,
        });
        const first = run(data, 50);
        expect(keysOf(first)).toEqual(['Item 1', 'Item 2']);
        // One stroke moving on: a new column is a new key, a column already drawn keeps its own.
        const next = run(first, 100);
        expect(keysOf(next)).toEqual(['Item 1', 'Item 2', 'Item 3']);
        expect(keysOf(run(next, 100))).toEqual(['Item 1', 'Item 2', 'Item 3']);
    });
});

describe('stack.cut', () => {
    it('gives the new segment its own key', () => {
        const s = {
            id: { type: 'categorical', key: true },
            band: { type: 'categorical' },
            part: { type: 'categorical', domain: ['p', 'q', 'r'] },
            value: { type: 'quantitative', domain: [0, 100] },
        };
        const rows = [{ id: 'Item 1', band: 'A', part: 'p', value: 50 }];
        const out = edit.stack.cut().apply({
            data: rows, schema: s,
            scales: { y: { invertible: true, invertValue: (px) => px } },
            markChannels: { x: { field: 'band' }, y: { field: 'value' }, stack: { field: 'part' } },
            pointer: { x: 0, y: 20 },
            node: { stack: { members: [0], local: 0, field: 'value', geometry: { kind: 'linear', axis: 'y' } } },
        });
        expect(keysOf(out.data)).toEqual(['Item 1', 'Item 2']);
    });
});
