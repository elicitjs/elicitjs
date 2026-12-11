// keywords.js — the grammar for elicitjs_docs: a namespace listed, or one keyword in full.
import { extractType, interfaceMembers } from '../catalog.js';
import { examplesUsing } from '../docs.js';
import { libVersion } from '../config.js';
import { compact } from './shared.js';
import { boardDetail } from '../recipes.js';

/** An options interface with the interfaces it extends, up to a length budget. */
export function typeWithParents(dts, name, budget = 3000, seen = new Set()) {
    if (seen.has(name)) return [];
    seen.add(name);
    const text = extractType(dts, name);
    if (!text) return [];
    const out = [text];
    const ext = /interface \w+(?:<[^>]*>)?\s+extends\s+([^{]+)\{/.exec(text);
    if (ext) {
        for (const parent of ext[1].split(',').map((s) => s.trim().replace(/<.*$/, '')).filter(Boolean)) {
            const used = out.join('\n').length;
            if (used > budget) { out.push(`// (${parent} omitted for length; elicitjs_docs "${parent}")`); continue; }
            out.push(...typeWithParents(dts, parent, budget - used, seen));
        }
    }
    return out;
}

/** How to write a keyword in a JSON spec. */
function jsonLines(e) {
    const j = e.json;
    const lines = [];
    if (e.namespace === 'widgets') lines.push(`JSON: { "widget": { "type": "${j.type}", … } }, with chart keys beside "widget".`);
    else if (e.namespace === 'renderers') lines.push(`JSON: "renderer": "${j.type}"`);
    else if (e.kind === 'predicate') lines.push(j.positional ? `JSON: "when": { "type": "${j.type}", ${j.positional.map((p) => `"${p}": …`).join(', ')} }` : `JSON: "when": "${j.type}"`);
    else if (e.namespace === 'format') lines.push(j.positional ? `JSON: "format": { "type": "${j.type}", ${j.positional.map((p) => `"${p}": …`).join(', ')} }` : `JSON: "format": { "type": "${j.type}" }`);
    else {
        lines.push(`JSON: { "type": "${j.type}", … }${j.slots.length ? ` under ${j.slots.map((s) => `"${s}"`).join(', ')}` : ''}`);
        if (j.positional) lines.push(`Its positional arguments are keys: ${j.positional.map((p) => `"${p}"`).join(', ')}.`);
    }
    if (j.functions) {
        const fns = Object.entries(j.functions).map(([opt, sig]) => (sig === 'fn' ? `${opt} ({ "fn": name } only)` : `${opt} (${Array.isArray(sig) ? sig.join(', ') : sig})`));
        lines.push(`Options that take { "expr" } or { "fn" }, with their variables: ${fns.join('; ')}.`);
    }
    return lines;
}

export function listing(cat, namespace) {
    const lines = [`ElicitJS ${libVersion() || ''}`.trim(), ''];
    for (const ns of cat.namespaces) {
        if (namespace && ns.name !== namespace) continue;
        const items = cat.entries.filter((e) => e.namespace === ns.name);
        lines.push(`## ${ns.name} (${items.length})`);
        if (ns.doc) lines.push(ns.doc.split(/(?<=\.)\s/)[0]);
        lines.push('');
        const order = [...new Set(items.map((e) => e.group || ''))];
        items.sort((a, b) => order.indexOf(a.group || '') - order.indexOf(b.group || ''));
        for (const group of order) {
            const members = items.filter((e) => (e.group || '') === group);
            // Options every keyword of the group takes are said once, on its heading.
            const shared = members.length > 1 ? members[0].options.filter((o) => members.every((e) => e.options.includes(o))) : [];
            if (group) lines.push(`### ${group}${shared.length ? ` (each takes ${shared.join(', ')})` : ''}`);
            // Keywords with the same options and no summary share one line: `- area, areaX, areaY  options: …`.
            const rows = [];
            for (const e of members) {
                const own = e.options.filter((o) => !shared.includes(o));
                const tag = e.kind === 'predicate' ? ' (when predicate)' : '';
                const opts = own.length ? `  options: ${own.join(', ')}` : '';
                const prev = rows.at(-1);
                if (!e.summary && prev && !prev.summary && prev.tag === tag && prev.opts === opts) prev.names.push(e.name);
                else rows.push({ names: [e.name], summary: e.summary, tag, opts });
            }
            for (const r of rows) lines.push(`- ${r.names.join(', ')}${r.tag}${r.summary ? ` — ${r.summary}` : ''}${r.opts}`);
        }
        const first = items[0];
        if (first && first.universalOptions.length) lines.push('', `Every ${first.kind} also takes: ${first.universalOptions.join(', ')}.`);
        if (first && first.styleShorthands) lines.push(`Style shorthands: ${first.styleShorthands.join(', ')}.`);
        if (first && first.json.slots.length && first.kind !== 'predicate') lines.push(`In JSON: { "type": "<name>", … } under ${first.json.slots.map((s) => `"${s}"`).join(', ')}.`);
        lines.push('');
    }
    lines.push(`Keys compile() never looks inside: ${cat.opaque.join(', ')}.`);
    return lines.join('\n');
}

/** An option's type as one short line. */
const shortType = (t) => (t.length > 70 ? `${t.slice(0, 67)}…` : t);

export function detail(cat, e, examples) {
    const lines = [`# ${e.keyword}  (${e.kind})`, '', `\`${e.signature}\``];
    if (e.doc) lines.push('', e.doc);
    if (e.note) lines.push('', e.note);
    lines.push('', ...jsonLines(e));
    // A board widget: its data in short, and the rows its answer comes back as.
    if (e.namespace === 'widgets') lines.push(...boardDetail(e.name));
    const members = e.optionsType ? interfaceMembers(cat.typesDts, e.optionsType) : {};
    if (e.options.length) {
        // One signature line, as the types write it; then a line for each option the types explain.
        const sig = e.options.map((o) => (members[o] ? `${o}?: ${shortType(members[o].type)}` : `${o}?`));
        lines.push('', `Options: { ${sig.join('; ')} }`);
        for (const o of e.options) if (members[o] && members[o].doc) lines.push(`- ${o}: ${members[o].doc}`);
    } else lines.push('', 'Options: none beyond the shared ones.');
    if (e.universalOptions.length) lines.push(`Shared by every ${e.kind}: ${e.universalOptions.join(', ')}${e.optionsType ? ` (types: elicitjs_docs "${e.optionsType}")` : ''}.`);
    if (e.styleShorthands) lines.push(`Style shorthands: ${e.styleShorthands.join(', ')}.`);
    if (e.docsUrl) lines.push(`Docs: ${e.docsUrl} (elicitjs_docs id: ${e.docsPage.replace(/^\//, '')})`);
    if (examples > 0 && e.kind !== 'predicate') {
        const bare = ['plot', 'elements', 'constraints'].includes(e.namespace) || (e.namespace === 'edit' && !e.name.includes('.'));
        let found = examplesUsing(bare ? e.name : e.keyword, examples);
        if (!found.length && bare) found = examplesUsing(e.keyword, examples);
        for (const ex of found) {
            lines.push('', `Example ${ex.id}${ex.title ? ` — ${ex.title}` : ''}:`);
            if (ex.json) lines.push('```json', compact(ex.json), '```');
            else lines.push('```js', ex.code.trim(), '```');
        }
    }
    return lines.join('\n');
}
