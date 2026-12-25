import { refTargetOf, isRefType } from './schema.ts';
import { nestingOf, treeOf } from './hierarchy.ts';
import { membershipOf, setsOf } from './sets.ts';
import type { Datum, SchemaSpec } from '../types.ts';

/** Does this schema link rows to one another (a `ref` column, or nesting)? */
export function hasNeighbours(spec: SchemaSpec): boolean {
    return refsOf(spec).length > 0;
}

const refsCache: WeakMap<SchemaSpec, { table: string, field: string, target: { table: string, field: string } }[]> = new WeakMap();

/** Every `ref` column and the key column it names. */
function refsOf(spec: SchemaSpec): { table: string, field: string, target: { table: string, field: string } }[] {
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
const fieldIndexCache: WeakMap<any[], Map<string, Map<any, number[]>>> = new WeakMap();

/** Row indices in `rows` whose `field` equals `value`, indexed lazily per `(rows, field)`. */
function matchingIndices(rows: Datum[], field: string, value: any): number[] {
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
 * link its two nodes. In a hierarchy, everything nested inside it too. In a sets
 * chart, a set's members, and the sets a member is in.
 */
export function neighboursOf(
    spec: SchemaSpec,
    tables: Record<string, any[]>,
    table: string,
    index: number,
): { table: string, index: number }[] {
    const row = (tables[table] || [])[index];
    if (!row) return [];
    const out: { table: string, index: number }[] = [];
    const nesting = nestingOf(spec);
    const setsSpec = membershipOf(spec);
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
            const isContainment = (nesting && nesting.table === ref.table) || (setsSpec && setsSpec.table === ref.table);
            const expand = ref.table !== table && !isContainment;
            for (const i of matchingIndices(srcRows, ref.field, row[ref.target.field])) {
                out.push({ table: ref.table, index: i });
                // A link: the rows at its other ends. Nesting and sets have their own rules below.
                if (expand) namedBy(refs, tables, ref.table, srcRows[i], out);
            }
        }
    }
    // In a hierarchy, every node lit here brings what is nested inside it.
    if (nesting) {
        const tree = treeOf(spec, tables);
        const lit = out.filter((n) => n.table === nesting.nodes).map((n) => n.index);
        if (table === nesting.nodes) lit.push(index);
        for (const i of lit) {
            for (const d of tree.descendantsOf(i)) out.push({ table: nesting.nodes, index: d });
        }
    }
    // In a sets graph, a lit set brings its members (and transitively nested sets).
    if (setsSpec) {
        const sg = setsOf(spec, tables);
        const lit = out.filter((n) => n.table === setsSpec.nodes).map((n) => n.index);
        if (table === setsSpec.nodes) lit.push(index);
        for (const i of lit) {
            for (const d of sg.descendantsOf(i)) out.push({ table: setsSpec.nodes, index: d });
        }
        // The sets around the row itself, without their other members.
        if (table === setsSpec.nodes) {
            for (const s of sg.ancestorsOf(index)) out.push({ table: setsSpec.nodes, index: s });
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

/** Append the rows `row` names through its `ref` columns into `out`. */
function namedBy(
    refs: { table: string, field: string, target: { table: string, field: string } }[],
    tables: Record<string, any[]>,
    table: string,
    row: Datum,
    out: { table: string, index: number }[],
) {
    for (const ref of refs) {
        if (ref.table !== table || row[ref.field] == null) continue;
        const targetRows = tables[ref.target.table] || [];
        for (const i of matchingIndices(targetRows, ref.target.field, row[ref.field])) {
            out.push({ table: ref.target.table, index: i });
        }
    }
}
