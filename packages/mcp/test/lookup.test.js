import { describe, it, expect, beforeAll } from 'vitest';
import { connect, call } from './helpers.js';
import { getCorpus } from '../src/docs.js';
import { compactExample, compact } from '../src/tools/shared.js';

// Lookups agents make while building. Each answer is re-sent on every later turn, so none may be long.
const QUERIES = [
    'geoPolygon', 'geoPoint', 'geo.draw', 'move', 'map',
    'example:marks/geo/shapes/a-region-you-can-reshape', 'map draw regions on a map',
    'dataset', 'ui', 'theming', 'sizing', 'stages', 'json', 'start',
];
const REGION = 'example:marks/geo/shapes/a-region-you-can-reshape';

describe('elicitjs_docs', () => {
    let client;
    beforeAll(async () => { client = await connect({ mode: 'build' }); });
    const docs = async (q) => call(client, 'elicitjs_docs', { q });

    it('keeps every lookup an agent makes under 12,000 characters', async () => {
        for (const q of QUERIES) {
            const { text, result } = await docs(q);
            expect(result.isError, q).toBeFalsy();
            expect(text.length, q).toBeLessThanOrEqual(12000);
        }
    }, 30000);

    it('shortens an example\'s long data and says how to get it whole', async () => {
        const { text } = await docs(REGION);
        expect(text).toMatch(/"… \d+ more rows left out"/);
        expect(text).toMatch(new RegExp(`elicitjs_docs "${REGION}#full" prints it all \\([\\d,]+ characters\\)\\.`));
        const full = await docs(`${REGION}#full`);
        expect(full.text).toContain(compact(getCorpus().examples.get(REGION).json));
        expect(full.text).not.toMatch(/more rows left out/);
    });

    it('lists the options of the edits, constraints, guides and layouts an example uses, not its marks', async () => {
        const { text } = await docs(REGION);
        const lines = text.split('Options of what it uses:\n')[1].split('\n').filter((l) => l.startsWith('- '));
        expect(lines.map((l) => l.split(':')[0])).toEqual(['- edit.geo.move', '- edit.geo.moveSeries', '- edit.geo.draw']);
        expect(text).toMatch(/^- edit\.geo\.draw: \{ minDist\?: number/m);
        expect(text).not.toMatch(/^- plot\./m);
        // At most 8, and a line that says how many more.
        const many = await docs('example:diagrams/node-editor');
        const listed = many.text.split('Options of what it uses:\n')[1].split('\n').filter((l) => l.startsWith('- '));
        expect(listed.length).toBeLessThanOrEqual(9);
    });

    it('gives a keyword an example that fits without shortening when it has one', async () => {
        const { text } = await docs('geoPoint');
        expect(text).toMatch(/^Example example:/m);
        expect(text).not.toMatch(/more rows left out/);
    });

    it('prints the plain keyword before its scoped namesakes', async () => {
        const { text } = await docs('move');
        expect(text).toMatch(/^# edit\.move {2}\(edit\)/);
        expect(text.indexOf('# edit.geo.move')).toBeGreaterThan(0);
    });

    it('reads a docs page by its id, before a section of the guide and the search', async () => {
        for (const id of ['dataset', 'ui', 'theming', 'sizing', 'json', 'start']) {
            const { text } = await docs(id);
            expect(text.split('\n')[0], id).toBe(`URL: https://elicitjs.github.io/${id}`);
        }
        // The one page whose title has the word.
        expect((await docs('stages')).text.split('\n')[0]).toBe('URL: https://elicitjs.github.io/editing/probe');
        // A namespace with a page of the same name is still the namespace.
        expect((await docs('widgets')).text).toMatch(/^ElicitJS .*\n\n## widgets/);
    });

    it('prints a long page as its opening and its sections, and the whole page with #full', async () => {
        const { text } = await docs('widgets/diagrams');
        expect(text.length).toBeLessThan(3000);
        expect(text).toMatch(/^- widgets\/diagrams#causal-map: Causal map \(\d/m);
        const section = await docs('widgets/diagrams#causal-map');
        expect(section.text).toMatch(/^## Causal map/m);
        const whole = await docs('widgets/diagrams#full');
        expect(whole.text.length).toBeGreaterThan(6000);
    });

    it('prints a docs table as markdown rows', async () => {
        const { text } = await docs('json#full');
        expect(text).not.toMatch(/<table|<td>/);
        expect(text).toMatch(/^\| Key \| Holds \|\n\| --- \| --- \|/m);
    });

    it('answers a list in order, each in its own section, and a miss does not fail the call', async () => {
        const { text, result } = await docs(['sizing', 'zzqqxx', 'barY']);
        expect(result.isError).toBeFalsy();
        const heads = [...text.matchAll(/^===== (.+) =====$/gm)].map((m) => m[1]);
        expect(heads).toEqual(['sizing', 'zzqqxx', 'barY']);
        expect(text).toMatch(/===== zzqqxx =====\nNothing matches "zzqqxx"/);
        expect(text).toMatch(/===== barY =====\n# plot\.barY/);
        const seven = await docs(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
        expect([...seven.text.matchAll(/^===== /gm)].length).toBe(7);
        expect(seven.text).toMatch(/Only the first 6 queries were answered.*"g"/);
    });
});

describe('compactExample', () => {
    it('cuts long data arrays at any depth to two items and a count, and keeps the grammar and short lists whole', () => {
        const row = (i) => ({ id: `row-${i}`, value: i * 1.2345678, label: `a label for row number ${i}` });
        const spec = {
            data: Array.from({ length: 80 }, (_, i) => row(i)),
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c', 'd'] } },
            projection: { domain: { features: Array.from({ length: 30 }, (_, i) => ({ coordinates: Array.from({ length: 40 }, (_, j) => [i + 0.123456, j + 0.654321]) })) } },
            marks: Array.from({ length: 4 }, () => ({ type: 'point', edits: [{ type: 'move' }, { type: 'create' }, { type: 'remove' }] })),
        };
        const { text, cut } = compactExample(spec);
        expect(cut).toBe(true);
        const out = JSON.parse(text);
        expect(out.data).toEqual([row(0), row(1), '… 78 more rows left out']);
        expect(out.projection.domain.features.at(-1)).toBe('… 28 more rows left out');
        expect(out.projection.domain.features[0].coordinates.at(-1)).toBe('… 38 more rows left out');
        expect(out.schema.k.domain).toEqual(['a', 'b', 'c', 'd']);
        expect(out.marks).toEqual(spec.marks);
        expect(compactExample({ data: [1, 2, 3] })).toEqual({ text: '{"data":[1,2,3]}', cut: false });
    });
});
