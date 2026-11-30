import { describe, it, expect, beforeAll } from 'vitest';
import * as A from 'elicitjs/authoring';
import { getCatalog, resolveKeyword } from '../src/catalog.js';
import { connect, call } from './helpers.js';

describe('the catalogue', () => {
    let cat;
    beforeAll(async () => { cat = await getCatalog(); });

    it('has every namespace compile() knows, and every keyword in it', () => {
        expect(cat.namespaces.map((n) => n.name)).toEqual(Object.keys(A.NAMESPACES));
        for (const [ns, members] of Object.entries(A.NAMESPACES)) {
            for (const [name, v] of Object.entries(members)) {
                if (ns === 'edit' && v && typeof v === 'object') {
                    for (const m of Object.keys(v)) expect(cat.byKeyword.has(`edit.${name}.${m}`), `edit.${name}.${m}`).toBe(true);
                } else {
                    expect(cat.byKeyword.has(`${ns}.${name}`), `${ns}.${name}`).toBe(true);
                }
            }
        }
    });

    it('reads options from the vocabulary tables', () => {
        expect(cat.byKeyword.get('constraints.maintainSum').options).toEqual(A.CONSTRAINT_OPTIONS.maintainSum);
        expect(cat.byKeyword.get('layout.dodge').options).toEqual(A.LAYOUT_OPTIONS.dodge);
        expect(cat.byKeyword.get('looks.rough').options).toEqual(A.LOOK_OPTIONS.rough);
        expect(cat.byKeyword.get('edit.line.draw').options).toEqual(A.EDIT_OPTIONS['line.draw']);
        // a variant shares its bare mark's entry
        expect(cat.byKeyword.get('plot.barY').options).toEqual(A.MARK_OPTIONS.bar);
    });

    it('gives each keyword its JSON form', () => {
        expect(cat.byKeyword.get('plot.barY').json.slots).toEqual(['marks', 'parts']);
        expect(cat.byKeyword.get('edit.line.draw').json).toMatchObject({ type: 'line.draw', slots: ['edit', 'edits'] });
        expect(cat.byKeyword.get('guides.prompt').json.positional).toEqual(['text']);
        expect(cat.byKeyword.get('widgets.slider').json.slots).toEqual(['widget']);
    });

    it('resolves bare, qualified and near names', () => {
        expect(resolveKeyword(cat, 'barY').map((e) => e.keyword)).toEqual(['plot.barY']);
        expect(resolveKeyword(cat, 'edit.line.draw').map((e) => e.keyword)).toEqual(['edit.line.draw']);
        expect(resolveKeyword(cat, 'rule').length).toBeGreaterThan(1);
        expect(resolveKeyword(cat, 'maintainsum').map((e) => e.keyword)).toEqual(['constraints.maintainSum']);
    });
});

describe('elicit_keywords', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('lists layout and looks', async () => {
        const { text } = await call(client, 'elicit_keywords');
        expect(text).toMatch(/## layout/);
        expect(text).toMatch(/## looks/);
    });

    it('describes one keyword with its JSON form and a JSON example', async () => {
        const { text } = await call(client, 'elicit_keywords', { name: 'maintainSum', examples: 1 });
        expect(text).toMatch(/JSON: \{ "type": "maintainSum", … \} under "constraints", "constrain"/);
        expect(text).toMatch(/```json/);
    });

    it('returns a type from types.d.ts', async () => {
        const { text } = await call(client, 'elicit_keywords', { name: 'FieldSchema' });
        expect(text).toMatch(/FieldSchema/);
    });

    it('says what is close to an unknown name', async () => {
        const { result } = await call(client, 'elicit_keywords', { name: 'notAThing' });
        expect(result.isError).toBe(true);
    });
});
