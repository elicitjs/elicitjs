// End-to-end check: spawn the server over stdio and call every tool.
//   npm test            (PNG checks are skipped if Chromium is not installed)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elicitjs-mcp-test-'));
const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(root, 'src', 'server.js')],
    env: { ...process.env, ELICITJS_MCP_OUT: outDir },
    stderr: 'pipe',
});
const client = new Client({ name: 'smoke', version: '0.0.0' });
await client.connect(transport);

const text = (r) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
const call = (name, args) => client.callTool({ name, arguments: args });
let passed = 0;
const check = async (label, fn) => {
    try { await fn(); passed++; console.log(`ok   ${label}`); }
    catch (e) { console.log(`FAIL ${label}\n     ${e.message}`); process.exitCode = 1; }
};

const BAR = `mount(Elicit({
  width: 320, height: 200,
  schema: { cat: { type: "categorical", domain: ["A", "B", "C"] }, n: { type: "quantitative", domain: [0, 100] } },
  data: [{ cat: "A", n: 30 }, { cat: "B", n: 50 }, { cat: "C", n: 20 }],
  constraints: [maintainSum({ total: 100 })],
  marks: [barY({ channels: { x: { field: "cat" }, y: { field: "n", edit: move() } } })],
}))`;

await check('instructions carry the primer', async () => {
    assert.match(client.getInstructions() || '', /docs-example dialect/);
});

await check('lists 8 tools', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['elicit_describe', 'elicit_export_html', 'elicit_read_doc', 'elicit_render', 'elicit_search_docs', 'elicit_simulate', 'elicit_validate', 'elicit_vocabulary']);
});

await check('vocabulary lists marks with options', async () => {
    const t = text(await call('elicit_vocabulary', { namespace: 'plot' }));
    assert.match(t, /plot\.barY.*options: orientation/);
});

