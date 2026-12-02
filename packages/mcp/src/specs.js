// specs.js — the specs a call has seen, by id, so the next call can send a patch
// instead of the whole spec.
//
// MCP 2026-07-28 has no protocol sessions: state across calls is a handle the
// server mints and the model passes back as a tool argument. Each spec a tool
// receives (even one with something to fix) gets an id; `{ specId, patch }`
// applies a JSON Patch (RFC 6902) to that spec and gets a new id, so every
// version stays addressable. A path may name an array item by its `id`, its
// `name` or, when only one item has it, its `type` (`/marks/barY/channels/y`),
// because a model slips on indices. The store keeps the latest MAX in memory and is
// gone when the server restarts.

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

const unescape = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');

/** `/marks/0/channels` -> the parent object and the last key, creating nothing. */
function locate(doc, path, op) {
    if (path === '') return { parent: null, key: null };
    if (!path.startsWith('/')) throw new Error(`patch ${op}: path "${path}" must start with "/"`);
    const parts = path.slice(1).split('/').map(unescape);
    let parent = doc;
    for (const p of parts.slice(0, -1)) {
        if (Array.isArray(parent)) { parent = parent[index(parent, p, op, path, false)]; continue; }
        if (parent == null || typeof parent !== 'object' || !(p in parent)) throw new Error(`patch ${op}: "${path}" does not exist`);
        parent = parent[p];
    }
    if (parent == null || typeof parent !== 'object') throw new Error(`patch ${op}: "${path}" does not exist`);
    return { parent, key: parts[parts.length - 1] };
}

/** The item an array path segment names by `id`, then `name`, then a `type` only one item has. */
function named(arr, key, op, path) {
    for (const field of ['id', 'name', 'type']) {
        const hits = arr.flatMap((item, i) => (item && typeof item === 'object' && item[field] === key ? [i] : []));
        if (hits.length === 1) return hits[0];
        if (hits.length > 1) throw new Error(`patch ${op}: ${hits.length} items have ${field} "${key}" at "${path}"; use an index (${hits.join(', ')}) or give each an id`);
    }
    throw new Error(`patch ${op}: no item with id, name or type "${key}" at "${path}"`);
}

function index(arr, key, op, path, allowEnd) {
    if (key === '-' && allowEnd) return arr.length;
    if (!/^\d+$/.test(key)) return named(arr, key, op, path);
    const i = Number(key);
    if (!Number.isInteger(i) || i < 0 || i > arr.length || (!allowEnd && i === arr.length)) throw new Error(`patch ${op}: no index ${key} at "${path}"`);
    return i;
}

function get(doc, path) {
    const { parent, key } = locate(doc, path, 'get');
    if (parent === null) return doc;
    const v = Array.isArray(parent) ? parent[index(parent, key, 'get', path, false)] : parent[key];
    if (v === undefined) throw new Error(`patch: "${path}" does not exist`);
    return v;
}

function remove(doc, path, op = 'remove') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) throw new Error(`patch ${op}: cannot remove the whole spec`);
    if (Array.isArray(parent)) return parent.splice(index(parent, key, op, path, false), 1)[0];
    if (!(key in parent)) throw new Error(`patch ${op}: "${path}" does not exist`);
    const v = parent[key];
    delete parent[key];
    return v;
}

function add(doc, path, value, op = 'add') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) return value;
    if (Array.isArray(parent)) parent.splice(index(parent, key, op, path, true), 0, value);
    else parent[key] = value;
    return doc;
}

/**
 * Apply a JSON Patch: add, remove, replace, move, copy and test.
 * @param {any} spec
 * @param {Array<{ op: string, path: string, value?: any, from?: string }>} ops
 */
export function applyPatch(spec, ops) {
    if (!Array.isArray(ops)) throw new Error('patch must be an array of JSON Patch operations: [{ "op": "replace", "path": "/width", "value": 500 }]');
    let doc = structuredClone(spec);
    for (const o of ops) {
        const op = o && o.op;
        const val = () => structuredClone(o.value);
        if (op === 'add') doc = add(doc, o.path, val());
        else if (op === 'remove') remove(doc, o.path);
        else if (op === 'replace') {
            if (o.path === '') doc = val();
            else { remove(doc, o.path, 'replace'); doc = add(doc, o.path, val(), 'replace'); }
        } else if (op === 'move') doc = add(doc, o.path, remove(doc, o.from, 'move'), 'move');
        else if (op === 'copy') doc = add(doc, o.path, structuredClone(get(doc, o.from)), 'copy');
        else if (op === 'test') {
            if (JSON.stringify(get(doc, o.path)) !== JSON.stringify(o.value)) throw new Error(`patch test failed at "${o.path}"`);
        } else throw new Error(`patch: unknown op ${JSON.stringify(op)}; use add, remove, replace, move, copy or test`);
    }
    return doc;
}
