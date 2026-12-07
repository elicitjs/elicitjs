// @vitest-environment jsdom
// Deleting the last row of a table whose field has no schema entry must not throw:
// the chart warns as it does with rows, draws empty, and recovers when a row returns.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { resolveScales } from '../src/core/resolve.js';
import { normalizeSchema } from '../src/core/schema.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

async function warningsDuring(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('resolveScales with no rows', () => {
    const schemaSpec = normalizeSchema({ x: { type: 'quantitative', domain: [0, 10] } });
    const spec = { schema: schemaSpec.tables.data.fields, schemaSpec };
    const feature = { table: 'data', channels: { x: { field: 'x' }, fill: { field: 'group' } } };
    const dims = { width: 300, height: 200 };

    it('does not throw for a field with no schema entry, and warns as it does with rows', async () => {
        let scales;
        const seen = await warningsDuring(() => {
            scales = resolveScales([feature], { data: [] }, spec, dims);
        });
        expect(scales.x).toBeDefined();
        expect(seen.join('\n')).toContain('unknown-column');
    });
});

describe('a chart whose last row is deleted', () => {
    it('keeps drawing, and a row added again is encoded', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 1, y: 1, group: 'a' }],
            marks: [plot.point({ size: 8, channels: { x: 'x', y: 'y', fill: { field: 'group' } } })],
        });
        document.body.appendChild(el.dom());
        await tick();
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(1);
        expect(() => el.setData([])).not.toThrow();
        await tick();
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(0);
        el.setData([{ x: 2, y: 2, group: 'b' }]);
        await tick();
        expect(el.dom().querySelectorAll('circle.mark').length).toBe(1);
        expect(el.dom().querySelector('circle.mark').getAttribute('fill')).toBeTruthy();
    });
});
