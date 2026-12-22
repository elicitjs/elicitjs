// @vitest-environment jsdom
// repairSpec(): deterministic lossless normalization and optional lossy repairs.
import { describe, it, expect } from 'vitest';
import { Elicit, compile } from '../src/index.ts';
import { repairSpec, validateSpec } from '../src/agent/index.ts';
import { attach } from './helpers.js';

describe('repairSpec() lossless repairs', () => {
    it('repairs common LLM structural slips without mutating input', () => {
        const messy = {
            width: 420,
            height: 240,
            title: 'Budget split',
            caption: 'Drag bars.',
            data: [{ cat: 'A', n: 50 }, { cat: 'B', n: 50 }],
            schema: { cat: ['A', 'B'] },
            mark: {
                type: 'bary',
                color: 'teal',
                channels: {
                    x: 'cat',
                    y: { field: 'n', domain: [0, 100], edit: 'move' },
                },
                constraints: { type: 'maintainsum', total: 100, field: 'n', strategy: 'redistribute' },
            },
        };
        const snapshot = JSON.stringify(messy);
        const { spec, repairs, unfixed } = repairSpec(messy);

        // Input untouched
        expect(JSON.stringify(messy)).toBe(snapshot);
        expect(unfixed).toEqual([]);
        expect(repairs.length).toBeGreaterThanOrEqual(6);
        expect(repairs.every((r) => r.lossy === false)).toBe(true);

        // Canonical structure restored
        expect(spec.marks).toHaveLength(1);
        expect(spec.marks[0].type).toBe('barY');
        expect(spec.marks[0].fill).toBe('teal');
        expect(spec.marks[0].color).toBeUndefined();
        expect(spec.marks[0].constraints).toBeUndefined();
        expect(spec.marks[0].channels.y.domain).toBeUndefined();
        expect(spec.marks[0].channels.y.edit).toEqual({ type: 'move' });
        expect(spec.schema.n).toEqual([0, 100]);
        expect(spec.constraints).toEqual([{ type: 'maintainSum', total: 100, field: 'n', strategy: 'redistribute' }]);

        // Repaired spec passes validation AND compiles & mounts cleanly
        const val = validateSpec(spec, { card: true });
        expect(val.valid).toBe(true);
        const chart = Elicit(compile(spec));
        attach(chart);
        expect(chart.getData()).toHaveLength(2);
        chart.destroy();
    });

    it('expands widget string shorthand, mark-level singular edit, and channel r -> size', () => {
        const w = repairSpec({ widget: 'slider' });
        expect(w.spec.widget).toEqual({ type: 'slider' });

        const p = repairSpec({
            marks: {
                type: 'point',
                r: 8,
                channels: { x: 'x', y: 'y', color: 'g' },
                edit: 'move',
            },
        });
        expect(p.spec.marks[0].size).toBe(8);
        expect(p.spec.marks[0].channels.fill).toBe('g');
        expect(p.spec.marks[0].edits).toEqual([{ type: 'move' }]);
    });

    it('does not touch arbitrary unknown typos like colour', () => {
        const input = { marks: [{ type: 'barY', colour: 'red', channels: { x: 'a', y: 'b' } }] };
        const { spec, repairs } = repairSpec(input);
        expect(repairs).toEqual([]);
        expect(spec.marks[0].colour).toBe('red');
    });

    it('does not overwrite an existing conflicting domain in schema', () => {
        const input = {
            schema: { n: [0, 50] },
            marks: [{ type: 'barY', channels: { y: { field: 'n', domain: [0, 100] } } }],
        };
        const { spec, repairs } = repairSpec(input);
        expect(repairs).toEqual([]);
        expect(spec.schema.n).toEqual([0, 50]);
        expect(spec.marks[0].channels.y.domain).toEqual([0, 100]);
    });
});

describe('repairSpec() lossy repairs', () => {
    it('clamps width, clamps out-of-domain seeds, and scales maintainSum seeds when lossy: true', () => {
        const input = {
            width: 900,
            height: 240,
            title: 'Split',
            caption: 'Drag.',
            data: [{ cat: 'A', n: 60 }, { cat: 'B', n: 60 }],
            schema: { cat: ['A', 'B'], n: [0, 100] },
            constraints: [{ type: 'maintainSum', total: 100, field: 'n', strategy: 'redistribute' }],
            marks: [{ type: 'barY', channels: { x: 'cat', y: { field: 'n', edit: { type: 'move' } } } }],
        };
        const strict = repairSpec(input, { lossy: false, maxWidth: 600 });
        expect(strict.repairs).toEqual([]);
        expect(strict.spec.width).toBe(900);

        const fixed = repairSpec(input, { lossy: true, maxWidth: 600 });
        expect(fixed.spec.width).toBe(600);
        expect(fixed.spec.data[0].n + fixed.spec.data[1].n).toBeCloseTo(100, 6);
        expect(fixed.repairs.some((r) => r.action === 'clamp-width' && r.lossy)).toBe(true);
        expect(fixed.repairs.some((r) => r.action === 'normalize-sum' && r.lossy)).toBe(true);
        expect(validateSpec(fixed.spec, { card: true }).valid).toBe(true);
    });

    it('repairs multi-chart specs: wraps bare charts, hoists nested constraints & domains, and clamps child widths', () => {
        const input = {
            schema: { cat: ['A', 'B'] },
            data: [{ cat: 'A', n: 40 }, { cat: 'B', n: 60 }],
            charts: {
                id: 'bars',
                width: 850,
                title: 'Split',
                caption: 'Drag.',
                constraints: { type: 'maintainsum', total: 100, field: 'n', strategy: 'redistribute' },
                mark: { type: 'bary', color: 'teal', channels: { x: 'cat', y: { field: 'n', domain: [0, 100], edit: 'move' } } },
            },
        };
        const { spec, repairs } = repairSpec(input, { lossy: true, maxWidth: 600 });
        expect(Array.isArray(spec.charts)).toBe(true);
        expect(spec.charts[0].width).toBe(600);
        expect(spec.charts[0].marks[0].type).toBe('barY');
        expect(spec.charts[0].marks[0].fill).toBe('teal');
        expect(spec.charts[0].constraints).toBeUndefined();
        expect(spec.constraints).toHaveLength(1);
        expect(spec.constraints[0].type).toBe('maintainSum');
        expect(spec.schema.n).toEqual([0, 100]);
        expect(repairs.some((r) => r.action === 'hoist-constraints')).toBe(true);
        expect(validateSpec(spec, { card: true }).valid).toBe(true);
    });
});
