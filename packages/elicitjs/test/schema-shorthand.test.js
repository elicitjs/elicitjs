import { describe, expect, it } from 'vitest';
import { Elicit, compile, recorder } from '../src/index.js';

describe('field definitions in a schema', () => {
    it('expands types and ranges before coercion, clamping, undo and reset', () => {
        const schema = { score: [100, 0], group: ['A', 'B'], done: 'boolean', time: 'temporal' };
        const spec = { schema, data: [{ score: 20, group: 'A', done: true, time: '2020-01-01' }] };
        for (const input of [spec, compile(spec)]) {
            const ds = Elicit.dataset(input);
            expect(ds.getData()[0].time).toEqual(new Date('2020-01-01'));
            expect(ds.getSchema()).toEqual({
                score: { type: 'quantitative', domain: [100, 0] },
                group: { type: 'categorical', domain: ['A', 'B'] },
                done: { type: 'boolean', domain: [false, true] }, time: { type: 'temporal' },
            });
            expect(ds.set('score', 120)).toBe(true);
            expect(ds.getData()[0].score).toBe(100);
            ds.undo();
            expect(ds.getData()[0].score).toBe(20);
            ds.setDomain('score', [75, 25]);
            ds.setDomain('score', null);
            expect(ds.getSchema().score.domain).toEqual([100, 0]);
        }
        expect(schema.score).toEqual([100, 0]);
        expect(spec.data[0].time).toBe('2020-01-01');
        expect(recorder().toJSON(spec).json.schema).toEqual(schema);
    });

    it('reads string lists as categories even for dates, and accepts open numeric ends', () => {
        const ds = Elicit.dataset({ schema: {
            date: ['2000-01-01', '2001-01-01'], x: [null, 100], y: [0, null],
            role: 'categorical', structure: 'ordinal',
        } });
        expect(ds.getSchema()).toMatchObject({
            date: { type: 'categorical' }, x: { domain: [-Infinity, 100] }, y: { domain: [0, Infinity] },
            role: { type: 'categorical' }, structure: { type: 'ordinal' },
        });
    });

    it('expands both bare and wrapped named tables before resolving link ends', () => {
        const ds = Elicit.dataset({ schema: { structure: 'network', tables: {
            people: { role: 'nodes', fields: { id: { type: 'categorical', key: true }, x: [0, 10] } },
            edges: { a: 'source', b: 'target' },
        } } });
        expect(ds.getSchema().tables.people.fields.x).toEqual({ type: 'quantitative', domain: [0, 10] });
        expect(ds.getSchema().tables.edges.a.type).toBe('source');
    });

    it('keeps a range on the reserved column name fields distinct from a table wrapper', () => {
        expect(() => Elicit.dataset({ schema: { fields: [0, 100] } })).toThrow(/reserved/);
        const ds = Elicit.dataset({ schema: { structure: 'table', tables: {
            data: { fields: { fields: [0, 100], domain: 'categorical', key: 'ordinal' } },
        } } });
        expect(ds.getSchema()).toEqual({
            fields: { type: 'quantitative', domain: [0, 100] },
            domain: { type: 'categorical' }, key: { type: 'ordinal' },
        });
    });

    it.each([[], [1], [1, 2, 3], ['a', 2], 'number'].map(x => [x]))('rejects ambiguous input %j', x => {
        expect(() => Elicit.dataset({ schema: { score: x } })).toThrow(/score/);
    });
});
