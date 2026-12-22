// patch.ts — RFC 6902 JSON Patch with named array segments (`/marks/barY/channels/y`).
//
// An array segment may be a numeric index, `-` (append on `add`), or an item's
// `id`, `name`, or unique `type`, so LLMs don't slip on array indices.
// Never mutates the input spec.

export type JsonPatchOp = {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test',
  path: string,
  value?: any,
  from?: string,
};

const unescape = (s: string) => s.replace(/~1/g, '/').replace(/~0/g, '~');

function clone(v: any) {
    try { return structuredClone(v); } catch { return JSON.parse(JSON.stringify(v)); }
}

/** Find an array item by `id`, then `name`, then a `type` only one item has. */
function named(arr: any[], key: string, op: string, path: string): number {
    for (const field of ['id', 'name', 'type']) {
        const hits: number[] = [];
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

/** Resolve an array segment to a numeric index. */
function indexOf(arr: any[], key: string, op: string, path: string, allowEnd: boolean): number {
    if (key === '-' && allowEnd) return arr.length;
    if (!/^\d+$/.test(key)) return named(arr, key, op, path);
    const i = Number(key);
    if (!Number.isInteger(i) || i < 0 || i > arr.length || (!allowEnd && i === arr.length)) {
        throw new Error(`patch ${op}: no index ${key} at "${path}"`);
    }
    return i;
}

/** Locate the parent container and final key of a JSON Pointer path without creating anything. */
function locate(doc: any, path: string, op: string): { parent: any, key: string | null } {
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

function get(doc: any, path: string) {
    const { parent, key } = locate(doc, path, 'get');
    if (parent === null) return doc;
    const k = key as string;
    const v = Array.isArray(parent) ? parent[indexOf(parent, k, 'get', path, false)] : parent[k];
    if (v === undefined) throw new Error(`patch: "${path}" does not exist`);
    return v;
}

function remove(doc: any, path: string, op: string = 'remove') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) throw new Error(`patch ${op}: cannot remove the whole spec`);
    const k = key as string;
    if (Array.isArray(parent)) return parent.splice(indexOf(parent, k, op, path, false), 1)[0];
    if (!(k in parent)) throw new Error(`patch ${op}: "${path}" does not exist`);
    const v = parent[k];
    delete parent[k];
    return v;
}

function add(doc: any, path: string, value: any, op: string = 'add') {
    const { parent, key } = locate(doc, path, op);
    if (parent === null) return value;
    const k = key as string;
    if (Array.isArray(parent)) parent.splice(indexOf(parent, k, op, path, true), 0, value);
    else parent[k] = value;
    return doc;
}

/**
 * Apply RFC 6902 JSON Patch operations (`add`, `remove`, `replace`, `move`, `copy`, `test`)
 * to a spec, with named array segments (`/marks/barY/channels/y`).
 * Never mutates `spec`.
 */
export function patchSpec(spec: any, ops: JsonPatchOp[]): any {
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
        } else if (op === 'move') doc = add(doc, o.path, remove(doc, o.from as string, 'move'), 'move');
        else if (op === 'copy') doc = add(doc, o.path, clone(get(doc, o.from as string)), 'copy');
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
