// @vitest-environment jsdom
// Layout options with a bad value: the same fallback as before, and a warning.
import { describe, it, expect } from 'vitest';
import { layout, plot } from '../src/index.js';
import { paddingOf } from '../src/core/fit.js';
import { slotsOf } from '../src/core/arrange.js';
import { captureWarnings, mount } from './helpers.js';

const invalid = (lines) => lines.filter((l) => l.includes('invalid-value') || l.includes('unknown-option'));

describe('layout.grid({ columns })', () => {
    // Four 10 px items: how many share the first row.
    const items = [0, 1, 2, 3].map((index) => ({ index, hw: 5, hh: 5 }));
    const perRow = (columns) => {
        const slots = slotsOf(items, { arrange: 'grid', gap: 0, columns, origin: { x: 0, y: 0 }, limit: { x: 1000, y: null } });
        return slots.filter((s) => s.y === slots[0].y).length;
    };

    it('warns on a count that is not a whole number, 1 or more', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.grid({ columns: 0 }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.grid({ columns: 0 }) takes a whole number, 1 or more. Fitting as many columns as the width takes.',
        ]);
        // Unchanged: passed on as given, and the grid fits the width.
        expect(l.options.columns).toBe(0);
        expect(perRow(0)).toBe(4);
    });

    it('names the count it uses for a fraction', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.grid({ columns: 2.5 }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.grid({ columns: 2.5 }) takes a whole number, 1 or more. Using 2.',
        ]);
        expect(perRow(l.options.columns)).toBe(2);
    });

    it('warns on a negative count and a word', () => {
        const lines = captureWarnings(() => { layout.grid({ columns: -3 }); layout.grid({ columns: 'three' }); });
        expect(invalid(lines)).toHaveLength(2);
    });

    it('does not warn on a whole number or none', () => {
        const lines = captureWarnings(() => { layout.grid({ columns: 3 }); layout.grid({}); layout.grid({ columns: null }); });
        expect(invalid(lines)).toEqual([]);
    });
});

describe('layout.hierarchy.contain({ padding })', () => {
    it('warns on a negative padding, and still uses 0', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.hierarchy.contain({ padding: -4 }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.hierarchy.contain({ padding: -4 }) takes a number of px, 0 or more, or { top, right, bottom, left } of those. Using 0.',
        ]);
        expect(paddingOf(l.options.padding)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    });

    it('warns on a side that is not a number, and still uses the default', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.hierarchy.contain({ padding: { top: '8px', left: 4 } }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.hierarchy.contain({ padding: { top: "8px" } }) takes a number of px, 0 or more, or { top, right, bottom, left } of those. Using 10 for top.',
        ]);
        expect(paddingOf(l.options.padding)).toEqual({ top: 10, right: 10, bottom: 10, left: 4 });
    });

    it('warns on a side it does not know', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.hierarchy.contain({ padding: { x: 4 } }); });
        expect(invalid(lines)).toEqual([
            '[elicit] unknown-option: layout.hierarchy.contain({ padding }) names "x"; its sides are top, right, bottom and left. A side not given is 10.',
        ]);
        expect(paddingOf(l.options.padding)).toEqual({ top: 10, right: 10, bottom: 10, left: 10 });
    });

    it('warns on a word', () => {
        const lines = captureWarnings(() => { layout.hierarchy.contain({ padding: 'wide' }); });
        expect(invalid(lines)).toHaveLength(1);
    });

    it('does not warn on a number, a full or partial object, or none', () => {
        const lines = captureWarnings(() => {
            layout.hierarchy.contain({ padding: 0 });
            layout.hierarchy.contain({ padding: 12 });
            layout.hierarchy.contain({ padding: { top: 20 } });
            layout.hierarchy.contain({ padding: { top: 1, right: 2, bottom: 3, left: 4 } });
            layout.hierarchy.contain({});
        });
        expect(invalid(lines)).toEqual([]);
    });
});

describe('a mark\'s contains: { padding }', () => {
    const boxes = (padding) => mount({
        width: 400, height: 300, axes: false, motion: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: { fields: {
                    id: { type: 'categorical', key: true },
                    x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] },
                } },
                nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
            },
        },
        data: { nodes: [{ id: 'g', x: 100, y: 100 }, { id: 'a', x: 120, y: 120 }], nesting: [{ child: 'a', parent: 'g' }] },
        marks: [plot.rect({ id: 'boxes', channels: { x: { field: 'x' }, y: { field: 'y' } }, contains: { padding } })],
    });

    it('warns on a padding it cannot read, as layout.hierarchy.contain does', () => {
        expect(invalid(captureWarnings(() => boxes(-4)))).toEqual([
            '[elicit] invalid-value: mark "boxes" `contains: { padding: -4 }` takes a number of px, 0 or more, or { top, right, bottom, left } of those. Using 0.',
        ]);
        expect(invalid(captureWarnings(() => boxes({ top: '8px' })))).toHaveLength(1);
        expect(invalid(captureWarnings(() => boxes({ x: 4 })))[0]).toContain('unknown-option');
    });

    it('does not warn on a number, a partial object, or none', () => {
        expect(invalid(captureWarnings(() => { boxes(0); boxes(12); boxes({ top: 20 }); boxes(undefined); }))).toEqual([]);
    });
});

describe('layout.network.force({ length })', () => {
    it('warns on 0, and still uses 100', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.network.force({ length: 0 }); });
        expect(invalid(lines)).toEqual([
            '[elicit] invalid-value: layout.network.force({ length: 0 }) takes a number of px, more than 0. Using 100.',
        ]);
        expect(l.options.length).toBe(100);
    });

    it('warns on a negative length, and still uses 100', () => {
        let l;
        const lines = captureWarnings(() => { l = layout.network.force({ length: -5 }); });
        expect(invalid(lines)).toHaveLength(1);
        expect(l.options.length).toBe(100);
    });

    it('does not warn on a length or none', () => {
        let a, b;
        const lines = captureWarnings(() => { a = layout.network.force({ length: 60 }); b = layout.network.force(); });
        expect(invalid(lines)).toEqual([]);
        expect(a.options.length).toBe(60);
        expect(b.options.length).toBe(100);
    });
});
