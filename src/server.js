#!/usr/bin/env node
// server.js — the ElicitJS MCP server (stdio).
//
// stdout carries the MCP protocol, so nothing else may write to it: console
// output is redirected to stderr before anything is imported.
const toStderr = (...a) => process.stderr.write(a.map(String).join(' ') + '\n');
console.log = console.info = console.debug = toStderr;

const fs = await import('node:fs');
const path = await import('node:path');
const { spawn } = await import('node:child_process');
const { fileURLToPath, pathToFileURL } = await import('node:url');
const { z } = await import('zod');
const { McpServer, ResourceTemplate } = await import('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { LIB_PATH, DOCS_PATH, OUT_DIR, libVersion, hasDocs, resolveOut } = await import('./config.js');
const { runSpec, summarizeChart, applyStep, svgOf, clone, extrasFor } = await import('./runtime.js');
const { getCatalog, resolveKeyword, extractType } = await import('./catalog.js');
const { search, readDoc, examplesUsing, getCorpus } = await import('./docs.js');
const { buildPage } = await import('./html.js');
const { screenshotPage, closeBrowser } = await import('./browser.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const PRIMER = fs.readFileSync(path.join(here, 'primer.md'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));

const server = new McpServer(
    { name: 'elicitjs', version: pkg.version },
    { instructions: PRIMER },
);

// ── helpers ──────────────────────────────────────────────────────────────────
const json = (v) => JSON.stringify(v, null, 2);
const textResult = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : json(v) }] });
const errorResult = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });
const safe = (fn) => async (args) => {
    try {
        return await fn(args);
    } catch (e) {
        return errorResult(`${e && e.message ? e.message : e}`);
    }
};
const codeParam = z.string().describe(
    'Spec code in the docs-example dialect: `mount(Elicit({ ... }))`, with marks, elements, constraints and universal edits as bare names (`barY`, `axisX`, `clamp`, `move`) and scoped edits under `edit.*`. May instead end with an `Elicit(...)` call, a spec object, or a `widgets.x({...})` call.',
);

function readOnly(title) {
    return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
}

// ── elicit_vocabulary ───────────────────────────────────────────────────────
server.registerTool(
    'elicit_vocabulary',
    {
        title: 'List the ElicitJS grammar',
        description:
            'List every keyword a spec can use, grouped by namespace (plot = marks, elements, edit, constraints, guides, widgets, format), with each one\'s own options and a one-line summary. Use it to find the right mark or edit; then call elicit_describe for full detail.',
        inputSchema: {
            namespace: z.enum(['plot', 'elements', 'edit', 'constraints', 'guides', 'widgets', 'format']).optional()
                .describe('Only this namespace. Omit for all.'),
        },
        annotations: readOnly('List the ElicitJS grammar'),
    },
    safe(async ({ namespace }) => {
        const cat = await getCatalog();
        const lines = [`ElicitJS ${libVersion() || ''} — library at ${LIB_PATH}`.trim(), ''];
        for (const [ns, blurb] of Object.entries(cat.namespaces)) {
            if (namespace && ns !== namespace) continue;
            const items = cat.entries.filter((e) => e.namespace === ns);
            lines.push(`## ${ns} (${items.length})`, blurb, '');
            const order = [...new Set(items.map((e) => e.group || ''))];
            items.sort((a, b) => order.indexOf(a.group || '') - order.indexOf(b.group || ''));
            let lastGroup;
            for (const e of items) {
                if (e.group && e.group !== lastGroup) lines.push(`### ${e.group}`);
                lastGroup = e.group;
                const opts = e.options.length ? `  options: ${e.options.join(', ')}` : '';
                const sum = e.summary ? ` — ${e.summary}` : '';
                lines.push(`- ${e.keyword}${e.kind === 'predicate' ? ' (when predicate)' : ''}${sum}${opts}`);
            }
            if (ns === 'plot') lines.push('', `Every mark also takes: ${items[0].universalOptions.join(', ')}; style shorthands: ${items[0].styleShorthands.join(', ')}.`);
            if (ns === 'edit') {
                const e = items.find((x) => x.kind === 'edit');
                if (e) lines.push('', `Every edit also takes: ${e.universalOptions.join(', ')}.`);
            }
            lines.push('');
        }
        return textResult(lines.join('\n'));
    }),
);

