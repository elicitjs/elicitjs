// docs.js — elicit_search_docs and elicit_read_doc, over the bundled docs index.
import { z } from 'zod';
import { search, readDoc, getCorpus } from '../docs.js';
import { textResult, errorResult, wrap, readOnly, json } from './shared.js';

export function registerDocsTools(server) {
    server.registerTool(
        'elicit_search_docs',
        {
            title: 'Search the ElicitJS docs',
            description:
                'Keyword search over the documentation pages (by section), the live examples (by title, blurb and code) and the library\'s README, ARCHITECTURE and MARK_CONTRACTS. Returns ids for elicit_read_doc. Search by what the chart should do ("you draw it", "allocate a budget", "confidence interval") or by keyword.',
            inputSchema: {
                query: z.string(),
                kind: z.enum(['all', 'page', 'example', 'library']).default('all'),
                limit: z.number().int().min(1).max(25).default(8),
            },
            annotations: readOnly('Search the ElicitJS docs'),
        },
        wrap(async ({ query, kind, limit }) => {
            const note = getCorpus().index.missing ? 'The docs index is missing; run `npm run build:docs-index -w elicitjs-mcp` at the repo root.\n\n' : '';
            const hits = search(query, { kind, limit });
            if (!hits.length) return textResult(`${note}No matches for "${query}".`);
            return textResult(note + hits.map((h, i) => `${i + 1}. [${h.kind}] ${h.title}\n   id: ${h.id}${h.url ? `\n   ${h.url}` : ''}\n   ${h.snippet}`).join('\n\n'));
        }),
    );

    server.registerTool(
        'elicit_read_doc',
        {
            title: 'Read an ElicitJS doc or example',
            description:
                'Read a docs page, one section, an example or a library doc. Ids: `index` (lists every page), `marks/line`, `marks/line#dashes`, `example:marks/line/dashed-by-field`, `lib/ARCHITECTURE.md`. An example comes as its JSON spec, and as code.',
            inputSchema: {
                id: z.string(),
                inlineExamples: z.boolean().default(false).describe('For a page or section: put each example\'s code where it is referenced.'),
            },
            annotations: readOnly('Read an ElicitJS doc or example'),
        },
        wrap(async ({ id, inlineExamples }) => {
            const doc = readDoc(id, { inlineExamples });
            if (!doc) return errorResult(`No doc with id "${id}". Use elicit_read_doc with id "index", or elicit_search_docs.`);
            const head = [doc.title && `# ${doc.title}`, doc.url && `URL: ${doc.url}`, doc.blurb && doc.blurb, doc.page && `Shown on: ${doc.page}`].filter(Boolean);
            if (doc.kind === 'example') {
                const parts = [...head, ''];
                if (doc.json) parts.push('JSON spec:', '```json', json(doc.json), '```', '');
                else parts.push('No JSON form: this example stays in JavaScript.', '');
                parts.push('Code:', '```js', doc.text.trim(), '```');
                return textResult(parts.join('\n'));
            }
            return textResult([...(doc.kind === 'page' ? [head[1]].filter(Boolean) : head), doc.text].join('\n\n'));
        }),
    );
}
