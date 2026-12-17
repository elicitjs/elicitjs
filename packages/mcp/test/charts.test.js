// charts.test.js — the chart store the card and the model share, and the tools over it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createChartStore, StaleWrite } from '../src/charts.js';
import { connect, call, SHARES } from './helpers.js';

const seed = [{ cat: 'A', n: 50 }, { cat: 'B', n: 50 }];
const theirs = [{ cat: 'A', n: 70 }, { cat: 'B', n: 30 }];
const mine = [{ cat: 'A', n: 20 }, { cat: 'B', n: 80 }];

describe('the chart store', () => {
    /** A store on a folder of its own, as a fresh server would have. */
    const fresh = () => createChartStore({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'charts-test-')) });

    it('keeps the person\'s rows, and hands the card only what is newer', () => {
        const charts = fresh();
        const { chartId: id } = charts.open({ spec: {}, seed });
        expect(id).toMatch(/^c[0-9a-f]{6}$/);
        expect(charts.get(id)).toMatchObject({ rev: 0, by: 'seed', data: seed });
        expect(charts.sync(id, { rev: 0 })).toEqual({ rev: 0 });
        expect(charts.sync(id, { rev: 0, data: theirs, submitted: true })).toEqual({ rev: 1 });
        expect(charts.get(id)).toMatchObject({ rev: 1, by: 'person', data: theirs, submittedRev: 1, synced: true });
        // Another copy of the card, still at rev 0, picks them up.
        expect(charts.sync(id, { rev: 0 })).toEqual({ rev: 1, data: theirs, stage: null, by: 'person' });
    });

    it('shares charts between two servers on one folder, as two processes would', () => {
        const model = fresh();
        const card = createChartStore({ dir: model.dir });
        const { chartId: id } = model.open({ spec: {}, seed });
        card.sync(id, { rev: 0, data: theirs });
        expect(model.read(id)).toMatchObject({ rev: 1, by: 'person', data: theirs });
        model.write(id, { rev: 1, data: mine });
        expect(card.sync(id, { rev: 1 })).toMatchObject({ rev: 2, data: mine, by: 'model' });
    });

    it('refuses a model write made on an old rev', () => {
        const charts = fresh();
        const { chartId: id } = charts.open({ spec: {}, seed });
        charts.sync(id, { rev: 0, data: theirs });
        expect(() => charts.write(id, { rev: 0, data: mine })).toThrow(StaleWrite);
        expect(charts.write(id, { rev: 1, data: mine })).toMatchObject({ rev: 2, by: 'model', data: mine });
        expect(charts.sync(id, { rev: 1 })).toMatchObject({ rev: 2, data: mine, by: 'model' });
    });

    it('lets the person win, and remembers the model write they replaced', () => {
        const charts = fresh();
        const { chartId: id } = charts.open({ spec: {}, seed });
        charts.write(id, { rev: 0, data: mine });
        // The card had not picked up rev 1 when the person dragged.
        charts.sync(id, { rev: 0, data: theirs });
        expect(charts.get(id)).toMatchObject({ rev: 2, by: 'person', data: theirs, replaced: 1 });
        expect(charts.write(id, { rev: 2, data: mine }).replaced).toBeNull();
    });

    it('hands each display request to the card once', () => {
        const charts = fresh();
        const { chartId: id } = charts.open({ spec: {}, seed });
        charts.write(id, { display: 'pip' });
        expect(charts.sync(id, { rev: 0, seen: 0 }).display).toEqual({ mode: 'pip', seq: 1 });
        expect(charts.sync(id, { rev: 0, seen: 1 }).display).toBeUndefined();
    });

    it('keeps rows in their JSON form, and finds a chart by the call that opened it', () => {
        const charts = fresh();
        const c = charts.open({ spec: {}, seed: [{ t: new Date(Date.UTC(2026, 0, 1)) }], input: { spec: { a: 1 } } });
        expect(c.data).toEqual([{ t: '2026-01-01T00:00:00.000Z' }]);
        expect(charts.byInput({ spec: { a: 1 } }).chartId).toBe(c.chartId);
        charts.open({ chartId: c.chartId, spec: { b: 1 }, seed: null, input: { chartId: c.chartId } });
        expect(charts.byInput({ spec: { a: 1 } }).chartId).toBe(c.chartId);
        expect(charts.byInput({ spec: { a: 2 } })).toBeNull();
        expect(() => charts.get('c9')).toThrow(new RegExp(`No chart "c9"\\. Charts: ${c.chartId}\\.`));
        expect(() => charts.get('../x')).toThrow(/No chart/);
    });
});

