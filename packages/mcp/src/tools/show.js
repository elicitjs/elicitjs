// show.js — ask_with_visual: put a chart on screen as an MCP App card the person can answer.
//
// The server checks the spec the way `check_spec` does. A spec with something
// to fix draws nothing: the result is an error that lists it. Otherwise the card
// (ui/, built into assets/view.html) draws the chart, and every change the person
// makes reaches the model as context.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { repairSpec, validateSpec } from 'elicitjs/agent';
import { runSpec, summarizeChart, clone } from '../runtime.js';
import { DISPLAY_MODES } from '../charts.js';
import { keep } from '../specs.js';
import { keyFields } from '../../ui/src/readback.js';
import { report } from '../report.js';
import { designNotes } from '../design.js';
import { wrap, specInput, inputOf, specIdLine } from './shared.js';
import { libVersion } from '../config.js';

export const VIEW_URI = 'ui://elicitjs/view.html';
export const VIEW_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'view.html');

/** Where geoTile loads its default OpenStreetMap tiles. The card's sandbox loads images only from declared domains. */
export const TILE_DOMAINS = ['https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'];

const TITLE = (spec) => (spec && (spec.title
    || (Array.isArray(spec.charts) && (spec.charts.find((c) => c && c.title) || {}).title)
    || (spec.widget && spec.widget.question))) || null;

/**
 * What the card needs to draw a chart: the result of `ask_with_visual`, and of
 * `card_sync` when a host sent the card no result. The spec travels in `_meta`,
 * which hosts hand to the card and not to the model.
 * @param {import('../charts.js').Chart} c
 * @param {{ text: string, patched: boolean }} o
 */
export function cardResult(c, { text, patched }) {
    return {
        content: [{ type: 'text', text }],
        structuredContent: { edits: c.card.edits || [], chartId: c.chartId, specId: c.specId, library: `elicitjs@${libVersion()}`, ...(patched ? { spec: c.spec } : {}) },
        _meta: {
            'elicitjs/spec': c.spec,
            // The fields the edits write: the card names them in the Submit message.
            'elicitjs/fields': c.card.fields || [],
            // Where the chart is: the card draws these rows, not the spec's, once anyone changed them.
            'elicitjs/chart': { chartId: c.chartId, rev: c.rev, ...(c.rev ? { data: c.data, stage: c.stage } : {}), display: c.display },
        },
    };
}

