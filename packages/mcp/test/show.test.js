import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { VIEW_URI, VIEW_FILE } from '../src/tools/show.js';
import { changes, readback } from '../ui/src/readback.js';
import { connect, call, SHARES } from './helpers.js';

describe('show', () => {
    let client;
    beforeAll(async () => { client = await connect({ local: false }); });

    it('points at the card', async () => {
        const { tools } = await client.listTools();
        const show = tools.find((t) => t.name === 'show');
        expect(show._meta.ui.resourceUri).toBe(VIEW_URI);
    });

    it('serves the built card, one self-contained file', async () => {
        expect(fs.existsSync(VIEW_FILE), 'run npm run build:ui').toBe(true);
        expect(fs.statSync(VIEW_FILE).size).toBeLessThan(5 * 1024 * 1024);
        const res = await client.readResource({ uri: VIEW_URI });
        expect(res.contents[0].mimeType).toBe(RESOURCE_MIME_TYPE);
        expect(res.contents[0].text).not.toMatch(/<script[^>]+src=/);
    });

    it('hands a clean spec to the card', async () => {
        const { result, text } = await call(client, 'show', { spec: SHARES });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/^Nothing to fix: the chart is on screen/);
        expect(result.structuredContent.spec).toEqual(SHARES);
        expect(result.structuredContent.edits).toEqual(['m0.y.move (writes n)']);
    });

    it('draws nothing for a spec with something to fix, and says what', async () => {
        const bad = { ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] };
        const { result, text } = await call(client, 'show', { spec: bad });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/^Nothing was drawn\. Fix these, then call show again\./);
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

    it('says when nothing has changed', () => {
        expect(readback({ start, now: start }).content[0].text).toMatch(/not changed anything/);
    });
});
