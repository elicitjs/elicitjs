#!/usr/bin/env node
// record-demos.js — run the docs' MCP demos against this server and record what it says.
//
//   npm run build:demos -w elicitjs-mcp [-- --check]
//
// The docs' /agents/mcp pages step through conversations between a person, an agent and
// this server. apps/docs/app/agents/mcp/_demos/scenarios.json lists each step: a message,
// a tool call, or something the person does on the card. This script makes every
// call on a fresh server, plays the card's part the way ui/src/main.js does
// (card_sync, the context readback, the Submit message), and writes the inputs
// and results to recorded.json beside the scenarios. It also records each tool's
// input schema, the prompts and the tools that each mode offers, for the reference.
//
// chartIds are random and specIds count up per process, so the recording names
// them in order of appearance. Temporary folders become the paths a reader has.
// recorded.json keeps a hash of scenarios.json; test/demos.test.js fails when the
// scenarios changed and were not recorded again. With --check, nothing is
// written: the script exits 1 when anything the server says has changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenariosHash } from './demos-hash.js';
import { STATUS } from './record-demos-status.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.resolve(process.env.ELICITJS_DOCS_PATH || path.join(here, '..', '..', '..', 'apps', 'docs'));
const DIR = path.join(DOCS, 'app', 'agents', 'mcp', '_demos');
const SCENARIOS = path.join(DIR, 'scenarios.json');
const OUT = path.join(DIR, 'recorded.json');
const check = process.argv.includes('--check');

if (!fs.existsSync(SCENARIOS)) {
    console.error(`No scenarios at ${SCENARIOS}.`);
    process.exit(1);
}

// The server reads these when it loads, so they are set before the import.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'elicitjs-demos-')));
const OUT_DIR = path.join(tmp, 'elicitjs-out');
fs.mkdirSync(OUT_DIR);
process.env.ELICITJS_MCP_OUT = OUT_DIR;
process.env.ELICITJS_MCP_CHARTS = path.join(tmp, 'charts');

const { createServer, MODES } = await import('../src/server.js');
const { createChartStore } = await import('../src/charts.js');
const { recall } = await import('../src/specs.js');
const { readback, answerText } = await import('../ui/src/readback.js');
const { Client, InMemoryTransport } = await import('@modelcontextprotocol/client');

async function connect(mode = 'all') {
    const server = createServer({ local: true, mode });
    const client = new Client({ name: 'docs', version: '0.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
}

const clone = (v) => JSON.parse(JSON.stringify(v));
const store = createChartStore();

/** Stable names for ids, in order of appearance, and readers' paths for temporary ones. */
function namer() {
    const charts = new Map();
    const specs = new Map();
    const CHART_IDS = ['c3f9a1b', 'c7d204e', 'c51b8c6', 'c92e07a'];
    return {
        chart(id) { if (id && !charts.has(id)) charts.set(id, CHART_IDS[charts.size]); },
        spec(id) { if (id && !specs.has(id)) specs.set(id, `s${specs.size + 1}`); },
        text(s) {
            let out = String(s).split(tmp).join('/path/to/project').split(fs.realpathSync(os.tmpdir())).join('/tmp');
            for (const [real, name] of charts) out = out.split(real).join(name);
            for (const [real, name] of specs) out = out.replace(new RegExp(`\\b${real}\\b`, 'g'), name);
            return out;
        },
        value(v) { return JSON.parse(this.text(JSON.stringify(v))); },
    };
}

/** Two link rows join the same ends. */
const sameLink = (a, b) => a.source === b.source && a.target === b.target;

/**
 * Rows of several tables with an edit applied: per table, `remove` (ids, or
 * `{ source, target }` for a link), `update` (`{ id: fields }`) and `add` (rows).
 * A scenario writes a change to a board this way, so it needn't repeat the
 * positions that the board's layout gave the seed rows.
 */
function applyEdit(data, edit) {
    const out = clone(data);
    for (const [table, e] of Object.entries(edit)) {
        let rows = out[table] || [];
        const matches = (row, key) => (typeof key === 'string' ? row.id === key : sameLink(row, key));
        for (const key of e.remove || []) rows = rows.filter((r) => !matches(r, key));
        for (const [id, fields] of Object.entries(e.update || {})) rows = rows.map((r) => (r.id === id ? { ...r, ...fields } : r));
        out[table] = [...rows, ...clone(e.add || [])];
    }
    return out;
}

/** "$budget" names a spec in the scenarios file; "$chart" and "$spec" the latest ids. */
function resolve(v, specs, state) {
    // `{ "$edit": … }` stands for the chart's current rows with an edit applied.
    if (v && typeof v === 'object' && !Array.isArray(v) && v.$edit) return applyEdit(store.get(state.chartId).data, v.$edit);
    if (typeof v === 'string' && v.startsWith('$')) {
        const k = v.slice(1);
        if (k === 'chart') return state.chartId;
        if (k === 'spec') return state.specId;
        if (!(k in specs)) throw new Error(`No spec "${k}" in ${SCENARIOS}`);
        return clone(specs[k]);
    }
    if (Array.isArray(v)) return v.map((x) => resolve(x, specs, state));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, specs, state)]));
    return v;
}

