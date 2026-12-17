#!/usr/bin/env node
// build-docs-index.js — read the docs app and write assets/docs-index.json.
//
//   npm run build:docs-index [-- <docs path>]   (default: apps/docs, or ELICITJS_DOCS_PATH)
//
// The index holds every docs page as markdown, every example's code (and its JSON
// form, recorded by running it), the library's own docs, and the keyword -> page
// links from the docs' API index. It also copies the `vancouver` example data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIB_DIR, libVersion } from '../src/config.js';
import { INDEX_FILE } from '../src/docs.js';
import { docsHash } from './docs-hash.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.resolve(process.argv[2] || process.env.ELICITJS_DOCS_PATH || path.join(here, '..', '..', '..', 'apps', 'docs'));
const ASSETS = path.dirname(INDEX_FILE);
const LIB_FILES = ['README.md', 'ARCHITECTURE.md', 'MARK_CONTRACTS.md'];

if (!fs.existsSync(path.join(DOCS, 'app'))) {
    console.error(`No docs app at ${DOCS}. Pass its path: npm run build:docs-index -- <path>`);
    process.exit(1);
}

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

const ENTITIES = { rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', minus: '\u2212', times: '\u00d7', rarr: '\u2192', larr: '\u2190', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"' };

/** An example's `try` text (what a person does on it) as plain text: `try="…"` or `try={(<>…</>)}`. */
function tryText(tag) {
    const plain = attr(tag, 'try');
    const at = tag.indexOf('try={');
    let s = plain;
    if (s == null && at >= 0) {
        let depth = 0, j = at + 4;
        for (; j < tag.length; j++) {
            if (tag[j] === '{') depth++;
            else if (tag[j] === '}' && --depth === 0) break;
        }
        s = tag.slice(at + 5, j).replace(/\{\s*(['"])(.*?)\1\s*\}/g, '$2').replace(/<[^>]*>/g, '').replace(/^\s*\(|\)\s*$/g, '');
    }
    if (!s) return null;
    return s.replace(/&(\w+);/g, (m, name) => ENTITIES[name] ?? m).replace(/\s+/g, ' ').trim() || null;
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
    // Keep imports and JSX inside code fences when stripping page markup.
    const fences = [];
    let s = text.replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm,
        block => `\u0000${fences.push(block) - 1}\u0000`);
    s = s.replace(/^import .*$/gm, '');
    s = s.replace(/export default function Layout[\s\S]*?\n\}\n/, '');
    s = replaceTags(s, 'Example', (tag) => {
        const v = /code=\{(\w+)\}/.exec(tag);
        const id = v ? exampleIdsByVar.get(v[1]) : null;
        const title = attr(tag, 'title');
        const blurb = attr(tag, 'blurb');
        const tried = tryText(tag);
        if (id) exampleMeta.set(id, { title, blurb, ...(tried ? { try: tried } : {}) });
        return `\n[Example${title ? `: ${title}` : ''}${blurb ? ` — ${blurb}` : ''}]${id ? ` (id: ${id})` : ''}\n`;
    });
    // The MCP pages' recordings (apps/docs/app/agents/mcp/_demos, written by record-demos.js).
    s = replaceTags(s, 'McpDemo', (tag) => mcpDemo(attr(tag, 'id')));
    s = replaceTags(s, 'McpTool', (tag) => mcpTool(attr(tag, 'name')));
    s = replaceTags(s, 'McpModes', () => mcpModes());
    s = replaceTags(s, 'McpPrompts', () => mcpPrompts());
    s = s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    s = s.replace(/<Lead>([\s\S]*?)<\/Lead>/g, '$1');
    s = s.replace(/<Section\s+id="([^"]*)"\s+title=(?:"([^"]*)"|\{"([^"]*)"\})\s*>/g, (_, id, t1, t2) => `\n## ${t1 || t2} {#${id}}\n`);
    s = s.replace(/<\/Section>/g, '');
    s = s.replace(/<ApiReference[^>]*\/>/g, '');
    s = s.replace(/<\/?[A-Z]\w*[^>]*>/g, '');
    s = s.replace(/\\([{}])/g, '$1');
    s = s.replace(/\n{3,}/g, '\n\n');
    return s.trim().replace(/\u0000(\d+)\u0000/g, (_, index) => fences[index]);
}

// ---- The MCP pages' recordings ----------------------------------------------
const RECORDED_FILE = path.join(DOCS, 'app', 'agents', 'mcp', '_demos', 'recorded.json');
const recorded = () => (fs.existsSync(RECORDED_FILE) ? JSON.parse(fs.readFileSync(RECORDED_FILE, 'utf8')) : null);

/** A recorded demo as a numbered list: who acted, the call and its input, and the note. */
function mcpDemo(id) {
    const demo = recorded()?.demos[id];
    if (!demo) return '';
    const lines = [`\n[Demo: ${demo.title}, recorded from this server]`];
    let i = 0;
    for (const s of demo.steps) {
        if (s.hidden) continue;
        i++;
        if (s.kind === 'say') lines.push(`${i}. ${s.who === 'person' ? 'Person' : 'Agent'}: ${s.text}`);
        else if (s.kind === 'call') lines.push(`${i}. ${s.tool}(${JSON.stringify(s.args)})${s.isError ? ' returns an error' : ''}. ${s.note || ''}`.trim());
        else lines.push(`${i}. Card: ${s.action}. ${s.message ? `Message: ${s.message} ` : ''}${s.note || ''}`.trim());
    }
    return lines.join('\n') + '\n';
}

function mcpTool(name) {
    const t = recorded()?.tools.find((x) => x.name === name);
    if (!t) return '';
    return [`\nModes: ${t.modes.join(', ')}. ${t.description}`, ...t.inputs.map((x) => `- ${x.name}${x.required ? ' (required)' : ''}: ${x.type}${x.default ? `, default ${x.default}` : ''}. ${x.description || ''}`.trim())].join('\n') + '\n';
}

function mcpModes() {
    const r = recorded();
    return r ? '\n' + Object.entries(r.modes).map(([m, v]) => `- ${m} (server name ${v.server}): ${v.tools.join(', ')}`).join('\n') + '\n' : '';
}

function mcpPrompts() {
    const r = recorded();
    return r ? '\n' + r.prompts.map((p) => `- ${p.name} (${p.title}): ${p.description}`).join('\n') + '\n' : '';
}

/** Keyword -> docs route, from the docs' generated API index. */
function apiLinks() {
    const text = fs.readFileSync(path.join(DOCS, 'lib', 'api-index.generated.ts'), 'utf8');
    const at = text.indexOf('export const API_INDEX');
    if (at < 0) throw new Error('lib/api-index.generated.ts has no API_INDEX');
    const start = text.indexOf('[', text.indexOf('=', at));
    let depth = 0, end = start;
    for (; end < text.length; end++) {
        if (text[end] === '[') depth++;
        else if (text[end] === ']' && --depth === 0) break;
    }
    const links = {};
    for (const e of JSON.parse(text.slice(start, end + 1))) if (e.docs) links[e.qualified] = e.docs;
    return links;
}

const appDir = path.join(DOCS, 'app');
const pages = [];
const examples = new Map();
for (const file of walk(appDir, (n) => n === 'page.mdx')) {
    const rel = path.relative(appDir, path.dirname(file)).split(path.sep).join('/');
    const route = rel ? `/${rel}` : '/';
    const text = fs.readFileSync(file, 'utf8');
    const varToId = new Map();
    for (const m of text.matchAll(/^import (\w+) from ['"]\.\/(_examples\/[^'"]+)\.example\.txt['"];?\s*$/gm)) {
        const exPath = path.join(path.dirname(file), `${m[2]}.example.txt`);
        const id = `example:${rel ? rel + '/' : ''}${path.basename(m[2])}`;
        varToId.set(m[1], id);
        if (fs.existsSync(exPath)) examples.set(id, { id, route, code: fs.readFileSync(exPath, 'utf8') });
    }
    const meta = new Map();
    const clean = cleanMdx(text, varToId, meta);
    for (const [id, m] of meta) if (examples.has(id)) Object.assign(examples.get(id), m);
    const titleMatch = /^#\s+(.+)$/m.exec(clean);
    pages.push({ id: rel || 'index', route, title: titleMatch ? titleMatch[1].trim() : (rel || 'index'), text: clean });
}
// Examples no page imports (rare) still count.
for (const file of walk(appDir, (n) => n.endsWith('.example.txt'))) {
    const rel = path.relative(appDir, file).split(path.sep).join('/').replace('/_examples/', '/').replace(/^_examples\//, '').replace(/\.example\.txt$/, '');
    const id = `example:${rel}`;
    if (!examples.has(id)) examples.set(id, { id, route: null, code: fs.readFileSync(file, 'utf8') });
}

// Every example's JSON form, recorded by running it as the docs' JSON view does.
fs.mkdirSync(ASSETS, { recursive: true });
fs.copyFileSync(path.join(DOCS, 'data', 'vancouver.js'), path.join(ASSETS, 'vancouver.js'));
const { runSpec } = await import('../src/runtime.js');
let withJson = 0;
for (const ex of examples.values()) {
    const r = await runSpec({ code: ex.code }, { record: true });
    if (r.ok && r.json && !r.noJson) {
        ex.json = r.json.length === 1 ? r.json[0].json : r.json.map((b) => ({ call: b.call, json: b.json }));
        withJson++;
    }
}

const library = LIB_FILES
    .filter((f) => fs.existsSync(path.join(LIB_DIR, f)))
    .map((file) => ({ file, text: fs.readFileSync(path.join(LIB_DIR, file), 'utf8') }));

const index = {
    builtAt: new Date().toISOString(),
    // What test/docs.test.js compares with the docs as they are now.
    sourceHash: docsHash(appDir),
    libraryVersion: libVersion(),
    pages,
    examples: [...examples.values()],
    library,
    links: apiLinks(),
};
fs.writeFileSync(INDEX_FILE, JSON.stringify(index));
console.error(`docs index: ${pages.length} pages, ${examples.size} examples (${withJson} with a JSON form), ${library.length} library docs -> ${path.relative(process.cwd(), INDEX_FILE)}`);
process.exit(0);
