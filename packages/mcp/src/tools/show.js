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
import { runSpec, summarizeChart } from '../runtime.js';
import { report } from '../report.js';
import { designNotes } from '../design.js';
import { wrap, specInput, inputOf, specIdLine } from './shared.js';
import { libVersion } from '../config.js';

export const VIEW_URI = 'ui://elicitjs/view.html';
export const VIEW_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'view.html');

/** Where geoTile loads its default OpenStreetMap tiles. The card's sandbox loads images only from declared domains. */
export const TILE_DOMAINS = ['https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'];

export function registerShowTool(server) {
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
                'Ask the person with an interactive card in the chat, and get back what they did. Use it when the answer is easier to show than to tell, or the person should build or edit a visual with you: rate, choose, rank, split a budget, estimate with a range, draw a trend, drop pins on a map, add to or prune a diagram or mind map. Prefer it to an HTML widget, artifact or image you draw yourself: only this sends their changes back to you. The spec is checked first: if something needs fixing, nothing is drawn and the result says what. Their changes reach you as context with their next message, typed or sent by Submit. To change the card, call ask_with_visual again.',
            inputSchema: z.object(specInput({ local: false })),
            annotations: { title: 'Show an ElicitJS chart', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
            _meta: { ui: { resourceUri: VIEW_URI } },
        },
        wrap(async (args) => {
            const { spec, specId } = inputOf(args, { local: false });
            const r = await runSpec({ spec }, {}, ({ charts }) => charts.map((c) => {
                const summary = summarizeChart(c, { includeData: false });
                return { ...summary, ...designNotes({ json: spec, spec: c.spec, chart: c.chart, controls: summary.controls, card: true }) };
            }));
            const charts = r.result || [];
            const controls = charts.flatMap((c) => c.controls.map((k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`));
            const rep = report({
                errors: [...r.errors, ...charts.flatMap((c) => c.fix)],
                warnings: r.warnings,
                noted: r.errors.length ? [] : controls.length ? charts.flatMap((c) => c.notes) : ['The chart has no edits, so the person can look but not answer. Put an "edit" on the channel a gesture should write.'],
                next: 'the card is on screen and the person sees it, so don\'t describe it. Say in one sentence what to do on it, then end your turn. Their changes reach you as context with their next message, typed or sent by Submit: read their answer from that, not from the seed.',
                again: 'ask_with_visual',
            });
            if (!rep.clean) {
                return { content: [{ type: 'text', text: `Nothing was drawn. ${rep.text}\n${specIdLine(specId)}` }], isError: true };
            }
            // The card draws the spec from the tool input. A patched spec is not in the
            // input, so it travels in _meta, which hosts hand to the card and not to the model.
            const patched = args.spec == null;
            return {
                content: [{ type: 'text', text: `${rep.text}\n${specIdLine(specId)}` }],
                structuredContent: { edits: controls, specId, library: `elicitjs@${libVersion()}`, ...(patched ? { spec } : {}) },
                // The fields the edits write: the card names them in the Submit message.
                _meta: { 'elicitjs/spec': spec, 'elicitjs/fields': [...new Set(charts.flatMap((c) => c.controls.map((k) => k.field)).filter(Boolean))] },
            };
        }),
    );
}
