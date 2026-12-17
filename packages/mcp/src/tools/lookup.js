// lookup.js — elicitjs_docs, one tool for everything a spec writer reads: the guide and its
// references, a namespace, a keyword or type, a docs page or example, or a search.
//
// One string in (or a list of up to six, each answered in its own section), resolved in this order:
//   "" / "guide"            SKILL.md (the same text the Skills extension serves)
//   "spec", "steps", …       a reference file of the skill
//   "widgets", "edit"       a namespace, listed with each keyword's options
//   "marks/line", "index"   a docs page, section, example or library doc
//                           (`example:<id>#full` prints an example's data unshortened)
//   "barY", "FieldSchema"   a keyword in full, or a type from types.d.ts
//   "dataset", "ui"         a docs page by its id, the last part of its id, or a word of its title
//   "The model"             a section of SKILL.md, by its whole heading
//   anything else           a search over the docs and examples
import { z } from 'zod';
import { getCatalog, resolveKeyword } from '../catalog.js';
import { search, readDoc, getCorpus, splitSections } from '../docs.js';
import { loadSkill, section } from '../skill.js';
import { listing, detail, typeWithParents, exampleBlock } from './keywords.js';
import { textResult, errorResult, wrap, readOnly, compact } from './shared.js';

const GUIDE = new Set(['', 'guide', 'skill', 'elicit', 'help']);
/** A docs page longer than this prints as an outline. */
const PAGE_LIMIT = 6000;
/** The most queries one call answers. */
export const MAX_QUERIES = 6;

/** Does this look like a docs id rather than a keyword or words? */
const docLike = (q) => q === 'index' || /^(example:|lib\/)/.test(q) || /^\/?[\w-]+\/[\w/-]*(#[\w-]+)?$/.test(q) || /^[\w-]+#[\w-]+$/.test(q);

/** A docs table (`<table className="api-table">…`) as markdown rows: the same cells in a third of the text. */
function tableText(html) {
    const cell = (s) => s.replace(/<code>([\s\S]*?)<\/code>/g, '`$1`').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
    const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t([hd])[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => ({ head: c[1] === 'h', text: cell(c[2]) })));
    const lines = [];
    for (const r of rows) {
        lines.push(`| ${r.map((c) => c.text).join(' | ')} |`);
        if (lines.length === 1 && r.every((c) => c.head)) lines.push(`|${' --- |'.repeat(r.length)}`);
    }
    return lines.join('\n');
}
const pageText = (text) => text
    .replace(/<div className="api-table-wrap">\s*(<table[\s\S]*?<\/table>)\s*<\/div>/g, (_m, t) => tableText(t))
    .replace(/<table[\s\S]*?<\/table>/g, (t) => tableText(t));