describe('read_chart and update_chart', () => {
    let client;
    // A store of its own: the other test files open charts in the shared one
    // while this runs, and "the latest chart" would be one of theirs.
    const shared = process.env.ELICITJS_MCP_CHARTS;
    beforeAll(async () => {
        process.env.ELICITJS_MCP_CHARTS = fs.mkdtempSync(path.join(os.tmpdir(), 'charts-test-'));
        client = await connect({ local: false });
    });
    afterAll(() => { process.env.ELICITJS_MCP_CHARTS = shared; });

    it('lists the charts, reads one, and writes rows that meet its rules', async () => {
        const { result } = await call(client, 'ask_with_visual', { spec: { ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' } });
        const { chartId } = result.structuredContent;
        expect((await call(client, 'read_chart')).text).toMatch(new RegExp(`^The latest charts, newest first:\\n- "Split the shares" \\(chart ${chartId}, spec s\\d+\\): rev 0, nobody has changed it yet`));

        const first = await call(client, 'read_chart', { chartId });
        expect(first.text).toMatch(/Data: \[\{"cat":"A","n":25\}/);
        expect(first.text).not.toMatch(/Stage/);
        // No card has reached the server here, so the read says its readback may be newer.
        expect(first.text).toMatch(/No card has synced this chart yet/);

        const sum = await call(client, 'update_chart', { chartId, rev: 0, data: SHARES.data.map((d) => ({ ...d, n: 30 })) });
        expect(sum.result.isError).toBe(true);
        expect(sum.text).toMatch(/✗ The "n" values add up to 120, but maintainSum keeps 100: send values that add up to 100\./);

        const data = [{ cat: 'A', n: 40 }, { cat: 'B', n: 20 }, { cat: 'C', n: 20 }, { cat: 'D', n: 20 }];
        expect((await call(client, 'update_chart', { chartId, data })).text).toMatch(/Send the rev you read/);
        const ok = await call(client, 'update_chart', { chartId, rev: 0, data, display: 'pip' });
        expect(ok.result.structuredContent).toMatchObject({ rev: 1, by: 'model', data });
        expect(ok.text).toMatch(/Asked the card to show as pip/);
        const read = await call(client, 'read_chart', { chartId });
        expect(read.text).toMatch(/rev 1, last changed by you/);
        expect(read.text).toMatch(/- row 0: n 25 → 40/);
    });

    it('draws a chart again with its rows, and a new spec keeps them', async () => {
        const { result } = await call(client, 'ask_with_visual', { spec: SHARES });
        const { chartId, specId } = result.structuredContent;
        const data = [{ cat: 'A', n: 40 }, { cat: 'B', n: 20 }, { cat: 'C', n: 20 }, { cat: 'D', n: 20 }];
        await call(client, 'update_chart', { chartId, rev: 0, data });
        const again = await call(client, 'ask_with_visual', { chartId, specId, patch: [{ op: 'replace', path: '/width', value: 500 }] });
        expect(again.result.structuredContent.chartId).toBe(chartId);
        expect(again.text).toMatch(new RegExp(`chartId: ${chartId} \\(drawn with its rows at rev 1\\)`));
        expect(again.result._meta['elicitjs/chart']).toMatchObject({ chartId, rev: 1, data });
        expect(again.result._meta['elicitjs/spec'].width).toBe(500);
        expect((await call(client, 'ask_with_visual', { chartId: 'c999' })).text).toMatch(/No chart "c999"/);
    });

    it('applies delta ops (control and add/set/remove) through update_chart with constraints and rev checks', async () => {
        const { result } = await call(client, 'ask_with_visual', { spec: SHARES });
        const { chartId } = result.structuredContent;
        // Control op updates row 0 and maintainSum redistributes the rest automatically.
        const viaControl = await call(client, 'update_chart', {
            chartId,
            rev: 0,
            ops: [{ control: 'm0.y.move', index: 0, set: 55 }],
        });
        expect(viaControl.result.isError).toBeFalsy();
        expect(viaControl.result.structuredContent.rev).toBe(1);
        const rows1 = viaControl.result.structuredContent.data;
        expect(rows1[0].n).toBeCloseTo(55, 0);
        expect(rows1.reduce((s, r) => s + r.n, 0)).toBeCloseTo(100, 6);

        // Stale rev is refused.
        const stale = await call(client, 'update_chart', {
            chartId,
            rev: 0,
            ops: [{ op: 'set', index: 0, values: { n: 40 } }],
        });
        expect(stale.result.isError).toBe(true);
        expect(stale.text).toMatch(/chart changed since rev 0/);

        // Row op on a network chart adds a node and link without resending the whole dataset.
        const net = await call(client, 'ask_with_visual', {
            spec: { widget: { type: 'causalMap', question: 'Causes', factors: ['Rain', 'Traffic'], links: [] } },
        });
        const netId = net.result.structuredContent.chartId;
        const added = await call(client, 'update_chart', {
            chartId: netId,
            rev: 0,
            ops: [
                { op: 'add', table: 'factors', row: { id: 'delay', label: 'Delay', x: 50, y: 50 } },
                { op: 'add', table: 'links', row: { source: 'rain', target: 'delay', sign: '+' } },
            ],
        });
        expect(added.result.isError).toBeFalsy();
        expect(added.result.structuredContent.data.factors.some((f) => f.id === 'delay')).toBe(true);
        expect(added.result.structuredContent.data.links).toHaveLength(1);
    });
});
