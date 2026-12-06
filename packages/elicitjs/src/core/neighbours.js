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

/** Every `ref` column and the key column it names.
 * @param {import('../types').SchemaSpec} spec
 * @returns {{ table: string, field: string, target: { table: string, field: string } }[]}
 */
function refsOf(spec) {
    const out = [];
    for (const [name, table] of Object.entries(spec.tables)) {
        for (const [field, fieldSpec] of Object.entries(table.fields)) {
            if (!fieldSpec || !isRefType(fieldSpec.type)) continue;
            const target = refTargetOf(spec, fieldSpec);
            if (target) out.push({ table: name, field, target });
        }
    }
    return out;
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
    for (const ref of refsOf(spec)) {
        // This row names another: add the row it names.
        if (ref.table === table && row[ref.field] != null) {
            (tables[ref.target.table] || []).forEach((d, i) => {
                if (d && d[ref.target.field] === row[ref.field]) out.push({ table: ref.target.table, index: i });
            });
        }
        // Other rows name this one: add them.
        if (ref.target.table === table && row[ref.target.field] != null) {
            (tables[ref.table] || []).forEach((d, i) => {
                if (!d || d[ref.field] !== row[ref.target.field]) return;
                out.push({ table: ref.table, index: i });
                // A link: the rows at its other ends. Nesting has its own rule below.
                if (ref.table !== table && !(nesting && nesting.table === ref.table)) out.push(...namedBy(spec, tables, ref.table, d));
            });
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

/** The rows a row names through its `ref` columns.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, any[]>} tables
 * @param {string} table
 * @param {any} row
 * @returns {{ table: string, index: number }[]}
 */
function namedBy(spec, tables, table, row) {
    /** @type {{ table: string, index: number }[]} */
    const out = [];
    for (const ref of refsOf(spec)) {
        if (ref.table !== table || row[ref.field] == null) continue;
        (tables[ref.target.table] || []).forEach((d, i) => {
            if (d && d[ref.target.field] === row[ref.field]) out.push({ table: ref.target.table, index: i });
        });
    }
    return out;
}