const textOf = (result) => result.content.filter((c) => c.type === 'text' && !c.text.startsWith('<svg')).map((c) => c.text).join('\n');
const svgOf = (result) => (result.content.find((c) => c.type === 'text' && c.text.startsWith('<svg')) || {}).text || null;

async function record(demo, specs) {
    const client = await connect();
    const ids = namer();
    const state = { chartId: null, specId: null, rev: 0, card: null, theirs: [] };
    const card = () => clone(state.card);
    const sync = async (args) => {
        const r = await client.callTool({ name: 'card_sync', arguments: { chartId: state.chartId, rev: state.rev, ...args } });
        if (r.isError) throw new Error(`${demo.id}: card_sync failed: ${textOf(r)}`);
        return { args: { chartId: state.chartId, rev: state.rev, ...args }, out: r.structuredContent, text: textOf(r) };
    };
    const context = (submitted = false) => {
        const c = store.get(state.chartId);
        return readback({ submitted, start: c.seed, now: state.card.data, keys: c.card.keys, title: c.title, specId: state.specId, chartId: state.chartId, synced: true }).content[0].text;
    };
    const steps = [];
    for (const step of demo.steps) {
        const out = { hidden: !!step.hidden, ...(step.note ? { note: step.note } : {}) };
        if (step.say) {
            Object.assign(out, { kind: 'say', who: step.say, text: step.text });
        } else if (step.call) {
            const args = resolve(step.args || {}, specs, state);
            const result = await client.callTool({ name: step.call, arguments: args });
            // check_spec keeps its object in _meta: its text is what the model reads.
            const sc = result.structuredContent || (result._meta && result._meta['elicitjs/check']) || {};
            Object.assign(out, { kind: 'call', tool: step.call, args, text: textOf(result), ...(result.isError ? { isError: true } : {}) });
            const svg = svgOf(result);
            if (svg) out.svg = svg;
            // A specId is in every spec result, even one with something to fix.
            const specId = sc.specId || (/specId: (s\d+)/.exec(out.text) || [])[1];
            if (specId) { state.specId = specId; ids.spec(specId); }
            if (step.call === 'ask_with_visual') {
                if (result.isError) {
                    if (state.card) state.card.status = STATUS.revising;
                } else {
                    state.chartId = sc.chartId;
                    ids.chart(sc.chartId);
                    const c = store.get(sc.chartId);
                    state.rev = c.rev;
                    state.theirs = [];
                    state.card = { spec: result._meta['elicitjs/spec'], data: clone(c.data), status: STATUS.drawn };
                }
            }
            // The spec a build-mode step checked, drawn with the rows its steps left.
            if (step.call === 'check_spec' && specId) out.preview = { spec: recall(specId), ...(sc.final ? { data: sc.final } : {}) };
            if (step.call === 'update_chart' && result.isError && sc.rev != null) out.rev = sc.rev;
        } else if (step.card === 'drag') {
            // `edit` changes the rows on the card; `data` replaces them.
            state.card.data = step.edit ? applyEdit(state.card.data, step.edit) : clone(step.data);
            const s = await sync({ data: state.card.data });
            state.rev = s.out.rev;
            state.card.status = STATUS.saved;
            Object.assign(out, { kind: 'card', action: 'drag', sync: s.args, context: context() });
        } else if (step.card === 'submit') {
            const c = store.get(state.chartId);
            const s = await sync({ data: state.card.data, submitted: true });
            state.rev = s.out.rev;
            state.card.status = STATUS.sent;
            const message = answerText({ now: state.card.data, keys: c.card.keys, fields: c.card.fields, title: c.title, chartId: state.chartId });
            Object.assign(out, { kind: 'card', action: 'submit', sync: s.args, context: context(true), message });
        } else if (step.card === 'poll') {
            const s = await sync({});
            Object.assign(out, { kind: 'card', action: 'poll', sync: s.args, reply: s.out });
            if (s.out.data !== undefined && s.out.rev > state.rev) {
                if (s.out.by === 'model') state.theirs.push(clone(state.card.data));
                state.card.data = clone(s.out.data);
                state.rev = s.out.rev;
                state.card.status = STATUS.model;
            }
        } else if (step.card === 'undo') {
            if (!state.theirs.length) throw new Error(`${demo.id}: Undo with no change of the agent's to take back`);
            state.card.data = state.theirs.pop();
            const s = await sync({ data: state.card.data });
            state.rev = s.out.rev;
            state.card.status = STATUS.undid;
            Object.assign(out, { kind: 'card', action: 'undo', sync: s.args, context: context() });
        } else {
            throw new Error(`${demo.id}: a step with no say, call or card: ${JSON.stringify(step)}`);
        }
        // The card's rev and the server's differ between a write and the card's next poll.
        if (state.card) out.card = { ...card(), rev: state.rev, serverRev: store.get(state.chartId).rev };
        steps.push(out);
    }
    await client.close();
    return { id: demo.id, title: demo.title, steps: ids.value(steps) };
}

