// relations.ts — pure relational integrity for multi-table & network datasets:
// cached key indexing, ref edges, canonical DatasetStructure summaries, key/ref/
// link/DAG problem checkers, and transactional integrity planning (key uniqueness,
// key-rename cascades, ref validation, and onDelete cascade/restrict/setNull).

import { isRefType, linksIn, refTargetOf } from './schema.ts';
import { insideOf, nestingOf } from './hierarchy.ts';
import type {
    DatasetStructure, Datum, OnDeletePolicy, RefSummary, SchemaSpec,
} from '../types.ts';

export type RefEdge = {
    table: string;
    field: string;
    target: { table: string; field: string };
    onDelete: OnDeletePolicy;
};

export type KeyProblem = {
    kind: 'null' | 'duplicate';
    row: number;
    value: unknown;
    key: string;
};

export type RefProblem = {
    row: number;
    field: string;
    value: unknown;
    target: { table: string; field: string };
    key: string;
};

export type LinkProblem = {
    kind: 'self-loop' | 'duplicate' | 'cycle';
    row: number;
    source: unknown;
    target: unknown;
    key: string;
};

export type IntegrityRejection =
    | { ok: false; reason: 'duplicate-key'; table: string; field: string; value: unknown }
    | { ok: false; reason: 'null-key'; table: string; field: string }
    | { ok: false; reason: 'dangling-ref'; table: string; field: string; value: unknown; target: { table: string; field: string } }
    | { ok: false; reason: 'ref-restricted'; table: string; field: string; target: string; value: unknown };

export type IntegrityPlan =
    | IntegrityRejection
    | {
        ok: true;
        draft: Record<string, Datum[]>;
        cascadedTables: string[];
        /** the committed rows of each table a key rename changed or reached, with the new keys: what the rules compare the draft with */
        renamed: Record<string, Datum[]>;
    };

const VALID_ON_DELETE: ReadonlySet<string> = new Set(['cascade', 'restrict', 'setNull']);

export function onDeleteOf(value: unknown): OnDeletePolicy {
    return typeof value === 'string' && VALID_ON_DELETE.has(value) ? (value as OnDeletePolicy) : 'cascade';
}

// ── Cached key indexing ───────────────────────────────────────────────────────

const keyIndexCache: WeakMap<Datum[], Map<string, Map<unknown, number>>> = new WeakMap();

/** First-seen row index per non-null value of `field`, cached by row array identity. */
export function keyIndexOf(rows: Datum[] | undefined, field: string): Map<unknown, number> {
    if (!rows || !rows.length || !field) return new Map();
    let byField = keyIndexCache.get(rows);
    if (!byField) keyIndexCache.set(rows, (byField = new Map()));
    let hit = byField.get(field);
    if (!hit) {
        hit = new Map();
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const v = row ? row[field] : undefined;
            if (v !== undefined && v !== null && !hit.has(v)) hit.set(v, i);
        }
        byField.set(field, hit);
    }
    return hit;
}

// ── Ref edges & canonical structure ──────────────────────────────────────────

const refEdgesCache: WeakMap<SchemaSpec, RefEdge[]> = new WeakMap();

/** Every resolvable `ref` / end column across all tables of a schema. */
export function refEdgesOf(spec: SchemaSpec): RefEdge[] {
    let edges = refEdgesCache.get(spec);
    if (edges) return edges;
    edges = [];
    for (const [name, table] of Object.entries(spec.tables)) {
        for (const [field, fieldSpec] of Object.entries(table.fields)) {
            if (!fieldSpec || !isRefType(fieldSpec.type)) continue;
            const target = refTargetOf(spec, fieldSpec);
            if (!target) continue;
            edges.push({
                table: name,
                field,
                target,
                onDelete: onDeleteOf(fieldSpec.onDelete),
            });
        }
    }
    refEdgesCache.set(spec, edges);
    return edges;
}

/** Tables that at least one links table references (as source or target). */
export function referencedNodeTables(spec: SchemaSpec): Set<string> {
    const out: Set<string> = new Set();
    if (spec.byRole.nodes) out.add(spec.byRole.nodes);
    for (const l of spec.links || []) {
        if (l.sourceEnd && l.sourceEnd.table) out.add(l.sourceEnd.table);
        if (l.targetEnd && l.targetEnd.table) out.add(l.targetEnd.table);
        if (l.nodes) out.add(l.nodes);
    }
    return out;
}

