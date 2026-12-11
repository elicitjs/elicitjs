// spec.schema.json: generated from the library and current. A small spec validates;
// specs the library warns about or `compile` rejects do not. That every docs
// example's JSON form validates is tested in the MCP package, which owns the docs
// index (packages/mcp/test/docs.test.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import { specSchema } from '../scripts/gen-spec-schema.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '../spec.schema.json');
const schema = JSON.parse(fs.readFileSync(file, 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(schema);
const errorsOf = (spec) => (validate(spec) ? [] : validate.errors.map((e) => `${e.instancePath} ${e.message}`));

const base = {
    schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 10] } },
    data: [{ k: 'a', v: 1 }],
};
const bar = (extra = {}) => ({ type: 'barY', channels: { x: { field: 'k' }, y: { field: 'v' } }, ...extra });

describe('spec.schema.json', () => {
    it('is current (npm run gen:schema)', async () => {
        expect(fs.readFileSync(file, 'utf8')).toBe(JSON.stringify(await specSchema()) + '\n');
    }, 30000);

    it('takes a small spec with an edit, a constraint, a guide, a layout and a look', () => {
        expect(errorsOf({
            ...base,
            marks: [bar({ channels: { x: { field: 'k' }, y: { field: 'v', edit: { type: 'move', when: 'shift' } } } })],
            constraints: [{ type: 'clamp', field: 'v', min: 0 }],
            guides: [{ type: 'rule', y: 5 }],
            layout: [{ type: 'dodge', gap: 4 }],
            looks: [{ type: 'rough', roughness: 1 }],
            axes: { y: { tickFormat: '.0f' } },
        })).toEqual([]);
        expect(errorsOf({ widget: { type: 'slider', question: 'How many?', domain: [0, 10] }, width: 300 })).toEqual([]);
    });

    it('accepts field names alongside descriptors in channel maps', () => {
        expect(errorsOf({ ...base, marks: [
            bar({ channels: { x: 'k', y: { field: 'v', edit: { type: 'move' } } } }),
            { type: 'point', channels: { x: 'k', y: 'v', fold: 'folded', custom: 'v' } },
        ], elements: [{ type: 'axisRadial', channels: { x: 'k' } }] })).toEqual([]);
    });

    it('accepts short schema fields in top-level and named tables', () => {
        const fields = { n: [0, null], k: ['a', 'b', 'c'], d: 'temporal' };
        expect(errorsOf({ schema: fields })).toEqual([]);
        expect(errorsOf({ schema: { structure: 'table', tables: { data: { fields } } } })).toEqual([]);
    });

    it.each([
        ['an empty domain shorthand', { schema: { x: [] } }],
        ['a numeric list longer than a pair', { schema: { x: [1, 2, 3] } }],
        ['a mixed list', { schema: { x: [1, 'a'] } }],
        ['an unknown measure', { schema: { x: 'number' } }],
        ['a numeric field shorthand', { ...base, marks: [bar({ channels: { y: 12 } })] }],
        ['an unknown spec key', { ...base, marks: [bar()], colour: 'red' }],
        ['an unknown mark', { ...base, marks: [{ type: 'notAMark' }] }],
        ['an option the mark does not read', { ...base, marks: [bar({ gapp: 2 })] }],
        ['an option the edit does not read', { ...base, marks: [bar({ edits: [{ type: 'move', speed: 2 }] })] }],
        ['an option the constraint does not read', { ...base, marks: [bar()], constraints: [{ type: 'clamp', minimum: 0 }] }],
        ['a channel key no channel reads', { ...base, marks: [bar({ channels: { x: { field: 'k', domain: [0, 1] } } })] }],
        ['a field type that is not one', { schema: { v: { type: 'number' } }, marks: [bar()] }],
        ['an axis option nothing reads', { ...base, marks: [bar()], axes: { y: { tickz: 5 } } }],
        ['a value an option does not take', { ...base, marks: [bar({ orientation: 'diagonal' })] }],
        ['a renderer that is not one', { ...base, marks: [bar()], renderer: 'webgl' }],
        ['a mark with no type', { ...base, marks: [{ channels: {} }] }],
    ])('rejects %s', (_, spec) => {
        expect(errorsOf(spec).length).toBeGreaterThan(0);
    });
});
