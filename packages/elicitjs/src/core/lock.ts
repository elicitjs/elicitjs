// lock.ts — read-only rows. `DatasetSpec.lock` marks rows as given rather than
// elicited: no gesture can change or delete them; creating rows stays free.
// Two halves:
//   data     a dataset invariant the engine runs last. It repairs rather than
//            rejects: locked rows snap back and the free part of the proposal
//            commits. Deleting a locked row cannot be repaired, so only that rejects.
//   pointer  the engine stamps `locked` on locked rows' nodes, making them
//            pointer-transparent and invisible to proximity picks. A line's
//            connector is locked when every row of its series is.

import { defineConstraint } from '../constraints/define.ts';
import { warn } from './dev.ts';
import { seriesKeyOf } from './util.ts';
import type { Actor, Constraint, ContextSpec, Datum, FeatureNode, LockSpec } from '../types.ts';
import type { Feature } from './engine/types.ts';

/**
 * Canonical value key for a row: key-order independent (an edit rebuilds a datum
 * by spreading, which can reorder its keys) and stable for Dates (JSON gives the
 * ISO string). Rows are flat records, so this is a cheap deep-equal.
 */
function rowKey(row: Datum): string {
    if (row == null || typeof row !== 'object') return JSON.stringify(row) || 'null';
    return JSON.stringify(Object.keys(row).sort().map((k) => [k, row[k]]));
}

/**
 * Resolve `spec.lock` for one table into a row predicate.
 *   'seed' / true  -> the rows this table was seeded with. They stay at the head,
 *                     so indices are stable; `seedCount` is read live because
 *                     setData re-seeds.
 *   (datum, index, table, actor) -> an arbitrary predicate.
 * @param seedCount how many rows of this table are currently seeded
 * @param table the table's name, passed on to a predicate lock
 * @param actor who is attempting the write (default `'person'`)
 * @returns null = nothing locked
 */
export function resolveLock(
    lock: LockSpec | undefined,
    seedCount: () => number,
    table?: string,
    actor: Actor = 'person',
): ((datum: Datum, index: number) => boolean) | null {
    if (lock == null || lock === false) return null;
    if (typeof lock === 'function') return (d, i) => !!lock(structuredClone(d), i, table, actor);
    if (lock === true || lock === 'seed') return (_d, i) => i < seedCount();
    warn(
        'invalid-value', 'spec:lock',
        `spec.lock: expected "seed", true, or a (datum, index) => boolean ` +
        `predicate; got ${JSON.stringify(lock)}. Nothing is locked.`, { path: 'lock' }
    );
    return null;
}

/**
 * Resolve `spec.context` for one table into the predicate that picks its context
 * rows (reference data: drawn and locked, left out of what the chart reports).
 *   true                  -> every seeded row
 *   (datum, index, table) -> the seeded rows it accepts
 * Asked once, of the seed, and kept as row identity. Never re-ask it of live rows:
 * an answer dragged into the region would vanish from the reported data.
 * @returns null = no context rows
 */
export function resolveContext(
    context: ContextSpec | undefined,
    table: string,
): ((datum: Datum, index: number) => boolean) | null {
    if (context == null || context === false) return null;
    if (context === true) return () => true;
    if (typeof context === 'function') return (d, i) => !!context(structuredClone(d), i, table);
    warn(
        'invalid-value', 'spec:context',
        `spec.context: expected true (every seeded row) or a (datum, index, table) => ` +
        `boolean predicate over the seeded rows; got ${JSON.stringify(context)}. ` +
        `No row is context.`, { path: 'context' }
    );
    return null;
}

/**
 * The dataset invariant behind a lock: locked rows survive every edit as the same
 * row object, so identity-keyed state (the context set) survives too.
 */
export function lockConstraint(isLocked: (datum: Datum, index: number) => boolean): Constraint {
    return defineConstraint(({ data, oldData }) => {
        if (!oldData || !oldData.length) return undefined;

        // Indices no longer line up when rows were removed, or when an old row sits
        // at a new index (a splice, or a count that dropped a row and appended one).
        // Restoring by index would overwrite a free row, so judge by survival instead.
        const aligned = data.length >= oldData.length
            && oldData.every((row, i) => data[i] === row || data.indexOf(row) < 0);
        if (!aligned) return survives(data, oldData, isLocked);

        // Indices line up (in-place edit, append, upsert): restore each locked row
        // the proposal touched (by identity) and keep the rest.
        let out: any[] | null = null;
        for (let i = 0; i < oldData.length; i++) {
            const row = oldData[i];
            if (!isLocked(row, i)) continue;
            if (data[i] === row) continue;
            out = out || data.slice();
            out[i] = row;
        }
        return out || undefined;
    }, { type: 'lock' });
}

/**
 * The survival half of the lock, for a delete or a splice. Every locked row must be
 * present, matched by identity then by value (each proposal row claimed once); a
 * value match is swapped back to the original object. `false` when one is gone.
 */
function survives(
    data: Datum[],
    oldData: Datum[],
    isLocked: (datum: Datum, index: number) => boolean,
): any[] | false | undefined {
    const claimed: Set<number> = new Set();
    const keys: (string | undefined)[] = [];
    const keyAt = (j: number) => (keys[j] === undefined ? (keys[j] = rowKey(data[j])) : keys[j]);
    let out: any[] | null = null;
    for (let i = 0; i < oldData.length; i++) {
        const row = oldData[i];
        if (!isLocked(row, i)) continue;
        let j = data.indexOf(row);
        if (j >= 0 && claimed.has(j)) j = -1;
        if (j < 0) {
            const k = rowKey(row);
            for (let m = 0; m < data.length; m++) {
                if (!claimed.has(m) && keyAt(m) === k) { j = m; break; }
            }
        }
        if (j < 0) return false; // a locked row was deleted or changed
        claimed.add(j);
        if (data[j] !== row) { out = out || data.slice(); out[j] = row; }
    }
    return out || undefined;
}

/**
 * Is this scene node's row locked? A datum-bearing node (index) asks the predicate
 * directly. A connector node — a line's path, which has a `series` but no datum —
 * is locked when every row of its series is, so proximity picking sees a fully
 * locked line as not being there at all.
 * @param data the rows the scene was built from (preview or committed)
 */
export function isNodeLocked(
    node: FeatureNode,
    feature: Feature,
    data: Datum[],
    isLocked: (datum: Datum, index: number) => boolean,
): boolean {
    if (node.index != null) {
        const row = data[node.index];
        return row != null && isLocked(row, node.index);
    }
    if (node.series === undefined) return false;
    const sField = feature.seriesKey || null;
    // By key, so a Date series matches its equal but distinct Dates.
    const key = seriesKeyOf(node.series);
    let any = false;
    for (let i = 0; i < data.length; i++) {
        const row = data[i];
        if (sField && seriesKeyOf(row[sField]) !== key) continue;
        any = true;
        if (!isLocked(row, i)) return false;
    }
    return any;
}
