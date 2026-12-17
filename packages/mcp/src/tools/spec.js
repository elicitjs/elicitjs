// spec.js — the tools that run a spec: check_spec (validate, answer, render) and export_html.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { validateSpec, repairSpec } from 'elicitjs/agent';
import { OUT_DIR, resolveOut, libVersion } from '../config.js';
import { runSpec, getRuntime, summarizeChart, applyStep, svgOf, clone, extrasFor, programOf } from '../runtime.js';
import { buildPage, libraryBundle, pageTemplate } from '../html.js';
import { screenshotPage } from '../browser.js';
import { report } from '../report.js';
import { designNotes } from '../design.js';
import { changes, keyFields } from '../../ui/src/readback.js';
import { wrap, readOnly, writes, json, compact, rowsText, specInput, inputOf, specIdLine } from './shared.js';

/** The step that drives an edit, by its gesture and pick. */
const HOW = [
    ['link', 'a drag from a dot on a box\'s edge onto another box, { "control": name, "index": from, "to": to } (a row is its index or its key)'],
    ['nest', 'a drag of a row onto the row that takes it in, { "control": name, "index": row, "to": container } (a row is its index or its key)'],
    ['drag', 'a drag, { "stroke": [[x0, y0], [x1, y1]] }'],
    ['click', 'a click, { "click": [x, y] }'],
    ['dblclick', 'a double click, { "dblclick": [x, y] }'],
    ['type', 'a double click on the text, then typing, { "control": name, "index": row, "set": "text" }'],
    ['menu', 'no pointer gesture, { "control": name, "index": row, "fire": true } ("set": value for a value)'],
    ['place', 'no pointer gesture, at a point, { "control": name, "at": [x, y] }'],
];
/** Drags that start on one row and drop on another. */
const DROPS = { 'network.connect': 'link', 'hierarchy.nest': 'nest' };
const howOf = (k) => {
    if (k.type === 'editText') return 'type';
    if (k.gesture === 'commit') return k.pick === 'plane' ? 'place' : 'menu';
    if (k.gesture === 'drag' && DROPS[k.type]) return DROPS[k.type];
    return HOW.some(([g]) => g === k.gesture) ? k.gesture : 'menu';
};

/**
 * The chart's edits, grouped by the step that drives each: `m0.y.move (writes n)`.
 * One edit prints on one line. `ownUi` says the widget draws the controls for its
 * edits that have no pointer gesture.
 */
