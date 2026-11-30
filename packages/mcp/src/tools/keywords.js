// keywords.js — elicit_keywords: the grammar, listed or one keyword in full.
import { z } from 'zod';
import { getCatalog, resolveKeyword, extractType } from '../catalog.js';
import { examplesUsing } from '../docs.js';
import { libVersion } from '../config.js';
import { textResult, errorResult, wrap, readOnly, json } from './shared.js';

/** An options interface with the interfaces it extends, up to a length budget. */
function typeWithParents(dts, name, budget = 7000, seen = new Set()) {
    if (seen.has(name)) return [];
    seen.add(name);
    const text = extractType(dts, name);
    if (!text) return [];
    const out = [text];
    const ext = /interface \w+(?:<[^>]*>)?\s+extends\s+([^{]+)\{/.exec(text);
    if (ext) {
        for (const parent of ext[1].split(',').map((s) => s.trim().replace(/<.*$/, '')).filter(Boolean)) {
            const used = out.join('\n').length;
            if (used > budget) { out.push(`// (${parent} omitted for length; call elicit_keywords with name "${parent}")`); continue; }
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

function listing(cat, namespace) {
    const lines = [`ElicitJS ${libVersion() || ''}`.trim(), ''];
    for (const ns of cat.namespaces) {
        if (namespace && ns.name !== namespace) continue;
        const items = cat.entries.filter((e) => e.namespace === ns.name);
        lines.push(`## ${ns.name} (${items.length})`);
        if (ns.doc) lines.push(ns.doc.split(/(?<=\.)\s/).slice(0, 2).join(' '));
        lines.push('');
        const order = [...new Set(items.map((e) => e.group || ''))];
        items.sort((a, b) => order.indexOf(a.group || '') - order.indexOf(b.group || ''));
        let lastGroup;
        for (const e of items) {
            if (e.group && e.group !== lastGroup) lines.push(`### ${e.group}`);
            lastGroup = e.group;
            const opts = e.options.length ? `  options: ${e.options.join(', ')}` : '';
            const sum = e.summary ? ` — ${e.summary}` : '';
            lines.push(`- ${e.name}${e.kind === 'predicate' ? ' (when predicate)' : ''}${sum}${opts}`);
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

function detail(cat, e, examples) {
    const lines = [`# ${e.keyword}  (${e.kind})`, '', '```ts', e.signature, '```'];
    if (e.doc) lines.push('', e.doc);
    if (e.note) lines.push('', e.note);
    if (e.group) lines.push('', `Group: ${e.groupNote || e.group}`);
    lines.push('', ...jsonLines(e));
    lines.push('', `Own options: ${e.options.length ? e.options.join(', ') : '(none beyond the universal set)'}`);
    if (e.universalOptions.length) lines.push(`Universal options: ${e.universalOptions.join(', ')}`);
    if (e.styleShorthands) lines.push(`Style shorthands: ${e.styleShorthands.join(', ')}`);
    if (e.docsUrl) lines.push(`Docs: ${e.docsUrl}  (elicit_read_doc id: ${e.docsPage.replace(/^\//, '')})`);
    if (e.optionsType) {
        const t = typeWithParents(cat.typesDts, e.optionsType);
        if (t.length) lines.push('', '```ts', t.join('\n\n'), '```');
    }
    if (examples > 0 && e.kind !== 'predicate') {
        const bare = ['plot', 'elements', 'constraints'].includes(e.namespace) || (e.namespace === 'edit' && !e.name.includes('.'));
        let found = examplesUsing(bare ? e.name : e.keyword, examples);
        if (!found.length && bare) found = examplesUsing(e.keyword, examples);
        for (const ex of found) {
            lines.push('', `Example ${ex.id}${ex.title ? ` — ${ex.title}` : ''}:`);
            if (ex.json) lines.push('```json', json(ex.json), '```');
            else lines.push('```js', ex.code.trim(), '```');
        }
    }
    return lines.join('\n');
}

export function registerKeywordTools(server) {
    server.registerTool(
        'elicit_keywords',
        {
            title: 'ElicitJS keywords',
            description:
                'The ElicitJS grammar. With no `name`: every keyword a spec can use, by namespace (plot = marks, elements, edit, constraints, guides, layout, looks, widgets, format, renderers), with each one\'s options and where it goes in a JSON spec. With `name`: one keyword in full, with its signature, doc comment, options, JSON form, options interface, docs page and the shortest docs examples. A name may be bare (`barY`, `clamp`, `line.draw`) or qualified (`plot.barY`, `edit.line.draw`). A name shared by several namespaces (`rule`, `custom`) returns each. A type name from types.d.ts (`ElicitSpec`, `ChannelSpec`, `Edit`, `FieldSchema`) returns that type.',
            inputSchema: {
                name: z.string().optional().describe('One keyword or type name. Omit to list.'),
                namespace: z.string().optional().describe('With no name: only this namespace.'),
                examples: z.number().int().min(0).max(5).default(2).describe('With a name: how many docs examples to include.'),
            },
            annotations: readOnly('ElicitJS keywords'),
        },
        wrap(async ({ name, namespace, examples }) => {
            const cat = await getCatalog();
            if (!name) {
                if (namespace && !cat.namespaces.some((n) => n.name === namespace)) {
                    return errorResult(`No namespace "${namespace}". Namespaces: ${cat.namespaces.map((n) => n.name).join(', ')}.`);
                }
                return textResult(listing(cat, namespace));
            }
            const matches = resolveKeyword(cat, name);
            if (!matches.length) {
                const type = typeWithParents(cat.typesDts, name.trim());
                if (type.length) return textResult(`// types.d.ts\n${type.join('\n\n')}`);
                const near = cat.entries.filter((e) => e.keyword.toLowerCase().includes(name.toLowerCase())).slice(0, 10).map((e) => e.keyword);
                return errorResult(`No keyword or type named "${name}".${near.length ? ` Close: ${near.join(', ')}.` : ' Call elicit_keywords with no name to list them.'}`);
            }
            return textResult(matches.map((e) => detail(cat, e, examples)).join('\n\n---\n\n'));
        }),
    );
}
