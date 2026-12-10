// @vitest-environment jsdom
// An edit's table: `table` takes a name or a role, and an edit on a mark reads the
// mark's own table.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { createTables } from '../src/core/engine/tables.js';
import { normalizeSchema } from '../src/core/schema.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

describe("an edit's `table` takes a name or a role", () => {
    const schemaSpec = normalizeSchema({
        structure: 'network',
        tables: {
            claims: { role: 'nodes', fields: { id: { type: 'categorical', key: true } } },
            supports: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    });
    const { targetTableOf } = createTables({ tables: { claims: [], supports: [] }, contextRows: {} }, { spec: {}, schemaSpec });
    const feature = { table: 'claims' };

    it('resolves a role and a name to the same table, and warns on neither', () => {
        expect(targetTableOf(feature, { type: 'network.connect', table: 'links' })).toBe('supports');
        expect(targetTableOf(feature, { type: 'network.connect', table: 'supports' })).toBe('supports');
        let got;
        const w = captureWarnings(() => { got = targetTableOf(feature, { type: 'create', table: 'edges' }); });
        expect(got).toBe('claims');
        expect(w.some((m) => m.includes('"edges"') && m.includes('names no table or role'))).toBe(true);
    });
});

const networkSchema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative', domain: [0, 10] },
            y: { type: 'quantitative', domain: [0, 10] },
            w: { type: 'categorical', domain: ['lo', 'hi'] },
        },
        links: {
            role: 'links',
            fields: {
                source: { type: 'source' }, target: { type: 'target' },
                w: { type: 'quantitative', domain: [0, 10] },
                a: { type: 'quantitative', domain: [0, 10], default: 2 },
                b: { type: 'quantitative', domain: [0, 10], default: 4 },
            },
        },
    },
};
const networkData = {
    nodes: [{ id: 'n1', x: 2, y: 2, w: 'lo' }, { id: 'n2', x: 8, y: 8, w: 'hi' }],
    links: [{ source: 'n1', target: 'n2', w: 5, a: 1, b: 3 }],
};

describe('a mark on a non-primary table', () => {
    it('create on an extent mark reads the span defaults from its own table', async () => {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(true);
        try {
            mount({
                width: 300, height: 200, axes: false, schema: networkSchema, data: networkData,
                marks: [
                    plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
                    plot.rect({ id: 'spans', table: 'links', channels: { x1: { field: 'a' }, x2: { field: 'b' }, y: { datum: 5 } }, edits: [edit.create()] }),
                ],
            });
            await tick();
        } finally { console.warn = orig; setWarnings(false); }
        expect(seen.filter((m) => m.includes("doesn't seed"))).toEqual([]);
    });
});
