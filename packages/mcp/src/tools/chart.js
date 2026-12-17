// chart.js — the tools around a chart on screen, by chartId (src/charts.js).
//
//   read_chart    the model reads the chart as it is now: the person's rows, or its own
//   update_chart  the model writes rows, or asks the card for a display mode
//   card_sync     app-only: the card sends the person's rows and picks up the model's
import { z } from 'zod';
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { exchange } from 'elicitjs/agent';
import { runSpec, summarizeChart, clone } from '../runtime.js';
import { designNotes } from '../design.js';
import { changes } from '../../ui/src/readback.js';
import { DISPLAY_MODES, StaleWrite } from '../charts.js';
import { wrap, readOnly, writes, errorResult, rowsText } from './shared.js';
import { cardResult } from './show.js';

/** The most changes a read lists one by one. */
const CHANGES_LIMIT = 40;

const WHO = { seed: 'nobody has changed it yet: these are the seed rows', person: 'last changed by the person', model: 'last changed by you' };

/** @param {import('../charts.js').Chart} c */
function name(c) {
    return `${c.title ? `"${c.title}" ` : ''}(chart ${c.chartId}${c.specId ? `, spec ${c.specId}` : ''})`;
}

/** The chart as the model reads it: who changed it, what changed from the seed, and all its rows. */
function readText(c) {
    const lines = [`${name(c)}: rev ${c.rev}, ${WHO[c.by]}.${c.submittedRev === c.rev ? ' The person pressed Submit on these rows.' : ''}`];
    // No card has reached the server: the host may not run the card's calls, so the
    // rows here can be older than the card. Its context update, where the host sends one, is newer.
    if (!c.synced) lines.push('No card has synced this chart yet, so the person may have changed it since. If a readback from the card came with their message ("The person is answering…" or "pressed Submit"), it is newer than these rows: answer from it.');
    if (c.replaced) lines.push(`The person changed it after your update (rev ${c.replaced}), so that update is not on it now.`);
    const list = c.rev ? changes(c.seed, c.data, c.card.keys || {}) : [];
    if (list.length) {
        lines.push(`Changes from the starting rows (${list.length}):`, ...list.slice(0, CHANGES_LIMIT).map((l) => `- ${l}`));
        if (list.length > CHANGES_LIMIT) lines.push(`- … and ${list.length - CHANGES_LIMIT} more.`);
    } else if (c.rev) {
        lines.push('The rows are as they started.');
    }
    if (c.stage != null) lines.push(`Stage: ${c.stage}.`);
    lines.push(`Data: ${rowsText(c.data)}`);
    lines.push(`To change it, call update_chart with chartId "${c.chartId}", rev ${c.rev} and the whole data.`);
    return lines.join('\n');
}

const stateOf = (c) => ({ chartId: c.chartId, rev: c.rev, by: c.by, submitted: c.submittedRev === c.rev, data: c.data, ...(c.stage != null ? { stage: c.stage } : {}) });

