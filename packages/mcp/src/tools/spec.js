// spec.js — the tools that run a spec: check_spec (validate, answer, render) and export_html.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { OUT_DIR, resolveOut, libVersion } from '../config.js';
import { runSpec, summarizeChart, applyStep, svgOf, clone, extrasFor, programOf } from '../runtime.js';
import { buildPage, libraryBundle } from '../html.js';
import { screenshotPage } from '../browser.js';
import { report } from '../report.js';
import { designNotes } from '../design.js';
import { changes, keyFields } from '../../ui/src/readback.js';
import { wrap, readOnly, writes, json, compact, rowsText, specInput, inputOf, specIdLine } from './shared.js';

/** `m0.y.move (writes n)`, per chart. */
function editLines(charts) {
    return charts.map((c, i) => {
        const names = c.controls.map((k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`);
        const which = charts.length > 1 ? `Chart ${i} edits` : 'Edits';
        return names.length ? `${which}: ${names.join(', ')}.` : null;
    }).filter(Boolean);
}

/** Run steps against a mounted chart; one entry per step. */
async function answer(c, steps, warnings) {
    const chart = c.chart;
    const log = [];
    let prev = clone(chart.getData());
    const keys = keyFields(chart.getSchema());
    for (const [i, step] of steps.entries()) {
        const before = warnings.length;
        const entry = { i, step };
        try {
            Object.assign(entry, applyStep(chart, step, c.view));
            await new Promise((res) => setTimeout(res, 5));
        } catch (e) {
            entry.error = e.message;
        }
        const now = clone(chart.getData());
        entry.changes = changes(prev, now, keys);
        if (warnings.length > before) entry.warnings = warnings.slice(before);
        if (step.control != null && ('set' in step || 'fire' in step) && !entry.changes.length && !entry.error) {
            const said = (entry.warnings || []).filter((w) => w.includes(`control("${step.control}")`));
            const unknown = said.some((w) => w.includes('no edit is named'));
            entry.hint = unknown
                ? 'no edit has this name. Use one of the edit names listed above.'
                : said.length
                ? 'this edit finds its row from the pointer, so an index cannot drive it. Use { "stroke": [[x0, y0], [x1, y1]] } or { "click": [x, y] } in data units.'
                : 'a constraint rejected or capped the value, the value is the current one, the edit is not live at this stage, or the row is locked or context.';
        }
        prev = now;
        log.push(entry);
    }
    return { steps: log, final: clone(chart.getData()), stage: chart.getStage() };
}

/** What a step reported beyond its changes (accepts, picked row, …), minus the bookkeeping. */
function extra(entry) {
    const { i, step, changes: ch, warnings, hint, error, ...rest } = entry;
    return Object.keys(rest).length ? ` ${compact(rest)}` : '';
}

function stepLines(result) {
    const lines = ['', 'Steps:'];
    for (const e of result.steps) {
        const head = `${e.i}. ${compact(e.step)}`;
        if (e.error) lines.push(`${head}: error: ${e.error}`);
        else if (e.changes.length) lines.push(`${head}:${extra(e)}`, ...e.changes.map((c) => `   ${c}`));
        else lines.push(`${head}: no change${e.hint ? `: ${e.hint}` : '.'}${extra(e)}`);
    }
    lines.push('', `Final rows: ${rowsText(result.final)}`);
    return lines;
}

export function registerSpecTools(server, { local }) {
    // ── check_spec ───────────────────────────────────────────────────────────────
    const shape = {
        ...specInput({ local }),
        steps: z.array(z.record(z.string(), z.any())).optional().describe(
            'Answer it as a person would: { "control": "m0.y.move", "index": 1, "set": 30 } drives an edit by value; { "stroke": [[x0, y0], [x1, y1]] } or { "click": [x, y] } in data units; { "undo": true }. elicitjs_docs "steps" lists every step.',
        ),
        render: z.enum(['png', 'svg']).optional().describe('Also draw it: png from headless Chromium, svg markup from jsdom.'),
        data: z.boolean().optional().describe('Include the starting rows and the schema.'),
    };
    if (local) shape.file = z.string().optional().describe(`With render: also save the picture here. A relative path goes under ${OUT_DIR}.`);

    server.registerTool(
        'check_spec',
        {
            title: 'Check an ElicitJS spec',
            description: 'Build a spec headlessly. Reports what to fix (errors and [elicit] warnings) and the edit names. With steps, answers it and reports what each step changed and the final rows. With render, also returns a picture.',
            inputSchema: z.object(shape),
            annotations: local ? writes('Check an ElicitJS spec') : readOnly('Check an ElicitJS spec'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const steps = args.steps || [];
            const r = await runSpec(input, { record: true }, async ({ charts, warnings }) => {
                // Notes read the starting rows, so they come before the steps answer the chart.
                const summaries = charts.map((c) => {
                    const summary = summarizeChart(c, { includeData: !!args.data });
                    return { ...summary, ...designNotes({ json: input.spec, spec: c.spec, chart: c.chart, controls: summary.controls }) };
                });
                const answered = steps.length && charts[0] ? await answer(charts[0], steps, warnings) : null;
                return { summaries, answered, svgs: args.render === 'svg' ? charts.map((c) => svgOf(c.chart)).filter(Boolean) : [] };
            });
            const { summaries = [], answered = null, svgs = [] } = r.result || {};
            if (steps.length && r.ok && !summaries.length) r.errors.push('No chart was mounted, so the steps did not run.');
            const failed = answered ? answered.steps.filter((s) => s.error).map((s) => `step ${s.i}: ${s.error}`) : [];
            const noted = [];
            if (r.ok) {
                if (summaries.length && summaries.every((s) => !s.controls.length)) noted.push('The chart has no edits, so a person can\'t change anything. Put an "edit" on the channel a gesture should write.');
                else noted.push(...summaries.flatMap((s) => s.notes));
                if (r.noJson) noted.push(`No JSON form: ${r.noJson}`);
            }
            const rep = report({
                errors: [...r.errors, ...summaries.flatMap((s) => s.fix), ...failed],
                warnings: r.warnings,
                noted,
                next: answered ? 'the final rows below are what this answer produces.' : 'ask the person with ask_with_visual, or answer it yourself with steps.',
                again: 'check_spec',
            });
            const lines = [rep.text];
            if (input.specId) lines.push(specIdLine(input.specId));
            if (r.ok) lines.push('', ...editLines(summaries));
            if (r.ok && summaries.length > 0 && summaries[0].stageLabel) lines.push(`Starts at stage ${summaries[0].stage} (${summaries[0].stageLabel}).`);
            if (args.data) for (const [i, s] of summaries.entries()) {
                const which = summaries.length > 1 ? ` (chart ${i})` : '';
                lines.push('', `Rows${which}: ${rowsText(s.data)}`, `Schema${which}: ${compact(s.schema)}`);
            }
            if (r.json) lines.push('', 'JSON form:', compact(r.json.length === 1 ? r.json[0].json : r.json.map((j) => j.json)));
            if (answered) lines.push(...stepLines(answered));
            if (r.logs.length) lines.push('', 'Console:', ...r.logs.slice(0, 10));

            const content = [{ type: 'text', text: lines.join('\n') }];
            const save = (ext, body) => {
                if (!local || !args.file) return null;
                const out = resolveOut(args.file, ext);
                fs.writeFileSync(out, body);
                return out;
            };
            if (args.render === 'svg') {
                if (!svgs.length) content.push({ type: 'text', text: 'No SVG was drawn. A canvas-renderer chart has none; use png.' });
                else {
                    const saved = save('.svg', svgs[0]);
                    content.push(...svgs.map((s) => ({ type: 'text', text: s })));
                    if (saved) content.push({ type: 'text', text: `Saved ${saved}` });
                }
            } else if (args.render === 'png') {
                const extras = await extrasFor(programOf(input));
                const html = await buildPage(input, { panel: false, extras, title: 'render' });
                const shot = await screenshotPage(html, { scale: 1 });
                const saved = save('.png', shot.png);
                content.push({ type: 'image', data: shot.png.toString('base64'), mimeType: 'image/png' });
                const notes = [shot.error && `Render error: ${shot.error}`, ...shot.warnings.filter((w) => !r.warnings.includes(w)), saved && `Saved ${saved}`].filter(Boolean);
                if (notes.length) content.push({ type: 'text', text: notes.join('\n') });
            }
            return {
                content,
                structuredContent: { ok: rep.clean, ...(input.specId ? { specId: input.specId } : {}), edits: summaries.flatMap((s) => s.controls.map((k) => k.name)), ...(answered ? { final: answered.final } : {}) },
            };
        }),
    );

    if (!local) return;

    // ── export_html (local only: it writes a file) ──────────────────────────
    server.registerTool(
        'export_html',
        {
            title: 'Export an ElicitJS chart as an HTML page',
            description: 'Write a page with the chart, its live rows and Undo/Redo, carrying the library these tools run, so it opens from disk and offline. Reports what to fix first.',
            inputSchema: z.object({
                ...specInput({ local }),
                file: z.string().optional().describe(`Output path. A relative path goes under ${OUT_DIR}.`),
                title: z.string().default('ElicitJS chart'),
                open: z.boolean().default(false).describe('Open it in the default browser.'),
                library: z.enum(['inline', 'file']).default('inline').describe('inline: one file (~650 KB). file: a small page plus elicitjs.js, a classic script setting window.elicitjs that your own page can load with <script src>.'),
            }),
            annotations: writes('Export an ElicitJS chart as an HTML page'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const { file, title, open, library } = args;
            const check = await runSpec(input, {}, () => null);
            const extras = await extrasFor(programOf(input));
            const html = await buildPage(input, { title, extras, librarySrc: library === 'file' ? 'elicitjs.js' : null });
            const out = resolveOut(file || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart', '.html');
            fs.writeFileSync(out, html);
            let libFile = null;
            if (library === 'file') {
                libFile = path.join(path.dirname(out), 'elicitjs.js');
                fs.writeFileSync(libFile, await libraryBundle('iife'));
            }
            if (open) {
                const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
                const argv = process.platform === 'win32' ? ['/c', 'start', '', out] : [out];
                spawn(cmd, argv, { detached: true, stdio: 'ignore' }).unref();
            }
            const rep = report({ errors: check.errors, warnings: check.warnings, next: `the page is at ${out}.`, again: 'export_html' });
            const details = {
                saved: out,
                url: pathToFileURL(out).href,
                bytes: Buffer.byteLength(html),
                library: libFile
                    ? `elicitjs ${libVersion()} in ${libFile}: load it with <script src="elicitjs.js"></script>, then use window.elicitjs (Elicit, compile, plot, edit, constraints, widgets, d3, …)`
                    : `elicitjs ${libVersion()}, embedded in the page`,
            };
            return { content: [{ type: 'text', text: `${rep.text}\n\n${json(details)}` }] };
        }),
    );
}

