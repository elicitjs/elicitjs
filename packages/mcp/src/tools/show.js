// show.js — put a chart on screen as an MCP App card the person can answer.
//
// The server checks the spec the way elicit_validate does. A spec with something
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
import { wrap } from './shared.js';

export const VIEW_URI = 'ui://elicitjs/view.html';
export const VIEW_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'view.html');

const SPEC = 'The whole JSON spec, as compile() takes it: { "width", "height", "data", "schema", "marks": [{ "type": "barY", "channels": { … } }], "constraints": [ … ], … }. Each factory call is an object with a "type". Call elicit_skill for the form.';

export function registerShowTool(server) {
    registerAppResource(
        server,
        'ElicitJS chart',
        VIEW_URI,
        { description: 'The card that draws an ElicitJS chart for the person to answer.' },
        async () => {
            if (!fs.existsSync(VIEW_FILE)) throw new Error('The card is not built. Run `npm run build:ui -w elicitjs-mcp` at the repo root.');
            return { contents: [{ uri: VIEW_URI, mimeType: RESOURCE_MIME_TYPE, text: fs.readFileSync(VIEW_FILE, 'utf8') }] };
        },
    );

    registerAppTool(
        server,
        'show',
        {
            title: 'Show an ElicitJS chart',
            description:
                'Put a chart on screen for the person to answer: pass the whole JSON spec. There is no need to validate first: show runs the same check. A spec with something to fix draws nothing and returns what to fix; fix it and call show again. Otherwise the card draws it live, and each change the person makes (a drag, a stroke, a click) comes back to you as context, with the rows that changed. Nothing is kept between calls: to change the chart, call show again with a new spec.',
            inputSchema: { spec: z.record(z.string(), z.any()).describe(SPEC) },
            annotations: { title: 'Show an ElicitJS chart', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
            _meta: { ui: { resourceUri: VIEW_URI } },
        },
        wrap(async ({ spec }) => {
            const r = await runSpec({ spec }, {}, ({ charts }) => charts.map((c) => summarizeChart(c, { includeData: false })));
            const charts = r.result || [];
            const controls = charts.flatMap((c) => c.controls.map((k) => `${k.name}${k.field ? ` (writes ${k.field})` : ''}`));
            const rep = report({
                errors: r.errors,
                warnings: r.warnings,
                noted: controls.length ? [] : ['The chart has no edits, so the person can look but not answer. Put an "edit" on the channel a gesture should write.'],
                next: 'the chart is on screen. The person\'s changes reach you as context; wait for them before you describe the answer.',
                again: 'show',
            });
            if (!rep.clean) {
                return { content: [{ type: 'text', text: `Nothing was drawn. ${rep.text}` }], isError: true };
            }
            return {
                content: [{ type: 'text', text: rep.text }],
                structuredContent: { spec, edits: controls },
            };
        }),
    );
}
