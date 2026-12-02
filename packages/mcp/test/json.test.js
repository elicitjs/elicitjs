import { describe, it, expect, beforeAll } from 'vitest';
import { connect, call, SHARES, SHARES_CODE } from './helpers.js';

const sum = (rows) => rows.reduce((a, r) => a + r.n, 0);

describe('check_spec', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('passes a clean spec and names the edits, without the rows', async () => {
        const { result, text } = await call(client, 'check_spec', { spec: SHARES });
        expect(text.split('\n')[0]).toMatch(/^Nothing to fix/);
        expect(text).toMatch(/Edits: m0\.y\.move \(writes n\)/);
        expect(text).not.toMatch(/Rows:/);
        expect(result.structuredContent).toEqual({ ok: true, specId: expect.stringMatching(/^s\d+$/), edits: ['m0.y.move'] });
    });

    it('includes the rows and the schema when asked', async () => {
        const { text } = await call(client, 'check_spec', { spec: SHARES, data: true });
        expect(text).toMatch(/^Rows: \[\{"cat":"A","n":25\}/m);
        expect(text).toMatch(/^Schema: /m);
    });

    it('lists a compile error under Fix, with its path', async () => {
        const bad = { ...SHARES, marks: [{ type: 'notAMark', channels: {} }] };
        const { result, text } = await call(client, 'check_spec', { spec: bad });
        expect(text.split('\n')[0]).toMatch(/^Fix these/);
        expect(text).toMatch(/✗ .*notAMark/);
        expect(text).not.toMatch(/no edits/);
        expect(result.structuredContent.ok).toBe(false);
    });

    it('lists an [elicit] warning under Fix', async () => {
        const warned = { ...SHARES, marks: [{ ...SHARES.marks[0], notAnOption: 1 }] };
        const { text } = await call(client, 'check_spec', { spec: warned });
        expect(text).toMatch(/✗ \[elicit\].*notAnOption/);
    });

    it('answers through the constraints and reports what each step changed', async () => {
        const { result, text } = await call(client, 'check_spec', {
            spec: SHARES,
            steps: [{ control: 'm0.y.move', index: 0, set: 55 }, { undo: true }, { control: 'm0.y.move', index: 0, set: 55 }],
        });
        expect(text).toMatch(/^0\. \{"control":"m0\.y\.move","index":0,"set":55\}:\n {3}row 0: n 25 → 55/m);
        expect(text).toMatch(/^1\. \{"undo":true\}:.*\n {3}row 0: n 55 → 25/m);
        const final = result.structuredContent.final;
        expect(final[0].n).toBeCloseTo(55, 0);
        expect(sum(final)).toBeCloseTo(100, 6);
        expect(text).toMatch(/^Final rows: \[/m);
    });

    it('says why a step changed nothing', async () => {
        const { text } = await call(client, 'check_spec', { spec: SHARES, steps: [{ control: 'm0.y.move', index: 0, set: 25 }] });
        expect(text).toMatch(/^0\. .*: no change: .*the value is the current one/m);
    });

    it('says when a step names no edit', async () => {
        const { text } = await call(client, 'check_spec', { spec: SHARES, steps: [{ control: 'm9.y.move', index: 0, set: 30 }] });
        expect(text).toMatch(/no change: no edit has this name/);
    });

    it('draws a line through a stroke in data units', async () => {
        const spec = {
            width: 420, height: 300,
            data: [],
            schema: { s: { type: 'categorical' }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [{ type: 'path', channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y' } }, edits: [{ type: 'line.draw', series: 's', minDist: 10 }] }],
        };
        const { result } = await call(client, 'check_spec', { spec, steps: [{ stroke: [[10, 10], [90, 80]] }] });
        expect(result.structuredContent.final.length).toBeGreaterThan(2);
    });

    it('builds a widget and a layout', async () => {
        const widget = { widget: { type: 'slider', question: 'How likely is rain?', domain: [0, 100], value: 40, width: 420 } };
        expect((await call(client, 'check_spec', { spec: widget })).text).toMatch(/^Nothing to fix/);
        const laid = {
            width: 300, height: 200,
            schema: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 51, y: 50 }],
            layout: [{ type: 'dodge', gap: 4 }],
            marks: [{ type: 'point', size: 10, channels: { x: { field: 'x' }, y: { field: 'y' } } }],
        };
        expect((await call(client, 'check_spec', { spec: laid })).text).toMatch(/^Nothing to fix/);
    });

    it('renders SVG', async () => {
        const { result } = await call(client, 'check_spec', { spec: SHARES, render: 'svg' });
        expect(result.content[1].text).toMatch(/^<svg/);
    });
});

describe('export_html', () => {
    it('writes the library beside a small page with library "file"', async () => {
        const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ejs-export-'));
        const client = await connect();
        const { text } = await call(client, 'export_html', { spec: SHARES, file: path.join(dir, 'index.html'), library: 'file' });
        expect(text).toMatch(/^Nothing to fix/);
        const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
        expect(page).toMatch(/<script src="elicitjs.js"><\/script>/);
        expect(page.length).toBeLessThan(20000);
        const lib = fs.readFileSync(path.join(dir, 'elicitjs.js'), 'utf8');
        expect(lib).toMatch(/var elicitjs\s*=/);
        fs.rmSync(dir, { recursive: true, force: true });
    });
});

describe('specId and patch', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('gives each spec an id, and a patch on it a new one', async () => {
        const first = await call(client, 'check_spec', { spec: SHARES });
        const id = first.result.structuredContent.specId;
        expect(first.text).toMatch(new RegExp(`^specId: ${id} `, 'm'));
        const patched = await call(client, 'check_spec', { specId: id, patch: [{ op: 'replace', path: '/constraints/1/total', value: 50 }], steps: [{ control: 'm0.y.move', index: 0, set: 30 }] });
        expect(patched.result.structuredContent.specId).not.toBe(id);
        expect(sum(patched.result.structuredContent.final)).toBeCloseTo(50, 6);
        const again = await call(client, 'check_spec', { specId: id });
        expect(again.result.structuredContent.specId).toBe(id);
    });

    it('lets a path name an array item by its id, name or unique type', async () => {
        const { result } = await call(client, 'check_spec', { spec: SHARES });
        const id = result.structuredContent.specId;
        const patched = await call(client, 'check_spec', { specId: id, patch: [{ op: 'replace', path: '/constraints/maintainSum/total', value: 50 }], steps: [{ control: 'm0.y.move', index: 0, set: 30 }] });
        expect(sum(patched.result.structuredContent.final)).toBeCloseTo(50, 6);
        const missing = await call(client, 'check_spec', { specId: id, patch: [{ op: 'remove', path: '/marks/lineY' }] });
        expect(missing.text).toMatch(/no item with id, name or type "lineY"/);
    });

    it('keeps the id of a spec with something to fix, so the fix can be a patch', async () => {
        const bad = await call(client, 'ask_with_visual', { spec: { ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] } });
        expect(bad.result.isError).toBe(true);
        const id = /specId: (s\d+)/.exec(bad.text)[1];
        const fixed = await call(client, 'ask_with_visual', { specId: id, patch: [{ op: 'remove', path: '/marks/0/colour' }] });
        expect(fixed.result.isError).toBeFalsy();
        expect(fixed.result.structuredContent.spec.marks[0].colour).toBeUndefined();
        expect(fixed.result._meta['elicitjs/spec']).toEqual(fixed.result.structuredContent.spec);
    });

    it('says what is wrong with an unknown id, a bad patch, or a patch with no id', async () => {
        expect((await call(client, 'check_spec', { specId: 's99999' })).text).toMatch(/No spec "s99999"/);
        const { result } = await call(client, 'check_spec', { spec: SHARES });
        const id = result.structuredContent.specId;
        expect((await call(client, 'check_spec', { specId: id, patch: [{ op: 'replace', path: '/nope/x', value: 1 }] })).text).toMatch(/does not exist/);
        expect((await call(client, 'check_spec', { patch: [] })).text).toMatch(/pass its `specId`/);
        expect((await call(client, 'check_spec', { spec: SHARES, specId: id })).text).toMatch(/Pass one of/);
    });
});

