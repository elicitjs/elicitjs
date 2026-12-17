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
        expect(text).toMatch(/^Nothing to fix: the card is on screen/);
        expect(text).toMatch(/end your turn/);
        expect(result.structuredContent).toMatchObject({ edits: ['m0.y.move (writes n)'], specId: expect.stringMatching(/^s\d+$/), library: expect.stringMatching(/^elicitjs@\d+\.\d+\.\d+/) });
        expect(result.structuredContent.spec).toBeUndefined();
        expect(result._meta['elicitjs/spec']).toEqual(SHARES);
        expect(result.structuredContent.edits).toEqual(['m0.y.move (writes n)']);
    });

    it('notes a card with no words on it, and still draws it', async () => {
        const { result, text } = await call(client, 'ask_with_visual', { spec: SHARES });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/• The card has no `title` \(the question\) or `caption`/);
        const worded = await call(client, 'ask_with_visual', { spec: { ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' } });
        expect(worded.text).not.toMatch(/Noted/);
    });

    it('draws nothing when the seeds break the card\'s sum, or the card is too wide', async () => {
        const off = { ...SHARES, title: 'Q', caption: 'Drag.', data: SHARES.data.map((d) => ({ ...d, n: 30 })) };
        const sum = await call(client, 'ask_with_visual', { spec: off });
        expect(sum.result.isError).toBe(true);
        expect(sum.text).toMatch(/✗ The starting "n" values add up to 120, but maintainSum keeps 100/);
        const wide = await call(client, 'ask_with_visual', { spec: { ...SHARES, title: 'Q', caption: 'Drag.', width: 900 } });
        expect(wide.result.isError).toBe(true);
        expect(wide.text).toMatch(/✗ The card is 900 px wide/);
    });

    it('asks no words of a widget, which brings its own', async () => {
        const { result, text } = await call(client, 'ask_with_visual', { spec: { widget: { type: 'allocation', question: 'Split 100 points', options: ['a', 'b', 'c'] } } });
        expect(result.isError).toBeFalsy();
        expect(text).not.toMatch(/Noted|Fix/);
    });

    it('notes a widget card that asks nothing', async () => {
        const slider = { type: 'slider', domain: [0, 100], value: 40 };
        const { result, text } = await call(client, 'ask_with_visual', { spec: { widget: slider } });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/• The slider widget has no "question", so the card asks nothing/);
        const titled = await call(client, 'ask_with_visual', { spec: { title: 'How likely is rain?', widget: slider } });
        expect(titled.text).not.toMatch(/no "question"/);
    });

    it('draws nothing for a choice widget with nothing to choose', async () => {
        const bare = await call(client, 'ask_with_visual', { spec: { widget: { type: 'likert', question: 'Remote work helps.' } } });
        expect(bare.result.isError).toBe(true);
        expect(bare.text).toMatch(/✗ The likert widget has no "options", so it draws only its question/);
        const matrix = await call(client, 'check_spec', { spec: { widget: { type: 'matrix', options: ['No', 'Yes'] } } });
        expect(matrix.text).toMatch(/✗ The matrix widget has no "questions"/);
        expect(matrix.text).not.toMatch(/no "options"/);
        const listed = await call(client, 'ask_with_visual', { spec: { widget: { type: 'multipleChoice', question: 'Which?', options: ['Tea', 'Coffee'] } } });
        expect(listed.result.isError).toBeFalsy();
    });

    it('draws nothing for a spec with something to fix, and says what', async () => {
        const bad = { ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] };
        const { result, text } = await call(client, 'ask_with_visual', { spec: bad });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/^Nothing was drawn\. Fix these, then call ask_with_visual again\./);
        expect(text).toMatch(/✗ \[elicit\].*colour/);
    });

    it('auto-repairs unambiguous structural slips and draws on the first try', async () => {
        const messy = {
            width: 420, height: 240, title: 'Split', caption: 'Drag a bar.',
            data: SHARES.data,
            schema: { cat: ['A', 'B', 'C', 'D'] },
            mark: {
                type: 'bary',
                color: 'teal',
                channels: { x: 'cat', y: { field: 'n', domain: [0, 100], edit: 'move' } },
                constraints: { type: 'maintainsum', total: 100, field: 'n', strategy: 'redistribute' },
            },
        };
        const { result, text } = await call(client, 'ask_with_visual', { spec: messy });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/^Nothing to fix: the card is on screen/);
        expect(text).toMatch(/Normalized before drawing/);
        expect(result.structuredContent.spec.marks[0].type).toBe('barY');
        expect(result._meta['elicitjs/spec'].marks[0].fill).toBe('teal');
    });

    it('batches multiple compile errors in one response with fuzzy suggestions', async () => {
        const broken = {
            ...SHARES,
            constraints: [{ type: 'maintainSm', total: 100 }],
            marks: [{ type: 'barZ', channels: { x: 'cat', y: { field: 'n', edit: { type: 'moov' } } } }],
        };
        const { result, text } = await call(client, 'ask_with_visual', { spec: broken });
        expect(result.isError).toBe(true);
        expect(text).toMatch(/maintainSm.*Did you mean:.*maintainSum/);
        expect(text).toMatch(/barZ.*Did you mean:.*barY/);
        expect(text).toMatch(/moov.*Did you mean:.*move/);
    });

    it('validates and draws a multi-chart JSON spec (`charts` array) in ask_with_visual', async () => {
        const multi = {
            schema: {
                cat: { type: 'categorical', key: true, domain: ['A', 'B'] },
                cost: { type: 'quantitative', domain: [0, 100] },
                impact: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { cat: 'A', cost: 40, impact: 60 },
                { cat: 'B', cost: 60, impact: 30 },
            ],
            constraints: [{ type: 'maintainSum', total: 100, field: 'cost', strategy: 'redistribute' }],
            charts: [
                { id: 'cost', title: 'Cost vs impact', caption: 'Drag bars or dots.', width: 280, height: 200, marks: [{ type: 'bar', channels: { x: 'cat', y: { field: 'cost', edit: { type: 'move' } } } }] },
                { id: 'impact', width: 280, height: 200, marks: [{ type: 'point', channels: { x: 'cost', y: { field: 'impact', edit: { type: 'move' } } } }] },
            ],
        };
        const { result, text } = await call(client, 'ask_with_visual', { spec: multi });
        expect(result.isError).toBeFalsy();
        expect(text).toMatch(/^Nothing to fix: the card is on screen/);
        expect(result._meta['elicitjs/spec'].charts).toHaveLength(2);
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
        expect(keyFields({ structure: 'network', tables: { nodes: { id: { key: true } }, ideas: { role: 'nodes', fields: { id: { key: true } } }, links: { source: { type: 'source' } } } })).toEqual({ nodes: 'id', ideas: 'id' });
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
        expect(r.structuredContent).toEqual({ rows: now, changed: 2, unchanged: 0, stage: 1 });
    });

    it('stores the spec id and the library version with the rows', () => {
        const r = readback({ start, now: start, specId: 's4', library: 'elicitjs@0.4.0-alpha.0' });
        expect(r.structuredContent).toMatchObject({ specId: 's4', library: 'elicitjs@0.4.0-alpha.0' });
        expect(r.content[0].text).not.toMatch(/elicitjs@/);
    });

    it('sends all the rows only while they are few', async () => {
        const { ROWS_LIMIT } = await import('../ui/src/readback.js');
        const many = Array.from({ length: ROWS_LIMIT + 1 }, (_, i) => ({ id: i, n: 0 }));
        const r = readback({ start: many, now: many.map((d, i) => (i === 3 ? { ...d, n: 1 } : d)), keys: { data: 'id' } });
        expect(r.structuredContent).toEqual({ rowCount: ROWS_LIMIT + 1, changed: 1, unchanged: ROWS_LIMIT });
        expect(r.content[0].text).toMatch(/row 3: n 0 → 1/);
        // Too many to name one by one: the count stands for them.
        expect(r.content[0].text).toMatch(/Still at their starting values \(50 of 51 rows\)\. /);
    });

    it('names the rows still at their seed, which are not an answer yet', () => {
        const three = [...start, { cat: 'C', n: 50 }];
        const r = readback({ start: three, now: [{ cat: 'A', n: 40 }, three[1], three[2]], specId: 's4' });
        expect(r.content[0].text).toMatch(/\(specId s4\)/);
        expect(r.content[0].text).toMatch(/Still at their starting values \(2 of 3 rows\): row 1, row 2\. A value they have not moved is your seed/);
        expect(r.structuredContent.unchanged).toBe(2);
    });

    it('matches seeds by key, and says nothing of them for a diagram', async () => {
        const { unchanged } = await import('../ui/src/readback.js');
        const a = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }];
        expect(unchanged(a, [{ id: 'b', n: 2 }, { id: 'a', n: 5 }], { data: 'id' })).toEqual(['row "b"']);
        expect(unchanged(a, [a[0]])).toBeNull();
        expect(unchanged({ nodes: [], links: [] }, { nodes: [], links: [] })).toBeNull();
    });

    it('says whether read_chart has the rows, by whether the card reached the server', () => {
        expect(readback({ start, now: start, chartId: 'c1' }).content[0].text).toMatch(/read_chart\("c1"\) gives the chart as it is now/);
        expect(readback({ start, now: start, chartId: 'c1', synced: false }).content[0].text).toMatch(/newer than what read_chart\("c1"\) returns: this card can't reach the server here\. Answer from these rows/);
    });

    it('says when nothing has changed', () => {
        expect(readback({ start, now: start }).content[0].text).toMatch(/not changed anything/);
    });

    it('marks a submitted answer as final, seeds and all', () => {
        const a = [{ cat: 'A', n: 25 }, { cat: 'B', n: 25 }];
        const r = readback({ start: a, now: [{ cat: 'A', n: 40 }, { cat: 'B', n: 25 }], specId: 's2', submitted: true });
        const text = r.content[0].text;
        expect(text).toMatch(/^The person pressed Submit on the ElicitJS card \(specId s2\): this is their answer\./);
        expect(text).toMatch(/They submitted these as your seed had them/);
        expect(text).toMatch(/These rows are their answer\. /);
        expect(r.structuredContent.submitted).toBe(true);
        expect(readback({ start: a, now: a, submitted: true }).content[0].text).toMatch(/kept the starting rows/);
        expect(readback({ start: a, now: a }).structuredContent.submitted).toBeUndefined();
    });

    it('writes the Submit message as the person would', async () => {
        const { answerText } = await import('../ui/src/readback.js');
        const rows = [{ cat: 'A', n: 40 }, { cat: 'B', n: 60.0004 }];
        expect(answerText({ now: rows, fields: ['n'], title: 'Split it' })).toBe('My answer to "Split it": A 40; B 60.');
        expect(answerText({ now: [{ id: 7, lo: 1, hi: 3 }], keys: { data: 'id' }, fields: ['lo', 'hi'] })).toBe('My answer on the chart: (lo 1, hi 3).');
        expect(answerText({ now: [{ choice: 'Agree' }], fields: ['choice'], title: 'Q' })).toBe('My answer to "Q": Agree.');
        expect(answerText({ now: [{ picked: ['Tea', 'Coffee'] }], fields: ['picked'] })).toBe('My answer on the chart: Tea, Coffee.');
        // A widget's pick names no field: its rows' fields stand in.
        expect(answerText({ now: [{ choice: 'Agree' }], title: 'Q' })).toBe('My answer to "Q": Agree.');
        expect(answerText({ now: [{ option: 'Tea' }, { option: 'Coffee' }] })).toBe('My answer on the chart: Tea; Coffee.');
        // No rows, too many rows, or a diagram: only that they answered.
        expect(answerText({ now: [], title: 'Split it' })).toBe('I\'ve submitted my answer to "Split it".');
        expect(answerText({ now: { nodes: [], links: [] }, fields: ['x'] })).toBe('I\'ve submitted my answer on the chart.');
    });
});