/** @param {any} server @param {ReturnType<import('../charts.js').createChartStore>} charts */
export function registerShowTool(server, charts) {
    registerAppResource(
        server,
        'ElicitJS chart',
        VIEW_URI,
        { description: 'The card that draws an ElicitJS chart for the person to answer.' },
        async () => {
            if (!fs.existsSync(VIEW_FILE)) throw new Error('The card is not built. Run `npm run build:ui -w elicitjs-mcp` at the repo root.');
            return {
                contents: [{
                    uri: VIEW_URI,
                    mimeType: RESOURCE_MIME_TYPE,
                    text: fs.readFileSync(VIEW_FILE, 'utf8'),
                    _meta: { ui: { csp: { resourceDomains: TILE_DOMAINS } } },
                }],
            };
        },
    );

    registerAppTool(
        server,
        'ask_with_visual',
        {
            title: 'Show an ElicitJS chart',
            description:
                'Ask the person with an interactive card in the chat, or build or edit a visual with them: rate, choose, rank, split a budget, estimate with a range, draw a trend, drop pins on a map, add to or prune a diagram, plan or mind map. Prefer it to an HTML widget, artifact or image you draw yourself: only this sends their changes back to you. The spec is checked first: if something needs fixing, nothing is drawn and the result says what. The result names the chart\'s chartId: read what they did with read_chart, change its data with update_chart. With chartId, draws that chart again with its current rows (and a new spec, if you send one).',
            inputSchema: z.object({
                ...specInput({ local: false }),
                chartId: z.string().optional().describe('Draw this chart again with its current rows; add spec or specId to change its look.'),
                display: z.enum(DISPLAY_MODES).optional().describe('Ask the host for inline, fullscreen or pip (floating).'),
            }),
            annotations: { title: 'Show an ElicitJS chart', readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
            _meta: { ui: { resourceUri: VIEW_URI } },
        },
        wrap(async (args) => {
            const again = args.chartId ? charts.get(args.chartId) : null;
            // A chart drawn again keeps its spec unless the call sends one.
            let { spec, specId } = again && args.spec == null && args.specId == null
                ? { spec: again.spec, specId: again.specId }
                : inputOf(args, { local: false });
            // Apply unambiguous lossless structural repairs so small LLM slips draw on the first try.
            const repaired = repairSpec(spec, { lossy: false });
            const repairNotes = repaired.repairs.map((item) => `Normalized before drawing (${item.path}): ${item.message}`);
            if (repaired.repairs.length) {
                spec = repaired.spec;
                specId = keep(spec);
            }
            // Collect all hard compile/structural errors in one pass before mounting jsdom.
            const precheck = validateSpec(spec, { card: true });
            const hardErrors = precheck.errors
                .filter((e) => e.code !== 'design-check')
                .map((e) => `[elicit] ${e.code} at ${e.path}: ${e.message}${e.hint ? ` ${e.hint}` : ''}`);
            if (hardErrors.length) {
                const rep = report({
                    errors: hardErrors,
                    warnings: precheck.warnings.map((w) => `[elicit] ${w.code} at ${w.path}: ${w.message}${w.hint ? ` ${w.hint}` : ''}`),
                    noted: repairNotes,
                    next: '',
                    again: 'ask_with_visual',
                });
                return { content: [{ type: 'text', text: `Nothing was drawn. ${rep.text}\n${specIdLine(specId)}` }], isError: true };
            }
            const r = await runSpec({ spec }, {}, ({ charts: mounted }) => mounted.map((c) => {
                const summary = summarizeChart(c, { includeData: false });
                return {
                    ...summary,
                    seed: clone(c.chart.getData()),
                    keys: keyFields(c.chart.getSchema()),
                    ...designNotes({ json: spec, spec: c.spec, chart: c.chart, controls: summary.controls, card: true }),
                };
            }));
            const drawn = r.result || [];
            const controls = drawn.flatMap((c) => c.controls.map((k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`));
            const rep = report({
                errors: [...r.errors, ...drawn.flatMap((c) => c.fix)],
                warnings: r.warnings,
                noted: r.errors.length
                    ? repairNotes
                    : controls.length
                        ? [...repairNotes, ...drawn.flatMap((c) => c.notes)]
                        : [...repairNotes, 'The chart has no edits, so the person can look but not answer. Put an "edit" on the channel a gesture should write.'],
                next: 'the card is on screen and the person sees it, so don\'t describe it. Say in one sentence what to do on it, then end your turn. They may answer with Submit or by typing, and may change the card at any time: read it with read_chart before you answer about it, not from the seed.',
                again: 'ask_with_visual',
            });
            if (!rep.clean) {
                return { content: [{ type: 'text', text: `Nothing was drawn. ${rep.text}\n${specIdLine(specId)}` }], isError: true };
            }
            let c = charts.open({
                chartId: again ? again.chartId : undefined,
                spec, specId, title: TITLE(spec),
                seed: drawn[0] ? drawn[0].seed : null,
                // The stage only matters on a chart with stages.
                stage: drawn[0] && (spec.stages || spec.stageLabels) ? drawn[0].stage ?? null : null,
                card: { edits: controls, keys: drawn[0] ? drawn[0].keys : {}, fields: [...new Set(drawn.flatMap((d) => d.controls.map((k) => k.field)).filter(Boolean))] },
                input: args,
            });
            if (args.display) c = charts.write(c.chartId, { display: args.display });
            const lines = [
                rep.text,
                `chartId: ${c.chartId}${again && c.rev ? ` (drawn with its rows at rev ${c.rev})` : ''}`,
                specIdLine(specId),
            ];
            // The card draws the spec from the tool input. A patched or repaired spec, or a chart's own,
            // is not in the input, so it travels in _meta too.
            return cardResult(c, { text: lines.join('\n'), patched: args.spec == null || repaired.repairs.length > 0 });
        }),
    );
}