// ── elicit_describe ─────────────────────────────────────────────────────────
function typeWithParents(dts, name, budget = 7000, seen = new Set()) {
    if (seen.has(name)) return [];
    seen.add(name);
    const text = extractType(dts, name);
    if (!text) return [];
    const out = [text];
    const ext = /interface \w+(?:<[^>]*>)?\s+extends\s+([^{]+)\{/.exec(text);
    if (ext) {
        for (const parent of ext[1].split(',').map((s) => s.trim().replace(/<.*$/, '')).filter(Boolean)) {
            const used = out.join('\n').length;
            if (used > budget) { out.push(`// (${parent} omitted for length; call elicit_describe with name "${parent}")`); continue; }
            out.push(...typeWithParents(dts, parent, budget - used, seen));
        }
    }
    return out;
}

server.registerTool(
    'elicit_describe',
    {
        title: 'Describe an ElicitJS keyword',
        description:
            'Full reference for one keyword: signature, doc comment, its own and universal options, the TypeScript options interface (with the interfaces it extends), the docs page, and the shortest docs examples that call it. Accepts `barY`, `plot.barY`, `line.draw`, `edit.line.draw`, `clamp`, etc. A bare name shared by several namespaces (`rule`, `custom`) returns each. Also accepts a type name from types.d.ts (`ElicitSpec`, `MarkOptions`, `ChannelSpec`, `Edit`, `FieldSchema`).',
        inputSchema: {
            name: z.string().describe('Keyword or type name.'),
            examples: z.number().int().min(0).max(5).default(2).describe('How many docs examples to include.'),
        },
        annotations: readOnly('Describe an ElicitJS keyword'),
    },
    safe(async ({ name, examples }) => {
        const cat = await getCatalog();
        const matches = resolveKeyword(cat, name);
        if (!matches.length) {
            const type = typeWithParents(cat.typesDts, name.trim());
            if (type.length) return textResult(`// types.d.ts\n${type.join('\n\n')}`);
            const near = cat.entries.filter((e) => e.keyword.toLowerCase().includes(name.toLowerCase())).slice(0, 10).map((e) => e.keyword);
            return errorResult(`No keyword or type named "${name}".${near.length ? ` Close: ${near.join(', ')}.` : ' Try elicit_vocabulary.'}`);
        }
        const parts = [];
        for (const e of matches) {
            const lines = [`# ${e.keyword}  (${e.kind})`, '', '```ts', e.signature, '```'];
            if (e.doc) lines.push('', e.doc);
            if (e.note) lines.push('', e.note);
            if (e.group) lines.push('', `Group: ${e.groupNote || e.group}`);
            if (e.type) lines.push('', `Descriptor type: "${e.type}"`);
            lines.push('', `Own options: ${e.options.length ? e.options.join(', ') : '(none beyond the universal set)'}`);
            if (e.universalOptions.length) lines.push(`Universal options: ${e.universalOptions.join(', ')}`);
            if (e.styleShorthands) lines.push(`Style shorthands: ${e.styleShorthands.join(', ')}`);
            if (e.docsUrl) lines.push(`Docs: ${e.docsUrl}  (elicit_read_doc id: ${e.docsPage.replace(/^\//, '')})`);
            if (e.optionsType) {
                const t = typeWithParents(cat.typesDts, e.optionsType);
                if (t.length) lines.push('', '```ts', t.join('\n\n'), '```');
            }
            if (examples > 0 && e.kind !== 'predicate') {
                const exName = ['plot', 'elements', 'constraints'].includes(e.namespace) || (e.namespace === 'edit' && !e.name.includes('.'))
                    ? e.name
                    : e.keyword;
                let found = examplesUsing(exName, examples);
                if (!found.length && exName !== e.keyword) found = examplesUsing(e.keyword, examples);
                for (const ex of found) lines.push('', `Example ${ex.id}${ex.title ? ` — ${ex.title}` : ''}:`, '```js', ex.code.trim(), '```');
            }
            parts.push(lines.join('\n'));
        }
        return textResult(parts.join('\n\n---\n\n'));
    }),
);

// ── elicit_search_docs ──────────────────────────────────────────────────────
server.registerTool(
    'elicit_search_docs',
    {
        title: 'Search the ElicitJS docs',
        description:
            'Keyword search over the documentation pages (by section), the live examples (by title, blurb and code) and the library\'s README/ARCHITECTURE/MARK_CONTRACTS. Returns ids to pass to elicit_read_doc. Search by what the chart should do ("you draw it", "allocate a budget", "confidence interval") or by API name.',
        inputSchema: {
            query: z.string(),
            kind: z.enum(['all', 'page', 'example', 'library']).default('all'),
            limit: z.number().int().min(1).max(25).default(8),
        },
        annotations: readOnly('Search the ElicitJS docs'),
    },
    safe(async ({ query, kind, limit }) => {
        const hits = search(query, { kind, limit });
        const note = hasDocs() ? '' : `Docs repo not found at ${DOCS_PATH}; searching library docs only. Set ELICITJS_DOCS_PATH.\n\n`;
        if (!hits.length) return textResult(`${note}No matches for "${query}".`);
        return textResult(note + hits.map((h, i) => `${i + 1}. [${h.kind}] ${h.title}\n   id: ${h.id}${h.url ? `\n   ${h.url}` : ''}\n   ${h.snippet}`).join('\n\n'));
    }),
);

// ── elicit_read_doc ─────────────────────────────────────────────────────────
server.registerTool(
    'elicit_read_doc',
    {
        title: 'Read an ElicitJS doc or example',
        description:
            'Read a docs page, one section, an example\'s code, or a library doc. Ids: `index` (lists every page), `marks/line`, `marks/line#dashes`, `example:marks/line/dashed-by-field`, `lib/ARCHITECTURE.md`, `lib/MARK_CONTRACTS.md`, `lib/CLAUDE.md` (contributor rules). Example code is in the dialect every tool here runs.',
        inputSchema: {
            id: z.string(),
            inlineExamples: z.boolean().default(false).describe('For a page or section: put each example\'s code where it is referenced.'),
        },
        annotations: readOnly('Read an ElicitJS doc or example'),
    },
    safe(async ({ id, inlineExamples }) => {
        const doc = readDoc(id, { inlineExamples });
        if (!doc) return errorResult(`No doc with id "${id}". Use elicit_read_doc with id "index", or elicit_search_docs.`);
        const head = [doc.title && `# ${doc.title}`, doc.url && `URL: ${doc.url}`, doc.blurb && doc.blurb, doc.page && `Shown on: ${doc.page}`].filter(Boolean);
        if (doc.kind === 'example') return textResult([...head, '', '```js', doc.text.trim(), '```'].join('\n'));
        return textResult([...(doc.kind === 'page' ? [head[1]].filter(Boolean) : head), doc.text].join('\n\n'));
    }),
);

// ── elicit_validate ─────────────────────────────────────────────────────────
server.registerTool(
    'elicit_validate',
    {
        title: 'Validate an ElicitJS spec',
        description:
            'Run spec code headlessly (jsdom) and report: thrown errors, every `[elicit]` developer warning (each one means the spec is wrong — an ignored option, an undeclared field, an edit that cannot fire), and per chart a summary of its marks and edits, the edit names you can drive with elicit_simulate (`controls`; unnamed edits get names like `m0.y.move`), the committed data and schema, and the SVG element counts. Run this after every change.',
        inputSchema: {
            code: codeParam,
            includeData: z.boolean().default(true).describe('Include getData() and getSchema() for each chart.'),
            includeSvg: z.boolean().default(false).describe('Include the rendered SVG markup (large).'),
        },
        annotations: readOnly('Validate an ElicitJS spec'),
    },
    safe(async ({ code, includeData, includeSvg }) => {
        const r = await runSpec(code, {}, ({ charts }) => charts.map((c) => {
            const s = summarizeChart(c, { includeData });
            if (!includeData) delete s.schema;
            if (includeSvg) s.svg = svgOf(c.el);
            return s;
        }));
        const out = {
            ok: r.ok && r.warnings.length === 0,
            errors: r.errors,
            warnings: r.warnings,
            ...(r.logs.length ? { logs: r.logs.slice(0, 50) } : {}),
            charts: r.result || [],
        };
        if (r.ok && !r.warnings.length) out.note = 'No errors and no warnings.';
        return textResult(out);
    }),
);

// ── elicit_render ───────────────────────────────────────────────────────────
server.registerTool(
    'elicit_render',
    {
        title: 'Render an ElicitJS spec',
        description:
            'Render spec code to an image so you can see it. `png` (default) runs the library in headless Chromium, with real text measurement, and returns the picture; it needs Playwright\'s Chromium. `svg` renders in jsdom (text widths estimated) and returns the markup. Optionally saves the file. Reports warnings and errors from that render.',
        inputSchema: {
            code: codeParam,
            format: z.enum(['png', 'svg']).default('png'),
            file: z.string().optional().describe(`Save to this path. A relative path goes under ${OUT_DIR}.`),
            scale: z.number().min(1).max(4).default(2).describe('PNG device pixel ratio.'),
        },
        annotations: { title: 'Render an ElicitJS spec', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ code, format, file, scale }) => {
        if (format === 'svg') {
            const r = await runSpec(code, {}, ({ charts }) => charts.map((c) => svgOf(c.el)));
            const svgs = (r.result || []).filter(Boolean);
            if (!svgs.length) return errorResult(json({ errors: r.errors.length ? r.errors : ['No SVG was rendered (a canvas-renderer chart has none; use png).'], warnings: r.warnings }));
            let saved;
            if (file) {
                saved = resolveOut(file, '.svg');
                fs.writeFileSync(saved, svgs[0]);
            }
            const meta = { errors: r.errors, warnings: r.warnings, charts: svgs.length, ...(saved ? { saved } : {}) };
            return { content: [{ type: 'text', text: json(meta) }, ...svgs.map((s) => ({ type: 'text', text: s }))] };
        }
        const extras = await extrasFor(code);
        const html = await buildPage(code, { panel: false, extras, title: 'render' });
        const shot = await screenshotPage(html, { scale });
        let saved;
        if (file) {
            saved = resolveOut(file, '.png');
            fs.writeFileSync(saved, shot.png);
        }
        const meta = {
            error: shot.error,
            warnings: shot.warnings,
            ...(shot.console.length ? { console: shot.console.slice(0, 20) } : {}),
            ...(saved ? { saved } : {}),
        };
        return {
            content: [
                { type: 'image', data: shot.png.toString('base64'), mimeType: 'image/png' },
                { type: 'text', text: json(meta) },
            ],
        };
    }),
);

// ── elicit_simulate ─────────────────────────────────────────────────────────
const stepSchema = z.object({
    control: z.string().optional().describe('Edit name (see `controls` from elicit_validate). Drives direct edits and nearest/sweep picks on row `index`.'),
    index: z.number().int().optional().describe('Row index the control acts on (default 0).'),
    set: z.any().optional().describe('With control: drive the edit by a DATA value (a scalar, or { channel: value } for a 2-D edit).'),
    fire: z.union([z.boolean(), z.string()]).optional().describe('With control: fire a trigger edit (cycle/remove/toggle/create); a string overrides the gesture.'),
    accepts: z.boolean().optional().describe('With control: report the values the edit\'s channel accepts.'),
    undo: z.boolean().optional(),
    redo: z.boolean().optional(),
    select: z.union([z.number().int(), z.array(z.number().int()), z.null()]).optional(),
    setStage: z.number().int().optional(),
    nextStage: z.boolean().optional(),
    setData: z.any().optional().describe('Replace the dataset (bypasses constraints).'),
    setDomain: z.object({ field: z.string(), domain: z.array(z.any()).nullable(), table: z.string().optional() }).optional(),
    emit: z.record(z.string(), z.any()).optional().describe('Raw gesture event { type, x, y, … } in inner pixels.'),
    stroke: z.array(z.union([z.tuple([z.any(), z.any()]), z.object({ x: z.any(), y: z.any() })])).optional()
        .describe('A pointer drag through these points, in DATA units ([x, y] or {x, y}; null = plot centre on that axis). Resampled so it crosses every column. Use it for sweep, draw, brush and plane gestures.'),
    samples: z.number().int().min(1).max(200).optional().describe('With stroke: points per segment (default 12).'),
    click: z.union([z.tuple([z.any(), z.any()]), z.object({ x: z.any(), y: z.any() })]).optional().describe('A click at this point in data units.'),
    dblclick: z.union([z.tuple([z.any(), z.any()]), z.object({ x: z.any(), y: z.any() })]).optional().describe('A double-click at this point in data units.'),
    shift: z.boolean().optional().describe('With stroke/click: hold Shift.'),
    alt: z.boolean().optional().describe('With stroke/click: hold Alt.'),
}).passthrough();

server.registerTool(
    'elicit_simulate',
    {
        title: 'Simulate interaction with an ElicitJS spec',
        description:
            'Mount the spec headlessly and run a sequence of steps against it, reporting the committed data after each one. Steps go through the same dispatch as a pointer, so constraints, stages and undo behave as they do for a person. Drive an edit on a row by name with `{ control: "m0.y.move", index: 1, set: 30 }` (direct edits, and nearest/sweep picks), fire a trigger edit with `{ control, index, fire: true }`, check its range with `{ control, accepts: true }`. For gestures that need a pointer path or position (edit.line.draw, brushes, create by click) — or to test the sweep stroke itself — use pointer steps in DATA units: `{ stroke: [[2024, 5], [2030, 9]] }`, `{ click: [x, y] }`, `{ dblclick: [x, y] }`. Also `{ undo: true }`, `{ redo: true }`, `{ select: 2 }`, `{ nextStage: true }`, `{ setStage: 1 }`, `{ setData: [...] }`, `{ setDomain: { field, domain } }`, `{ emit: { type, x, y } }`. Get edit names from elicit_validate\'s `controls`.',
        inputSchema: {
            code: codeParam,
            steps: z.array(stepSchema).min(1),
            chart: z.number().int().min(0).default(0).describe('Which mounted chart to drive.'),
            dataEachStep: z.boolean().default(true).describe('Report the full data after every step (otherwise only when it changed, plus the final state).'),
        },
        annotations: readOnly('Simulate interaction with an ElicitJS spec'),
    },
    safe(async ({ code, steps, chart, dataEachStep }) => {
        const r = await runSpec(code, {}, async ({ charts, warnings }) => {
            const c = charts[chart];
            if (!c) throw new Error(`chart ${chart} not found (${charts.length} mounted)`);
            const el = c.el;
            const initial = clone(el.getData());
            const controls = summarizeChart(c, { includeData: false }).controls;
            const log = [];
            let prev = JSON.stringify(initial);
            for (const [i, step] of steps.entries()) {
                const before = warnings.length;
                const entry = { step: i, input: step };
                try {
                    const res = applyStep(el, step, c.view);
                    await new Promise((res2) => setTimeout(res2, 5));
                    Object.assign(entry, res);
                } catch (e) {
                    entry.error = e.message;
                }
                const now = clone(el.getData());
                const s = JSON.stringify(now);
                entry.changed = s !== prev;
                if (dataEachStep || entry.changed) entry.data = now;
                try { entry.stage = el.getStage(); } catch { /* ignore */ }
                entry.canUndo = el.canUndo();
                if (warnings.length > before) entry.warnings = warnings.slice(before);
                if (step.control != null && ('set' in step || 'fire' in step) && !entry.changed && !entry.error) {
                    const refused = (entry.warnings || []).some((w) => w.includes(`el.control("${step.control}")`));
                    entry.hint = refused
                        ? 'No change: this edit finds its target from the pointer, so a row index cannot drive it. Use a pointer step in data units instead: { stroke: [[x0, y0], [x1, y1]] }, { click: [x, y] } or { dblclick: [x, y] }.'
                        : 'No change: a constraint rejected or capped the value, the value equals the current one, the edit is not live at this stage, or the row is locked or context.';
                }
                prev = s;
                log.push(entry);
            }
            return { controls, initial, steps: log, final: clone(el.getData()) };
        });
        return textResult({ ok: r.ok, errors: r.errors, warnings: r.warnings, ...(r.result || {}) });
    }),
);

// ── elicit_export_html ──────────────────────────────────────────────────────
server.registerTool(
    'elicit_export_html',
    {
        title: 'Export an ElicitJS chart as an HTML page',
        description:
            'Write a standalone HTML page that mounts the spec, with a panel showing the elicited data live plus Undo/Redo/Copy JSON. `inline` (default) embeds your working copy of the library and d3: it works offline and needs no server. `cdn` loads the published elicitjs and d3 from jsDelivr: the page is small but needs a network. Validates the code first and reports warnings.',
        inputSchema: {
            code: codeParam,
            file: z.string().optional().describe(`Output path. A relative path goes under ${OUT_DIR}.`),
            title: z.string().default('ElicitJS chart'),
            bundle: z.enum(['inline', 'cdn']).default('inline'),
            open: z.boolean().default(false).describe('Open the page in the default browser afterwards.'),
        },
        annotations: { title: 'Export an ElicitJS chart as an HTML page', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ code, file, title, bundle, open }) => {
        const check = await runSpec(code, {}, () => null);
        const extras = await extrasFor(code);
        const html = await buildPage(code, { title, bundle, extras });
        const out = resolveOut(file || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart', '.html');
        fs.writeFileSync(out, html);
        if (open) {
            const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
            const args = process.platform === 'win32' ? ['/c', 'start', '', out] : [out];
            spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
        }
        return textResult({
            saved: out,
            url: pathToFileURL(out).href,
            bytes: Buffer.byteLength(html),
            bundle,
            ...(bundle === 'cdn' ? { note: `Loads elicitjs@${libVersion()} from jsDelivr: the published build, not your local changes.` } : {}),
            validation: { ok: check.ok && !check.warnings.length, errors: check.errors, warnings: check.warnings },
        });
    }),
);

// ── resources & prompt ──────────────────────────────────────────────────────
server.registerResource(
    'primer',
    'elicitjs://primer',
    { title: 'Writing ElicitJS specs', description: 'The code dialect, the model, and the workflow with this server.', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: PRIMER }] }),
);

