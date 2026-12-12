// @ts-check
import { fieldsOf } from '../schema.js';
import { sameValue } from '../../edit/shared.js';
import { warn } from '../dev.js';
import { rowKey } from '../util.js';

// A unique scalar key follows a rewritten row even across surviving neighbours.
// Ambiguous or structured keys need the span and sameValue rules below.
/** @param {any[]} rows @param {string} key */
function uniqueKeys(rows, key) {
    /** @type {Map<any, number>} */
    const index = new Map();
    for (let i = 0; i < rows.length; i++) {
        const value = rows[i]?.[key];
        // Map treats -0 and +0 alike, unlike sameValue.
        if (value == null || typeof value === 'object' || Object.is(value, -0) || index.has(value)) return null;
        index.set(value, i);
    }
    return index;
}

// For ordinary flat records, sorted entries give the same equality as
// sameValue. Leave values that JSON would erase or conflate to rowAfter.
/** @param {any} row */
function flatKey(row) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || row instanceof Date) return null;
    const entries = [];
    for (const name of Object.keys(row).sort()) {
        const v = row[name];
        if (v !== null && typeof v !== 'boolean' && typeof v !== 'string' &&
            !(Number.isFinite(v) && !Object.is(v, -0))) return null;
        entries.push([name, v]);
    }
    return JSON.stringify(entries);
}

/** Match a copied, resized table by occurrence, including unselected duplicates.
 * @param {any[]} before @param {any[]} after */
function copiedPositions(before, after) {
    /** @type {Map<string, number[]>} */
    const positions = new Map();
    for (let i = after.length - 1; i >= 0; i--) {
        const value = flatKey(after[i]);
        if (value === null) return null;
        const indices = positions.get(value);
        if (indices) indices.push(i);
        else positions.set(value, [i]);
    }
    const result = [];
    for (const row of before) {
        const value = flatKey(row);
        if (value === null) return null;
        result.push(positions.get(value)?.pop() ?? null);
    }
    return result;
}