await check('describe resolves a bare, ambiguous name', async () => {
    const t = text(await call('elicit_describe', { name: 'rule', examples: 0 }));
    assert.match(t, /# plot\.rule/);
    assert.match(t, /# guides\.rule/);
});

await check('describe shows the options interface and an example', async () => {
    const t = text(await call('elicit_describe', { name: 'barY', examples: 1 }));
    assert.match(t, /interface BarOptions/);
    assert.match(t, /mount\(Elicit/);
});

await check('describe reads a type', async () => {
    const t = text(await call('elicit_describe', { name: 'FieldSchema' }));
    assert.match(t, /FieldSchema/);
});

await check('search finds the you-draw-it docs', async () => {
    const t = text(await call('elicit_search_docs', { query: 'you draw it sweep', limit: 3 }));
    assert.match(t, /sweep/i);
});

await check('read_doc returns a section and an example', async () => {
    assert.match(text(await call('elicit_read_doc', { id: 'marks/line#dashes' })), /strokeDash/);
    assert.match(text(await call('elicit_read_doc', { id: 'example:marks/line/dashed-by-field' })), /lineY/);
});

await check('validate: a clean spec', async () => {
    const r = JSON.parse(text(await call('elicit_validate', { code: BAR })));
    assert.equal(r.ok, true, JSON.stringify(r.warnings));
    assert.equal(r.charts[0].controls[0].name, 'm0.y.move');
    assert.equal(r.charts[0].data.length, 3);
});

await check('validate: reports an [elicit] warning and an error', async () => {
    const r = JSON.parse(text(await call('elicit_validate', { code: BAR.replace('barY({', 'barY({ colour: "red",') })));
    assert.equal(r.ok, false);
    assert.ok(r.warnings.some((w) => /colour/.test(w)), JSON.stringify(r.warnings));
    const r2 = JSON.parse(text(await call('elicit_validate', { code: 'mount(Elicit({ marks: [nope()] }))' })));
    assert.ok(r2.errors.some((e) => /nope is not defined/.test(e)));
});

await check('validate: a bare spec object, a widget, and an infinite loop', async () => {
    const r = JSON.parse(text(await call('elicit_validate', { code: 'widgets.slider({ question: "How likely?" })' })));
    assert.equal(r.charts.length, 1, JSON.stringify(r.errors));
    const r2 = JSON.parse(text(await call('elicit_validate', { code: 'while (true) {}' })));
    assert.ok(r2.errors.some((e) => /timed out/i.test(e)), JSON.stringify(r2.errors));
});

await check('simulate: drives an edit and the constraint repairs it', async () => {
    const r = JSON.parse(text(await call('elicit_simulate', {
        code: BAR,
        steps: [{ control: 'm0.y.move', index: 0, set: 60 }, { control: 'm0.y.move', accepts: true }, { undo: true }],
    })));
    const after = r.steps[0].data;
    assert.ok(Math.abs(after.reduce((s, d) => s + d.n, 0) - 100) < 1e-6, JSON.stringify(after));
    assert.equal(r.steps[1].accepts.field, 'n');
    assert.deepEqual(r.steps[2].data, r.initial);
});

const SWEEP = `mount(Elicit({
  width: 400, height: 220,
  schema: { year: { type: "quantitative", domain: [2020, 2026] }, v: { type: "quantitative", domain: [0, 10] } },
  data: [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year) => ({ year, v: 3 })),
  context: (d) => d.year <= 2022,
  marks: [lineY({ channels: { x: { field: "year" }, y: { field: "v", edit: move({ pick: "sweep" }) } } })],
}))`;

await check('simulate: control drives a sweep on its row; a stroke in data units paints it', async () => {
    const r = JSON.parse(text(await call('elicit_simulate', {
        code: SWEEP,
        steps: [{ control: 'm0.y.move', index: 1, set: 8 }, { undo: true }, { stroke: [[2022.5, 3], [2026.5, 9]] }],
    })));
    assert.equal(r.initial.length, 4, 'context rows are not reported');
    assert.equal(r.steps[0].changed, true);
    assert.ok(Math.abs(r.steps[0].data[1].v - 8) < 1e-6 && r.steps[0].data[0].v === 3, JSON.stringify(r.steps[0].data));
    assert.equal(r.steps[2].changed, true);
    assert.ok(r.steps[2].data[3].v > r.steps[2].data[0].v, JSON.stringify(r.steps[2].data));
});

await check('simulate: a draw edit refuses control() with a warning and a hint', async () => {
    const r = JSON.parse(text(await call('elicit_simulate', {
        code: `mount(Elicit({ width: 300, height: 200,
          schema: { s: { type: "categorical" }, x: { type: "quantitative", domain: [0, 10] }, y: { type: "quantitative", domain: [0, 10] } },
          data: [],
          marks: [lineY({ channels: { x: { field: "x" }, y: { field: "y" } }, edits: [edit.line.draw()] })] }))`,
        steps: [{ control: 'm0.line.draw', set: 5 }, { stroke: [[1, 2], [5, 6], [9, 3]] }],
    })));
    assert.equal(r.steps[0].changed, false);
    assert.ok((r.steps[0].warnings || []).some((w) => /pick: "draw"/.test(w)), JSON.stringify(r.steps[0]));
    assert.match(r.steps[0].hint, /stroke/);
    assert.equal(r.steps[1].changed, true, JSON.stringify(r.steps[1]));
    assert.ok(r.final.length > 2, JSON.stringify(r.final));
});

await check('simulate: click to create a point', async () => {
    const r = JSON.parse(text(await call('elicit_simulate', {
        code: `mount(Elicit({ width: 300, height: 200,
          schema: { x: { type: "quantitative", domain: [0, 10] }, y: { type: "quantitative", domain: [0, 10] } },
          data: [],
          marks: [point({ channels: { x: { field: "x" }, y: { field: "y" } }, edits: [create()] })] }))`,
        steps: [{ click: [2, 8] }, { click: [5, 5] }],
    })));
    assert.equal(r.final.length, 2, JSON.stringify(r));
    assert.ok(Math.abs(r.final[0].x - 2) < 0.1 && Math.abs(r.final[0].y - 8) < 0.1, JSON.stringify(r.final));
});

await check('render svg', async () => {
    const r = await call('elicit_render', { code: BAR, format: 'svg', file: 'bar.svg' });
    assert.match(text(r), /<svg/);
    assert.ok(fs.existsSync(path.join(outDir, 'bar.svg')));
});

await check('export html (inline)', async () => {
    const r = JSON.parse(text(await call('elicit_export_html', { code: BAR, file: 'bar.html', title: 'Bars' })));
    assert.ok(fs.existsSync(r.saved));
    assert.ok(r.bytes > 100_000);
    assert.equal(r.validation.ok, true);
});

let hasChromium = true;
await check('render png (skips without Chromium)', async () => {
    const r = await call('elicit_render', { code: BAR, file: 'bar.png' });
    if (r.isError && /Playwright|Chromium/.test(text(r))) { hasChromium = false; console.log('     (skipped: ' + text(r).split('\n')[0] + ')'); return; }
    const img = r.content.find((c) => c.type === 'image');
    assert.ok(img && img.data.length > 1000, text(r));
    const meta = JSON.parse(text(r));
    assert.equal(meta.error, null);
});

await check('the docs prompt is registered', async () => {
    const { prompts } = await client.listPrompts();
    assert.ok(prompts.some((p) => p.name === 'elicit-chart'));
});

await check('resources list the primer and docs pages', async () => {
    const { resources } = await client.listResources();
    assert.ok(resources.some((r) => r.uri === 'elicitjs://primer'));
    const page = await client.readResource({ uri: 'elicitjs://docs/marks/line' });
    assert.match(page.contents[0].text, /lineY/);
});

await client.close();
console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}${hasChromium ? '' : ' (PNG skipped)'} — output in ${outDir}`);
