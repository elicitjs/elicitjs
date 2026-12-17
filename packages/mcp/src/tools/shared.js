// shared.js — result shapes and the spec input every spec tool takes.
import { z } from 'zod';
import { keep, recall, applyPatch } from '../specs.js';

export const json = (v) => JSON.stringify(v, null, 2);
/** One line per value: the compact form results use, to keep them short. */
export const compact = (v) => JSON.stringify(v, (_k, x) => (x instanceof Date ? x.toISOString() : x));
/** Keys that hold the grammar (marks, edits, …) rather than data: their arrays are never shortened. */
const GRAMMAR = new Set(['marks', 'parts', 'edits', 'constraints', 'constrain', 'guides', 'elements', 'layout', 'looks', 'axes', 'legends']);
/** An example's JSON prints whole up to this length; past it, its long data arrays are shortened. */
export const EXAMPLE_BUDGET = 3000;

/**
 * An example's JSON in the compact form, with its long data arrays (rows, GeoJSON
 * features, coordinates, at any depth) cut to their first two items and a marker
 * that says how many were left out, largest first, until it fits `budget` and no
 * array left is over 300 characters, so every long array reads the same way.
 * @returns {{ text: string, cut: boolean }}
 */
export function compactExample(value, budget = EXAMPLE_BUDGET) {
    let text = compact(value);
    if (text.length <= budget) return { text, cut: false };
    const copy = JSON.parse(text);
    for (let round = 0; round < 500; round++) {
        // The largest array that holds data, not grammar, with more than two items.
        let best = null;
        const walk = (v, key) => {
            if (Array.isArray(v)) {
                if (!GRAMMAR.has(key) && v.length > 2 && !(typeof v[v.length - 1] === 'string' && v[v.length - 1].startsWith('… '))) {
                    const size = compact(v).length;
                    if (!best || size > best.size) best = { arr: v, size };
                }
                v.forEach((x) => walk(x, key));
            } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
        };
        walk(copy, null);
        // A short list, such as a domain of four names, stays whole.
        if (!best || best.size < 200 || (text.length <= budget && best.size <= 300)) break;
        const left = best.arr.length - 2;
        best.arr.splice(2, left, `… ${left} more rows left out`);
        text = compact(copy);
    }
    return { text, cut: true };
}

/** The line under a shortened example. */
export const cutLine = (id, size = 0) => `The data above was shortened: the structure is whole, so write your own rows in its place. elicitjs_docs "${id}#full" prints it all${size ? ` (${size.toLocaleString('en-US')} characters)` : ''}.`;

/** Rows for the model: compact, with float noise rounded off (55.00000000000001 → 55). */
export const rowsText = (rows) => JSON.stringify(rows, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x instanceof Date ? x.toISOString() : x));
export const textResult = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : json(v) }] });
export const errorResult = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });

/** Every handler goes through this: a throw becomes an error result. */
export const wrap = (fn) => async (args) => {
    try {
        return await fn(args);
    } catch (e) {
        return errorResult(`Error: ${e && e.message ? e.message : e}`);
    }
};

export function readOnly(title) {
    return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
}

export function writes(title) {
    return { title, readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
}

export const SPEC = 'A JSON spec: { "widget": { "type", … } }, or { "width", "height", "data", "schema", "marks": [{ "type": "barY", "channels": { … } }], … }.';
const SPEC_ID = 'Instead of spec: an earlier result\'s specId.';
const PATCH = 'With specId: JSON Patch ops to apply, e.g. [{ "op": "replace", "path": "/width", "value": 500 }].';
const CODE = 'Instead of spec: JavaScript in the docs-example dialect (elicitjs_docs "code").';

/** The spec input: `spec` (JSON) or `specId` + `patch`, plus `code` on the local server. */
export function specInput({ local }) {
    const shape = {
        spec: z.record(z.string(), z.any()).optional().describe(SPEC),
        specId: z.string().optional().describe(SPEC_ID),
        patch: z.array(z.any()).optional().describe(PATCH),
    };
    if (local) shape.code = z.string().optional().describe(CODE);
    return shape;
}

/**
 * The `{ spec, specId }` or `{ code }` a call gave, or a throw that says what is wrong.
 * A JSON spec, given whole or as a patch on an earlier one, is kept under a new id.
 */
export function inputOf(args, { local }) {
    const hasSpec = args.spec != null;
    const hasId = typeof args.specId === 'string' && args.specId !== '';
    const hasCode = local && typeof args.code === 'string' && args.code.trim() !== '';
    if ([hasSpec, hasId, hasCode].filter(Boolean).length > 1) throw new Error('Pass one of `spec`, `specId` (with `patch`) or `code`.');
    if (args.patch != null && !hasId) throw new Error('`patch` applies to an earlier spec: pass its `specId` with it.');
    if (hasSpec) return { spec: args.spec, specId: keep(args.spec) };
    if (hasId) {
        const spec = args.patch ? applyPatch(recall(args.specId), args.patch) : recall(args.specId);
        return { spec, specId: args.patch ? keep(spec) : args.specId };
    }
    if (hasCode) return { code: args.code };
    throw new Error(local ? 'Pass the chart as `spec` (JSON), `specId` (with `patch`) or `code`.' : 'Pass the chart as `spec` (JSON), or `specId` (with `patch`).');
}

/** The line a result ends with, so the next call can patch instead of resending. */
export const specIdLine = (id) => (id ? `specId: ${id} (to change it, send specId and a JSON patch, not the whole spec)` : null);
