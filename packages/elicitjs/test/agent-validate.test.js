// @vitest-environment jsdom
// validateSpec() and auditSpec(): collect-all static validation, fuzzy keyword
// suggestions, catalog allowlist checks, and pre-flight elicitation quality audits.
import { describe, it, expect } from 'vitest';
import { compile } from '../src/index.ts';
import { validateSpec, auditSpec, createCatalog, closestKeywords } from '../src/agent/index.ts';

const SHARES = {
    width: 420,
    height: 240,
    title: 'Split 100 points',
    caption: 'Drag a bar to set its share.',
    data: [{ cat: 'A', n: 50 }, { cat: 'B', n: 50 }],
    schema: { cat: ['A', 'B'], n: [0, 100] },
    constraints: [{ type: 'maintainSum', total: 100, field: 'n', strategy: 'redistribute' }],
    marks: [{ type: 'barY', channels: { x: 'cat', y: { field: 'n', edit: { type: 'move' } } } }],
};

describe('fuzzy suggestions in compile() and closestKeywords()', () => {
    it('suggests the closest keywords instead of dumping all 45+', () => {
        expect(closestKeywords('barZ', ['bar', 'barX', 'barY', 'line', 'point'])).toEqual(['bar', 'barX', 'barY']);
        let err = '';
        try {
            compile({ marks: [{ type: 'barZ' }] });
        } catch (e) {
            err = e.message;
        }
        expect(err).toContain('unknown plot / elements keyword "barZ"');
        expect(err).toContain('Did you mean:');
        expect(err).toContain('barY');
        expect(err.length).toBeLessThan(200);
    });
});

describe('validateSpec()', () => {
    it('passes a clean spec with zero errors, warnings or notes', () => {
        const res = validateSpec(SHARES, { card: true });
        expect(res.valid).toBe(true);
        expect(res.errors).toEqual([]);
        expect(res.warnings).toEqual([]);
        expect(res.notes).toEqual([]);
    });

    it('collects multiple errors and warnings in a single pass', () => {
        const bad = {
            width: 400,
            height: 240,
            bogusTop: 1,
            schema: { x: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 10 }],
            constraints: [{ type: 'maintainSm', total: 100 }],
            marks: [
                {
                    type: 'barZ',
                    channels: { x: 'x' },
                },
                {
                    type: 'point',
                    unknownOpt: true,
                    channels: {
                        x: { field: 'x', domain: [0, 100], edit: { type: 'moov' } },
                        fill: { expr: 'row.x >' },
                    },
                },
            ],
        };
        const res = validateSpec(bad);
        expect(res.valid).toBe(false);
        // Multiple hard errors gathered together: maintainSm, barZ, moov, invalid expr
        const paths = res.errors.map((e) => e.path);
        expect(paths).toContain('constraints[0].type');
        expect(paths).toContain('marks[0].type');
        expect(paths).toContain('marks[1].channels.x.edit.type');
        expect(paths).toContain('marks[1].channels.fill.expr');
        // Fuzzy suggestions attached
        expect(res.errors.find((e) => e.path === 'constraints[0].type').suggestions).toContain('maintainSum');
        expect(res.errors.find((e) => e.path === 'marks[0].type').suggestions).toContain('barY');
        // Warnings collected alongside errors
        const warnPaths = res.warnings.map((w) => w.path);
        expect(warnPaths).toContain('bogusTop');
        expect(warnPaths).toContain('marks[1].unknownOpt');
        expect(warnPaths).toContain('marks[1].channels.x.domain');
    });

    it('accepts fold channel options (room, drop)', () => {
        const spec = {
            schema: { structure: 'network', tables: { nodes: { id: { type: 'categorical', key: true }, x: [0, 100], y: [0, 100], folded: 'boolean' }, nesting: { tree: true, fields: { parent: 'parent', child: 'child' } } } },
            data: { nodes: [{ id: 'a', x: 10, y: 10, folded: false }], nesting: [] },
            marks: [{ type: 'node', channels: { x: 'x', y: 'y', fold: { field: 'folded', room: 20, drop: true } } }],
        };
        const res = validateSpec(spec);
        expect(res.errors).toEqual([]);
        expect(res.warnings).toEqual([]);
    });

    it('enforces catalog restrictions with disallowed-by-catalog errors', () => {
        const cat = createCatalog({ preset: 'questions' });
        const res = validateSpec({ widget: { type: 'kanban', question: 'Tasks' } }, { catalog: cat });
        expect(res.valid).toBe(false);
        expect(res.errors[0].code).toBe('disallowed-by-catalog');
        expect(res.errors[0].path).toBe('widget.type');
    });

    it('checks choice widget required lists and card width', () => {
        const res = validateSpec({ widget: { type: 'likert', question: 'Agree?' }, width: 900 }, { card: true });
        expect(res.valid).toBe(false);
        expect(res.errors.some((e) => /no "options"/.test(e.message))).toBe(true);
        expect(res.errors.some((e) => /900 px wide/.test(e.message))).toBe(true);
    });
});