/** Build a fresh, serializable `DatasetStructure` summary from a canonical `SchemaSpec`. */
export function structureOf(spec: SchemaSpec): DatasetStructure {
    const edges = refEdgesOf(spec);
    const tables: DatasetStructure['tables'] = {};
    for (const [name, t] of Object.entries(spec.tables)) {
        const refs: RefSummary[] = edges
            .filter((e) => e.table === name)
            .map((e) => ({ field: e.field, to: { table: e.target.table, field: e.target.field }, onDelete: e.onDelete }));
        tables[name] = { role: t.role, key: t.key, refs };
    }
    const links = (spec.links || []).map((l) => ({
        table: l.table,
        source: { field: l.sourceEnd.field, table: l.sourceEnd.table, key: l.sourceEnd.key },
        target: { field: l.targetEnd.field, table: l.targetEnd.table, key: l.targetEnd.key },
        directed: !!l.directed,
        multi: !!l.multi,
        selfLoops: !!l.selfLoops,
        acyclic: !!l.acyclic,
        tree: !!l.tree,
        sets: !!l.sets,
    }));
    return {
        structure: spec.structure,
        primary: spec.primary,
        tables,
        links,
    };
}

// ── Pure problem checkers ────────────────────────────────────────────────────

function stableVal(v: unknown): string {
    if (v instanceof Date) return `D:${v.getTime()}`;
    return `${typeof v}:${String(v)}`;
}

/**
 * Null or duplicate values in a table's `key: true` column.
 * Keys are occurrence-indexed so delta checks catch every newly added violation.
 */
export function keyProblems(spec: SchemaSpec, tables: Record<string, Datum[]>, table: string): KeyProblem[] {
    const t = spec.tables[table];
    if (!t || !t.key) return [];
    const keyCol = t.key;
    const rows = (tables && tables[table]) || [];
    const out: KeyProblem[] = [];
    const counts: Map<unknown, number> = new Map();
    let nulls = 0;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row) continue;
        const v = row[keyCol];
        if (v === undefined || v === null) {
            nulls++;
            out.push({ kind: 'null', row: i, value: v, key: `null:${nulls}` });
            continue;
        }
        const n = (counts.get(v) || 0) + 1;
        counts.set(v, n);
        if (n > 1) {
            out.push({ kind: 'duplicate', row: i, value: v, key: `dup:${stableVal(v)}:${n}` });
        }
    }
    return out;
}

/**
 * Non-null `ref` / end values in `table` that do not exist in the live rows of
 * their target table. Null/undefined values are allowed (half-built rows).
 */
export function refProblems(spec: SchemaSpec, tables: Record<string, Datum[]>, table: string): RefProblem[] {
    const edges = refEdgesOf(spec).filter((e) => e.table === table);
    if (!edges.length) return [];
    const rows = (tables && tables[table]) || [];
    if (!rows.length) return [];
    const out: RefProblem[] = [];
    const counts: Map<string, number> = new Map();
    for (const edge of edges) {
        const targetIndex = keyIndexOf(tables[edge.target.table], edge.target.field);
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (!row) continue;
            const v = row[edge.field];
            if (v === undefined || v === null) continue;
            if (!targetIndex.has(v)) {
                const base = `${edge.field}:${stableVal(v)}`;
                const n = (counts.get(base) || 0) + 1;
                counts.set(base, n);
                out.push({ row: i, field: edge.field, value: v, target: edge.target, key: `${base}:${n}` });
            }
        }
    }
    return out;
}

/** Check whether `target` is reachable from `start` following directed adjacency lists. */
function reachesKey(start: unknown, target: unknown, adj: Map<unknown, Set<unknown>>): boolean {
    const seen: Set<unknown> = new Set([start]);
    const queue: unknown[] = [start];
    while (queue.length) {
        const cur = queue.shift();
        const nexts = adj.get(cur);
        if (!nexts) continue;
        for (const n of nexts) {
            if (n === target) return true;
            if (!seen.has(n)) { seen.add(n); queue.push(n); }
        }
    }
    return false;
}

/**
 * Violations of a links table's facts (`selfLoops`, `multi`, `directed`, `acyclic`).
 * Tree and sets tables have dedicated checkers (`treeProblems`, `setsProblems`).
 */
