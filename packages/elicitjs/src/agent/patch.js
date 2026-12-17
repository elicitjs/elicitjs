// @ts-check
// patch.js — RFC 6902 JSON Patch with named array segments (`/marks/barY/channels/y`).
//
// An array segment may be a numeric index, `-` (append on `add`), or an item's
// `id`, `name`, or unique `type`, so LLMs don't slip on array indices.
// Never mutates the input spec.

/**
 * @typedef {{
 *   op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test',
 *   path: string,
 *   value?: any,
 *   from?: string,
 * }} JsonPatchOp
 */

/** @param {string} s */
const unescape = (s) => s.replace(/~1/g, '/').replace(/~0/g, '~');

/** @param {any} v */
function clone(v) {
    try { return structuredClone(v); } catch { return JSON.parse(JSON.stringify(v)); }
}

/**
 * Find an array item by `id`, then `name`, then a `type` only one item has.
 * @param {any[]} arr
 * @param {string} key
 * @param {string} op
 * @param {string} path
 * @returns {number}
 */
function named(arr, key, op, path) {
    for (const field of ['id', 'name', 'type']) {
        /** @type {number[]} */
        const hits = [];
        for (let i = 0; i < arr.length; i++) {
            const item = arr[i];
            if (item && typeof item === 'object' && item[field] === key) hits.push(i);
        }
        if (hits.length === 1) return hits[0];
        if (hits.length > 1) {
            throw new Error(`patch ${op}: ${hits.length} items have ${field} "${key}" at "${path}"; use an index (${hits.join(', ')}) or give each an id`);
        }
    }
    throw new Error(`patch ${op}: no item with id, name or type "${key}" at "${path}"`);
}

/**
 * Resolve an array segment to a numeric index.
 * @param {any[]} arr
 * @param {string} key
 * @param {string} op
 * @param {string} path
 * @param {boolean} allowEnd
 * @returns {number}
 */
function indexOf(arr, key, op, path, allowEnd) {
    if (key === '-' && allowEnd) return arr.length;
    if (!/^\d+$/.test(key)) return named(arr, key, op, path);
    const i = Number(key);
    if (!Number.isInteger(i) || i < 0 || i > arr.length || (!allowEnd && i === arr.length)) {
        throw new Error(`patch ${op}: no index ${key} at "${path}"`);
    }
    return i;
}

/**
 * Locate the parent container and final key of a JSON Pointer path without creating anything.
 * @param {any} doc
 * @param {string} path
 * @param {string} op
 * @returns {{ parent: any, key: string | null }}
 */
function locate(doc, path, op) {
    if (path === '') return { parent: null, key: null };
    if (typeof path !== 'string' || !path.startsWith('/')) {
        throw new Error(`patch ${op}: path "${path}" must start with "/"`);
    }
    const parts = path.slice(1).split('/').map(unescape);
    let parent = doc;
    for (const p of parts.slice(0, -1)) {
        if (Array.isArray(parent)) {
            parent = parent[indexOf(parent, p, op, path, false)];
            continue;
        }
        if (parent == null || typeof parent !== 'object' || !(p in parent)) {
            throw new Error(`patch ${op}: "${path}" does not exist`);
        }
        parent = parent[p];
    }
    if (parent == null || typeof parent !== 'object') {
        throw new Error(`patch ${op}: "${path}" does not exist`);
    }
    return { parent, key: parts[parts.length - 1] };
}

/** @param {any} doc @param {string} path */
function get(doc, path) {
    const { parent, key } = locate(doc, path, 'get');
    if (parent === null) return doc;
    const k = /** @type {string} */ (key);
    const v = Array.isArray(parent) ? parent[indexOf(parent, k, 'get', path, false)] : parent[k];
    if (v === undefined) throw new Error(`patch: "${path}" does not exist`);
    return v;
}

/** @param {any} doc @param {string} path @param {string} [op] */
function remove(doc, path, op = 'remove') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) throw new Error(`patch ${op}: cannot remove the whole spec`);
    const k = /** @type {string} */ (key);
    if (Array.isArray(parent)) return parent.splice(indexOf(parent, k, op, path, false), 1)[0];
    if (!(k in parent)) throw new Error(`patch ${op}: "${path}" does not exist`);
    const v = parent[k];
    delete parent[k];
    return v;
}

/** @param {any} doc @param {string} path @param {any} value @param {string} [op] */
function add(doc, path, value, op = 'add') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) return value;
    const k = /** @type {string} */ (key);
    if (Array.isArray(parent)) parent.splice(indexOf(parent, k, op, path, true), 0, value);
    else parent[k] = value;
    return doc;
}

/**
 * Apply RFC 6902 JSON Patch operations (`add`, `remove`, `replace`, `move`, `copy`, `test`)
 * to a spec, with named array segments (`/marks/barY/channels/y`).
 * Never mutates `spec`.
 *
 * @param {any} spec
 * @param {JsonPatchOp[]} ops
 * @returns {any}
 */
export function patchSpec(spec, ops) {
    if (!Array.isArray(ops)) {
        throw new Error('patch must be an array of JSON Patch operations: [{ "op": "replace", "path": "/width", "value": 500 }]');
    }
    let doc = clone(spec);
    for (const o of ops) {
        const op = o && o.op;
        const val = () => clone(o.value);
        if (op === 'add') doc = add(doc, o.path, val());
        else if (op === 'remove') remove(doc, o.path);
        else if (op === 'replace') {
            if (o.path === '') doc = val();
            else { remove(doc, o.path, 'replace'); doc = add(doc, o.path, val(), 'replace'); }
        } else if (op === 'move') doc = add(doc, o.path, remove(doc, /** @type {string} */ (o.from), 'move'), 'move');
        else if (op === 'copy') doc = add(doc, o.path, clone(get(doc, /** @type {string} */ (o.from))), 'copy');
        else if (op === 'test') {
            if (JSON.stringify(get(doc, o.path)) !== JSON.stringify(o.value)) {
                throw new Error(`patch test failed at "${o.path}"`);
            }
        } else {
            throw new Error(`patch: unknown op ${JSON.stringify(op)}; use add, remove, replace, move, copy or test`);
        }
    }
    return doc;
}
