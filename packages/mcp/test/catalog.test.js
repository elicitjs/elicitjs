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

describe('elicitjs_docs', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('lists a namespace with each keyword\'s options', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'widgets' });
        expect(text).toMatch(/## widgets/);
        expect(text).toMatch(/- slider {2}options: domain, step, value/);
        expect(text).toMatch(/WIDGETS — named survey instruments/);
        expect(text).not.toMatch(/Lay parts over a chart/);
    });

    it('gives a board widget its data and the tables its answer comes back as', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'whiteboard' });
        expect(text).toMatch(/Data: \{ notes: \[/);
        expect(text).toMatch(/Answer: read_chart returns these tables:/);
        expect(text).toMatch(/- notes: id, label, kind \("sticky"\|"box"\|"text"\), color \("yellow"/);
        expect(text).toMatch(/- links: source, target/);
        const kanban = (await call(client, 'elicitjs_docs', { q: 'kanban' })).text;
        expect(kanban).toMatch(/- nesting: child, parent/);
    });

    it('describes one keyword with its JSON form and a JSON example', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'maintainSum' });
        expect(text).toMatch(/JSON: \{ "type": "maintainSum", … \} under "constraints", "constrain"/);
        expect(text).toMatch(/```json/);
    });

    it('returns a type from types.d.ts', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'FieldSchema' });
        expect(text).toMatch(/FieldSchema/);
    });

    it('hands back the closest example with a search', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'draw my emotions on a face' });
        expect(text).toMatch(/Closest example, example:marks\/face\/[\w-]+ .*Start from it:\n```json\n\{/);
    });

    it('searches when nothing else matches', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'allocate a budget' });
        expect(text).toMatch(/^Search results for "allocate a budget"/);
        expect(text).toMatch(/id: \S+/);
    });
});
