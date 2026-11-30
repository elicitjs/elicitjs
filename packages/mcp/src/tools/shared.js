// shared.js — result shapes and the spec input every spec tool takes.
import { z } from 'zod';

export const json = (v) => JSON.stringify(v, null, 2);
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

const SPEC_FULL = 'A JSON spec, as compile() takes it: { "width", "height", "data", "schema", "marks": [{ "type": "barY", "channels": { … } }], "constraints": [{ "type": "clamp", … }], … }. Each factory call is an object with a "type". Call elicit_skill for the form.';
const SPEC_REF = 'A JSON spec, as on elicit_validate.';
const CODE = 'Instead of `spec`: JavaScript in the docs-example dialect, `const chart = Elicit({ … }); mount(chart.dom());`, with marks, elements, constraints and universal edits as bare names (`barY`, `axisX`, `clamp`, `move`) and scoped edits under `edit.*`.';

/**
 * The spec input: `spec` (JSON), plus `code` on the local server. Only the
 * first tool spells the spec out; the rest refer to it, which keeps every
 * tool definition small.
 */
export function specInput({ local, full = false }) {
    const shape = {
        spec: z.record(z.string(), z.any()).optional().describe(full ? SPEC_FULL : SPEC_REF),
    };
    if (local) shape.code = z.string().optional().describe(CODE);
    return shape;
}

/** The `{ spec }` or `{ code }` a call gave, or a throw that says what is wrong. */
export function inputOf(args, { local }) {
    const hasSpec = args.spec != null;
    const hasCode = local && typeof args.code === 'string' && args.code.trim() !== '';
    if (hasSpec && hasCode) throw new Error('Pass `spec` or `code`, not both.');
    if (hasSpec) return { spec: args.spec };
    if (hasCode) return { code: args.code };
    throw new Error(local ? 'Pass the chart as `spec` (JSON) or `code`.' : 'Pass the chart as `spec` (JSON).');
}