/** @param {any} server @param {ReturnType<import('../charts.js').createChartStore>} charts */
export function registerChartTools(server, charts) {
    server.registerTool(
        'read_chart',
        {
            title: 'Read an ElicitJS chart',
            description: 'The chart as it is now: what the person changed from the seed, and all its rows. Call it before you answer anything about a chart: the person may change it at any time, with or without Submit. Without chartId, lists the latest charts.',
            inputSchema: z.object({ chartId: z.string().optional() }),
            annotations: readOnly('Read an ElicitJS chart'),
        },
        wrap(async ({ chartId }) => {
            if (!chartId) {
                const all = charts.list().slice(0, 10);
                if (!all.length) return { content: [{ type: 'text', text: 'No charts yet: ask_with_visual draws one.' }], structuredContent: { charts: [] } };
                const text = ['The latest charts, newest first:', ...all.map((c) => `- ${name(c)}: rev ${c.rev}, ${WHO[c.by]}`)].join('\n');
                return { content: [{ type: 'text', text }], structuredContent: { charts: all.map((c) => ({ chartId: c.chartId, title: c.title, rev: c.rev, by: c.by })) } };
            }
            const c = charts.read(chartId);
            return { content: [{ type: 'text', text: readText(c) }], structuredContent: stateOf(c) };
        }),
    );

    server.registerTool(
        'update_chart',
        {
            title: 'Change an ElicitJS chart',
            description: 'Write rows (data) or delta ops ([{ op: "add"|"set"|"remove", ... } | { control, index, set }]) with the rev read_chart gave; the card picks them up within seconds. Stale rev is refused with the person\'s rows. Or set display (inline, fullscreen, pip).',
            inputSchema: z.object({
                chartId: z.string(),
                data: z.any().optional(),
                ops: z.array(z.record(z.string(), z.any())).optional(),
                rev: z.number().int().optional(),
                display: z.enum(DISPLAY_MODES).optional(),
            }),
            annotations: writes('Change an ElicitJS chart'),
        },
        wrap(async ({ chartId, data, ops, rev, display }) => {
            if (data === undefined && !ops && !display) return errorResult('Send data or ops (with rev), display, or both.');
            if (data !== undefined && ops) return errorResult('Send either data or ops, not both.');
            let c = charts.get(chartId);
            const hasWrite = data !== undefined || (Array.isArray(ops) && ops.length > 0);
            if (hasWrite) {
                if (rev == null) return errorResult(`Send the rev you read with the data. ${readText(charts.read(chartId))}`);
                if (rev !== c.rev) {
                    c = charts.read(chartId);
                    return { ...errorResult(`Nothing was written: the chart changed since rev ${rev}. Make your change on these rows and send rev ${c.rev}.\n${readText(c)}`), structuredContent: stateOf(c) };
                }
                // Check whole rows via setData, or apply delta ops through exchange(chart).
                const r = await runSpec({ spec: c.spec }, {}, ({ charts: mounted, warnings }) => {
                    const chart = mounted[0] && mounted[0].chart;
                    if (!chart) return { problems: ['The chart could not be drawn to check the rows.'] };
                    const before = warnings.length;
                    if (ops) {
                        if (c.rev && c.data !== undefined) chart.setData(c.data);
                        if (c.stage != null) chart.setStage(c.stage);
                        const ex = exchange(chart);
                        const applied = ex.apply(ops, { actor: 'agent' });
                        ex.destroy();
                        const opProblems = [
                            ...applied.errors,
                            ...applied.warnings.map((w) => `[elicit] ${w.code}${w.path ? ` at ${w.path}` : ''}: ${w.message}`),
                        ];
                        if (opProblems.length) return { problems: opProblems };
                    } else {
                        try {
                            chart.setData(data);
                        } catch (e) {
                            return { problems: [`setData threw: ${e.message}`] };
                        }
                    }
                    // The chart's own rules, such as a maintainSum total, which setData doesn't apply.
                    const { fix } = designNotes({ json: c.spec, spec: mounted[0].spec, chart, controls: summarizeChart(mounted[0], { includeData: false }).controls, card: true });
                    const rules = fix.map((f) => f.replace(/^The starting /, 'The ').replace(/the first drag will (?:jump the other values|be refused or cut)\. Seed values/, 'send values'));
                    return { problems: [...warnings.slice(before), ...rules], data: clone(chart.getData()) };
                });
                const problems = [...r.errors, ...((r.result && r.result.problems) || [])];
                if (problems.length) return errorResult(`Nothing was written. Fix these, then call update_chart again:\n${problems.map((p) => `✗ ${p}`).join('\n')}`);
                try {
                    c = charts.write(chartId, { rev, data: r.result.data });
                } catch (e) {
                    // The person's card wrote while the rows were checked.
                    if (!(e instanceof StaleWrite)) throw e;
                    c = charts.read(chartId);
                    return { ...errorResult(`Nothing was written: the person changed the chart just now. Make your change on these rows and send rev ${c.rev}.\n${readText(c)}`), structuredContent: stateOf(c) };
                }
            }
            if (display) c = charts.write(chartId, { display });
            const lines = [];
            if (hasWrite) {
                lines.push(c.synced
                    ? `Chart ${c.chartId} is at rev ${c.rev}. The card on screen shows your rows within a few seconds, and Undo there takes them back. If the person may not see the card (far up the chat, or closed), draw it again with ask_with_visual and chartId "${c.chartId}".`
                    : `Chart ${c.chartId} is at rev ${c.rev}. No card has synced this chart, so the one on screen may not show your rows: draw it again with ask_with_visual and chartId "${c.chartId}".`);
            }
            if (display) lines.push(`Asked the card to show ${display === 'pip' ? 'as pip' : display}. The host decides, and only a card still open acts on it.`);
            return { content: [{ type: 'text', text: lines.join('\n') }], structuredContent: stateOf(c) };
        }),
    );

    // App-only: hidden from the model. The card calls it after the person's changes,
    // and every few seconds to pick up the model's.
    registerAppTool(
        server,
        'card_sync',
        {
            description: 'The card\'s own call, hidden from the model.',
            inputSchema: z.object({
                chartId: z.string().optional(),
                rev: z.number().int().optional(),
                data: z.any().optional(),
                stage: z.number().int().nullable().optional(),
                submitted: z.boolean().optional(),
                seen: z.number().int().optional(),
                input: z.any().optional(),
            }),
            _meta: { ui: { visibility: ['app'] } },
        },
        wrap(async ({ chartId, rev = 0, data, stage, submitted, seen, input }) => {
            if (!chartId) {
                const c = input !== undefined ? charts.byInput(input) : null;
                if (!c) return errorResult('No chart was opened with these arguments.');
                return cardResult(c, { text: name(c), patched: true });
            }
            const out = charts.sync(chartId, { rev, data, stage, submitted, seen });
            return { content: [{ type: 'text', text: `rev ${out.rev}` }], structuredContent: out };
        }),
    );
}
