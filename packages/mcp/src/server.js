// server.js — build the ElicitJS MCP server. src/cli.js serves it over stdio.
//
// `local: true` (the stdio default) adds what only makes sense on your own
// machine: `code` input, which runs JavaScript, and the tool that writes files.
//
// `mode` picks the job, and with it the tools, the instructions and the name:
//   chat   'elicitjs': ask the person in a chat host. ask_with_visual, read_chart,
//          update_chart (and the card's own card_sync), elicitjs_docs.
//   build  'elicitjs-build': an agent writes ElicitJS into an app. elicitjs_docs,
//          check_spec, export_html; the instructions point to references/build.md.
//   all    'elicitjs': every tool, for development and testing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/server';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { readDoc, getCorpus } from './docs.js';
import { SKILLS_DIR, SKILL_URI, loadSkill } from './skill.js';
import { widgetRecipes, boardRecipes, WIDGET_COMMON } from './recipes.js';
import { libVersion } from './config.js';
import { registerLookupTool } from './tools/lookup.js';
import { registerSpecTools } from './tools/spec.js';
import { registerShowTool } from './tools/show.js';
import { registerChartTools } from './tools/chart.js';
import { createChartStore } from './charts.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));

/** The skills folder as an MCP Skills catalog (SEP-2640): skill://elicitjs/elicit/…. */
const skills = await loadSkills(SKILLS_DIR, { prefix: 'elicitjs', strict: true });

export const MODES = ['chat', 'build', 'all'];

// Choose first, by the answer's shape; a board's data and answer rows are one lookup away.
const WIDGETS = () => [
    'Choose by the shape of the answer:',
    '1. One value, choice, rating, range or split: a question widget under "widget"; keys beside it, such as "caption", override its own:',
    '{ "widget": { "type": "slider", "question": "How likely is rain tomorrow?", "domain": [0, 100], "value": 40 } }',
    `Every widget takes ${WIDGET_COMMON.join(', ')}; "value" seeds the answer.`,
    ...widgetRecipes().map((l) => `- ${l}`),
    '2. Something the person builds: a board widget, with its own controls. Read elicitjs_docs "<name>" first for its data and its answer\'s tables.',
    ...boardRecipes().map((l) => `- ${l}`),
    `3. Anything else: marks. Load the skill (${SKILL_URI}, or elicitjs_docs "guide") for what ElicitJS draws, with an example each; elicitjs_docs "design" to invent a technique. elicitjs_docs also takes a keyword, a docs id or words.`,
];
const SKILL_LINE = `load the skill (${SKILL_URI}, or elicitjs_docs "guide"): it lists what ElicitJS draws, from faces, gauges and pies to diagrams, sticky notes and maps, with an example for each. To invent a new technique or glyph, read elicitjs_docs "design". elicitjs_docs also takes a keyword, a docs id or words to search.`;
const CHECK_LINE = 'check_spec tests a spec headlessly: what to fix, the edit names, and with steps, what an answer does to the rows.';

/**
 * What every turn carries, per mode. The widget lines come from the library, so they stay current.
 * @param {'chat' | 'build' | 'all'} mode
 */
export function instructions(mode = 'all') {
    if (mode === 'build') {
        return [
            `These tools help you write ElicitJS (elicitjs ${libVersion() || ''}) into an app: interactive charts, diagrams and maps whose gestures write back to data, so the rows are the person's answer.`,
            '',
            'Read elicitjs_docs "build" first: install, mount, read and save the answer, and what JavaScript adds over a JSON spec. For the spec itself, ' + SKILL_LINE,
            CHECK_LINE + ' It takes the spec as JSON or as code. Run it before you write the file, and install the same elicitjs version in the project.',
            '',
            `Widgets (widgets.slider({ … }) in code, { "widget": { "type": "slider", … } } in JSON) take ${WIDGET_COMMON.join(', ')} and their own options:`,
            ...widgetRecipes().map((l) => `- ${l}`),
            'Board widgets, each with a UI preset (ui.attach(chart, widgets.kanban.ui(chart))); elicitjs_docs "<name>" gives the data and the tables the answer comes back as:',
            ...boardRecipes().map((l) => `- ${l}`),
        ].join('\n');
    }
    return [
        'Call ask_with_visual when the answer is easier to show than to tell, or the person should build or edit a visual with you. Ask one thing per card; elicitjs_docs "asking" matches the technique to the answer\'s shape. End your turn. They may change it at any time: call read_chart before you answer about it.',
        '',
        ...WIDGETS(),
        '',
        ...(mode === 'all' ? [CHECK_LINE] : []),
        'To change a spec, send its specId and a JSON patch, not the whole spec.',
    ].join('\n');
}

