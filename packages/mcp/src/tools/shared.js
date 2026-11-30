// shared.js — result shapes and the spec input every spec tool takes.
import { z } from 'zod';
import { keep, recall, applyPatch } from '../specs.js';

export const json = (v) => JSON.stringify(v, null, 2);
/** One line per value: the compact form results use, to keep them short. */
export const compact = (v) => JSON.stringify(v, (_k, x) => (x instanceof Date ? x.toISOString() : x));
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
