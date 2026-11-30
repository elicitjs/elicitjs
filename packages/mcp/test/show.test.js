import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { VIEW_URI, VIEW_FILE } from '../src/tools/show.js';
import { changes, readback } from '../ui/src/readback.js';
import { connect, call, SHARES } from './helpers.js';

describe('ask_with_visual', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: false }); });

    it('points at the card', async () => {
        const { tools } = await client.listTools();
        const show = tools.find((t) => t.name === 'ask_with_visual');
        expect(show._meta.ui.resourceUri).toBe(VIEW_URI);
    });

    it('serves the built card, one self-contained file', async () => {
        expect(fs.existsSync(VIEW_FILE), 'run npm run build:ui').toBe(true);
        expect(fs.statSync(VIEW_FILE).size).toBeLessThan(5 * 1024 * 1024);
        const res = await client.readResource({ uri: VIEW_URI });
        expect(res.contents[0].mimeType).toBe(RESOURCE_MIME_TYPE);
        expect(res.contents[0].text).not.toMatch(/<script[^>]+src=/);
        expect(res.contents[0]._meta.ui.csp.resourceDomains).toContain('https://tile.openstreetmap.org');
    });

    it('hands a clean spec to the card', async () => {
        const { result, text } = await call(client, 'ask_with_visual', { spec: SHARES });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/^Nothing to fix: the chart is on screen/);
        expect(result.structuredContent).toMatchObject({ edits: ['m0.y.move (writes n)'], specId: expect.stringMatching(/^s\d+$/) });
        expect(result.structuredContent.spec).toBeUndefined();
        expect(result._meta['elicitjs/spec']).toEqual(SHARES);
        expect(result.structuredContent.edits).toEqual(['m0.y.move (writes n)']);
    });

    it('draws nothing for a spec with something to fix, and says what', async () => {
        const bad = { ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] };
        const { result, text } = await call(client, 'ask_with_visual', { spec: bad });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/^Nothing was drawn\. Fix these, then call ask_with_visual again\./);
        expect(text).toMatch(/✗ \[elicit\].*colour/);
    });
});

describe('the readback', () => {
    const start = [{ cat: 'A', n: 25 }, { cat: 'B', n: 25 }];

    it('lists changed cells, added rows and removed rows', () => {
        expect(changes(start, [{ cat: 'A', n: 40 }, { cat: 'B', n: 10 }])).toEqual(['row 0: n 25 → 40', 'row 1: n 25 → 10']);
        expect(changes(start, [...start, { cat: 'C', n: 1 }])).toEqual(['row 2 added: {"cat":"C","n":1}']);
        expect(changes(start, [start[0]])).toEqual(['row 1 removed: {"cat":"B","n":25}']);
    });

    it('matches rows by their key, so a removal is one line', () => {
        const a = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }, { id: 'c', n: 3 }];
        expect(changes(a, [a[0], a[2]], { data: 'id' })).toEqual(['row "b" removed: {"id":"b","n":2}']);
        expect(changes(a, [a[0], { id: 'b', n: 5 }, a[2]], { data: 'id' })).toEqual(['row "b": n 2 → 5']);
    });

    it('matches rows by content when a table without a key loses one', () => {
        const a = [{ s: 'x', t: 'y' }, { s: 'y', t: 'z' }, { s: 'z', t: 'x' }];
        expect(changes({ links: a, nodes: [] }, { links: [a[0], a[2]], nodes: [] })).toEqual(['links[1] removed: {"s":"y","t":"z"}']);
    });

    it('reads the key columns from a schema of either spelling', async () => {
        const { keyFields } = await import('../ui/src/readback.js');
        expect(keyFields({ cat: { type: 'categorical', key: true }, n: {} })).toEqual({ data: 'cat' });
        expect(keyFields({ structure: 'network', tables: { nodes: { id: { key: true } }, ideas: { role: 'nodes', fields: { id: { key: true } } }, links: { source: { type: 'ref' } } } })).toEqual({ nodes: 'id', ideas: 'id' });
    });

    it('names the table when there are several', () => {
        const a = { nodes: [{ id: 'x' }], links: [] };
        const b = { nodes: [{ id: 'x' }], links: [{ source: 'x', target: 'x' }] };
        expect(changes(a, b)).toEqual(['links[0] added: {"source":"x","target":"x"}']);
    });

    it('gives the model text and the rows', () => {
        const now = [{ cat: 'A', n: 40 }, { cat: 'B', n: 10 }];
        const r = readback({ start, now, stage: 1, stageLabel: 'Forecast', title: 'Shares' });
        expect(r.content[0].text).toMatch(/"Shares"/);
        expect(r.content[0].text).toMatch(/- row 0: n 25 → 40/);
        expect(r.content[0].text).toMatch(/Stage: 1 \(Forecast\)/);
        expect(r.structuredContent).toEqual({ rows: now, changed: 2, stage: 1 });
    });

    it('sends all the rows only while they are few', async () => {
        const { ROWS_LIMIT } = await import('../ui/src/readback.js');
        const many = Array.from({ length: ROWS_LIMIT + 1 }, (_, i) => ({ id: i, n: 0 }));
        const r = readback({ start: many, now: many.map((d, i) => (i === 3 ? { ...d, n: 1 } : d)), keys: { data: 'id' } });
        expect(r.structuredContent).toEqual({ rowCount: ROWS_LIMIT + 1, changed: 1 });
        expect(r.content[0].text).toMatch(/row 3: n 0 → 1/);
    });

    it('says when nothing has changed', () => {
        expect(readback({ start, now: start }).content[0].text).toMatch(/not changed anything/);
    });
});