/**
 * @param {{ local?: boolean, mode?: 'chat' | 'build' | 'all' }} [options]
 */
export function createServer({ local = true, mode = 'all' } = {}) {
    if (!MODES.includes(mode)) throw new Error(`Unknown mode "${mode}". Modes: ${MODES.join(', ')}.`);
    const chat = mode === 'chat';
    const build = mode === 'build';
    const server = new McpServer({ name: build ? 'elicitjs-build' : 'elicitjs', version: pkg.version }, { instructions: instructions(mode) });

    if (!build) {
        // The charts on screen, shared by the card and the model, for this connection.
        const charts = createChartStore();
        registerShowTool(server, charts);
        registerChartTools(server, charts);
    }
    registerLookupTool(server);
    if (!chat) registerSpecTools(server, { local });
    skills.attach(server);

    server.registerResource(
        'docs',
        new ResourceTemplate('elicitjs://docs/{+id}', {
            list: async () => ({
                resources: getCorpus().pages.map((p) => ({ uri: `elicitjs://docs/${p.id}`, name: p.id, title: p.title, mimeType: 'text/markdown' })),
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
        'author_elicit_chart',
        {
            title: 'Ask with ElicitJS',
            description: chat
                ? 'Ask the person something with an interactive ElicitJS card: a chart, diagram or map they answer or edit.'
                : 'Design, test and answer an ElicitJS chart for a question.',
            argsSchema: z.object({ goal: z.string().describe('What to ask, and how. For example: "a diagram of why Vancouver is a great city that I can add reasons to and remove reasons from".') }),
        },
        ({ goal }) => ({
            messages: [
                {
                    role: 'user',
                    content: { type: 'resource', resource: { uri: SKILL_URI, mimeType: 'text/markdown', text: loadSkill().body } },
                },
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: chat
                            ? `Ask me this with an ElicitJS card, using ask_with_visual: ${goal}

Use a widget if one fits; otherwise write a JSON spec following the skill above. If it returns what to fix, fix it and call it again. Then wait for my changes on the card.`
                            : `Build an ElicitJS chart for this goal: ${goal}

Write it as a JSON spec, following the skill above. Run check_spec until it has nothing to fix, then run it with steps that answer it, to confirm the rows come out in the shape the goal needs. Then give me the final spec and the shape of the rows an answer produces.`,
                    },
                },
            ],
        }),
    );

    server.registerPrompt(
        'design_elicitation',
        {
            title: 'Design a new way to ask',
            description: 'Invent an ElicitJS technique or glyph for a question, composed from existing marks and gestures.',
            argsSchema: z.object({ goal: z.string().describe('What to ask. For example: "how my week went, as a glyph I can shape".') }),
        },
        ({ goal }) => {
            const { body, references } = loadSkill();
            return {
                messages: [
                    { role: 'user', content: { type: 'resource', resource: { uri: SKILL_URI, mimeType: 'text/markdown', text: body } } },
                    ...['principles', 'design', 'glyphs'].map((name) => ({
                        role: 'user',
                        content: { type: 'resource', resource: { uri: `skill://elicitjs/elicit/references/${name}.md`, mimeType: 'text/markdown', text: references[name] } },
                    })),
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: `Design a new ElicitJS technique to ask me this: ${goal}

Follow the design principles and steps above. Say in two or three sentences which fields you ask, the gesture for each and the metaphor, then ${build ? 'build it as a spec (JSON, or code where it needs JavaScript; see elicitjs_docs "build"), review it with check_spec (steps and a png render), and give me the spec and the shape of the rows an answer produces.' : `build it as a JSON spec${chat ? '' : ', review it with check_spec (steps and a png render)'} and ask me with ask_with_visual.`}`,
                        },
                    },
                ],
            };
        },
    );

    return server;
}
