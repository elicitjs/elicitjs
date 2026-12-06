// @vitest-environment jsdom
// The boolean data type: a discrete field whose domain is [false, true], always.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings, onWarning } from '../src/index.js';
import { normalizeSchema, coerceToType, fitToDomain, domainProblem, schemaDefaults, validateDataset } from '../src/core/schema.js';
import { inferMeasureType, scaleTypeFor } from '../src/core/encoding.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.dom().remove()); setWarnings(false); });
function mount(spec) {
    const el = Elicit(spec);
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}
/** The warnings `fn` raises. */
function warningsOf(fn) {
    setWarnings(true);
    const out = [];
    const off = onWarning((w) => out.push(w));
    try { fn(); } finally { off(); setWarnings(false); }
    return out;
}

describe('the boolean data type', () => {
    it('gets the domain [false, true] without declaring one', () => {
        const spec = normalizeSchema({ on: { type: 'boolean' } });
        expect(spec.tables.data.fields.on.domain).toEqual([false, true]);
    });

    it('keeps a declared [true, false], which only orders them', () => {
        const spec = normalizeSchema({ on: { type: 'boolean', domain: [true, false] } });
        expect(spec.tables.data.fields.on.domain).toEqual([true, false]);
    });

    it('replaces any other domain, and warns', () => {
        let spec;
        const out = warningsOf(() => { spec = normalizeSchema({ on: { type: 'boolean', domain: ['yes', 'no'] } }); });
        expect(spec.tables.data.fields.on.domain).toEqual([false, true]);
        expect(out.map((w) => w.code)).toContain('invalid-value');
    });

    it('defaults a minted row to false', () => {
        expect(schemaDefaults({ on: { type: 'boolean' }, n: { type: 'quantitative' } })).toEqual({ on: false, n: null });
        expect(schemaDefaults({ on: { type: 'boolean', default: true } })).toEqual({ on: true });
    });

    it('stores true and false only', () => {
        const f = { type: 'boolean', domain: [false, true] };
        expect(coerceToType('true', f)).toBe(true);
        expect(coerceToType('false', f)).toBe(false);
        expect(coerceToType(true, f)).toBe(true);
        expect(coerceToType('', f)).toBe(null);
        expect(coerceToType('maybe', f)).toBe(undefined);
        expect(fitToDomain(true, f).ok).toBe(true);
        expect(fitToDomain(1, f).ok).toBe(false);
        expect(domainProblem([false, true], f)).toBe(null);
        expect(domainProblem(['a', 'b'], f)).toMatch(/boolean/);
    });

    it('reports a seeded value that is not true or false', () => {
        const out = warningsOf(() => validateDataset({ on: { type: 'boolean', domain: [false, true] } }, [{ on: 'yes' }]));
        expect(out.map((w) => w.code)).toContain('type-mismatch');
    });

    it('is inferred from true/false values and draws through a discrete scale', () => {
        expect(inferMeasureType([true, false])).toBe('boolean');
        expect(scaleTypeFor('fill', 'boolean')).toBe('ordinal');
        expect(scaleTypeFor('x', 'boolean', 'band')).toBe('band');
    });

    it('colours by it, and cycle() flips it', async () => {
        const el = mount({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, done: { type: 'boolean' } },
            data: [{ x: 2, done: false }, { x: 8, done: true }],
            marks: [plot.point({ channels: { x: { field: 'x' }, fill: { field: 'done', edit: edit.cycle({ name: 'flip' }) } } })],
        });
        await tick();
        const fills = [...el.dom().querySelectorAll('circle.mark')].map((c) => c.getAttribute('fill'));
        expect(fills[0]).not.toBe(fills[1]);
        expect(el.control('flip', 0).accepts().values).toEqual([false, true]);
        el.control('flip', 0).fire();
        el.control('flip', 1).fire();
        expect(el.getData().map((d) => d.done)).toEqual([true, false]);
    });
});
