// @vitest-environment jsdom
// createCatalog(), patchSpec() and readback() from elicitjs/agent.
import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import fullSchema from '../spec.schema.json' with { type: 'json' };
import { Elicit, authoring } from '../src/index.ts';
import {
    createCatalog,
    CATALOG_PRESETS,
    WIDGET_PURPOSE,
    patchSpec,
    changes,
    unchanged,
    readback,
    answerText,
} from '../src/agent/index.ts';
import { attach } from './helpers.js';

const fullSchemaSize = JSON.stringify(fullSchema).length;

describe('createCatalog()', () => {
    it('covers every widget in WIDGET_OPTIONS with a purpose', () => {
        for (const name of Object.keys(authoring.WIDGET_OPTIONS)) {
            expect(WIDGET_PURPOSE[name], name).toBeTruthy();
        }
    });

    it('builds every built-in preset cleanly', () => {
        for (const preset of Object.keys(CATALOG_PRESETS)) {
            const cat = createCatalog({ preset });
            expect(cat.prompt().length).toBeGreaterThan(50);
            expect(cat.schema().type).toBe('object');
        }
    });

    it('rejects unknown presets or keywords with suggestions', () => {
        expect(() => createCatalog({ preset: /** @type {any} */ ('nope') })).toThrow(/unknown preset/);
        expect(() => createCatalog({ marks: ['barZ'] })).toThrow(/Did you mean:.*barY/);
    });

    it('generates a scoped prompt naming only enabled items', () => {
        const cat = createCatalog({
            widgets: ['slider', 'allocation'],
            marks: false,
            edits: false,
            constraints: false,
            guides: false,
            elements: false,
            layouts: false,
            looks: false,
            maxWidth: 540,
            examples: [{ title: 'Chance of rain', spec: { widget: { type: 'slider', domain: [0, 100], value: 40 } } }],
        });
        const p = cat.prompt();
        expect(p).toContain('- slider:');
        expect(p).toContain('- allocation:');
        expect(p).not.toContain('- kanban:');
        expect(p).not.toContain('Allowed marks:');
        expect(p).toContain('Keep "width" at 540 or less.');
        expect(p).toContain('Chance of rain');
    });

    it('prunes spec.schema.json dramatically and validates specs with Ajv', () => {
        const qCat = createCatalog({ preset: 'questions' });
        const qSchema = qCat.schema({ target: 'json-schema' });
        const qStructured = qCat.schema({ target: 'structured' });

        // Tight size reduction vs 159 KB full schema
        expect(JSON.stringify(qSchema).length).toBeLessThan(fullSchemaSize * 0.25);
        expect(JSON.stringify(qStructured).length).toBeLessThan(JSON.stringify(qSchema).length);
        expect(qStructured.$schema).toBeUndefined();
        expect(qStructured.properties.marks).toBeUndefined();
        expect(qStructured.$defs['widget.slider']).toBeTruthy();
        expect(qStructured.$defs['widget.kanban']).toBeUndefined();
        expect(qStructured.$defs['mark.bar']).toBeUndefined();

        const ajv = new Ajv2020({ strict: false });
        const validate = ajv.compile(qSchema);
        expect(validate({ widget: { type: 'slider', question: 'How likely?', domain: [0, 100], value: 40 } })).toBe(true);
        expect(validate({ widget: { type: 'kanban', question: 'Tasks' } })).toBe(false);
        // Compiling a second distinct catalog on the same Ajv instance must not collide on $id.
        const bSchema = createCatalog({ preset: 'boards' }).schema({ target: 'json-schema' });
        const validateBoard = ajv.compile(bSchema);
        expect(validateBoard({ widget: { type: 'kanban', question: 'Tasks' } })).toBe(true);
    });

    it('narrows mark variant enums in pruned schemas (e.g. barY only)', () => {
        const cat = createCatalog({
            widgets: false,
            marks: ['barY'],
            edits: ['move'],
            constraints: ['maintainSum'],
            guides: false,
            elements: false,
            layouts: false,
            looks: false,
        });
        const schema = cat.schema({ target: 'structured' });
        expect(schema.$defs['mark.bar'].properties.type).toEqual({ const: 'barY' });
        expect(schema.$defs['mark.point']).toBeUndefined();
        expect(schema.$defs['edit.move']).toBeTruthy();
        expect(schema.$defs['edit.create']).toBeUndefined();
        expect(schema.$defs['constraint.maintainSum']).toBeTruthy();
        expect(schema.$defs['constraint.clamp']).toBeUndefined();
    });

    it('repairs, validates and compiles end-to-end via catalog.compile()', () => {
        const cat = createCatalog({ preset: 'quantitative', maxWidth: 600 });
        const { spec, repairs } = cat.compile({
            width: 400,
            height: 220,
            title: 'Split',
            caption: 'Drag.',
            data: [{ k: 'A', v: 40 }, { k: 'B', v: 60 }],
            schema: { k: ['A', 'B'] },
            mark: { type: 'bary', channels: { x: 'k', y: { field: 'v', domain: [0, 100], edit: 'move' } } },
        }, { repair: true });
        expect(repairs.length).toBeGreaterThan(0);
        const chart = Elicit(spec);
        attach(chart);
        expect(chart.getData()).toHaveLength(2);
        chart.destroy();

        // Disallowed widget fails catalog.compile()
        expect(() => cat.compile({ widget: { type: 'kanban', question: 'Board' } })).toThrow(/disallowed-by-catalog|not enabled/);
    });
});

describe('patchSpec() and readback() from elicitjs/agent', () => {
    it('patches arrays by id, name, or unique type without mutating input', () => {
        const base = {
            width: 400,
            marks: [{ type: 'barY', channels: { x: 'k', y: 'v' } }],
        };
        const next = patchSpec(base, [
            { op: 'replace', path: '/marks/barY/channels/y', value: { field: 'v', edit: { type: 'move' } } },
            { op: 'replace', path: '/width', value: 500 },
        ]);
        expect(base.width).toBe(400);
        expect(next.width).toBe(500);
        expect(next.marks[0].channels.y).toEqual({ field: 'v', edit: { type: 'move' } });
    });

    it('computes semantic diffs, untouched seeds and readback summaries', () => {
        const start = [{ id: 'a', v: 10 }, { id: 'b', v: 20 }];
        const now = [{ id: 'a', v: 35 }, { id: 'b', v: 20 }];
        expect(changes(start, now, { data: 'id' })).toEqual(['row "a": v 10 → 35']);
        expect(unchanged(start, now, { data: 'id' })).toEqual(['row "b"']);
        expect(answerText({ now, keys: { data: 'id' }, fields: ['v'], title: 'Budget' })).toBe('My answer to "Budget": a 35; b 20.');
        const rb = readback({ start, now, keys: { data: 'id' }, title: 'Budget', submitted: true });
        expect(rb.content[0].text).toContain('row "a": v 10 → 35');
        expect(rb.content[0].text).toContain('Still at their starting values (1 of 2 rows): row "b"');
        expect(rb.structuredContent.submitted).toBe(true);
    });
});