/** Each tool's title, description and inputs, for the reference page. */
async function reference() {
    const client = await connect('all');
    const { tools } = await client.listTools();
    const { prompts } = await client.listPrompts();
    const { resources } = await client.listResources();
    const modes = {};
    for (const mode of MODES) {
        const c = await connect(mode);
        const info = c.getServerVersion();
        modes[mode] = { server: info.name, tools: (await c.listTools()).tools.map((t) => t.name).filter((n) => n !== 'card_sync') };
        await c.close();
    }
    await client.close();
    return {
        modes,
        tools: tools.filter((t) => t.name !== 'card_sync').map((t) => ({
            name: t.name,
            title: t.title || t.annotations?.title || null,
            description: t.description,
            readOnly: !!t.annotations?.readOnlyHint,
            inputs: Object.entries(t.inputSchema.properties || {}).map(([name, s]) => ({
                name,
                type: typeName(s),
                required: (t.inputSchema.required || []).includes(name),
                ...(s.default !== undefined ? { default: JSON.stringify(s.default) } : {}),
                ...(s.description ? { description: s.description } : {}),
            })),
            modes: MODES.filter((m) => modes[m].tools.includes(t.name)),
        })),
        prompts: prompts.map((p) => ({ name: p.name, title: p.title || null, description: p.description, arguments: p.arguments || [] })),
        resources: {
            skill: resources.filter((r) => r.uri.startsWith('skill://')).map((r) => r.uri),
            docs: resources.filter((r) => r.uri.startsWith('elicitjs://docs/')).length,
            card: resources.filter((r) => r.uri.startsWith('ui://')).map((r) => r.uri),
        },
    };
}

/** A JSON Schema type in words: `string`, `"inline" | "pip"`, `object[]`. */
function typeName(s) {
    if (!s || typeof s !== 'object') return 'any';
    if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(' | ');
    if (s.anyOf) return [...new Set(s.anyOf.map(typeName))].join(' | ');
    if (s.type === 'array') return `${typeName(s.items)}[]`;
    if (s.type === 'integer') return 'number';
    if (Array.isArray(s.type)) return s.type.join(' | ');
    return s.type || 'any';
}

const scenarios = JSON.parse(fs.readFileSync(SCENARIOS, 'utf8'));
const demos = {};
for (const demo of scenarios.demos) demos[demo.id] = await record(demo, scenarios.specs);
const recorded = {
    $comment: 'Written by packages/mcp/scripts/record-demos.js from scenarios.json. Run npm run build:mcp; do not edit.',
    scenariosHash: scenariosHash(SCENARIOS),
    ...(await reference()),
    demos,
};
// The tool descriptions name this run's temporary folder.
const text = (JSON.stringify(recorded, null, 2) + '\n').split(tmp).join('/path/to/project');
fs.rmSync(tmp, { recursive: true, force: true });

if (check) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== text) {
        console.error(`${path.relative(process.cwd(), OUT)} is stale. Run npm run build:mcp.`);
        process.exit(1);
    }
    console.log('The recorded demos match the server.');
} else {
    fs.writeFileSync(OUT, text);
    console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${Object.keys(demos).length} demos, ${recorded.tools.length} tools.`);
}