describe('code', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('gives the JSON form, and the same rows as the JSON spec', async () => {
        const { text } = await call(client, 'check_spec', { code: SHARES_CODE });
        const form = JSON.parse(text.split('JSON form:\n')[1].split('\n')[0]);
        expect(form.marks[0]).toEqual(SHARES.marks[0]);
        expect(form.constraints).toEqual(SHARES.constraints);

        const steps = [{ control: 'm0.y.move', index: 2, set: 70 }];
        const fromCode = await call(client, 'check_spec', { code: SHARES_CODE, steps });
        const fromJson = await call(client, 'check_spec', { spec: SHARES, steps });
        expect(fromCode.result.structuredContent.final).toEqual(fromJson.result.structuredContent.final);
    });

    it('names a function JSON can\'t hold, and still checks the code', async () => {
        const code = SHARES_CODE.replace('barY({', 'barY({ fill: (d) => { const c = d.n > 30 ? "red" : "grey"; return c; },');
        const { result, text } = await call(client, 'check_spec', { code });
        expect(result.structuredContent.ok).toBe(true);
        expect(text).toMatch(/"fill":\{"fn":"fill"\}/);
    });

    it('explains mount(chart) without .dom()', async () => {
        const { text } = await call(client, 'check_spec', { code: SHARES_CODE.replace('chart.dom()', 'chart') });
        expect(text).toMatch(/✗ .*Pass chart\.dom\(\)/);
    });
});
