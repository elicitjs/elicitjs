// docs.js — the documentation as a searchable corpus.
//
// The corpus is `assets/docs-index.json`, built from the docs repo by
// `npm run build:docs-index` and shipped with the package. Three kinds of document:
//   page     a section of a docs page (id: `marks/line#dashes`)
//   example  a live example's code, with its JSON form when it has one
//            (id: `example:marks/line/dashed-by-field`)
//   library  a section of the library's README / ARCHITECTURE / MARK_CONTRACTS
//            (id: `lib/ARCHITECTURE.md#...`)
// Search is a small TF-IDF over titles and bodies: no embeddings, no network.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_SITE } from './config.js';

export const INDEX_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'docs-index.json');

let corpus = null;

export function splitSections(markdown) {
    const parts = [];
    let current = { heading: null, lines: [] };
    let inFence = false;
    for (const line of markdown.split('\n')) {
        if (line.startsWith('```')) inFence = !inFence;
        const m = !inFence && /^(#{1,3})\s+(.*)$/.exec(line);
        if (m && (m[1].length === 2 || m[1].length === 3)) {
            if (current.lines.join('').trim() || current.heading) parts.push(current);
            const anchor = /\s*\{#([\w-]+)\}\s*$/.exec(m[2]);
            current = { heading: m[2].replace(/\s*\{#[\w-]+\}\s*$/, '').trim(), anchor: anchor ? anchor[1] : null, lines: [] };
        } else current.lines.push(line);
    }
    parts.push(current);
    return parts.map((p) => ({ heading: p.heading, anchor: p.anchor || (p.heading ? slug(p.heading) : null), body: p.lines.join('\n').trim() }));
}

export const slug = (s) => String(s || '').toLowerCase().replace(/[`'"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function tokenize(s) {
    const out = [];
    for (const raw of String(s).match(/[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*|\d+/g) || []) {
        const w = raw.toLowerCase();
        out.push(w);
        if (w.includes('.')) out.push(...w.split('.'));
        const camel = raw.split(/(?<=[a-z0-9])(?=[A-Z])/);
        if (camel.length > 1) out.push(...camel.map((c) => c.toLowerCase()));
    }
    return out;
}

function loadIndex() {
    try {
        return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
    } catch {
        return { pages: [], examples: [], library: [], links: {}, missing: true };
    }
}

function buildCorpus() {
    const index = loadIndex();
    const docs = [];
    const examples = new Map(index.examples.map((ex) => [ex.id, ex]));

    for (const page of index.pages) {
        for (const sec of splitSections(page.text)) {
            if (!sec.body && !sec.heading) continue;
            const body = sec.heading ? sec.body : sec.body.replace(/^#\s+.+$/m, '').trim();
            docs.push({
                id: sec.heading ? `${page.id}#${sec.anchor}` : page.id,
                kind: 'page',
                title: sec.heading ? `${page.title} › ${sec.heading}` : page.title,
                body,
                url: DOCS_SITE + page.route + (sec.heading ? `#${sec.anchor}` : ''),
            });
        }
    }
    for (const ex of examples.values()) {
        docs.push({
            id: ex.id,
            kind: 'example',
            title: ex.title || ex.id.replace(/^example:/, ''),
            body: `${ex.blurb || ''}\n${ex.code}`,
            url: ex.route ? DOCS_SITE + ex.route : null,
        });
    }
    for (const lib of index.library) {
        for (const sec of splitSections(lib.text)) {
            if (!sec.body) continue;
            docs.push({
                id: `lib/${lib.file}${sec.heading ? '#' + sec.anchor : ''}`,
                kind: 'library',
                title: `${lib.file}${sec.heading ? ' › ' + sec.heading : ''}`,
                body: sec.body,
                url: null,
            });
        }
    }

    const df = new Map();
    for (const d of docs) {
        d.titleTokens = tokenize(d.title);
        d.tokens = tokenize(d.body);
        d.tf = new Map();
        for (const t of d.tokens) d.tf.set(t, (d.tf.get(t) || 0) + 1);
        for (const t of new Set([...d.tokens, ...d.titleTokens])) df.set(t, (df.get(t) || 0) + 1);
    }
    return { index, docs, pages: index.pages, examples, df, N: docs.length };
}

export function getCorpus() {
    if (!corpus) corpus = buildCorpus();
    return corpus;
}

/** Keyword -> docs route, from the docs' generated API index. */
export function apiLinks() {
    return getCorpus().index.links || {};
}

function snippet(body, terms, len = 280) {
    const lower = body.toLowerCase();
    let at = -1;
    for (const t of terms) { at = lower.indexOf(t); if (at >= 0) break; }
    const start = Math.max(0, at < 0 ? 0 : at - 80);
    const s = body.slice(start, start + len).replace(/\s+/g, ' ').trim();
    return (start > 0 ? '…' : '') + s + (start + len < body.length ? '…' : '');
}

/**
 * @param {string} query
 * @param {{ kind?: 'all' | 'page' | 'example' | 'library', limit?: number }} opts
 */
export function search(query, { kind = 'all', limit = 8 } = {}) {
    const c = getCorpus();
    const terms = [...new Set(tokenize(query))];
    if (!terms.length) return [];
    const phrase = query.toLowerCase().trim();
    const scored = [];
    for (const d of c.docs) {
        if (kind !== 'all' && d.kind !== kind) continue;
        let score = 0, matched = 0;
        for (const t of terms) {
            const idf = Math.log(1 + c.N / (c.df.get(t) || 1));
            const tf = d.tf.get(t) || 0;
            const inTitle = d.titleTokens.includes(t);
            if (tf || inTitle) matched++;
            score += idf * ((tf ? 1 + Math.log(tf) : 0) + (inTitle ? 3 : 0));
        }
        if (!score) continue;
        score *= matched / terms.length; // favour documents that cover every term
        if (phrase.length > 3 && (d.title + ' ' + d.body).toLowerCase().includes(phrase)) score *= 1.5;
        score /= Math.pow(Math.max(40, d.tokens.length) / 40, 0.15); // mild length normalisation
        scored.push({ d, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map(({ d, score }) => ({
        id: d.id,
        kind: d.kind,
        title: d.title,
        score: Math.round(score * 100) / 100,
        url: d.url,
        snippet: snippet(d.body, terms),
    }));
}

/** Examples whose code calls a keyword, shortest first: the clearest demo. */
export function examplesUsing(name, limit = 3) {
    const c = getCorpus();
    const call = new RegExp(`(^|[^\\w.])${name.replace(/\./g, '\\.')}\\(`, 'm');
    const hits = [];
    for (const ex of c.examples.values()) if (call.test(ex.code)) hits.push(ex);
    hits.sort((a, b) => a.code.length - b.code.length);
    return hits.slice(0, limit);
}

/**
 * Read one document by id:
 *   `index`                          list every page
 *   `marks/line` or `/marks/line`    a whole page (optionally with example code inlined)
 *   `marks/line#dashes`              one section
 *   `example:marks/line/dashed-by-field`
 *   `lib/ARCHITECTURE.md` (or `#section`)
 */
export function readDoc(id, { inlineExamples = false } = {}) {
    const c = getCorpus();
    const raw = String(id).trim();
    if (raw === 'index' || raw === '' || raw === '/') {
        return {
            kind: 'index',
            text: [
                c.index.missing
                    ? 'The docs index is missing. Run `npm run build:docs-index -w elicitjs-mcp` at the repo root.'
                    : `Docs pages (${c.pages.length}), built ${c.index.builtAt} for elicitjs ${c.index.libraryVersion}. Read one with its id:`,
                ...c.pages.slice().sort((a, b) => a.id.localeCompare(b.id)).map((p) => `- ${p.id} — ${p.title}`),
                '',
                'Library docs:',
                ...c.index.library.map((l) => `- lib/${l.file}`),
                '',
                `Examples: ${c.examples.size} (ids look like example:marks/line/dashed-by-field; find them with elicitjs_docs).`,
            ].join('\n'),
        };
    }
    if (raw.startsWith('example:')) {
        const ex = c.examples.get(raw);
        if (!ex) return null;
        return { kind: 'example', id: ex.id, title: ex.title || null, blurb: ex.blurb || null, try: ex.try || null, page: ex.route, url: ex.route ? DOCS_SITE + ex.route : null, text: ex.code, json: ex.json || null };
    }
    if (raw.startsWith('lib/')) {
        const [file, section] = raw.slice(4).split('#');
        const lib = c.index.library.find((l) => l.file === file);
        if (!lib) return null;
        if (!section) return { kind: 'library', id: raw, text: lib.text };
        const sec = splitSections(lib.text).find((s) => s.anchor === section);
        return sec ? { kind: 'library', id: raw, text: `## ${sec.heading}\n\n${sec.body}` } : null;
    }
    const [pagePart, section] = raw.replace(/^https?:\/\/[^/]+\//, '').replace(/^\//, '').split('#');
    const page = c.pages.find((p) => p.id === (pagePart || 'index'));
    if (!page) return null;
    let text = page.text;
    if (section) {
        const sec = splitSections(page.text).find((s) => s.anchor === section || slug(s.heading) === section);
        if (!sec) return null;
        text = `## ${sec.heading}\n\n${sec.body}`;
    }
    if (inlineExamples) {
        text = text.replace(/\(id: (example:[^)]+)\)/g, (m, exId) => {
            const ex = c.examples.get(exId);
            return ex ? `(id: ${exId})\n\n\`\`\`js\n${ex.code.trim()}\n\`\`\`` : m;
        });
    }
    return { kind: 'page', id: page.id + (section ? '#' + section : ''), title: page.title, url: DOCS_SITE + page.route, text };
}