describe('auditSpec() extended pre-flight checks', () => {
    it('flags seeds breaking clamp, ordering, monotonic, snap and schema domains', () => {
        const spec = {
            title: 'Test',
            caption: 'Drag.',
            data: [
                { step: 1, lo: 60, hi: 40, v: 120, cat: 'Z' },
                { step: 2, lo: 10, hi: 20, v: 33, cat: 'A' },
            ],
            schema: {
                step: [0, 10],
                lo: [0, 100],
                hi: [0, 100],
                v: [0, 100],
                cat: ['A', 'B'],
            },
            constraints: [
                { type: 'clamp', field: 'v', min: 0, max: 100 },
                { type: 'ordering', field: ['lo', 'hi'] },
                { type: 'monotonic', field: 'v', along: 'step', direction: 'up' },
                { type: 'snap', field: 'v', step: 10 },
            ],
            marks: [{ type: 'point', channels: { x: 'step', y: { field: 'v', edit: { type: 'move' } } } }],
        };
        const out = auditSpec({ json: spec });
        expect(out.notes.some((n) => /outside clamp/.test(n))).toBe(true);
        expect(out.notes.some((n) => /break ordering/.test(n))).toBe(true);
        expect(out.notes.some((n) => /not monotonic up/.test(n))).toBe(true);
        expect(out.notes.some((n) => /off the snap step/.test(n))).toBe(true);
        expect(out.notes.some((n) => /outside schema domain/.test(n))).toBe(true);
        expect(out.notes.some((n) => /not in schema domain/.test(n))).toBe(true);
    });

    it('notes overlapping initial point coordinates when no layout is present', () => {
        const spec = {
            title: 'Place ideas',
            caption: 'Drag dots.',
            data: [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 50, y: 50 }],
            schema: { id: ['a', 'b'], x: [0, 100], y: [0, 100] },
            marks: [{ type: 'point', channels: { x: 'x', y: 'y' }, edits: [{ type: 'move', channels: ['x', 'y'] }] }],
        };
        const out = auditSpec({ json: spec });
        expect(out.notes.some((n) => /identical starting \(x, y\)/.test(n))).toBe(true);
    });

    it('validates multi-chart `charts` specs and flags misplaced dataset keys, duplicates, and conflicts', () => {
        const valid = {
            schema: { cat: ['A', 'B'], cost: [0, 100], impact: [0, 100] },
            data: [{ cat: 'A', cost: 40, impact: 70 }, { cat: 'B', cost: 60, impact: 30 }],
            charts: [
                { id: 'bars', title: 'Cost', caption: 'Drag bars.', width: 320, marks: [{ type: 'bar', channels: { x: 'cat', y: { field: 'cost', edit: { type: 'move' } } } }] },
                { id: 'dots', width: 320, marks: [{ type: 'point', channels: { x: 'cost', y: 'impact' } }] },
            ],
        };
        const res = validateSpec(valid, { card: true });
        expect(res.valid).toBe(true);

        const broken = {
            schema: { cat: ['A', 'B'], cost: [0, 100] },
            data: [{ cat: 'A', cost: 40 }],
            marks: [{ type: 'bar', channels: { x: 'cat', y: 'cost' } }],
            charts: [
                { id: 'c1', data: [], marks: [{ type: 'bar', channels: { x: 'cat', y: 'cost' } }] },
                { id: 'c1', width: 800, marks: [{ type: 'point', channels: { x: 'cat', y: { field: 'cost', edit: { type: 'move' } } } }] },
            ],
        };
        const bad = validateSpec(broken, { card: true, maxWidth: 600 });
        expect(bad.valid).toBe(false);
        expect(bad.errors.some((e) => e.code === 'conflicting-spec')).toBe(true);
        expect(bad.errors.some((e) => e.code === 'misplaced-dataset-key' && e.path === 'charts[0].data')).toBe(true);
        expect(bad.warnings.some((w) => w.code === 'duplicate-chart-id')).toBe(true);
        expect(bad.errors.some((e) => e.code === 'design-check' && /800 px wide/.test(e.message))).toBe(true);
    });
});