function docText(cat, doc, { full = false } = {}) {
    const head = [doc.title && `# ${doc.title}`, doc.url && `URL: ${doc.url}`, doc.blurb, doc.try && `What a person does on it: ${doc.try}`, doc.page && `Shown on: ${doc.page}`].filter(Boolean);
    if (doc.kind === 'example') {
        const parts = [...head, ''];
        if (doc.json) parts.push('JSON spec:', ...(full ? ['```json', compact(doc.json), '```'] : exampleBlock(cat, doc.id, doc.json)));
        else parts.push('No JSON form: this example stays in JavaScript.', '', '```js', doc.text.trim(), '```');
        return parts.join('\n');
    }
    const text = doc.kind === 'page' ? pageText(doc.text) : doc.text;
    const lead = doc.kind === 'page' ? [head[1]].filter(Boolean) : head;
    // A long page prints its opening and its sections by id: the reader asks for the ones it needs.
    if (doc.kind === 'page' && !full && !doc.id.includes('#') && text.length > PAGE_LIMIT) {
        const secs = splitSections(text);
        const named = secs.filter((sec) => sec.heading);
        if (named.length > 1) {
            const intro = secs[0].heading ? '' : secs[0].body;
            return [
                ...lead,
                intro.length > 1500 ? `${intro.slice(0, 1500)} …` : intro,
                `This page is ${text.length.toLocaleString('en-US')} characters. Its sections, each an id for elicitjs_docs (several in one call); "${doc.id}#full" prints the whole page:`,
                named.map((sec) => `- ${doc.id}#${sec.anchor}: ${sec.heading} (${sec.body.length.toLocaleString('en-US')})`).join('\n'),
            ].filter(Boolean).join('\n\n');
        }
    }
    return [...lead, text].join('\n\n');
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

/**
 * The docs page a one-word query names: its id (`dataset`), else the one page whose
 * id ends with it (`selection` for editing/selection), else the one page whose title
 * has it as a word (`stages` for "Probe & stages").
 */
function pageNamed(low) {
    if (!/^[a-z][\w-]*$/.test(low)) return null;
    const pages = getCorpus().pages;
    const exact = pages.find((p) => p.id === low);
    if (exact) return exact;
    const one = (list) => (list.length === 1 ? list[0] : null);
    return one(pages.filter((p) => p.id.split('/').at(-1) === low))
        || (low.length >= 4 ? one(pages.filter((p) => p.title.toLowerCase().split(/[^a-z0-9-]+/).includes(low))) : null);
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
        // `example:<id>#full` is the example with its data unshortened; `<page>#full` a long page in whole.
        const full = /#full$/.test(q);
        const doc = readDoc(full ? q.slice(0, -5) : q);
        if (doc) return { text: docText(cat, doc, { full }) };
    }

    // The plain keyword before its scoped namesakes: `move` is edit.move, then edit.geo.move.
    const matches = resolveKeyword(cat, q).sort((a, b) => (b.name === q) - (a.name === q));
    if (matches.length) return { text: matches.map((e) => detail(cat, e, 1)).join('\n\n---\n\n') };
    const type = typeWithParents(cat.typesDts, q);
    if (type.length) return { text: `// types.d.ts\n${type.join('\n\n')}` };

    const page = pageNamed(low);
    if (page) return { text: docText(cat, readDoc(page.id)) };

    // A section of the guide, else of the first reference that has it, by its whole heading.
    const part = [skill.body, ...Object.values(skill.references)].map((t) => section(t, q)).find(Boolean);
    if (part) return { text: part };

    const note = getCorpus().index.missing ? 'The docs index is missing; run `npm run build:docs-index -w elicitjs-mcp` at the repo root.\n\n' : '';
    const hits = search(q, { limit: 4 });
    if (!hits.length) return { text: `${note}Nothing matches "${q}". Try "guide", "index", a keyword such as "barY", or other words.`, error: true };
    const brief = (t) => (t.length > 170 ? `${t.slice(0, 170).replace(/\s+\S*$/, '')} …` : t);
    const lines = hits.map((h, i) => `${i + 1}. [${h.kind}] ${h.title}\n   id: ${h.id}\n   ${brief(h.snippet)}`);
    // The closest example prints when it is short; a long one is named, to ask for by id.
    const best = closestExample(hits);
    if (best) lines.push(compact(best.json).length <= 1200
        ? [`Closest example, ${best.id} (${best.title}). Start from it:`, ...exampleBlock(cat, best.id, best.json)].join('\n')
        : `Closest example: ${best.id} (${best.title}).`);
    return { text: note + `Search results for "${q}". elicitjs_docs an id to read it.\n\n` + lines.join('\n\n') };
}

/**
 * One query, or a list of up to six, each under `===== <query> =====` in order. In a
 * list, a query that finds nothing says so in its own section; the call still succeeds.
 * @param {string | string[]} q
 * @returns {Promise<{ text: string, error?: boolean }>}
 */
export async function lookupAll(q) {
    if (!Array.isArray(q)) return lookup(q);
    if (!q.length) return lookup('');
    const parts = [];
    for (const one of q.slice(0, MAX_QUERIES)) parts.push(`===== ${one} =====\n${(await lookup(one)).text}`);
    if (q.length > MAX_QUERIES) parts.push(`===== … =====\nOnly the first ${MAX_QUERIES} queries were answered. Ask for the rest in another call: ${q.slice(MAX_QUERIES).map((s) => `"${s}"`).join(', ')}.`);
    return { text: parts.join('\n\n') };
}

export function registerLookupTool(server) {
    server.registerTool(
        'elicitjs_docs',
        {
            title: 'Look up ElicitJS',
            description:
                'How to build an ElicitJS card, by name: "guide" (how to write a spec), a guide reference ("spec", "asking", "design", "steps"), a namespace ("widgets", "edit"), a keyword or type ("barY", "maintainSum", "FieldSchema"), a docs id ("index", "marks/line", "example:…"), or words to search ("allocate a budget"). Or a list of up to 6.',
            inputSchema: z.object({ q: z.union([z.string(), z.array(z.string())]) }),
            annotations: readOnly('Look up ElicitJS'),
        },
        wrap(async ({ q }) => {
            const r = await lookupAll(q);
            return r.error ? errorResult(r.text) : textResult(r.text);
        }),
    );
}
