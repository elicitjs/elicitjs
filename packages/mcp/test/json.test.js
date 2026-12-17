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
        expect(result.structuredContent).toBeUndefined();
        expect(result._meta['elicitjs/check']).toEqual({ ok: true, specId: expect.stringMatching(/^s\d+$/), edits: ['m0.y.move'] });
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
        expect(result._meta['elicitjs/check'].ok).toBe(false);
    });

    it('batches multiple compile errors and surfaces repair suggestions in one check_spec call', async () => {
        const bad = {
            ...SHARES,
            mark: { type: 'barZ', channels: { x: 'cat', y: { field: 'n', edit: 'move' } } },
            constraints: [{ type: 'maintainSm', total: 100 }],
        };
        delete bad.marks;
        const { result, text } = await call(client, 'check_spec', { spec: bad });
        expect(result._meta['elicitjs/check'].ok).toBe(false);
        expect(text).toMatch(/maintainSm.*Did you mean:.*maintainSum/);
        expect(text).toMatch(/Suggested fix \(mark\): Renamed top-level "mark" to "marks"/);
    });

    it('takes a point on a map as [lon, lat]', async () => {
        const map = {
            width: 400, height: 300, title: 'Q', caption: 'Drag to draw around an area.',
            projection: { type: 'mercator', domain: { type: 'MultiPoint', coordinates: [[-123.2, 49.2], [-123.0, 49.3]] } },
            data: [], schema: { area: { type: 'categorical', open: true }, lon: { type: 'quantitative' }, lat: { type: 'quantitative' } },
            marks: [{ type: 'geoPolygon', channels: { series: { field: 'area' }, lon: { field: 'lon' }, lat: { field: 'lat' } }, edits: [{ type: 'geo.draw' }] }],
        };
        const { text } = await call(client, 'check_spec', { spec: map, steps: [{ stroke: [[-123.15, 49.26], [-123.1, 49.27], [-123.1, 49.24], [-123.15, 49.26]] }] });
        expect(text).not.toMatch(/no x scale/);
        expect(text).toMatch(/row 0 added: \{"area":0,"lon":-123\.15/);
        expect(text).toMatch(/… \d+ more changes …/);
        expect(text).toMatch(/Final rows: .*more rows.*\(\d+ rows\)/);
    });

    it('groups the edits by the step that runs each, and runs a menu\'s edit at a point', async () => {
        const spec = { widget: { type: 'causalMap', question: 'Q', factors: ['A'], links: [] } };
        const { text } = await call(client, 'check_spec', { spec, steps: [{ control: 'addFactor', at: [20, 20] }] });
        expect(text).toMatch(/^- a drag from a dot on a box's edge onto another box, \{ "control": name, "index": from, "to": to \}.*: link$/m);
        expect(text).toMatch(/^- a drag, \{ "stroke": .*: rewire, m1\.x\.move/m);
        expect(text).toMatch(/^- a double click on the text, then typing, .*: m0\.editText, m1\.editText$/m);
        expect(text).toMatch(/^- no pointer gesture, at a point, \{ "control": name, "at": \[x, y\] \}: addFactor$/m);
        expect(text).toMatch(/The widget draws its own buttons, icons and right-click menu/);
        expect(text).toMatch(/elicitjs_docs "causalMap" says what a person does on it/);
        expect(text).toMatch(/factors "Item 1" added/);
        // A board widget's gestures are the library's: no coverage line asks for a step each.
        expect(text).not.toMatch(/No step answered/);
    });

    it('drags from one row onto another, by index or by key', async () => {
        const map = { widget: { type: 'causalMap', question: 'Q', factors: ['A', 'B', 'C'], links: [] } };
        const linked = await call(client, 'check_spec', { spec: map, steps: [{ control: 'link', index: 'a', to: 'b' }, { control: 'link', index: 1, to: 2 }, { control: 'link', index: 'a', to: 'nobody' }] });
        expect(linked.result._meta['elicitjs/check'].final.links.map((l) => [l.source, l.target])).toEqual([['a', 'b'], ['b', 'c']]);
        expect(linked.text).toMatch(/no row has the key "nobody"/);
        // A card into a column: the nesting table takes the pair.
        const board = { widget: { type: 'kanban', question: 'Q' } };
        const nested = await call(client, 'check_spec', { spec: board, steps: [{ control: 'addCard', at: [50, 40] }, { control: 'm2.hierarchy.nest', index: 3, to: 'done' }] });
        expect(nested.text).toMatch(/^- a drag of a row onto the row that takes it in, .*: m2\.hierarchy\.nest$/m);
        expect(nested.result._meta['elicitjs/check'].final.nesting).toEqual([{ child: 'Item 1', parent: 'done' }]);
    });

    it('places a locked factor that has no position, and keeps it from a remove', async () => {
        const spec = { widget: { type: 'causalMap', question: 'Q', factors: ['A', 'B'], links: [] }, lock: { expr: "datum.id == 'a'" } };
        const { result } = await call(client, 'check_spec', { spec, steps: [{ control: 'removeFactor', index: 0, fire: true }] });
        const rows = result._meta['elicitjs/check'].final.factors;
        expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
        expect(rows.every((r) => Number.isFinite(r.x) && Number.isFinite(r.y))).toBe(true);
    });

    it('lets a capped sum start below its total, and flags one that starts above', async () => {
        const capped = (n) => ({ ...SHARES, title: 'Q', caption: 'Drag.', data: SHARES.data.map((d) => ({ ...d, n })), constraints: [{ type: 'clamp', min: 0 }, { type: 'maintainSum', total: 100 }] });
        const zero = await call(client, 'check_spec', { spec: capped(0) });
        expect(zero.text.split('\n')[0]).toMatch(/^Nothing to fix/);
        const over = await call(client, 'check_spec', { spec: capped(30) });
        expect(over.text).toMatch(/✗ The starting "n" values add up to 120, over the 100 that maintainSum allows/);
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
        const final = result._meta['elicitjs/check'].final;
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

    it('names the edits no step answered, and those only a control step answered', async () => {
        const spec = {
            width: 380, height: 260, data: [{ x: 20, y: 30 }, { x: 50, y: 62 }], schema: { x: [0, 100], y: [0, 100] },
            marks: [{ type: 'point', size: 9, channels: { x: 'x', y: 'y' }, edits: [{ type: 'move', channels: ['x', 'y'] }, { type: 'create', when: 'far' }] }],
        };
        const line = (text) => text.split('\n').find((l) => /^(No step answered|Only a control step)/.test(l));
        // A stroke on a point runs the move, as a person's drag does; the create never ran.
        const stroked = await call(client, 'check_spec', { spec, steps: [{ stroke: [[20, 30], [40, 40]] }] });
        expect(line(stroked.text)).toBe('No step answered: m0.create.');
        expect(stroked.text.indexOf('No step answered')).toBeLessThan(stroked.text.indexOf('Final rows:'));
        // A click on open space adds a row: every edit answered, and no line.
        const both = await call(client, 'check_spec', { spec, steps: [{ stroke: [[20, 30], [40, 40]] }, { click: [80, 80] }] });
        expect(line(both.text)).toBeUndefined();
        // A control step skips the pointer, so it does not test the gesture.
        const set = await call(client, 'check_spec', { spec: SHARES, steps: [{ control: 'm0.y.move', index: 0, set: 55 }] });
        expect(line(set.text)).toMatch(/^Only a control step answered m0\.y\.move; a control skips the pointer/);
    });

    it('draws a line through a stroke in data units', async () => {
        const spec = {
            width: 420, height: 300,
            data: [],
            schema: { s: { type: 'categorical' }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [{ type: 'path', channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y' } }, edits: [{ type: 'line.draw', series: 's', minDist: 10 }] }],
        };
        const { result } = await call(client, 'check_spec', { spec, steps: [{ stroke: [[10, 10], [90, 80]] }] });
        expect(result._meta['elicitjs/check'].final.length).toBeGreaterThan(2);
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
        expect(page.length).toBeLessThan(2000);
        const lib = fs.readFileSync(path.join(dir, 'elicitjs.js'), 'utf8');
        expect(lib).toMatch(/var elicitjs\s*=/);
        // The file is the short page itself, which mounts the spec that was checked; the result prints it.
        const own = /Edit the page in place; it is:\n```html\n([\s\S]*?)```/.exec(text)[1];
        expect(own).toBe(page);
        expect(own.trim().split('\n').length).toBeLessThanOrEqual(20);
        expect(own).toContain('<script src="elicitjs.js"></script>');
        expect(own).toContain('const { Elicit, compile } = window.elicitjs;');
        expect(own).toContain(JSON.stringify(SHARES));
        expect(own).not.toContain('ui.attach');
        // A widget's page also attaches the menu and icons a board widget draws.
        const board = await call(client, 'export_html', { spec: { widget: { type: 'causalMap', question: 'Q', factors: ['A'], links: [] } }, file: path.join(dir, 'board.html'), library: 'file' });
        expect(board.text).toContain('if (ownUi) ui.attach(chart, ownUi(chart));');
        expect(board.text).toMatch(/do not fake pointer events/);
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('writes only elicitjs.js and the page to copy when given no chart', async () => {
        const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ejs-export-'));
        const client = await connect({ mode: 'build' });
        const { text, result } = await call(client, 'export_html', { file: path.join(dir, 'index.html'), library: 'file' });
        expect(result.isError).toBeFalsy();
        expect(fs.readdirSync(dir)).toEqual(['elicitjs.js']);
        expect(text).toMatch(/^Wrote elicitjs \S+ to .*elicitjs\.js/);
        expect(text).toMatch(/Put the JSON spec you checked here/);
        // Without library "file", a chart is still needed.
        expect((await call(client, 'export_html', { file: path.join(dir, 'x.html') })).result.isError).toBe(true);
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('gives a page to copy that runs as written: it mounts the chart and shows its rows', async (ctx) => {
        const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
        const { pathToFileURL } = await import('node:url');
        const { getBrowser } = await import('../src/browser.js');
        let browser;
        try { browser = await getBrowser(); } catch { return ctx.skip(); }
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ejs-own-'));
        const client = await connect({ mode: 'build' });
        const { text } = await call(client, 'export_html', { file: path.join(dir, 'index.html'), library: 'file' });
        fs.writeFileSync(path.join(dir, 'own.html'), /```html\n([\s\S]*?)```/.exec(text)[1]);
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(pathToFileURL(path.join(dir, 'own.html')).href);
        await page.waitForSelector('#chart svg rect.mark');
        const rows = JSON.parse(await page.textContent('#answer'));
        expect(rows).toEqual([{ k: 'A', n: 30 }, { k: 'B', n: 50 }, { k: 'C', n: 20 }]);
        // A drag on a bar reaches the page through "change".
        const bar = await page.locator('#chart svg rect.mark').nth(0).boundingBox();
        await page.mouse.move(bar.x + bar.width / 2, bar.y + 2);
        await page.mouse.down();
        await page.mouse.move(bar.x + bar.width / 2, bar.y - 40, { steps: 5 });
        await page.mouse.up();
        await expect.poll(async () => JSON.parse(await page.textContent('#answer'))[0].n).toBeGreaterThan(30);
        expect(errors).toEqual([]);
        await page.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }, 30000);
});

describe('specId and patch', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('gives each spec an id, and a patch on it a new one', async () => {
        const first = await call(client, 'check_spec', { spec: SHARES });
        const id = first.result._meta['elicitjs/check'].specId;
        expect(first.text).toMatch(new RegExp(`^specId: ${id} `, 'm'));
        const patched = await call(client, 'check_spec', { specId: id, patch: [{ op: 'replace', path: '/constraints/1/total', value: 50 }], steps: [{ control: 'm0.y.move', index: 0, set: 30 }] });
        expect(patched.result._meta['elicitjs/check'].specId).not.toBe(id);
        expect(sum(patched.result._meta['elicitjs/check'].final)).toBeCloseTo(50, 6);
        const again = await call(client, 'check_spec', { specId: id });
        expect(again.result._meta['elicitjs/check'].specId).toBe(id);
    });

    it('lets a path name an array item by its id, name or unique type', async () => {
        const { result } = await call(client, 'check_spec', { spec: SHARES });
        const id = result._meta['elicitjs/check'].specId;
        const patched = await call(client, 'check_spec', { specId: id, patch: [{ op: 'replace', path: '/constraints/maintainSum/total', value: 50 }], steps: [{ control: 'm0.y.move', index: 0, set: 30 }] });
        expect(sum(patched.result._meta['elicitjs/check'].final)).toBeCloseTo(50, 6);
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
        const id = result._meta['elicitjs/check'].specId;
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
        expect(fromCode.result._meta['elicitjs/check'].final).toEqual(fromJson.result._meta['elicitjs/check'].final);
    });

    it('names a function JSON can\'t hold, and still checks the code', async () => {
        const code = SHARES_CODE.replace('barY({', 'barY({ fill: (d) => { const c = d.n > 30 ? "red" : "grey"; return c; },');
        const { result, text } = await call(client, 'check_spec', { code });
        expect(result._meta['elicitjs/check'].ok).toBe(true);
        expect(text).toMatch(/"fill":\{"fn":"fill"\}/);
    });

    it('explains mount(chart) without .dom()', async () => {
        const { text } = await call(client, 'check_spec', { code: SHARES_CODE.replace('chart.dom()', 'chart') });
        expect(text).toMatch(/✗ .*Pass chart\.dom\(\)/);
    });
});
