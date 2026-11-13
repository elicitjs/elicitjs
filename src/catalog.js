// catalog.js — the grammar as data: every keyword, its options, its signature.
//
// Three sources, all of which the library's own gates already hold to each other:
//   1. the runtime exports              — what you can actually call
//   2. src/vocabulary.js                — each factory's option list
//   3. src/index.d.ts + src/types.d.ts  — signatures, JSDoc, options interfaces
// plus, when the docs repo is present, its generated API index for page links.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIB_PATH, DOCS_PATH, DOCS_SITE } from './config.js';
import { getRuntime } from './runtime.js';

const NAMESPACES = {
    plot: 'Marks: draw the rows of the dataset (one node per row).',
    elements: 'Chart elements: draw a scale (axes, grids, legends).',
    edit: 'Edits: map a gesture back through a scale to write a column. Put one on a channel (`edit:`) or in a mark\'s `edits`.',
    constraints: 'Constraints: rules over the dataset, declared in `spec.constraints`. Each rejects or repairs every edit.',
    guides: 'Guides: reference lines and interaction state, declared in `spec.guides`. They never write data.',
    widgets: 'Widgets: complete survey instruments. Each returns a spec for Elicit().',
    format: 'Formatters: turn a value into a label string.',
};

let catalogPromise = null;

export function getCatalog() {
    if (!catalogPromise) catalogPromise = buildCatalog().catch((e) => { catalogPromise = null; throw e; });
    return catalogPromise;
}

