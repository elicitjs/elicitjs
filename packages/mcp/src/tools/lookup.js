// lookup.js — elicitjs_docs, one tool for everything a spec writer reads: the guide and its
// references, a namespace, a keyword or type, a docs page or example, or a search.
//
// One string in, resolved in this order:
//   "" / "guide"            SKILL.md (the same text the Skills extension serves)
//   "spec", "steps", …       a reference file of the skill
//   "widgets", "edit"       a namespace, listed with each keyword's options
//   "marks/line", "index"   a docs page, section, example or library doc
//   "barY", "FieldSchema"   a keyword in full, or a type from types.d.ts
//   "The model"             a section of SKILL.md
//   anything else           a search over the docs and examples
import { z } from 'zod';
import { getCatalog, resolveKeyword } from '../catalog.js';
import { search, readDoc, getCorpus } from '../docs.js';
import { loadSkill, section } from '../skill.js';
import { listing, detail, typeWithParents } from './keywords.js';
import { textResult, errorResult, wrap, readOnly, compact } from './shared.js';

const GUIDE = new Set(['', 'guide', 'skill', 'elicit', 'help']);

/** Does this look like a docs id rather than a keyword or words? */
const docLike = (q) => q === 'index' || /^(example:|lib\/)/.test(q) || /^\/?[\w-]+\/[\w/-]*(#[\w-]+)?$/.test(q) || /^[\w-]+#[\w-]+$/.test(q);

function docText(doc) {
    const head = [doc.title && `# ${doc.title}`, doc.url && `URL: ${doc.url}`, doc.blurb, doc.page && `Shown on: ${doc.page}`].filter(Boolean);
    if (doc.kind === 'example') {
        const parts = [...head, ''];
        if (doc.json) parts.push('JSON spec:', '```json', compact(doc.json), '```');
        else parts.push('No JSON form: this example stays in JavaScript.', '', '```js', doc.text.trim(), '```');
        return parts.join('\n');
    }
    return [...(doc.kind === 'page' ? [head[1]].filter(Boolean) : head), doc.text].join('\n\n');
}

/**
 * The example a search points to: the first example hit among the top three, or
 * the first example a top page section shows. Only one chart with a JSON form
 * that needs no named function, so ask_with_visual can draw it as it stands.
 */
function closestExample(hits) {
    const usable = (id) => {
        const ex = getCorpus().examples.get(id);
        return ex && ex.json && !Array.isArray(ex.json) && !JSON.stringify(ex.json).includes('"fn"') ? { id, title: ex.title || id, json: ex.json } : null;
    };
    for (const h of hits.slice(0, 3)) {
        if (h.kind === 'example') {
            const ex = usable(h.id);
            if (ex) return ex;
        } else if (h.kind === 'page') {
            const doc = readDoc(h.id);
            for (const m of (doc && doc.text ? doc.text.matchAll(/\(id: (example:[^)\s]+)\)/g) : [])) {
                const ex = usable(m[1]);
                if (ex) return ex;
            }
        }
    }
    return null;
}

/** @returns {Promise<{ text: string, error?: boolean }>} */
export async function lookup(query) {
    const q = String(query ?? '').trim();
    const low = q.toLowerCase();
    const skill = loadSkill();
    if (GUIDE.has(low)) return { text: skill.body };
    if (skill.references[low]) return { text: skill.references[low] };

    const cat = await getCatalog();
    const ns = cat.namespaces.find((n) => n.name.toLowerCase() === low || n.name.toLowerCase() === low.replace(/^namespace:?\s*/, ''));
    if (ns) return { text: listing(cat, ns.name) };

    if (docLike(q)) {
        const doc = readDoc(q);
        if (doc) return { text: docText(doc) };
    }

    const matches = resolveKeyword(cat, q);
    if (matches.length) return { text: matches.map((e) => detail(cat, e, 1)).join('\n\n---\n\n') };
    const type = typeWithParents(cat.typesDts, q);
    if (type.length) return { text: `// types.d.ts\n${type.join('\n\n')}` };

    // A section of the guide, else of the first reference that has it.
    const part = [skill.body, ...Object.values(skill.references)].map((t) => section(t, q)).find(Boolean);
    if (part) return { text: part };

    const note = getCorpus().index.missing ? 'The docs index is missing; run `npm run build:docs-index -w elicitjs-mcp` at the repo root.\n\n' : '';
    const hits = search(q, { limit: 6 });
    if (!hits.length) return { text: `${note}Nothing matches "${q}". Try "guide", "index", a keyword such as "barY", or other words.`, error: true };
    const lines = hits.map((h, i) => `${i + 1}. [${h.kind}] ${h.title}\n   id: ${h.id}\n   ${h.snippet}`);
    const best = closestExample(hits);
    if (best) lines.push(`Closest example, ${best.id} (${best.title}). Start from it:\n\`\`\`json\n${compact(best.json)}\n\`\`\``);
    return { text: note + `Search results for "${q}". elicitjs_docs an id to read it.\n\n` + lines.join('\n\n') };
}

export function registerLookupTool(server) {
    server.registerTool(
        'elicitjs_docs',
        {
            title: 'Look up ElicitJS',
            description:
                'How to build an ElicitJS card, by one string: "guide" (how to write a spec), a guide reference ("spec", "asking", "design", "steps"), a namespace ("widgets", "edit"), a keyword or type ("barY", "line.draw", "maintainSum", "FieldSchema"), a docs id ("index", "marks/line", "example:…"), or words to search ("allocate a budget").',
            inputSchema: z.object({ q: z.string() }),
            annotations: readOnly('Look up ElicitJS'),
        },
        wrap(async ({ q }) => {
            const r = await lookup(q);
            return r.error ? errorResult(r.text) : textResult(r.text);
        }),
    );
}
