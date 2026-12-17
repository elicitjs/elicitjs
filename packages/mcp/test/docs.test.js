import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, it, expect, beforeAll } from 'vitest';
import { getCorpus, INDEX_FILE } from '../src/docs.js';
import { runSpec } from '../src/runtime.js';
import { docsHash } from '../scripts/docs-hash.js';
import { connect, call } from './helpers.js';

const DOCS = path.resolve(path.dirname(INDEX_FILE), '..', '..', '..', 'apps', 'docs');
const hasDocs = fs.existsSync(path.join(DOCS, 'app'));

describe('the docs index', () => {
    it('is bundled', () => {
        const c = getCorpus();
        expect(c.index.missing).toBeUndefined();
        expect(c.pages.length).toBeGreaterThan(20);
        expect(c.examples.size).toBeGreaterThan(100);
    });

    // By content, so a branch switch or a fresh checkout changes nothing.
    it.skipIf(!hasDocs)('matches the docs (run npm run build:docs-index -w elicitjs-mcp)', () => {
        expect(getCorpus().index.sourceHash).toBe(docsHash(path.join(DOCS, 'app')));
    });

    it('keeps React imports and JSX in the integration guides', () => {
        const guide = getCorpus().pages.find(page => page.id === 'agents/co-authoring/json-render');
        expect(guide.text).toContain('from "@json-render/react"');
        expect(guide.text).toContain('<Renderer');
        expect(guide.text).not.toContain('import { DocShell }');
    });

    it('runs every docs example without an error', async () => {
        const failed = [];
        for (const ex of getCorpus().examples.values()) {
            const r = await runSpec({ code: ex.code });
            if (!r.ok) failed.push(`${ex.id}: ${r.errors[0].split('\n')[0]}`);
        }
        expect(failed).toEqual([]);
    });

    // The library's published schema, read through its package export.
    it('has JSON forms that elicitjs/spec.schema.json accepts', () => {
        const schema = JSON.parse(fs.readFileSync(createRequire(import.meta.url).resolve('elicitjs/spec.schema.json'), 'utf8'));
        const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
        // An example that builds several charts records each spec as { call, json }.
        const specs = [...getCorpus().examples.values()].filter((ex) => ex.json).flatMap((ex) => (Array.isArray(ex.json)
            ? ex.json.map((j, i) => ({ id: `${ex.id}[${i}]`, json: j.json }))
            : [{ id: ex.id, json: ex.json }]));
        expect(specs.length).toBeGreaterThan(300);
        const failed = specs
            .map((s) => (validate(s.json) ? null : `${s.id}: ${validate.errors.slice(0, 3).map((e) => `${e.instancePath} ${e.message}`).join('; ')}`))
            .filter(Boolean);
        expect(failed).toEqual([]);
    });

    it.skipIf(!hasDocs)('has a JSON form for every example but the docs\' own exceptions', () => {
        const exceptions = JSON.parse(fs.readFileSync(path.join(DOCS, 'lib', 'json-exceptions.json'), 'utf8'));
        const allowed = Object.values(exceptions).reduce((n, titles) => n + Object.keys(titles).length, 0);
        const missing = [...getCorpus().examples.values()].filter((ex) => !ex.json);
        expect(missing.length).toBe(allowed);
    });
});

describe('lookup over the docs', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('finds and reads an example as its JSON form', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'maintainSum redistribute example' });
        const id = /id: (example:\S+)/.exec(text)[1];
        const doc = await call(client, 'elicitjs_docs', { q: id });
        expect(doc.text).toMatch(/JSON spec:\n```json/);
    });

    it('reads a page section', async () => {
        const { text } = await call(client, 'elicitjs_docs', { q: 'json#widgets' });
        expect(text).toMatch(/^## Widgets/m);
        expect(text).not.toMatch(/^## Expressions/m);
    });
});
