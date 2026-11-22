// spec.js — the tools that run a spec: validate, render, simulate, export.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { OUT_DIR, resolveOut, libVersion } from '../config.js';
import { runSpec, summarizeChart, applyStep, svgOf, clone, extrasFor, programOf } from '../runtime.js';
import { buildPage } from '../html.js';
import { screenshotPage } from '../browser.js';
import { report } from '../report.js';
import { errorResult, wrap, readOnly, writes, json, specInput, inputOf } from './shared.js';

/** What validate notes about a run: the edits a simulation can drive, and the JSON form. */
function notes(r, charts) {
    const out = [];
    for (const [i, c] of charts.entries()) {
        const names = c.controls.map((k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`);
        const which = charts.length > 1 ? `Chart ${i}: ` : '';
        out.push(names.length
            ? `${which}edits elicit_simulate can drive: ${names.join(', ')}.`
            : `${which}no edits, so a person can't change anything. Put an "edit" on the channel a gesture should write.`);
        if (c.stageLabel || (c.spec && c.spec.stageLabels)) out.push(`${which}starts at stage ${c.stage}.`);
    }
    if (r.json) out.push('The code\'s JSON form is under `json` below.');
    if (r.noJson) out.push(`No JSON form: ${r.noJson}`);
    return out;
}

export function registerSpecTools(server, { local }) {
    // ── elicit_validate ─────────────────────────────────────────────────────
    server.registerTool(
        'elicit_validate',
        {
            title: 'Validate an ElicitJS spec',
            description:
                'Build the chart headlessly and report what to fix: a compile error, a thrown error, or an `[elicit]` warning (each warning means the spec is wrong: an ignored option, an undeclared field, an edit that cannot fire). The first line says what to do next. After it, per chart: its marks and edits, the edit names elicit_simulate can drive, the rows and the schema. For `code`, also the JSON form. Run it after every change.',
            inputSchema: {
                ...specInput({ local, full: true }),
                includeData: z.boolean().default(true).describe('Include the rows and the schema of each chart.'),
                includeSvg: z.boolean().default(false).describe('Include the rendered SVG markup (large).'),
            },
            annotations: readOnly('Validate an ElicitJS spec'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const r = await runSpec(input, { record: true }, ({ charts }) => charts.map((c) => {
                const s = summarizeChart(c, { includeData: args.includeData });
                if (args.includeSvg) s.svg = svgOf(c.chart);
                return s;
            }));
            const charts = r.result || [];
            const rep = report({
                errors: r.errors,
                warnings: r.warnings,
                noted: r.ok ? notes(r, charts) : [],
                next: 'call elicit_render to look at it, then elicit_simulate to answer it as a person would.',
                again: 'elicit_validate',
            });
            const details = {
                ok: rep.clean,
                errors: r.errors,
                warnings: r.warnings,
                ...(r.logs.length ? { logs: r.logs.slice(0, 50) } : {}),
                charts,
                ...(r.json ? { json: r.json.length === 1 ? r.json[0].json : r.json } : {}),
            };
            return {
                content: [{ type: 'text', text: rep.text }, { type: 'text', text: json(details) }],
                structuredContent: details,
            };
        }),
    );

    // ── elicit_render ───────────────────────────────────────────────────────
    const renderShape = {
        ...specInput({ local }),
        format: z.enum(['png', 'svg']).default('png').describe('png runs the library in headless Chromium, with real text measurement. svg renders in jsdom, with estimated text widths.'),
        scale: z.number().min(1).max(4).default(2).describe('PNG device pixel ratio.'),
    };
    if (local) renderShape.file = z.string().optional().describe(`Also save it here. A relative path goes under ${OUT_DIR}.`);
    server.registerTool(
        'elicit_render',
        {
            title: 'Render an ElicitJS spec',
            description:
                'Draw the chart so you can see it. `png` (the default) returns a picture from headless Chromium and needs Playwright\'s Chromium. `svg` returns the markup from jsdom. Reports the warnings and errors of that render.',
            inputSchema: renderShape,
            annotations: local ? writes('Render an ElicitJS spec') : readOnly('Render an ElicitJS spec'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const { format, scale, file } = args;
            if (format === 'svg') {
                const r = await runSpec(input, {}, ({ charts }) => charts.map((c) => svgOf(c.chart)));
                const svgs = (r.result || []).filter(Boolean);
                if (!svgs.length) return errorResult(json({ errors: r.errors.length ? r.errors : ['No SVG was drawn. A canvas-renderer chart has none; use png.'], warnings: r.warnings }));
                let saved;
                if (file) {
                    saved = resolveOut(file, '.svg');
                    fs.writeFileSync(saved, svgs[0]);
                }
                const meta = { errors: r.errors, warnings: r.warnings, charts: svgs.length, ...(saved ? { saved } : {}) };
                return { content: [{ type: 'text', text: json(meta) }, ...svgs.map((s) => ({ type: 'text', text: s }))] };
            }
            const extras = await extrasFor(programOf(input));
            const html = await buildPage(input, { panel: false, extras, title: 'render' });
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

    // ── elicit_simulate ─────────────────────────────────────────────────────
    const point = z.union([z.tuple([z.any(), z.any()]), z.object({ x: z.any(), y: z.any() })]);
    const stepSchema = z.object({
        control: z.string().optional().describe('An edit name (elicit_validate lists them). Drives direct edits and nearest/sweep picks on row `index`.'),
        index: z.number().int().optional().describe('The row the control acts on (default 0).'),
        set: z.any().optional().describe('With control: drive the edit by a DATA value (a scalar, or { channel: value } for a 2-D edit).'),
        fire: z.union([z.boolean(), z.string()]).optional().describe('With control: fire a trigger edit (cycle, remove, toggle, create); a string overrides the gesture.'),
        accepts: z.boolean().optional().describe('With control: report the values the edit\'s channel accepts.'),
        undo: z.boolean().optional(),
        redo: z.boolean().optional(),
        select: z.union([z.number().int(), z.array(z.number().int()), z.null()]).optional(),
        setStage: z.number().int().optional(),
        nextStage: z.boolean().optional(),
        setData: z.any().optional().describe('Replace the rows (bypasses constraints).'),
        setDomain: z.object({ field: z.string(), domain: z.array(z.any()).nullable(), table: z.string().optional() }).optional(),
        emit: z.record(z.string(), z.any()).optional().describe('A raw gesture event { type, x, y, … } in inner pixels.'),
        stroke: z.array(point).optional()
            .describe('A pointer drag through these points, in DATA units ([x, y] or {x, y}; null = the plot centre on that axis). Resampled so it crosses every column. For sweep, draw, brush and plane gestures.'),
        samples: z.number().int().min(1).max(200).optional().describe('With stroke: points per segment (default 12).'),
        click: point.optional().describe('A click at this point, in data units.'),
        dblclick: point.optional().describe('A double-click at this point, in data units.'),
        shift: z.boolean().optional().describe('With stroke or click: hold Shift.'),
        alt: z.boolean().optional().describe('With stroke or click: hold Alt.'),
    }).passthrough();

    server.registerTool(
        'elicit_simulate',
        {
            title: 'Answer an ElicitJS chart as a person would',
            description:
                'Build the chart headlessly and run steps against it, reporting the rows after each one. Steps go through the same dispatch as a pointer, so constraints, stages and undo behave as they do for a person.\n- By name, on a row: `{ "control": "m0.y.move", "index": 1, "set": 30 }` (direct edits, and nearest/sweep picks); `{ control, index, "fire": true }` for a trigger edit; `{ control, "accepts": true }` for its range.\n- By pointer, in data units, for a gesture that needs a path or a position (line.draw, brushes, create by click): `{ "stroke": [[2024, 5], [2030, 9]] }`, `{ "click": [x, y] }`, `{ "dblclick": [x, y] }`.\n- Also `{ "undo": true }`, `{ "redo": true }`, `{ "select": 2 }`, `{ "nextStage": true }`, `{ "setStage": 1 }`, `{ "setData": [...] }`, `{ "setDomain": { field, domain } }`, `{ "emit": { type, x, y } }`.\nelicit_validate lists the edit names.',
            inputSchema: {
                ...specInput({ local }),
                steps: z.array(stepSchema).min(1),
                chart: z.number().int().min(0).default(0).describe('Which mounted chart to drive.'),
                dataEachStep: z.boolean().default(true).describe('The rows after every step; otherwise only when they changed, plus the final rows.'),
            },
            annotations: readOnly('Answer an ElicitJS chart as a person would'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const { steps, chart: which, dataEachStep } = args;
            const r = await runSpec(input, {}, async ({ charts, warnings }) => {
                const c = charts[which];
                if (!c) throw new Error(`chart ${which} not found (${charts.length} mounted)`);
                const chart = c.chart;
                const initial = clone(chart.getData());
                const controls = summarizeChart(c, { includeData: false }).controls;
                const log = [];
                let prev = JSON.stringify(initial);
                for (const [i, step] of steps.entries()) {
                    const before = warnings.length;
                    const entry = { step: i, input: step };
                    try {
                        Object.assign(entry, applyStep(chart, step, c.view));
                        await new Promise((res) => setTimeout(res, 5));
                    } catch (e) {
                        entry.error = e.message;
                    }
                    const now = clone(chart.getData());
                    const s = JSON.stringify(now);
                    entry.changed = s !== prev;
                    if (dataEachStep || entry.changed) entry.data = now;
                    try { entry.stage = chart.getStage(); } catch { /* ignore */ }
                    entry.canUndo = chart.canUndo();
                    if (warnings.length > before) entry.warnings = warnings.slice(before);
                    if (step.control != null && ('set' in step || 'fire' in step) && !entry.changed && !entry.error) {
                        const refused = (entry.warnings || []).some((w) => w.includes(`control("${step.control}")`));
                        entry.hint = refused
                            ? 'No change: this edit finds its target from the pointer, so a row index cannot drive it. Use a pointer step in data units: { stroke: [[x0, y0], [x1, y1]] }, { click: [x, y] } or { dblclick: [x, y] }.'
                            : 'No change: a constraint rejected or capped the value, the value equals the current one, the edit is not live at this stage, or the row is locked or context.';
                    }
                    prev = s;
                    log.push(entry);
                }
                return { controls, initial, steps: log, final: clone(chart.getData()) };
            });
            const failed = (r.result ? r.result.steps : []).filter((s) => s.error).map((s) => `step ${s.step}: ${s.error}`);
            const rep = report({
                errors: [...r.errors, ...failed],
                warnings: r.warnings,
                next: 'the final rows below are what this answer produces.',
                again: 'elicit_simulate',
            });
            const details = { errors: r.errors, warnings: r.warnings, ...(r.result || {}) };
            return { content: [{ type: 'text', text: rep.text }, { type: 'text', text: json(details) }] };
        }),
    );

    if (!local) return;

    // ── elicit_export_html (local only: it writes a file) ───────────────────
    server.registerTool(
        'elicit_export_html',
        {
            title: 'Export an ElicitJS chart as an HTML page',
            description:
                'Write a standalone HTML page that mounts the chart beside a live view of its rows, with Undo, Redo and Copy JSON. The page embeds the library these tools run and d3 (about 650 KB), so it opens from disk and works offline. Do not load elicitjs from a CDN instead: the published build can differ from the one these tools checked. Validates first and reports what to fix.',
            inputSchema: {
                ...specInput({ local }),
                file: z.string().optional().describe(`Output path. A relative path goes under ${OUT_DIR}.`),
                title: z.string().default('ElicitJS chart'),
                open: z.boolean().default(false).describe('Open the page in the default browser afterwards.'),
            },
            annotations: writes('Export an ElicitJS chart as an HTML page'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const { file, title, open } = args;
            const check = await runSpec(input, {}, () => null);
            const extras = await extrasFor(programOf(input));
            const html = await buildPage(input, { title, extras });
            const out = resolveOut(file || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart', '.html');
            fs.writeFileSync(out, html);
            if (open) {
                const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
                const argv = process.platform === 'win32' ? ['/c', 'start', '', out] : [out];
                spawn(cmd, argv, { detached: true, stdio: 'ignore' }).unref();
            }
            const rep = report({
                errors: check.errors,
                warnings: check.warnings,
                next: `the page is at ${out}.`,
                again: 'elicit_export_html',
            });
            const details = {
                saved: out,
                url: pathToFileURL(out).href,
                bytes: Buffer.byteLength(html),
                library: `elicitjs ${libVersion()}, embedded in the page`,
            };
            return { content: [{ type: 'text', text: rep.text }, { type: 'text', text: json(details) }] };
        }),
    );
}