server.registerResource(
    'docs',
    new ResourceTemplate('elicitjs://docs/{+id}', {
        list: async () => ({
            resources: getCorpus().pages.map((p) => ({ uri: `elicitjs://docs/${p.id}`, name: p.title, mimeType: 'text/markdown' })),
        }),
    }),
    { title: 'ElicitJS docs pages', description: 'Each docs page as markdown, examples inlined.', mimeType: 'text/markdown' },
    async (uri, { id }) => {
        const doc = readDoc(decodeURIComponent(String(id)), { inlineExamples: true });
        if (!doc) throw new Error(`No doc ${id}`);
        return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: doc.text }] };
    },
);

server.registerPrompt(
    'elicit-chart',
    {
        title: 'Build an elicitation chart',
        description: 'Design, validate, render and export an ElicitJS chart for a question.',
        argsSchema: { goal: z.string().describe('What should the respondent tell you, and how? e.g. "their forecast of unemployment for the next 5 years, by drawing a line"') },
    },
    ({ goal }) => ({
        messages: [{
            role: 'user',
            content: {
                type: 'text',
                text: `Build an ElicitJS elicitation chart for this goal: ${goal}

Work through the elicitjs tools:
1. elicit_search_docs for the closest docs pattern; read the best example with elicit_read_doc.
2. elicit_describe any keyword whose options you are not sure of.
3. Write the spec in the docs-example dialect and run elicit_validate. Fix every error and [elicit] warning before going on.
4. elicit_render to look at it, and fix anything that reads badly.
5. elicit_simulate a plausible answer (drive the edits by value) and check the data comes out in the shape the goal needs, constraints included.
6. elicit_export_html, then give me the file path, the final code, and the shape of the data a response produces.`,
            },
        }],
    }),
);

// ── start ───────────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
toStderr(`[elicitjs-mcp] ready — library ${LIB_PATH} (${libVersion() || 'unknown version'}), docs ${hasDocs() ? DOCS_PATH : 'not found'}`);

const shutdown = async () => {
    await closeBrowser();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('end', shutdown);