export function linkProblems(spec: SchemaSpec, tables: Record<string, Datum[]>, table: string): LinkProblem[] {
    const links = linksIn(spec, table);
    if (!links || !links.source || !links.target || links.tree || links.sets) return [];
    const { source, target, directed, multi, selfLoops, acyclic } = links;
    const sameTable = links.nodes != null;
    const rows = (tables && tables[table]) || [];
    const out: LinkProblem[] = [];
    const pairCounts: Map<string, number> = new Map();
    const adj: Map<unknown, Set<unknown>> | null = acyclic && sameTable ? new Map() : null;

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row) continue;
        const a = row[source];
        const b = row[target];
        if (a === undefined || a === null || b === undefined || b === null) continue;

        if (!selfLoops && sameTable && a === b) {
            const k = `self:${stableVal(a)}`;
            const n = (pairCounts.get(k) || 0) + 1;
            pairCounts.set(k, n);
            out.push({ kind: 'self-loop', row: i, source: a, target: b, key: `${k}:${n}` });
            continue;
        }
        if (!multi) {
            const sa = stableVal(a), sb = stableVal(b);
            // Ends in two tables have an order even when undirected: the same key names two rows.
            const pk = !directed && sameTable && sb < sa ? `dup:${sb}\0${sa}` : `dup:${sa}\0${sb}`;
            const n = (pairCounts.get(pk) || 0) + 1;
            pairCounts.set(pk, n);
            if (n > 1) {
                out.push({ kind: 'duplicate', row: i, source: a, target: b, key: `${pk}:${n}` });
                continue;
            }
        }
        if (adj) {
            if (a === b || reachesKey(b, a, adj)) {
                const k = `cycle:${stableVal(a)}\0${stableVal(b)}`;
                const n = (pairCounts.get(k) || 0) + 1;
                pairCounts.set(k, n);
                out.push({ kind: 'cycle', row: i, source: a, target: b, key: `${k}:${n}` });
                continue;
            }
            let nexts = adj.get(a);
            if (!nexts) adj.set(a, (nexts = new Set()));
            nexts.add(b);
        }
    }
    return out;
}

/** Does `next` introduce any problem key not already present in `before`? */
export function hasNewProblem<T extends { key: string }>(before: T[], next: T[]): T | null {
    if (!next.length) return null;
    const had = new Set(before.map((p) => p.key));
    for (const p of next) {
        if (!had.has(p.key)) return p;
    }
    return null;
}

// ── Transactional integrity planner ──────────────────────────────────────────

/**
 * Validate keys and refs on `changedTables`, cascade any key renames, and plan
 * `onDelete` cascades (`cascade` / `restrict` / `setNull`) for removed target keys.
 *
 * Pure: never mutates `committed` or the input row arrays. The caller then runs
 * `checkRows` (constraints + locks + link/tree/sets invariants) on every table in
 * `cascadedTables` before committing.
 */
