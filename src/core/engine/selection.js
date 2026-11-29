// @ts-check
import { isBareForm, fieldsOf } from '../schema.js';
import { sameValue } from '../../edit/shared.js';
import { warn } from '../dev.js';

/**
 * Selection: which rows the reader has picked, and the API that drives it.
 *
 * Keys are qualified by table (node 3 is not link 3). The public API is
 * index-based and means the primary table. Selection is not belief data: it
 * fires `select`, never `change`, and bypasses undo.
 *
 * A key names a row by its index, so when a table's rows are replaced the keys
 * follow their rows to the new indices (`follow`).
 *
 * @param {import('../dataset.js').DataState} state
 * @param {{
 *   schemaSpec: import('../../types').SchemaSpec,
 *   selected: Set<string>,
 *   listeners: { select: Set<Function> },
 *   primaryRows: () => any[],
 *   reportedRows: (name: string) => any[],
 *   rowIndexOf: (name: string, i: number) => number,
 *   reportedIndexOf: (name: string, j: number) => number | null,
 *   update: () => void,
 * }} deps
 */
export function createSelection(state, deps) {
    const { schemaSpec, selected, listeners, primaryRows, reportedRows, rowIndexOf, reportedIndexOf } = deps;

    /** @param {string} table @param {number} index @returns {string} */
    const selKey = (table, index) => `${table}\u0000${index}`;
    /** @param {string} key @returns {{ table: string, index: number }} */
    const selParse = (key) => {
        const at = key.indexOf('\u0000');
        return { table: key.slice(0, at), index: Number(key.slice(at + 1)) };
    };
    // The row arrays the keys were last read against, per table.
    /** @type {Record<string, any[]>} */
    const seen = {};
    /** The field a table declares as its key, or null. @param {string} table @returns {string | null} */
    const keyOf = (table) => {
        for (const [field, spec] of Object.entries(fieldsOf(schemaSpec, table) || {})) {
            if (spec && spec.key === true) return field;
        }
        return null;
    };

    /**
     * Where row `i` of `before` is in `after`, or null when it is gone. The same
     * object is the same row. A row that was rewritten is placed between the
     * nearest rows that were not; with no such rows (an undo restores copies) the
     * whole table is that span.
     * @param {any[]} before
     * @param {any[]} after
     * @param {number} i
     * @param {Map<any, number>} at each row object of `after` -> its index
     * @param {string | null} key the table's key field
     * @returns {number | null}
     */
    const rowAfter = (before, after, i, at, key) => {
        const row = before[i];
        if (row == null) return null;
        const direct = at.get(row);
        if (direct !== undefined) return direct;
        let p = i - 1;
        while (p >= 0 && !at.has(before[p])) p--;
        let n = i + 1;
        while (n < before.length && !at.has(before[n])) n++;
        const lo = p >= 0 ? /** @type {number} */ (at.get(before[p])) + 1 : 0;
        const hi = n < before.length ? /** @type {number} */ (at.get(before[n])) : after.length;
        if (hi < lo) return null; // its neighbours changed order
        // As many rows in the span as before: it was rewritten in place.
        const slot = lo + (i - p - 1);
        if (hi - lo === n - p - 1 && (!key || (after[slot] && sameValue(after[slot][key], row[key])))) return slot;
        // Rows came or went: find it by its key, else by its content.
        const match = key && row[key] != null
            ? (/** @type {any} */ d) => !!d && sameValue(d[key], row[key])
            : (/** @type {any} */ d) => sameValue(d, row);
        // Among equal rows, the one in the same place.
        let rank = 0;
        for (let k = p + 1; k < i; k++) if (match(before[k])) rank++;
        for (let j = lo; j < hi; j++) if (match(after[j]) && rank-- === 0) return j;
        return null;
    };

    // Move each key to where its row is now, for every table whose rows were
    // replaced since the keys were last read. Returns whether a key moved.
    const follow = () => {
        /** @type {Record<string, number[]>} */
        const byTable = {};
        for (const key of selected) {
            const s = selParse(key);
            (byTable[s.table] || (byTable[s.table] = [])).push(s.index);
        }
        /** @type {Map<string, string | null>} */
        const moves = new Map();
        for (const table of Object.keys(byTable)) {
            const now = state.tables[table] || [];
            const was = seen[table];
            seen[table] = now;
            if (!was || was === now) continue;
            /** @type {Map<any, number>} */
            const at = new Map();
            now.forEach((d, j) => { if (d && typeof d === 'object') at.set(d, j); });
            const key = keyOf(table);
            for (const i of byTable[table]) {
                const j = rowAfter(was, now, i, at, key);
                if (j !== i) moves.set(selKey(table, i), j == null ? null : selKey(table, j));
            }
        }
        if (!moves.size) return false;
        // Rebuilt in place and in order: the set is shared, and the first key is the primary.
        const keys = [...selected];
        selected.clear();
        for (const key of keys) {
            const to = moves.has(key) ? moves.get(key) : key;
            if (to != null) selected.add(to);
        }
        return true;
    };

    /** The selected row indices in one table. @param {string} table @returns {Set<number>} */
    const selectionIn = (table) => {
        follow();
        /** @type {Set<number>} */
        const out = new Set();
        for (const key of selected) {
            const s = selParse(key);
            if (s.table === table) out.add(s.index);
        }
        return out;
    };

    // The first live selected index in the primary table, or null. A stale index
    // (row since removed) is skipped.
    const selectionPrimary = () => {
        for (const i of selectionIn(schemaSpec.primary)) {
            if (i >= 0 && i < primaryRows().length) return i;
        }
        return null;
    };

    // Every live selected index in one table, ascending.
    /** @param {string} [table] @returns {number[]} */
    const selectionList = (table = schemaSpec.primary) => {
        const n = (state.tables[table] || []).length;
        return [...selectionIn(table)].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
    };

    // The selection in reported indices (matching `getData()`); context rows are left out.
    /** @param {string} [table] @returns {number[]} */
    const reportedSelection = (table = schemaSpec.primary) => /** @type {number[]} */ (
        selectionList(table).map((i) => reportedIndexOf(table, i)).filter((i) => i != null)
    );
    // Notify a selection change.
    const notifySelect = () => {
        const list = reportedSelection();
        const primary = list.length ? list[0] : null;
        // Single-table charts report bare indices, as getSelectionAll does;
        // multi-table ones report {table, index}, table by table.
        const all = isBareForm(schemaSpec)
            ? list
            : Object.keys(schemaSpec.tables).flatMap((table) =>
                reportedSelection(table).map((index) => ({ table, index })));
        for (const cb of listeners.select) cb(primary, /** @type {any} */ (all));
    };

    // Commit a selection edit to `selected`, skipping constraints and undo.
    // Returns whether the selection moved; it does not render (the caller does).
    // With no `sel` it only follows the rows, after a commit replaced them.
    /** @param {{ index?: number | null, exclusive?: boolean, toggle?: boolean, clear?: boolean } | null} sel */
    const commitSelectionEdit = (sel, table = schemaSpec.primary) => {
        const before = [...selected].join(',');
        follow();
        if (sel) applySelection(sel, table);
        const after = [...selected].join(',');
        if (before === after) return false;
        notifySelect();
        return true;
    };

    // Apply a selection descriptor. `clear` empties; `exclusive` replaces the set;
    // otherwise the write is additive. `toggle` deselects only the sole selection
    // when exclusive, but any member when additive.
    /** @param {{ index?: number | null, exclusive?: boolean, toggle?: boolean, clear?: boolean }} sel */
    const applySelection = (sel, table = schemaSpec.primary) => {
        follow();
        if (sel.clear || sel.index == null) { selected.clear(); return; }
        // A key added now names a row of the table as it is now.
        seen[table] = state.tables[table] || [];
        const key = selKey(table, sel.index);
        const has = selected.has(key);
        if (sel.exclusive !== false) {
            const sole = has && selected.size === 1;
            selected.clear();
            if (sel.toggle && sole) return; // toggled the sole selection off — leave empty
        } else if (sel.toggle && has) {
            selected.delete(key);
            return;
        }
        selected.add(key);
    };

    // ── The public selection API ──────────────────────────────────────────────
    // Each goes through applySelection, like the edit.select gesture.

    // The first selected index, or null.
    const getSelection = () => { const list = reportedSelection(); return list.length ? list[0] : null; };

    // Every selected index, ascending.
    const getSelectionAll = () => reportedSelection();

    // Change the selection from outside a dispatch and render. Returns whether it moved.
    /** @param {{ index?: number | null, exclusive?: boolean, toggle?: boolean, clear?: boolean }} sel */
    const driveSelection = (sel) => {
        const moved = commitSelectionEdit(sel);
        if (moved) deps.update();
        return moved;
    };

    // A reported index -> its row in the primary table, or -1 when it names no
    // row (not a whole number, or out of range). The one check for every route in.
    /** @param {any} index @returns {number} */
    const rowOf = (index) => (Number.isInteger(index) && index >= 0 && index < reportedRows(schemaSpec.primary).length
        ? rowIndexOf(schemaSpec.primary, index)
        : -1);

    // Select exactly the given row (or array of rows), replacing the selection.
    // `null`, an out-of-range index or an empty array clears it.
    /** @param {number | number[] | null} index */
    const select = (index) => {
        // Reported indices in, table indices from here on (see reportedRows).
        if (Array.isArray(index)) {
            const list = index.map(rowOf).filter((i) => i >= 0);
            if (!list.length) return driveSelection({ index: null, clear: true });
            // One commit: `select` fires and the chart renders once.
            const before = [...selected].join(',');
            applySelection({ index: list[0], exclusive: true, toggle: false });
            for (const i of list.slice(1)) applySelection({ index: i, exclusive: false, toggle: false });
            if ([...selected].join(',') === before) return false;
            notifySelect();
            deps.update();
            return true;
        }
        const i = rowOf(index);
        return driveSelection({ index: i < 0 ? null : i, exclusive: true, toggle: false, clear: i < 0 });
    };

    // Add or remove one row, leaving the rest selected.
    /** @param {number} index */
    const toggleSelection = (index) => {
        const i = rowOf(index);
        if (i < 0) {
            warn(
                'toggleSelection:index',
                `toggleSelection(${typeof index === 'number' ? index : JSON.stringify(index)}): there is no such row. ` +
                `The index counts the rows getData() reports, from 0 ` +
                `(${reportedRows(schemaSpec.primary).length} now), so nothing was selected.`
            );
            return false;
        }
        return driveSelection({ index: i, exclusive: false, toggle: true });
    };

    // Select every row of the primary table.
    const selectAll = () => select(reportedRows(schemaSpec.primary).map((_, i) => i));

    // Select rows where `field === value` (or a predicate matches). The first match
    // only, unless `{ all: true }`. No match clears the selection.
    /** @param {any} where @param {any} [value] @param {any} [options] */
    const selectWhere = (where, value, options) => {
        const match = typeof where === 'function'
            ? /** @type {(d: any, i: number) => boolean} */ (where)
            : (/** @type {any} */ d) => d && d[where] === value;
        const rows = reportedRows(schemaSpec.primary);
        if (options && options.all) {
            const hits = rows.map((d, i) => (match(d, i) ? i : -1)).filter((i) => i >= 0);
            return select(hits.length ? hits : null);
        }
        const i = rows.findIndex(match);
        return select(i < 0 ? null : i);
    };

    // Clear the selection entirely.
    const clearSelection = () => driveSelection({ index: null, clear: true });

    return {
        selectionIn, selectionPrimary, selectionList, commitSelectionEdit,
        api: { getSelection, getSelectionAll, select, toggleSelection, selectAll, selectWhere, clearSelection },
    };
}
