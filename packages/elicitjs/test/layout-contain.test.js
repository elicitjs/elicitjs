// @vitest-environment jsdom
// layout.hierarchy.contain and a mark's `contains`: the padding they read, and what `where` picks.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, layout, setWarnings } from '../src/index.js';
import { paddingOf } from '../src/core/fit.js';
import { mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };
const invalid = (lines) => lines.filter((l) => l.includes('invalid-value') || l.includes('unknown-option'));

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

describe('layout.hierarchy.contain({ where }) picks padding and fit only', () => {
    const schema = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] }, w: { type: 'quantitative' }, h: { type: 'quantitative' } },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        },
    };
    const chart = (extra = {}) => mount({
        ...frame, schema,
        data: { nodes: [{ id: 'a', x: 100, y: 150, w: 40, h: 20 }, { id: 'b', x: 300, y: 150, w: 80, h: 60 }], nesting: [] },
        marks: [plot.rect({
            id: 'boxes',
            channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' }), edit.hierarchy.nest()],
        })],
        layout: [layout.hierarchy.contain({ where: (d) => d.id === 'g', fit: true })],
        ...extra,
    });
    const dropAOnB = (el) => {
        const node = { index: 0, featureId: 'boxes' };
        el.emit({ type: 'dragstart', node, x: 100, y: 150 });
        el.emit({ type: 'drag', node, x: 300, y: 150 });
        el.emit({ type: 'dragend', node, x: 300, y: 150 });
    };

    it('a node it does not pick still takes a drop', () => {
        const el = chart();
        dropAOnB(el);
        expect(el.getData().nesting).toContainEqual({ child: 'a', parent: 'b' });
    });
});
