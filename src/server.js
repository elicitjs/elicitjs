// server.js — build the ElicitJS MCP server. src/cli.js connects it to a transport.
//
// `local: true` (the stdio default) adds what only makes sense on your own
// machine: `code` input, which runs JavaScript, and the tools that write files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readDoc, getCorpus } from './docs.js';
import { registerSkillTools } from './tools/skill.js';
import { registerKeywordTools } from './tools/keywords.js';
import { registerDocsTools } from './tools/docs.js';
import { registerSpecTools } from './tools/spec.js';
import { registerShowTool } from './tools/show.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));

export const INSTRUCTIONS = `ElicitJS draws charts whose gestures write back to data: a person drags, draws or clicks, and the rows change.

- Before the first spec, call elicit_skill once. It explains the JSON spec, the model and the workflow.
- Write specs as JSON. Check a keyword with elicit_keywords before you rely on an option.
- To put a chart in front of the person, call show with the spec when the host draws MCP App cards. It checks the spec itself, and what the person does comes back as context.
- Otherwise, or to test a spec yourself: run elicit_validate and fix everything it lists under "Fix", look with elicit_render, and answer the chart as a person would with elicit_simulate.
- The server keeps nothing between calls: pass the whole spec every time.`;

/**
 * @param {{ local?: boolean }} [options]
 */
export function createServer({ local = true } = {}) {
    const server = new McpServer({ name: 'elicitjs', version: pkg.version }, { instructions: INSTRUCTIONS });

    const skills = registerSkillTools(server);
    registerKeywordTools(server);
    registerDocsTools(server);
    registerSpecTools(server, { local });
    registerShowTool(server);

    // The skills as resources, for hosts that surface them.
    for (const [name, text] of Object.entries(skills)) {
        server.registerResource(
            `skill-${name}`,
            `elicitjs://skill/${name}`,
            {
                title: `ElicitJS skill: ${name}`,
                description: 'How to write ElicitJS specs. The same text as the elicit_skill tool.',
                mimeType: 'text/markdown',
                annotations: { audience: ['assistant'], priority: 1 },
            },
            async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text }] }),
        );
    }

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
        'author_elicit_chart',
        {
            title: 'Build an elicitation chart',
            description: 'Design, validate, look at and answer an ElicitJS chart for a question.',
            argsSchema: { goal: z.string().describe('What the person should tell you, and how. For example: "their forecast of unemployment for the next 5 years, by drawing a line".') },
        },
        ({ goal }) => ({
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'resource',
                        resource: { uri: 'elicitjs://skill/elicit', mimeType: 'text/markdown', text: skills.elicit },
                    },
                },
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: `Build an ElicitJS chart for this goal: ${goal}

Write it as a JSON spec, following the skill above. Run elicit_validate until it has nothing to fix, look at it with elicit_render, and answer it with elicit_simulate to check the rows come out in the shape the goal needs. Then give me the final spec and the shape of the rows an answer produces.`,
                    },
                },
            ],
        }),
    );

    return server;
}