describe('a value of the wrong type', () => {
    const issues = (json) => validateSpec(json).warnings.filter((w) => w.code === 'invalid-value');
    const base = { data: [{ a: 1 }], schema: { a: { type: 'quantitative', domain: [0, 10] } } };

    it('is a warning with the place, what the option takes and what it got', () => {
        expect(issues({
            ...base, width: 'wide', axes: { x: { ticks: 'lots' } },
            marks: [{
                type: 'barY', opacity: 'half', edits: { type: 'move' },
                channels: { y: { field: 'a', edit: { type: 'move', stage: 'first' } }, size: { value: 'big' }, fill: { field: 'a', legend: { gap: 'wide' } } },
            }],
            constraints: [{ type: 'clamp', min: 'low' }],
        })).toEqual([
            { code: 'invalid-value', path: 'width', message: 'A chart spec takes a number for "width", got "wide".', hint: 'Use a number.' },
            { code: 'invalid-value', path: 'axes.x.ticks', message: 'The axis takes a number for "ticks", got "lots".', hint: 'Use a number.' },
            { code: 'invalid-value', path: 'marks[0].opacity', message: 'plot.barY takes a number or { "expr": "…" } for "opacity", got "half".', hint: 'Use a number or { "expr": "…" }.' },
            { code: 'invalid-value', path: 'marks[0].edits', message: 'plot.barY takes an array for "edits", got {"type":"move"}.', hint: 'Use an array.' },
            { code: 'invalid-value', path: 'marks[0].channels.y.edit.stage', message: 'edit.move takes a number for "stage", got "first".', hint: 'Use a number.' },
            { code: 'invalid-value', path: 'marks[0].channels.size.value', message: 'Channel "size" takes a number for "value", got "big".', hint: 'Use a number.' },
            { code: 'invalid-value', path: 'marks[0].channels.fill.legend.gap', message: 'The legend takes a number for "gap", got "wide".', hint: 'Use a number.' },
            { code: 'invalid-value', path: 'constraints[0].min', message: 'constraints.clamp takes a number for "min", got "low".', hint: 'Use a number.' },
        ]);
    });

    it('is silent for a function reference, a named format and an unset option', () => {
        expect(issues({
            ...base, title: null, lock: { expr: 'd.a > 1' },
            axes: { x: { tickFormat: '.0%' }, y: false },
            marks: [{ type: 'point', where: { expr: 'd.a > 1' }, size: { expr: 'd.a' }, channels: { opacity: { value: 0.5 } } }],
        })).toEqual([]);
    });
});