/**
 * Selection: which rows the reader has picked, and the API that drives it.
 *
 * Keys are qualified by table (node 3 is not link 3). The public API names a row
 * of the primary table by its bare index and a row of another table as
 * `{ table, index }`. The primary selection is the first of these: the lowest
 * selected index. Selection is not belief data: it fires `select`, never
 * `change`, and bypasses undo.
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
            const copied = !was.some(d => at.has(d));
            const sameSize = was.length === now.length;
            // A pure deletion leaves no replacement candidates in any gap.
            let next = 0;
            if (!copied && now.length < was.length) {
                for (const row of was) if (row === now[next]) next++;
            }
            const deletion = next === now.length;
            const indices = byTable[table];
            const positions = copied && !sameSize && !key && indices.length > 1
                ? copiedPositions(was, now) : null;
            // Lazily index only if a selected row actually needs matching.
            let keyed;
            for (const i of indices) {
                /** @type {number | null | undefined} */
                let j = at.get(was[i]);
                if (j === i) continue;
                if (j === undefined && deletion) j = null;
                if (copied && sameSize && now[i] && (!key || sameValue(now[i][key], was[i][key]))) continue;
                if (j === undefined && key) {
                    // A single in-place rewrite needs no full key index.
                    if (sameSize && now[i] && sameValue(was[i][key], now[i][key]) &&
                        (i === 0 || at.get(was[i - 1]) === i - 1) &&
                        (i === was.length - 1 || at.get(was[i + 1]) === i + 1)) continue;
                    if (keyed === undefined) keyed = uniqueKeys(was, key) && uniqueKeys(now, key);
                    if (keyed) j = keyed.get(was[i][key]) ?? null;
                }
                if (j === undefined) j = positions ? positions[i] : rowAfter(was, now, i, at, key);
                if (j !== i) moves.set(rowKey(table, i), j == null ? null : rowKey(table, j));
            }
        }
        if (!moves.size) return false;
        // Rebuilt in place: the set is shared.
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

    // The lowest live selected index in the primary table, or null. A stale index
    // (row since removed) is skipped.
    const selectionPrimary = () => {
        const n = primaryRows().length;
        let low = null;
        for (const i of selectionIn(schemaSpec.primary)) {
            if (i >= 0 && i < n && (low == null || i < low)) low = i;
        }
        return low;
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
    // Every selected row as the API names it: the primary table's as bare
    // indices, then each other table's as { table, index }, each ascending.
    /** @returns {import('../../types').RowRef[]} */
    const selectedRefs = () => {
        /** @type {import('../../types').RowRef[]} */
        const out = [...reportedSelection()];
        for (const table of Object.keys(schemaSpec.tables || {})) {
            if (table === schemaSpec.primary) continue;
            for (const index of reportedSelection(table)) out.push({ table, index });
        }
        return out;
    };

    // Notify a selection change: (primary, all), the primary being all[0].
    const notifySelect = () => {
        const all = selectedRefs();
        const primary = all.length ? all[0] : null;
        for (const cb of listeners.select) cb(primary, all);
    };

    // Commit a selection edit to `selected`, skipping constraints and undo.
    // Returns whether the selection moved; it does not render (the caller does).
    // With no `sel` it only follows the rows, after a commit replaced them.
    /** @param {{ index?: number | null, indices?: number[], exclusive?: boolean, toggle?: boolean, clear?: boolean } | null} sel */
    const commitSelectionEdit = (sel, table = schemaSpec.primary) => {
        if (!sel && !selected.size) return false;
        const before = [...selected].join(',');
        follow();
        if (sel) applySelection(sel, table);
        const after = [...selected].join(',');
        if (before === after) return false;
        notifySelect();
        return true;
    };

    // Apply a selection descriptor. `clear` empties; `exclusive` replaces the set
    // (or only `table`'s entries when `tableOnly` is true); otherwise the write is
    // additive. `indices` sets or adds a list of rows at once (brush/lasso select).
    // `toggle` deselects only the sole selection when exclusive, but any member when additive.
    /** @param {{ index?: number | null, indices?: number[], exclusive?: boolean, toggle?: boolean, clear?: boolean, tableOnly?: boolean }} sel */
    const applySelection = (sel, table = schemaSpec.primary) => {
        if (sel.clear) { selected.clear(); return; }
        if (Array.isArray(sel.indices)) {
            seen[table] = state.tables[table] || [];
            if (sel.exclusive !== false) {
                if (sel.tableOnly) {
                    for (const key of [...selected]) {
                        if (selParse(key).table === table) selected.delete(key);
                    }
                } else {
                    selected.clear();
                }
            }
            for (const i of sel.indices) {
                if (i == null) continue;
                const key = rowKey(table, i);
                if (sel.exclusive === false && sel.toggle && selected.has(key)) selected.delete(key);
                else selected.add(key);
            }
            return;
        }
        if (sel.index == null) { selected.clear(); return; }
        // A key added now names a row of the table as it is now.
        seen[table] = state.tables[table] || [];
        const key = rowKey(table, sel.index);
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

    // The primary selection (the lowest index), or null.
    const getSelection = () => { const all = selectedRefs(); return all.length ? all[0] : null; };

    // Every selected row: the primary table's indices, then other tables' refs.
    const getSelectionAll = () => selectedRefs();

    // Change the selection from outside a dispatch and render. Returns whether it moved.
    /** @param {{ index?: number | null, exclusive?: boolean, toggle?: boolean, clear?: boolean }} sel */
    const driveSelection = (sel) => {
        const moved = commitSelectionEdit(sel);
        if (moved) deps.update();
        return moved;
    };

    // A row reference (a bare index in the primary table, or { table, index }) ->
    // { table, index } with the table's own row index, or null when it names no
    // row (not a whole number, out of range, an unknown table). The one check
    // for every route in.
    /** @param {any} ref @returns {{ table: string, index: number } | null} */
    const rowOf = (ref) => {
        const named = ref != null && typeof ref === 'object';
        const table = named ? ref.table : schemaSpec.primary;
        const index = named ? ref.index : ref;
        if (typeof table !== 'string' || !Object.hasOwn(schemaSpec.tables, table)) return null;
        if (!Number.isInteger(index) || index < 0) return null;
        const j = rowIndexOf(table, index);
        return j < 0 || j >= state.tables[table].length ? null : { table, index: j };
    };

    /** How a row reference reads in a message. @param {any} ref */
    const show = (ref) => (typeof ref === 'number' ? String(ref) : JSON.stringify(ref));

    // Select exactly the given row (or array of rows), replacing the selection.
    // `null`, an out-of-range index or an empty array clears it.
    /** @param {import('../../types').RowRef | import('../../types').RowRef[] | null} ref */
    const select = (ref) => {
        // Reported indices in, table indices from here on (see reportedRows).
        const given = Array.isArray(ref) ? ref : ref == null ? [] : [ref];
        const rows = /** @type {{ table: string, index: number }[]} */ (given.map(rowOf).filter(Boolean));
        // An out-of-range index clears, as documented; a table that is not there is a mistake.
        const stray = /** @type {any} */ (given.find((r) => r != null && typeof r === 'object' && !Object.hasOwn(schemaSpec.tables, r.table)));
        if (stray) {
            warn('unknown-table', 'select:table', `select(${show(stray)}): the dataset has no table "${stray.table}", so that row was not selected. ` +
                `Its tables are ${Object.keys(schemaSpec.tables || {}).map((t) => `"${t}"`).join(', ')}.`);
        }
        if (!rows.length) return driveSelection({ index: null, clear: true });
        // A replacement already names the current rows. Build it in one pass.
        const next = new Set(rows.map(r => rowKey(r.table, r.index)));
        if (next.size === selected.size && [...next].every(key => selected.has(key))) return false;
        selected.clear();
        for (const r of rows) seen[r.table] = state.tables[r.table];
        for (const key of next) selected.add(key);
        notifySelect();
        deps.update();
        return true;
    };

    // Add or remove one row, leaving the rest selected.
    /** @param {import('../../types').RowRef} ref */
    const toggleSelection = (ref) => {
        const r = rowOf(ref);
        if (!r) {
            warn(
                'bad-call', 'toggleSelection:index',
                `toggleSelection(${show(ref)}): there is no such row. A bare index counts the rows ` +
                `getData() reports in the primary table, from 0 (${reportedRows(schemaSpec.primary).length} now); ` +
                `{ table, index } names a row of another table. Nothing was selected.`
            );
            return false;
        }
        const moved = commitSelectionEdit({ index: r.index, exclusive: false, toggle: true }, r.table);
        if (moved) deps.update();
        return moved;
    };

    // Select every row of the primary table.
    const selectAll = () => select(reportedRows(schemaSpec.primary).map((_, i) => i));

    // Select rows where `field === value` (or a predicate matches). The first match
    // only, unless `{ all: true }`. No match clears the selection.
    /** @param {any} where @param {any} [value] @param {any} [options] */
    const selectWhere = (where, value, options) => {
        if (typeof where === 'function' && options === undefined) options = value;
        const match = typeof where === 'function'
            ? (/** @type {any} */ d, /** @type {number} */ i) => where(structuredClone(d), i)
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

    // A reseed has no surviving rows to follow. The dataset redraws all charts.
    const resetSelection = () => {
        for (const name of Object.keys(seen)) delete seen[name];
        if (!selected.size) return;
        selected.clear();
        notifySelect();
    };

    return {
        selectionIn, selectionPrimary, selectionList, commitSelectionEdit, resetSelection,
        api: { getSelection, getSelectionAll, select, toggleSelection, selectAll, selectWhere, clearSelection },
    };
}