function read(p) {
    try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

/** Parse index.d.ts into qualified name -> { signature, doc, optionsType, returns }. */
function parseIndexDts(text) {
    const out = new Map();
    const lines = text.split('\n');
    const stack = []; // [{ name, indent }]
    let comment = [];
    let inBlock = false;
    let pending = null; // a member signature that spans several lines
    let group = null;
    let groupText = '';
    let lastWasSlash = false;
    for (const raw of lines) {
        let line = raw.replace(/\s+$/, '');
        let t = line.trim();
        if (pending) {
            pending.text += ' ' + t;
            if (!/;$/.test(t)) continue;
            line = pending.indentStr + pending.text.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/,\s*\)/g, ')');
            t = line.trim();
            pending = null;
        } else if (/^\w+\(/.test(t) && !/;$/.test(t) && !t.startsWith('//')) {
            pending = { text: t, indentStr: line.slice(0, line.length - line.trimStart().length) };
            continue;
        }
        if (inBlock) {
            comment.push(t.replace(/^\*\/?\s?/, '').replace(/\*\/$/, ''));
            if (t.endsWith('*/')) inBlock = false;
            continue;
        }
        if (t.startsWith('/**') || t.startsWith('/*')) {
            comment = [t.replace(/^\/\*\*?\s?/, '').replace(/\*\/$/, '')];
            inBlock = !t.endsWith('*/');
            continue;
        }
        // In index.d.ts a `//` line labels the GROUP of factories below it
        // ("Rectangular / interval"); a `/** */` block documents one member.
        if (t.startsWith('//')) {
            comment = [];
            if (stack.length) {
                const piece = t.replace(/^\/\/\s?/, '').replace(/─+/g, '').trim();
                groupText = lastWasSlash ? `${groupText} ${piece}` : piece;
                const full = groupText.replace(/\s+/g, ' ').trim();
                group = { label: full.split(/\.\s|\s—\s|:\s/)[0].replace(/[.:]$/, '').trim(), note: full };
            }
            lastWasSlash = true;
            continue;
        }
        lastWasSlash = false;
        const indent = line.length - line.trimStart().length;
        let m;
        if ((m = /^export const (\w+): \{$/.exec(t)) && indent === 0) {
            stack.length = 0; stack.push({ name: m[1], indent }); comment = []; group = null; continue;
        }
        if ((m = /^(\w+): \{$/.exec(t)) && stack.length) {
            while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
            stack.push({ name: m[1], indent });
            const label = `${stack.map((x) => x.name).join('.')}.*`;
            const note = comment.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
            group = { label, note: note ? `${label} — ${note}` : label };
            comment = [];
            continue;
        }
        if (/^\};?$/.test(t)) {
            while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
            comment = []; continue;
        }
        if ((m = /^(\w+)(\(.*\)):\s*(.+);$/.exec(t)) && stack.length) {
            const qualified = [...stack.map((s) => s.name), m[1]].join('.');
            const opt = /options\??:\s*([A-Z]\w*)/.exec(m[2]);
            out.set(qualified, {
                signature: `${qualified}${m[2]}: ${m[3]}`,
                doc: comment.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || null,
                optionsType: opt ? opt[1] : null,
                returns: m[3],
                group,
            });
            comment = [];
            continue;
        }
        comment = []; // any other line ends the comment's claim on the next member
    }
    return out;
}

/** Find `interface NAME` or `type NAME =` in a .d.ts and return its full text. */
export function extractType(text, name) {
    const re = new RegExp(`^(?:export )?(?:declare )?(interface|type) ${name}\\b[^\\n]*`, 'm');
    const m = re.exec(text);
    if (!m) return null;
    let start = m.index;
    // Include the doc comment directly above.
    const before = text.slice(0, start).split('\n');
    before.pop();
    const docLines = [];
    for (let i = before.length - 1; i >= 0; i--) {
        const l = before[i].trim();
        if (l.startsWith('//') || l.startsWith('*') || l.startsWith('/**') || l.endsWith('*/')) docLines.unshift(before[i]);
        else break;
    }
    let depth = 0, i = m.index, seenBrace = false;
    for (; i < text.length; i++) {
        const ch = text[i];
        if (ch === '{' || ch === '(' || ch === '[') { depth++; seenBrace = true; }
        else if (ch === '}' || ch === ')' || ch === ']') depth--;
        else if (ch === ';' && depth === 0 && m[1] === 'type') { i++; break; }
        if (seenBrace && depth === 0 && m[1] === 'interface') { i++; break; }
    }
    return [...docLines, text.slice(start, i)].join('\n').trim();
}

function parseApiIndexLinks() {
    const f = path.join(DOCS_PATH, 'lib', 'api-index.generated.ts');
    const text = read(f);
    const links = new Map();
    const at = text.indexOf('export const API_INDEX');
    if (at < 0) return links;
    const start = text.indexOf('[', text.indexOf('=', at));
    let depth = 0, end = start;
    for (; end < text.length; end++) {
        if (text[end] === '[') depth++;
        else if (text[end] === ']' && --depth === 0) break;
    }
    try {
        for (const e of JSON.parse(text.slice(start, end + 1))) if (e.docs) links.set(e.qualified, e.docs);
    } catch { /* format changed — no links */ }
    return links;
}

async function buildCatalog() {
    const { E } = await getRuntime();
    const V = await import(pathToFileURL(path.join(LIB_PATH, 'src', 'vocabulary.js')).href);
    const indexDts = read(path.join(LIB_PATH, 'src', 'index.d.ts'));
    const typesDts = read(path.join(LIB_PATH, 'src', 'types.d.ts'));
    const sigs = parseIndexDts(indexDts);
    const links = parseApiIndexLinks();

    const strip = (n) => n.replace(/[XY]$/, '');
    const markOpts = (n) => V.MARK_OPTIONS[n] ?? V.MARK_OPTIONS[strip(n)] ?? null;
    const elementOpts = (n) => {
        if (V.ELEMENT_OPTIONS[n]) return V.ELEMENT_OPTIONS[n];
        for (const base of ['axisRadial', 'axis', 'grid', 'legend']) if (n.startsWith(base)) return V.ELEMENT_OPTIONS[base] ?? null;
        return null;
    };

    /** @type {any[]} */
    const entries = [];
    const add = (namespace, qualified, name, kind, own, universal, extra = {}) => {
        const sig = sigs.get(qualified);
        const route = links.get(qualified) || null;
        entries.push({
            keyword: qualified,
            namespace,
            name,
            kind,
            signature: sig ? sig.signature : `${qualified}(options)`,
            summary: sig && sig.doc ? sig.doc.split(/(?<=\.)\s/)[0].slice(0, 220) : null,
            doc: sig ? sig.doc : null,
            optionsType: sig ? sig.optionsType : null,
            group: sig && sig.group ? sig.group.label : null,
            groupNote: sig && sig.group && sig.group.note !== sig.group.label ? sig.group.note : null,
            options: own,
            universalOptions: universal,
            docsPage: route,
            docsUrl: route ? DOCS_SITE + route : null,
            ...extra,
        });
    };

    for (const n of Object.keys(E.plot)) add('plot', `plot.${n}`, n, 'mark', markOpts(n) || [], V.MARK_UNIVERSAL_OPTIONS, { styleShorthands: V.MARK_SHORTHANDS });
    for (const n of Object.keys(E.elements)) add('elements', `elements.${n}`, n, 'element', elementOpts(n) || [], V.ELEMENT_UNIVERSAL_OPTIONS);
    for (const n of Object.keys(E.guides)) add('guides', `guides.${n}`, n, 'guide', V.GUIDE_OPTIONS[n] || [], V.GUIDE_UNIVERSAL_OPTIONS);
    for (const n of Object.keys(E.constraints)) add('constraints', `constraints.${n}`, n, 'constraint', V.CONSTRAINT_OPTIONS[n] || [], []);
    for (const n of Object.keys(E.widgets)) add('widgets', `widgets.${n}`, n, 'widget', [], []);
    for (const n of Object.keys(E.format)) add('format', `format.${n}`, n, 'formatter', [], []);
    for (const [n, v] of Object.entries(E.edit)) {
        if (typeof v === 'function') {
            add('edit', `edit.${n}`, n, 'edit', V.EDIT_OPTIONS[n] || [], V.EDIT_UNIVERSAL_OPTIONS, { type: n });
        } else if (v && typeof v === 'object') {
            for (const m of Object.keys(v)) {
                const dotted = `${n}.${m}`;
                if (n === 'when') add('edit', `edit.${dotted}`, dotted, 'predicate', [], [], { note: 'An arbitration predicate for an edit\'s `when` option.' });
                else add('edit', `edit.${dotted}`, dotted, 'edit', V.EDIT_OPTIONS[dotted] || [], V.EDIT_UNIVERSAL_OPTIONS, { type: dotted });
            }
        }
    }
    return { entries, namespaces: NAMESPACES, typesDts, indexDts, byKeyword: new Map(entries.map((e) => [e.keyword, e])) };
}

/**
 * Resolve what a caller typed — `barY`, `plot.barY`, `line.draw`, `edit.line.draw`,
 * `clamp` — to catalogue entries. Bare names can be ambiguous (`rule` is a mark
 * and a guide; `custom` is an edit, a guide and a constraint), so this returns
 * every match.
 */
export function resolveKeyword(catalog, query) {
    const q = String(query).trim().replace(/\(\)$/, '');
    if (catalog.byKeyword.has(q)) return [catalog.byKeyword.get(q)];
    const lower = q.toLowerCase();
    const exact = catalog.entries.filter((e) => e.name === q || e.keyword.endsWith('.' + q));
    if (exact.length) return exact;
    return catalog.entries.filter((e) => e.name.toLowerCase() === lower || e.keyword.toLowerCase() === lower);
}
