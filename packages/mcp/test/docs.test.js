import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { getCorpus, INDEX_FILE } from '../src/docs.js';
import { runSpec } from '../src/runtime.js';
import { connect, call } from './helpers.js';

const DOCS = path.resolve(path.dirname(INDEX_FILE), '..', '..', '..', 'apps', 'docs');
const hasDocs = fs.existsSync(path.join(DOCS, 'app'));

function newestMtime(dir) {
    let max = 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) max = Math.max(max, newestMtime(p));
        else if (/\.(mdx|txt)$/.test(ent.name)) max = Math.max(max, fs.statSync(p).mtimeMs);
    }
    return max;
}

describe('the docs index', () => {
    it('is bundled', () => {
        const c = getCorpus();
        expect(c.index.missing).toBeUndefined();
        expect(c.pages.length).toBeGreaterThan(20);
        expect(c.examples.size).toBeGreaterThan(100);
    });

    // By modification time, so local only: a fresh CI checkout stamps every file at once.
    it.skipIf(!hasDocs || !!process.env.CI)('is not older than the docs (run npm run build:docs-index -w elicitjs-mcp)', () => {
        const built = Date.parse(getCorpus().index.builtAt);
        expect(newestMtime(path.join(DOCS, 'app'))).toBeLessThanOrEqual(built);
    });

    it('runs every docs example without an error', async () => {
        const failed = [];
        for (const ex of getCorpus().examples.values()) {
            const r = await runSpec({ code: ex.code });
            if (!r.ok) failed.push(`${ex.id}: ${r.errors[0].split('\n')[0]}`);
        }
        expect(failed).toEqual([]);
    });

    it.skipIf(!hasDocs)('has a JSON form for every example but the docs\' own exceptions', () => {
        const exceptions = JSON.parse(fs.readFileSync(path.join(DOCS, 'lib', 'json-exceptions.json'), 'utf8'));
        const allowed = Object.values(exceptions).reduce((n, titles) => n + Object.keys(titles).length, 0);
        const missing = [...getCorpus().examples.values()].filter((ex) => !ex.json);
        expect(missing.length).toBe(allowed);
    });
});

describe('the docs tools', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('finds and reads an example with its JSON form', async () => {
        const { text } = await call(client, 'elicit_search_docs', { query: 'maintainSum redistribute', kind: 'example', limit: 1 });
        const id = /id: (example:\S+)/.exec(text)[1];
        const doc = await call(client, 'elicit_read_doc', { id });
        expect(doc.text).toMatch(/JSON spec:\n```json/);
        expect(doc.text).toMatch(/Code:\n```js/);
    });

    it('reads a page section', async () => {
        const { text } = await call(client, 'elicit_read_doc', { id: 'json#widgets' });
        expect(text).toMatch(/^## Widgets/m);
        expect(text).not.toMatch(/^## Expressions/m);
    });
});
