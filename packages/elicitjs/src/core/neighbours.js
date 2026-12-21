// @ts-check
import { refTargetOf, isRefType } from './schema.js';
import { nestingOf, treeOf } from './hierarchy.js';

/**
 * Does this schema link rows to one another (a `ref` column, or nesting)?
 * @param {import('../types').SchemaSpec} spec
 * @returns {boolean}
 */
export function hasNeighbours(spec) {
    return refsOf(spec).length > 0;
}

/** @type {WeakMap<import('../types').SchemaSpec, { table: string, field: string, target: { table: string, field: string } }[]>} */
const refsCache = new WeakMap();

/** Every `ref` column and the key column it names.
 * @param {import('../types').SchemaSpec} spec
 * @returns {{ table: string, field: string, target: { table: string, field: string } }[]}
 */
function refsOf(spec) {
    let out = refsCache.get(spec);
    if (out) return out;
    out = [];
    for (const [name, table] of Object.entries(spec.tables)) {
        for (const [field, fieldSpec] of Object.entries(table.fields)) {
            if (!fieldSpec || !isRefType(fieldSpec.type)) continue;
            const target = refTargetOf(spec, fieldSpec);
            if (target) out.push({ table: name, field, target });
        }
    }
    refsCache.set(spec, out);
    return out;
}

/** Per-table-array value -> row-indices index, keyed by row array identity (arrays are replaced, never mutated). */
/** @type {WeakMap<any[], Map<string, Map<any, number[]>>>} */
const fieldIndexCache = new WeakMap();

/**
 * Row indices in `rows` whose `field` equals `value`, indexed lazily per `(rows, field)`.
 * @param {any[]} rows @param {string} field @param {any} value @returns {number[]}
 */
function matchingIndices(rows, field, value) {
    if (!rows || !rows.length || value == null) return [];
    let byField = fieldIndexCache.get(rows);
    if (!byField) fieldIndexCache.set(rows, (byField = new Map()));
    let byVal = byField.get(field);
    if (!byVal) {
        byVal = new Map();
        for (let i = 0; i < rows.length; i++) {
            const d = rows[i];
            if (!d) continue;
            const v = d[field];
            if (v == null) continue;
            let list = byVal.get(v);
            if (!list) byVal.set(v, (list = []));
            list.push(i);
        }
        byField.set(field, byVal);
    }
    return byVal.get(value) || [];
}

/**
 * The rows linked to a row: the rows it references, the rows that reference it,
 * and through a row of another table that references it, the other rows that
 * one names. So a node lights its links and the nodes at their other ends, and a
 * link its two nodes. In a hierarchy, everything nested inside it too.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, any[]>} tables
 * @param {string} table
 * @param {number} index
 * @returns {{ table: string, index: number }[]}
 */
export function neighboursOf(spec, tables, table, index) {
    const row = (tables[table] || [])[index];
    if (!row) return [];
    /** @type {{ table: string, index: number }[]} */
    const out = [];
    const nesting = nestingOf(spec);
    const refs = refsOf(spec);
    for (const ref of refs) {
        // This row names another: add the row it names.
        if (ref.table === table && row[ref.field] != null) {
            const targetRows = tables[ref.target.table] || [];
            for (const i of matchingIndices(targetRows, ref.target.field, row[ref.field])) {
                out.push({ table: ref.target.table, index: i });
            }
        }
        // Other rows name this one: add them.
        if (ref.target.table === table && row[ref.target.field] != null) {
            const srcRows = tables[ref.table] || [];
            const expand = ref.table !== table && !(nesting && nesting.table === ref.table);
            for (const i of matchingIndices(srcRows, ref.field, row[ref.target.field])) {
                out.push({ table: ref.table, index: i });
                // A link: the rows at its other ends. Nesting has its own rule below.
                if (expand) namedBy(refs, tables, ref.table, srcRows[i], out);
            }
        }
    }
    // In a hierarchy, every node lit here brings what is nested inside it: the
    // row's own contents and a linked container's.
    if (nesting) {
        const tree = treeOf(spec, tables);
        const lit = out.filter((n) => n.table === nesting.nodes).map((n) => n.index);
        if (table === nesting.nodes) lit.push(index);
        for (const i of lit) {
            for (const d of tree.descendantsOf(i)) out.push({ table: nesting.nodes, index: d });
        }
    }
    // Each row once, and not the row itself.
    const seen = new Set([`${table}:${index}`]);
    return out.filter((n) => {
        const k = `${n.table}:${n.index}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/** Append the rows `row` names through its `ref` columns into `out`.
 * @param {{ table: string, field: string, target: { table: string, field: string } }[]} refs
 * @param {Record<string, any[]>} tables
 * @param {string} table
 * @param {any} row
 * @param {{ table: string, index: number }[]} out
 */
function namedBy(refs, tables, table, row, out) {
    for (const ref of refs) {
        if (ref.table !== table || row[ref.field] == null) continue;
        const targetRows = tables[ref.target.table] || [];
        for (const i of matchingIndices(targetRows, ref.target.field, row[ref.field])) {
            out.push({ table: ref.target.table, index: i });
        }
    }
}
