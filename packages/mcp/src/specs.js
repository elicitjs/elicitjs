// specs.js — the specs a call has seen, by id, so the next call can send a patch
// instead of the whole spec.
//
// MCP 2026-07-28 has no protocol sessions: state across calls is a handle the
// server mints and the model passes back as a tool argument. Each spec a tool
// receives (even one with something to fix) gets an id; `{ specId, patch }`
// applies a JSON Patch (RFC 6902) via `elicitjs/agent`'s `patchSpec` (supporting
// named array segments like `/marks/barY/channels/y`) and gets a new id.
import { patchSpec } from 'elicitjs/agent';

const MAX = 100;
const store = new Map();
let next = 1;

/** Keep a spec; returns its id. */
export function keep(spec) {
    const id = `s${next++}`;
    store.set(id, structuredClone(spec));
    if (store.size > MAX) store.delete(store.keys().next().value);
    return id;
}

/** The spec an id names, or a throw that says what to do. */
export function recall(id) {
    const spec = store.get(String(id));
    if (!spec) throw new Error(`No spec "${id}": the server keeps the last ${MAX} specs and forgets them when it restarts. Send the whole spec instead.`);
    return structuredClone(spec);
}

export const applyPatch = patchSpec;
