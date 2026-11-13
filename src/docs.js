// docs.js — the documentation as a searchable corpus.
//
// Three kinds of document:
//   page     a section of an elicitjs-docs MDX page (id: `marks/line#dashes`)
//   example  a live example's code, titled from the page that shows it
//            (id: `example:marks/line/dashed-by-field`)
//   library  a section of the library's own README / ARCHITECTURE / MARK_CONTRACTS
//            (id: `lib/ARCHITECTURE.md#...`)
// Built once, lazily. Search is a small TF-IDF over titles and bodies: no
// embeddings, no network, and good enough for keyword-dense API docs.
import fs from 'node:fs';
import path from 'node:path';
import { DOCS_PATH, LIB_PATH, DOCS_SITE, hasDocs } from './config.js';

let corpus = null;

const LIB_FILES = ['README.md', 'ARCHITECTURE.md', 'MARK_CONTRACTS.md'];
const LIB_READ_ONLY = ['CLAUDE.md'];

function walk(dir, test, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(p, test, out);
        else if (test(ent.name)) out.push(p);
    }
    return out;
}

/** Read a JSX string attribute: title="..." or title={"..."} or title={'...'}. */
function attr(tag, name) {
    const m = new RegExp(`${name}=(?:\\{\\s*("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')\\s*\\}|("(?:[^"\\\\]|\\\\.)*"))`).exec(tag);
    if (!m) return null;
    const s = m[1] || m[2];
    try { return JSON.parse(s.startsWith("'") ? '"' + s.slice(1, -1).replace(/"/g, '\\"') + '"' : s); } catch { return s.slice(1, -1); }
}

/** Replace every self-closing `<Name ... />`, skipping over `{...}` attribute
 *  bodies (which may hold JSX such as `<>…</>` that a regex would stop at). */
function replaceTags(text, name, fn) {
    let out = '', i = 0;
    const open = '<' + name;
    for (;;) {
        const at = text.indexOf(open, i);
        if (at < 0 || !/[\s/>]/.test(text[at + open.length] || '')) { out += text.slice(i, at < 0 ? undefined : at + open.length); if (at < 0) break; i = at + open.length; continue; }
        let depth = 0, j = at + open.length;
        for (; j < text.length; j++) {
            const ch = text[j];
            if (ch === '{') depth++;
            else if (ch === '}') depth--;
            else if (depth === 0 && ch === '/' && text[j + 1] === '>') { j += 2; break; }
        }
        out += text.slice(i, at) + fn(text.slice(at, j));
        i = j;
    }
    return out;
}

/** Strip MDX scaffolding to readable markdown, turning <Example> tags into references. */
function cleanMdx(text, exampleIdsByVar, exampleMeta) {
    let s = text;
    s = s.replace(/^import .*$/gm, '');
    s = s.replace(/export default function Layout[\s\S]*?\n\}\n/, '');
    s = replaceTags(s, 'Example', (tag) => {
        const v = /code=\{(\w+)\}/.exec(tag);
        const id = v ? exampleIdsByVar.get(v[1]) : null;
        const title = attr(tag, 'title');
        const blurb = attr(tag, 'blurb');
        if (id) exampleMeta.set(id, { title, blurb });
        return `\n[Example${title ? `: ${title}` : ''}${blurb ? ` — ${blurb}` : ''}]${id ? ` (id: ${id})` : ''}\n`;
    });
    s = s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    s = s.replace(/<Lead>([\s\S]*?)<\/Lead>/g, '$1');
    s = s.replace(/<Section\s+id="([^"]*)"\s+title=(?:"([^"]*)"|\{"([^"]*)"\})\s*>/g, (_, id, t1, t2) => `\n## ${t1 || t2} {#${id}}\n`);
    s = s.replace(/<\/Section>/g, '');
    s = s.replace(/<ApiReference[^>]*\/>/g, '');
    s = s.replace(/<\/?[A-Z]\w*[^>]*>/g, '');
    s = s.replace(/\\([{}])/g, '$1');
    s = s.replace(/\n{3,}/g, '\n\n');
    return s.trim();
}

function splitSections(markdown) {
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

const slug = (s) => String(s || '').toLowerCase().replace(/[`'"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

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

function buildCorpus() {
    const docs = [];
    const pages = [];
    const examples = new Map();

    if (hasDocs()) {
        const appDir = path.join(DOCS_PATH, 'app');
        for (const file of walk(appDir, (n) => n === 'page.mdx')) {
            const rel = path.relative(appDir, path.dirname(file)).split(path.sep).join('/');
            const route = rel ? `/${rel}` : '/';
            const pageId = rel || 'index';
            const text = fs.readFileSync(file, 'utf8');
            const varToId = new Map();
            for (const m of text.matchAll(/^import (\w+) from ['"]\.\/(_examples\/[^'"]+)\.example\.txt['"];?\s*$/gm)) {
                const exPath = path.join(path.dirname(file), `${m[2]}.example.txt`);
                const id = `example:${rel ? rel + '/' : ''}${path.basename(m[2])}`;
                varToId.set(m[1], id);
                if (fs.existsSync(exPath)) examples.set(id, { id, file: exPath, route, code: fs.readFileSync(exPath, 'utf8') });
            }
            const meta = new Map();
            const clean = cleanMdx(text, varToId, meta);
            for (const [id, m] of meta) if (examples.has(id)) Object.assign(examples.get(id), m);
            const titleMatch = /^#\s+(.+)$/m.exec(clean);
            const title = titleMatch ? titleMatch[1].trim() : pageId;
            pages.push({ id: pageId, route, title, text: clean });
            for (const sec of splitSections(clean)) {
                if (!sec.body && !sec.heading) continue;
                const body = sec.heading ? sec.body : sec.body.replace(/^#\s+.+$/m, '').trim();
                docs.push({
                    id: sec.heading ? `${pageId}#${sec.anchor}` : pageId,
                    kind: 'page',
                    title: sec.heading ? `${title} › ${sec.heading}` : title,
                    body,
                    url: DOCS_SITE + route + (sec.heading ? `#${sec.anchor}` : ''),
                });
            }
        }
        // Examples no page imports (rare) still count.
        for (const file of walk(appDir, (n) => n.endsWith('.example.txt'))) {
            const rel = path.relative(appDir, file).split(path.sep).join('/').replace('/_examples/', '/').replace(/^_examples\//, '').replace(/\.example\.txt$/, '');
            const id = `example:${rel}`;
            if (!examples.has(id)) examples.set(id, { id, file, route: null, code: fs.readFileSync(file, 'utf8') });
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
    }

    for (const name of LIB_FILES) {
        const f = path.join(LIB_PATH, name);
        if (!fs.existsSync(f)) continue;
        for (const sec of splitSections(fs.readFileSync(f, 'utf8'))) {
            if (!sec.body) continue;
            docs.push({
                id: `lib/${name}${sec.heading ? '#' + sec.anchor : ''}`,
                kind: 'library',
                title: `${name}${sec.heading ? ' › ' + sec.heading : ''}`,
                body: sec.body,
                url: null,
            });
        }
    }

    // TF-IDF index.
    const df = new Map();
    for (const d of docs) {
        d.titleTokens = tokenize(d.title);
        d.tokens = tokenize(d.body);
        d.tf = new Map();
        for (const t of d.tokens) d.tf.set(t, (d.tf.get(t) || 0) + 1);
        for (const t of new Set([...d.tokens, ...d.titleTokens])) df.set(t, (df.get(t) || 0) + 1);
    }
    return { docs, pages, examples, df, N: docs.length };
}

export function getCorpus() {
    if (!corpus) corpus = buildCorpus();
    return corpus;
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

/** Examples whose code calls a keyword, for `describe`. */
export function examplesUsing(name, limit = 3) {
    const c = getCorpus();
    const call = new RegExp(`(^|[^\\w.])${name.replace(/\./g, '\\.')}\\(`, 'm');
    const hits = [];
    for (const ex of c.examples.values()) {
        if (call.test(ex.code)) hits.push(ex);
    }
    hits.sort((a, b) => a.code.length - b.code.length); // shortest first: the clearest demo
    return hits.slice(0, limit).map((ex) => ({ id: ex.id, title: ex.title || null, code: ex.code }));
}

/**
 * Read one document by id:
 *   `index`                          list every page
 *   `marks/line` or `/marks/line`    a whole page (optionally with example code inlined)
 *   `marks/line#dashes`              one section
 *   `example:marks/line/dashed-by-field`
 *   `lib/ARCHITECTURE.md` (or `#section`), also `lib/CLAUDE.md`
 */
export function readDoc(id, { inlineExamples = false } = {}) {
    const c = getCorpus();
    const raw = String(id).trim();
    if (raw === 'index' || raw === '' || raw === '/') {
        return {
            kind: 'index',
            text: [
                hasDocs() ? `Docs pages (${c.pages.length}) — read one with its id:` : `Docs repo not found at ${DOCS_PATH}; only library docs are available.`,
                ...c.pages.slice().sort((a, b) => a.id.localeCompare(b.id)).map((p) => `- ${p.id} — ${p.title}`),
                '',
                'Library docs:',
                ...[...LIB_FILES, ...LIB_READ_ONLY].filter((f) => fs.existsSync(path.join(LIB_PATH, f))).map((f) => `- lib/${f}`),
                '',
                `Examples: ${c.examples.size} (ids look like example:marks/line/dashed-by-field; find them with search).`,
            ].join('\n'),
        };
    }
    if (raw.startsWith('example:')) {
        const ex = c.examples.get(raw);
        if (!ex) return null;
        return { kind: 'example', id: ex.id, title: ex.title || null, blurb: ex.blurb || null, page: ex.route, url: ex.route ? DOCS_SITE + ex.route : null, text: ex.code };
    }
    if (raw.startsWith('lib/')) {
        const [file, section] = raw.slice(4).split('#');
        if (![...LIB_FILES, ...LIB_READ_ONLY].includes(file)) return null;
        const p = path.join(LIB_PATH, file);
        if (!fs.existsSync(p)) return null;
        const text = fs.readFileSync(p, 'utf8');
        if (!section) return { kind: 'library', id: raw, text };
        const sec = splitSections(text).find((s) => s.anchor === section);
        return sec ? { kind: 'library', id: raw, text: `## ${sec.heading}\n\n${sec.body}` } : null;
    }
    const [pagePart, section] = raw.replace(/^\//, '').replace(/^https?:\/\/[^/]+\//, '').split('#');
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
