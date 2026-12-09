// @vitest-environment jsdom
// contain: the nesting rule. It judges the seed, decides which nodes may hold
// others, and checks its options.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, layout, constraints, setWarnings } from '../src/index.js';
import { createDataset } from '../src/core/dataset.js';
import { mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

/** The rule `make()` returns, and the warnings it gave. */
const made = (make) => {
    let c;
    const lines = captureWarnings(() => { c = make(); });
    return { c, lines };
};

/** The one invalid-value line, checked to hold every part of `text`. */
const expectInvalid = (lines, ...text) => {
    const hits = lines.filter((l) => l.includes('invalid-value'));
    expect(hits.length, lines.join('\n')).toBe(1);
    for (const t of text) expect(hits[0]).toContain(t);
};

describe('contain checks the seed', () => {
    const schema = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, kind: { type: 'categorical', domain: ['lane', 'card'] } },
            nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } },
        },
    };
    const nodes = [{ id: 'L', kind: 'lane' }, { id: 'C', kind: 'card' }, { id: 'D', kind: 'card' }, { id: 'E', kind: 'card' }];

    it('keeps rows that break it, names them once, and still judges new edits', () => {
        let ds;
        const w = captureWarnings(() => {
            ds = createDataset({
                schema,
                data: { nodes, nesting: [{ child: 'D', parent: 'C' }, { child: 'C', parent: 'L' }] },
                constraints: [constraints.contain({ parent: (d) => d.kind === 'lane' })],
            });
        });
        expect(ds.api.getData().nesting).toHaveLength(2);
        expect(w.filter((m) => m.includes('contain') && m.includes('row 0'))).toHaveLength(1);
        // A new break is refused; one that keeps to the rule is not.
        expect(ds.checkRows('nesting', [...ds.tables.nesting, { child: 'E', parent: 'D' }], {})).toBe(null);
        expect(ds.checkRows('nesting', [...ds.tables.nesting, { child: 'E', parent: 'L' }], {})).toHaveLength(3);
        const again = captureWarnings(() => ds.api.setData({ nodes, nesting: [{ child: 'E', parent: 'C' }] }));
        expect(again.some((m) => m.includes('contain') && m.includes('row 0'))).toBe(true);
        expect(ds.api.getData().nesting).toEqual([{ child: 'E', parent: 'C' }]);
    });
});

describe('contain decides who may hold others', () => {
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

    it('constraints.contain declares `holds` from `parent`', () => {
        const parent = (d) => d.id === 'g';
        expect(constraints.contain({ parent }).holds).toBe(parent);
        expect(constraints.contain({ maxDepth: 2 }).holds).toBeUndefined();
    });
    it('constraints.contain decides who may hold others', () => {
        const el = chart({ constraints: [constraints.contain({ parent: (d) => d.id === 'g' })] });
        dropAOnB(el);
        expect(el.getData().nesting).toEqual([]);
    });
});

describe('contain options', () => {
    it('contain ignores a limit that is not a number and a test that is not a function', () => {
        expectInvalid(made(() => constraints.contain({ maxDepth: '2' })).lines, 'contain({ maxDepth }) is a number, got "2"', 'Ignoring it');
        expectInvalid(made(() => constraints.contain({ maxChildren: 'many' })).lines, 'contain({ maxChildren })');
        expectInvalid(made(() => constraints.contain({ parent: 'box' })).lines, 'contain({ parent }) is a function', 'Ignoring it');
    });
});
