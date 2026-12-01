// catalog.js — the grammar as data: every keyword, its options, its JSON form.
//
// Nothing here lists the grammar by hand. It reads:
//   1. `authoring.NAMESPACES`            — every keyword `compile` knows
//   2. the option tables (`*_OPTIONS`)   — each factory's options
//   3. the `SPEC_*` tables               — where a keyword sits in a JSON spec
//   4. src/index.d.ts + src/types.d.ts   — signatures, doc comments, options interfaces
// plus, from the bundled docs index, each keyword's docs page.
import fs from 'node:fs';
import path from 'node:path';
import { LIB_DIR, DOCS_SITE } from './config.js';
import { getRuntime } from './runtime.js';
import { apiLinks } from './docs.js';

let catalogPromise = null;

export function getCatalog() {
    if (!catalogPromise) catalogPromise = buildCatalog().catch((e) => { catalogPromise = null; throw e; });
    return catalogPromise;
}

function read(p) {
    try { return fs.readFileSync(p, 'utf8'); } catch { return ''; }
}

/** The doc comment directly above `export const <ns>: {` in index.d.ts, per namespace. */
function namespaceDocs(text) {
    const out = {};
    for (const m of text.matchAll(/\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*\nexport const (\w+): \{/g)) {
        out[m[2]] = m[1].split('\n').map((l) => l.replace(/^\s*\*\s?/, '')).join(' ').replace(/\s+/g, ' ').trim();
    }
    return out;
}

/** Parse index.d.ts into qualified name -> { signature, doc, optionsType, returns, group }. */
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
    const start = m.index;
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

/**
 * The members of an interface and of the interfaces it extends: name -> { type, doc },
 * the nearest declaration winning. `doc` is the first sentence of the member's comment.
 * @param {string} dts
 * @param {string} name
 * @returns {Record<string, { type: string, doc: string | null }>}
 */
export function interfaceMembers(dts, name, seen = new Set()) {
    if (!name || seen.has(name)) return {};
    seen.add(name);
    const text = extractType(dts, name);
    if (!text || !/\binterface\b/.test(text)) return {};
    const head = /interface \w+(?:<[^>]*>)?\s*(?:extends\s+([^{]+))?\{/.exec(text);
    const out = {};
    const start = text.indexOf('{', head ? head.index : 0);
    const body = text.slice(start + 1, text.lastIndexOf('}'));
    let depth = 0, cur = '';
    const take = (chunk) => {
        const lines = chunk.split('\n');
        const doc = [];
        let rest = [];
        let inBlock = false;
        for (const raw of lines) {
            const l = raw.trim();
            if (!rest.length && (inBlock || l.startsWith('/**') || l.startsWith('/*'))) {
                inBlock = !l.endsWith('*/');
                doc.push(l.replace(/^\/\*\*?|\*\/$/g, '').replace(/^\*\s?/, '').trim());
            } else if (!rest.length && l.startsWith('//')) doc.push(l.replace(/^\/\/\s?/, ''));
            else if (l) rest.push(l);
        }
        const m = /^(?:readonly\s+)?(\w+)\??\s*:\s*([\s\S]+)$/.exec(rest.join(' '));
        if (!m) return;
        const text = doc.join(' ').replace(/\s+/g, ' ').trim();
        const first = text ? text.split(/(?<=\.)\s/)[0].slice(0, 160) : null;
        out[m[1]] = { type: m[2].replace(/\s+/g, ' ').trim(), doc: first };
    };
    for (const ch of body) {
        if ('{[(<'.includes(ch)) depth++;
        if ('}])>'.includes(ch)) depth--;
        if (ch === ';' && depth === 0) { take(cur); cur = ''; continue; }
        cur += ch;
    }
    take(cur);
    const parents = head && head[1] ? head[1].split(/,(?![^<]*>)/).map((p) => p.trim().replace(/^Omit<\s*(\w+)[\s\S]*$/, '$1').replace(/<[\s\S]*$/, '')).filter(Boolean) : [];
    for (const p of parents) {
        for (const [k, v] of Object.entries(interfaceMembers(dts, p, seen))) if (!(k in out)) out[k] = v;
    }
    return out;
}

/**
 * How a keyword is written in a JSON spec: the keys that hold it (from
 * SPEC_SLOTS), its positional arguments as keys (SPEC_POSITIONAL) and its
 * function options (SPEC_FUNCTIONS).
 */
function jsonForm(A, ns, type) {
    const owner = `${ns}.${type}`;
    const slots = Object.entries(A.SPEC_SLOTS).filter(([, s]) => s.ns.includes(ns)).map(([key]) => key);
    const out = { type };
    if (ns === 'widgets') out.slots = ['widget'];
    else if (ns === 'renderers') out.slots = ['renderer'];
    else out.slots = slots;
    const positional = A.SPEC_POSITIONAL[owner];
    if (positional) out.positional = positional;
    const fns = A.SPEC_FUNCTIONS[owner];
    if (fns) out.functions = fns;
    return out;
}

async function buildCatalog() {
    const { E } = await getRuntime();
    const A = E.authoring;
    const indexDts = read(path.join(LIB_DIR, 'src', 'index.d.ts'));
    const typesDts = read(path.join(LIB_DIR, 'src', 'types.d.ts'));
    const sigs = parseIndexDts(indexDts);
    const nsDocs = namespaceDocs(indexDts);
    const links = apiLinks();

    // Each namespace's own options and the options every member shares.
    const universal = {
        plot: A.MARK_UNIVERSAL_OPTIONS,
        elements: A.ELEMENT_UNIVERSAL_OPTIONS,
        guides: A.GUIDE_UNIVERSAL_OPTIONS,
        edit: A.EDIT_UNIVERSAL_OPTIONS,
        layout: A.LAYOUT_UNIVERSAL_OPTIONS,
        looks: A.LOOK_UNIVERSAL_OPTIONS,
        widgets: A.WIDGET_UNIVERSAL_OPTIONS,
    };
    const ownTable = {
        plot: A.MARK_OPTIONS,
        elements: A.ELEMENT_OPTIONS,
        guides: A.GUIDE_OPTIONS,
        edit: A.EDIT_OPTIONS,
        constraints: A.CONSTRAINT_OPTIONS,
        layout: A.LAYOUT_OPTIONS,
        looks: A.LOOK_OPTIONS,
        widgets: A.WIDGET_OPTIONS,
    };
    const kinds = {
        plot: 'mark', elements: 'element', edit: 'edit', constraints: 'constraint', guides: 'guide',
        looks: 'look', layout: 'layout', widgets: 'widget', format: 'formatter', renderers: 'renderer',
    };
    // `barX` shares `bar`'s entry, `axisX` shares `axis`'s.
    const ownOptions = (ns, name) => {
        const table = ownTable[ns];
        if (!table) return [];
        if (table[name]) return table[name];
        if (ns === 'plot') {
            const base = name.replace(/[XY]$/, '');
            return table[base] || [];
        }
        if (ns === 'elements') {
            for (const base of ['axisRadial', 'axis', 'grid', 'legend']) if (name.startsWith(base)) return table[base] || [];
        }
        return [];
    };

    /** @type {any[]} */
    const entries = [];
    const add = (ns, name, kind, json, extra = {}) => {
        const qualified = `${ns}.${name}`;
        const sig = sigs.get(qualified);
        const route = links[qualified] || null;
        entries.push({
            keyword: qualified,
            namespace: ns,
            name,
            kind,
            signature: sig ? sig.signature : `${qualified}(options)`,
            summary: sig && sig.doc ? sig.doc.split(/(?<=\.)\s/)[0].slice(0, 220) : null,
            doc: sig ? sig.doc : null,
            optionsType: sig ? sig.optionsType : null,
            group: sig && sig.group ? sig.group.label : null,
            groupNote: sig && sig.group && sig.group.note !== sig.group.label ? sig.group.note : null,
            options: ns === 'edit' && kind === 'edit' ? (A.EDIT_OPTIONS[name] || []) : ownOptions(ns, name),
            universalOptions: universal[ns] || [],
            json,
            docsPage: route,
            docsUrl: route ? DOCS_SITE + route : null,
            ...extra,
        });
    };

    for (const [ns, members] of Object.entries(A.NAMESPACES)) {
        for (const [name, v] of Object.entries(members)) {
            if (ns === 'edit' && v && typeof v === 'object') {
                // A scoped family (`edit.line.*`) or the `when` predicates.
                for (const m of Object.keys(v)) {
                    const dotted = `${name}.${m}`;
                    if (name === 'when') add(ns, dotted, 'predicate', jsonForm(A, 'when', m), { note: 'An arbitration predicate for an edit\'s `when` option.' });
                    else add(ns, dotted, 'edit', jsonForm(A, ns, dotted));
                }
                continue;
            }
            add(ns, name, kinds[ns] || ns, jsonForm(A, ns, name), ns === 'plot' ? { styleShorthands: A.MARK_SHORTHANDS } : {});
        }
    }
    return {
        entries,
        namespaces: Object.keys(A.NAMESPACES).map((ns) => ({ name: ns, doc: nsDocs[ns] || null })),
        opaque: A.SPEC_OPAQUE,
        typesDts,
        indexDts,
        byKeyword: new Map(entries.map((e) => [e.keyword, e])),
    };
}

/**
 * Resolve what a caller typed (`barY`, `plot.barY`, `line.draw`, `edit.line.draw`,
 * `clamp`) to catalogue entries. Bare names can be ambiguous (`rule` is a mark
 * and a guide), so this returns every match. A near name still resolves when it
 * matches exactly one keyword.
 */
export function resolveKeyword(catalog, query) {
    const q = String(query).trim().replace(/\(\)$/, '');
    if (catalog.byKeyword.has(q)) return [catalog.byKeyword.get(q)];
    const exact = catalog.entries.filter((e) => e.name === q || e.keyword.endsWith('.' + q));
    if (exact.length) return exact;
    const lower = q.toLowerCase();
    const loose = catalog.entries.filter((e) => e.name.toLowerCase() === lower || e.keyword.toLowerCase() === lower);
    if (loose.length) return loose;
    const near = catalog.entries.filter((e) => e.keyword.toLowerCase().includes(lower));
    return near.length === 1 ? near : [];
}