export function planIntegrity(
    spec: SchemaSpec,
    committed: Record<string, Datum[]>,
    proposed: Record<string, Datum[]>,
    changedTables: Iterable<string>,
    options: {
        preview?: boolean;
        keyRenames?: Array<{ table: string; from: unknown; to: unknown }>;
    } = {},
): IntegrityPlan {
    const changed = new Set(changedTables);
    const draft: Record<string, Datum[]> = { ...committed, ...proposed };
    const cascaded: Set<string> = new Set();
    const edges = refEdgesOf(spec);

    // 1. Key uniqueness & non-null checks (delta) on directly modified tables.
    for (const t of changed) {
        const keyCol = spec.tables[t] && spec.tables[t].key;
        if (!keyCol) continue;
        const added = hasNewProblem(keyProblems(spec, committed, t), keyProblems(spec, draft, t));
        if (added) {
            return added.kind === 'duplicate'
                ? { ok: false, reason: 'duplicate-key', table: t, field: keyCol, value: added.value }
                : { ok: false, reason: 'null-key', table: t, field: keyCol };
        }
    }

    // 2. Detect & cascade key renames (explicit or single-row in-place key edit).
    const renames: Array<{ table: string; field: string; from: unknown; to: unknown }> = [];
    for (const r of options.keyRenames || []) {
        const keyCol = spec.tables[r.table] && spec.tables[r.table].key;
        if (keyCol && r.from != null && r.to != null && r.from !== r.to) {
            renames.push({ table: r.table, field: keyCol, from: r.from, to: r.to });
        }
    }
    for (const t of changed) {
        const keyCol = spec.tables[t] && spec.tables[t].key;
        if (!keyCol) continue;
        const before = committed[t] || [];
        const after = draft[t] || [];
        if (before.length !== after.length) continue;
        const beforeKeys = keyIndexOf(before, keyCol);
        const afterKeys = keyIndexOf(after, keyCol);
        for (let i = 0; i < after.length; i++) {
            if (before[i] === after[i] || !before[i] || !after[i]) continue;
            const oldK = before[i][keyCol];
            const newK = after[i][keyCol];
            if (oldK == null || newK == null || oldK === newK) continue;
            if (!afterKeys.has(oldK) && !beforeKeys.has(newK)) {
                if (!renames.some((r) => r.table === t && r.from === oldK && r.to === newK)) {
                    renames.push({ table: t, field: keyCol, from: oldK, to: newK });
                }
            }
        }
    }

    const renamedFromByTable: Map<string, Set<unknown>> = new Map();
    const renamed: Record<string, Datum[]> = {};
    if (renames.length && edges.length) {
        for (const r of renames) {
            let set = renamedFromByTable.get(r.table);
            if (!set) renamedFromByTable.set(r.table, (set = new Set()));
            set.add(r.from);
        }
        for (const { table, field, from, to } of renames) {
            renamed[table] = (renamed[table] || committed[table] || [])
                .map((row) => (row && row[field] === from ? { ...row, [field]: to } : row));
        }
        for (const edge of edges) {
            const matching = renames.filter((r) => r.table === edge.target.table && r.field === edge.target.field);
            if (!matching.length) continue;
            const map = new Map(matching.map((r) => [r.from, r.to]));
            const rekey = (rows: Datum[]) => {
                let touched = false;
                const next = rows.map((row) => {
                    if (!row) return row;
                    const v = row[edge.field];
                    if (!map.has(v)) return row;
                    touched = true;
                    return { ...row, [edge.field]: map.get(v) };
                });
                return touched ? next : rows;
            };
            const rows = draft[edge.table] || [];
            const next = rekey(rows);
            if (next !== rows) {
                draft[edge.table] = next;
                cascaded.add(edge.table);
            }
            renamed[edge.table] = rekey(renamed[edge.table] || committed[edge.table] || []);
        }
    }

    // 3. Validate newly written non-null `ref` cells on directly modified tables. A row
    // the proposal left alone names a key this commit removes: step 4 decides that one.
    for (const t of changed) {
        const kept = new Set(committed[t] || []);
        const written = refProblems(spec, draft, t).filter((p) => !kept.has(draft[t][p.row]));
        const added = hasNewProblem(refProblems(spec, committed, t), written);
        if (added) {
            return {
                ok: false,
                reason: 'dangling-ref',
                table: t,
                field: added.field,
                value: added.value,
                target: added.target,
            };
        }
    }

    // 4. Plan delete cascades (`cascade` / `restrict` / `setNull`) to fixpoint.
    // Only keys that existed in `committed` and are now absent from `draft`
    // (and not renamed) trigger cascades — pre-existing dangling seed rows stay untouched.
    if (edges.length) {
        const removedValues = (tableName: string, colName: string): Set<unknown> => {
            const before = keyIndexOf(committed[tableName], colName);
            const after = keyIndexOf(draft[tableName], colName);
            const rekeyed = renamedFromByTable.get(tableName);
            const gone: Set<unknown> = new Set();
            for (const k of before.keys()) {
                if (!after.has(k) && !(rekeyed && rekeyed.has(k))) gone.add(k);
            }
            return gone;
        };

        const nesting = nestingOf(spec);
        // Every pass that changes something drops a row or clears a cell, so it ends.
        for (let passChanged = true; passChanged;) {
            passChanged = false;
            for (const edge of edges) {
                const gone = removedValues(edge.target.table, edge.target.field);
                if (!gone.size) continue;
                const rows = draft[edge.table] || [];
                if (!rows.length) continue;

                if (edge.onDelete === 'restrict') {
                    const hit = rows.find((row) => row && row[edge.field] != null && gone.has(row[edge.field]));
                    if (hit) {
                        return {
                            ok: false,
                            reason: 'ref-restricted',
                            table: edge.table,
                            field: edge.field,
                            target: edge.target.table,
                            value: hit[edge.field],
                        };
                    }
                    continue;
                }

                if (edge.onDelete === 'setNull') {
                    let touched = false;
                    const next = rows.map((row) => {
                        if (!row || row[edge.field] == null || !gone.has(row[edge.field])) return row;
                        touched = true;
                        return { ...row, [edge.field]: null };
                    });
                    if (touched) {
                        draft[edge.table] = next;
                        cascaded.add(edge.table);
                        passChanged = true;
                    }
                    continue;
                }

                // 'cascade' (default)
                let kept = rows.filter((row) => !row || row[edge.field] == null || !gone.has(row[edge.field]));
                if (kept.length !== rows.length) {
                    // A tree node takes every row inside it, so their links go too.
                    if (nesting && nesting.nodes === edge.table) {
                        const stay = new Set(kept);
                        const dropped = rows.filter((row) => !stay.has(row)).map((row) => row[nesting.key]);
                        const inside = insideOf(spec, committed, dropped);
                        if (inside.size) kept = kept.filter((row) => !row || !inside.has(row[nesting.key]));
                    }
                    draft[edge.table] = kept;
                    cascaded.add(edge.table);
                    passChanged = true;
                }
            }
        }
    }

    return { ok: true, draft, cascadedTables: [...cascaded], renamed };
}