function editLines(charts, ownUi = false, widgetType = '') {
    return charts.flatMap((c, i) => {
        const which = charts.length > 1 ? `Chart ${i} edits` : 'Edits';
        const label = (k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`;
        if (!c.controls.length) return [];
        const groups = HOW.map(([key, how]) => [how, c.controls.filter((k) => howOf(k) === key).map(label)]).filter(([, names]) => names.length);
        const silent = c.controls.some((k) => k.gesture === 'commit');
        const note = silent && ownUi && i === 0 ? [`The widget draws its own buttons, icons and right-click menu for the edits with no pointer gesture: the page needs no buttons for them. The library tests its gestures, so run steps only to see the rows an answer makes. elicitjs_docs "${widgetType}" says what a person does on it.`] : [];
        if (groups.length === 1 && groups[0][1].length === 1) return [`${which}: ${groups[0][1][0]}, ${groups[0][0]}.`, ...note];
        return [`${which}, by the step that runs each:`, ...groups.map(([how, names]) => `- ${how}: ${names.join(', ')}`), ...note];
    });
}

/**
 * Run steps against a mounted chart; one entry per step. `names` are the chart's
 * edits: the result says which no step ran, and which only a `control` step ran.
 */
async function answer(c, steps, warnings, names = [], noPointer = []) {
    const chart = c.chart;
    const log = [];
    let prev = clone(chart.getData());
    const keys = keyFields(chart.getSchema());
    const fired = c.fired || new Set();
    const byPointer = new Set(), byControl = new Set();
    for (const [i, step] of steps.entries()) {
        const before = warnings.length;
        const entry = { i, step };
        fired.clear();
        try {
            Object.assign(entry, applyStep(chart, step, c.view));
            await new Promise((res) => setTimeout(res, 5));
        } catch (e) {
            entry.error = e.message;
        }
        // A step from one row to another drags the pointer between them.
        for (const name of fired) (step.control != null && !('to' in step) ? byControl : byPointer).add(name);
        const now = clone(chart.getData());
        entry.changes = changes(prev, now, keys);
        if (warnings.length > before) entry.warnings = warnings.slice(before);
        if (step.control != null && ('set' in step || 'fire' in step) && !entry.changes.length && !entry.error) {
            const said = (entry.warnings || []).filter((w) => w.includes(`control("${step.control}"`));
            const unknown = said.some((w) => w.includes('no edit is named'));
            const noRow = said.some((w) => w.includes('there is no row'));
            entry.hint = unknown
                ? 'no edit has this name. Use one of the edit names listed above.'
                : noRow
                ? 'the edit\'s table has no row at this index.'
                : said.length
                ? 'this edit finds its place from the pointer, so an index cannot drive it. Use the step the edits list gives for it: { "stroke": [[x0, y0], [x1, y1]] }, { "click": [x, y] } or { "control": name, "at": [x, y] }, in data units.'
                : 'a constraint rejected or capped the value, the value is the current one, the edit is not live at this stage, or the row is locked or context.';
        }
        prev = now;
        log.push(entry);
    }
    return {
        steps: log, final: clone(chart.getData()), stage: chart.getStage(),
        // A menu's edit is the widget's or the page's to run: only a gesture on the card needs its step.
        unanswered: names.filter((n) => !byControl.has(n) && !byPointer.has(n) && !noPointer.includes(n)),
        // An edit with no pointer gesture has only its control to test.
        controlOnly: names.filter((n) => byControl.has(n) && !byPointer.has(n) && !noPointer.includes(n)),
    };
}

/** One line: the edits no step ran, and those only a control step ran, which skips the pointer. */
function coverageLine({ unanswered, controlOnly }) {
    const parts = [];
    if (unanswered.length) parts.push(`No step answered: ${unanswered.join(', ')}.`);
    if (controlOnly.length) parts.push(`Only a control step answered ${controlOnly.join(', ')}; a control skips the pointer, so a stroke or click tests the gesture a person makes.`);
    return parts.length ? [parts.join(' ')] : [];
}

/** What a step reported beyond its changes (accepts, picked row, …), minus the bookkeeping. */
function extra(entry) {
    const { i, step, changes: ch, warnings, hint, error, ...rest } = entry;
    // Where the pointer went helps only when the step missed.
    if (ch && ch.length) delete rest.pixels;
    else if (rest.pixels) rest.pixels = JSON.parse(JSON.stringify(rest.pixels, (_k, v) => (typeof v === 'number' ? Math.round(v) : v)));
    return Object.keys(rest).length ? ` ${compact(rest)}` : '';
}

/** A step that draws a shape adds a row for each point: past six changes, the first three, a count and the last. */
function shortChanges(list) {
    if (list.length <= 6) return list;
    return [...list.slice(0, 3), `… ${list.length - 4} more changes …`, list[list.length - 1]];
}

/** The final rows; a table over 12 rows prints its first five and its last, with the count (`data: true` on a later check prints all). */
function finalText(final) {
    const short = (rows) => (Array.isArray(rows) && rows.length > 12
        ? `${rowsText(rows.slice(0, 5)).slice(0, -1)}, "… ${rows.length - 6} more rows …", ${rowsText(rows.slice(-1)).slice(1)} (${rows.length} rows)`
        : rowsText(rows));
    if (Array.isArray(final) || !final || typeof final !== 'object') return short(final);
    return `{${Object.entries(final).map(([k, rows]) => `${JSON.stringify(k)}:${short(rows)}`).join(',')}}`;
}

function stepLines(result, { coverage = true } = {}) {
    const lines = ['', 'Steps:'];
    for (const e of result.steps) {
        const head = `${e.i}. ${compact(e.step)}`;
        if (e.error) lines.push(`${head}: error: ${e.error}`);
        else if (e.changes.length) lines.push(`${head}:${extra(e)}`, ...shortChanges(e.changes).map((c) => `   ${c}`));
        else lines.push(`${head}: no change${e.hint ? `: ${e.hint}` : '.'}${extra(e)}`);
    }
    lines.push(...(coverage ? coverageLine(result) : []), '', `Final rows: ${finalText(result.final)}`);
    return lines;
}

export function registerSpecTools(server, { local, build = false }) {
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
            description: 'Build a spec headlessly: what to fix (errors and [elicit] warnings) and the edit names. With steps, answers it: what each step changed, and the final rows. With render, also a picture.',
            inputSchema: z.object(shape),
            annotations: local ? writes('Check an ElicitJS spec') : readOnly('Check an ElicitJS spec'),
        },
        wrap(async (args) => {
            const input = inputOf(args, { local });
            const steps = args.steps || [];
            // For JSON specs, collect all hard compile/structural errors in one batched pass
            // instead of throwing on the first mistake, and surface repair hints.
            if (input.spec != null) {
                const precheck = validateSpec(input.spec);
                const hardErrors = precheck.errors
                    .filter((e) => e.code !== 'design-check')
                    .map((e) => `[elicit] ${e.code} at ${e.path}: ${e.message}${e.hint ? ` ${e.hint}` : ''}`);
                if (hardErrors.length) {
                    const repaired = repairSpec(input.spec, { lossy: false });
                    const hints = repaired.repairs.map((item) => `Suggested fix (${item.path}): ${item.message}`);
                    const rep = report({
                        errors: hardErrors,
                        warnings: precheck.warnings.map((w) => `[elicit] ${w.code} at ${w.path}: ${w.message}${w.hint ? ` ${w.hint}` : ''}`),
                        noted: hints,
                        next: '',
                        again: 'check_spec',
                    });
                    const lines = [rep.text];
                    if (input.specId) lines.push(specIdLine(input.specId));
                    return {
                        content: [{ type: 'text', text: lines.join('\n') }],
                        _meta: { 'elicitjs/check': { ok: false, ...(input.specId ? { specId: input.specId } : {}), edits: [] } },
                    };
                }
            }
            const r = await runSpec(input, { record: true }, async ({ charts, warnings }) => {
                // Notes read the starting rows, so they come before the steps answer the chart.
                const summaries = charts.map((c) => {
                    const summary = summarizeChart(c, { includeData: !!args.data });
                    return { ...summary, ...designNotes({ json: input.spec, spec: c.spec, chart: c.chart, controls: summary.controls }) };
                });
                const answered = steps.length && charts[0] ? await answer(charts[0], steps, warnings, summaries[0].controls.map((k) => k.name), summaries[0].controls.filter((k) => k.gesture === 'commit').map((k) => k.name)) : null;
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
                next: answered ? 'the final rows below are what this answer produces.' : build ? 'answer it yourself with steps, then write it into the page.' : 'ask the person with ask_with_visual, or answer it yourself with steps.',
                again: 'check_spec',
            });
            const lines = [rep.text];
            if (input.specId) lines.push(specIdLine(input.specId));
            const widgetType = input.spec && input.spec.widget && input.spec.widget.type;
            const lib = (await getRuntime()).E;
            const ownUi = !!(widgetType && lib.widgets && lib.widgets[widgetType] && lib.widgets[widgetType].ui);
            if (r.ok) lines.push('', ...editLines(summaries, ownUi, widgetType));
            if (r.ok && summaries.length > 0 && summaries[0].stageLabel) lines.push(`Starts at stage ${summaries[0].stage} (${summaries[0].stageLabel}).`);
            if (args.data) for (const [i, s] of summaries.entries()) {
                const which = summaries.length > 1 ? ` (chart ${i})` : '';
                lines.push('', `Rows${which}: ${rowsText(s.data)}`, `Schema${which}: ${compact(s.schema)}`);
            }
            if (r.json) lines.push('', 'JSON form:', compact(r.json.length === 1 ? r.json[0].json : r.json.map((j) => j.json)));
            // A board widget's gestures are the library's: which of them the steps ran is not the agent's to cover.
            if (answered) lines.push(...stepLines(answered, { coverage: !ownUi }));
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
            // No structuredContent: a host that has it shows it in place of the text, and the
            // text is the whole answer (what to fix, the notes, each step). The same facts as
            // an object, for a program, ride in _meta.
            return {
                content,
                _meta: { 'elicitjs/check': { ok: rep.clean, ...(input.specId ? { specId: input.specId } : {}), edits: summaries.flatMap((s) => s.controls.map((k) => k.name)), ...(answered ? { final: answered.final } : {}) } },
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
                library: z.enum(['inline', 'file']).default('inline').describe('inline: one file (~650 KB). file: elicitjs.js and a short page that mounts the spec, to edit; needs no chart.'),
            }),
            annotations: writes('Export an ElicitJS chart as an HTML page'),
        },
        wrap(async (args) => {
            const { file, title, open, library } = args;
            const TESTED = 'The steps you ran in check_spec are the test of the gestures: the page mounts the same spec. Load the page once to see that it mounts; do not fake pointer events in it.';
            const ownPage = (spec) => `Your own page, beside elicitjs.js:\n\`\`\`html\n${pageTemplate(spec)}\`\`\`\n${TESTED}`;
            // library "file" and no chart: only the library, and the page to write around it.
            if (library === 'file' && args.spec == null && !args.specId && !(typeof args.code === 'string' && args.code.trim())) {
                const libFile = path.join(path.dirname(resolveOut(file || 'chart', '.html')), 'elicitjs.js');
                fs.writeFileSync(libFile, await libraryBundle('iife'));
                return { content: [{ type: 'text', text: `Wrote elicitjs ${libVersion()} to ${libFile}: a classic script that sets window.elicitjs (Elicit, compile, plot, edit, constraints, widgets, d3, …).\n\n${ownPage()}` }] };
            }
            const input = inputOf(args, { local });
            const check = await runSpec(input, {}, () => null);
            const extras = await extrasFor(programOf(input));
            // library "file" and a JSON spec: the file is the small page itself, to edit in place.
            const small = library === 'file' && input.spec != null;
            const html = small ? pageTemplate(input.spec, { whole: true }) : await buildPage(input, { title, extras, librarySrc: library === 'file' ? 'elicitjs.js' : null });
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
            if (small) {
                // The page as written; a long spec prints as a note, since the agent already has it.
                const specText = JSON.stringify(input.spec);
                const shown = specText.length > 1500 ? html.replace(/^  const spec = .*;$/m, `  const spec = { … };  // the spec you checked, ${specText.length.toLocaleString('en-US')} characters, is in the file`) : html;
                const text = `${rep.text}\n\nWrote ${out} and elicitjs.js (elicitjs ${libVersion()}, sets window.elicitjs) beside it. Edit the page in place; it is:\n\`\`\`html\n${shown}\`\`\`\n${TESTED}`;
                return { content: [{ type: 'text', text }] };
            }
            return { content: [{ type: 'text', text: `${rep.text}\n\n${json(details)}${libFile ? `\n\n${ownPage(input.spec)}` : ''}` }] };
        }),
    );
}

