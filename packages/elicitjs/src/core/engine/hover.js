// @ts-check
import { warn } from '../dev.js';

/**
 * The dataset's hover: the one row under the pointer in a chart whose hover is
 * linked (`effects.hovered.link`), shown by every linked chart. Like the
 * selection it is not belief data: it fires `hover`, never `change`, and
 * bypasses undo.
 *
 * @param {import('../dataset.js').DataState} state
 * @param {{
 *   schemaSpec: import('../../types').SchemaSpec,
 *   listeners: { hover: Set<Function> },
 *   reportedRows: (name: string) => any[],
 *   rowIndexOf: (name: string, i: number) => number,
 *   reportedIndexOf: (name: string, j: number) => number | null,
 *   update: () => void,
 * }} deps
 */
export function createHover(state, deps) {
    const { schemaSpec, listeners, reportedRows, rowIndexOf, reportedIndexOf } = deps;

    /** @type {{ table: string, index: number } | null} */
    let hovered = null;

    // The hovered row, or null. A stale index (row since removed) reads as none.
    const hoverRow = () => (hovered && hovered.index >= 0
        && hovered.index < (state.tables[hovered.table] || []).length ? hovered : null);

    // The hovered row as the public API reports it, by the selection's rule: a
    // row in the primary table is its bare index, another table's row is
    // `{ table, index }`. Indices are reported ones; a context row is left out.
    const getHover = () => {
        const h = hoverRow();
        const i = h ? reportedIndexOf(h.table, h.index) : null;
        if (!h || i == null) return null;
        return h.table === schemaSpec.primary ? i : { table: h.table, index: i };
    };

    // Set or clear the hovered row. Returns whether it moved; it does not render.
    /** @param {{ table: string, index: number } | null} next */
    const commitHover = (next) => {
        const same = (!hovered && !next)
            || !!(hovered && next && hovered.table === next.table && hovered.index === next.index);
        if (same) return false;
        hovered = next ? { table: next.table, index: next.index } : null;
        const reported = getHover();
        for (const cb of listeners.hover) cb(reported);
        return true;
    };

    // Hover a row from outside a chart, and render: a bare index in the primary
    // table, or `{ table, index }`. `null` or an out-of-range index clears it.
    /** @param {number | { table: string, index: number } | null} ref */
    const hover = (ref) => {
        let table = schemaSpec.primary;
        let index = /** @type {any} */ (ref);
        if (ref && typeof ref === 'object') {
            table = ref.table != null ? ref.table : schemaSpec.primary;
            index = ref.index;
            if (!schemaSpec.tables[table]) {
                warn('unknown-table', `hover:table:${table}`, `hover({ table: "${table}" }): the dataset has no table "${table}", so the hover was cleared. Tables: ${Object.keys(schemaSpec.tables).map((n) => `"${n}"`).join(', ')}.`);
                index = null;
            }
        }
        const rows = reportedRows(table);
        const ok = Number.isInteger(index) && index >= 0 && index < rows.length;
        const moved = commitHover(ok ? { table, index: rowIndexOf(table, index) } : null);
        if (moved) deps.update();
        return moved;
    };

    return { hoverRow, commitHover, api: { hover, getHover } };
}
