// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { warn } from '../core/dev.js';
import { acceptsAll, rewrap, proposedRows, movedFields } from './shared.js';

// ordering: keeps several fields of one row in order.
//
//   ordering({ field: ['lo', 'mean', 'hi'] })   // lo <= mean <= hi
//
// 'push' (default) keeps the moved field and pushes its neighbours aside;
// 'reject' refuses the edit. A proposal with no active row (a draw, a series move)
// is judged row by row. A broken row where more than one field moved, or a new
// one, is refused, since nothing says which field to hold; a row that was broken
// before and whose ordered fields did not move is left alone.

/**
 * Is this list non-decreasing?
 * @param {number[]} values
 * @returns {boolean}
 */
function ordered(values) {
    for (let i = 1; i < values.length; i++) if (values[i] < values[i - 1]) return false;
    return true;
}

/**
 * Which ordered field this edit moved, by diffing against the old row. -1 when
 * there is no old row or more than one field moved.
 * @param {string[]} order
 * @param {any} active the proposed row
 * @param {any} before the same row before this edit, if any
 * @returns {number}
 */
function movedIndex(order, active, before) {
    if (!before) return -1;
    let found = -1;
    for (let i = 0; i < order.length; i++) {
        if (Number(before[order[i]]) === Number(active[order[i]])) continue;
        if (found >= 0) return -1; // more than one moved: no single field to pin
        found = i;
    }
    return found;
}

/**
 * @param {{ field?: string | string[], strategy?: 'push' | 'reject', table?: string }} [options]
 *   field   the row's columns, in the order they must stay in (>= 2).
 *   strategy  'push' (default) moves the neighbours aside; 'reject' refuses the edit.
 *   table   the table the rule is about, by name or role (default: the primary table).
 * @returns {import('../types').Constraint}
 */
export function ordering(options = {}) {
    const { field, strategy = 'push', table } = constraintOptions('ordering', options);
    if (strategy !== 'push' && strategy !== 'reject') {
        warn(
            'invalid-value', `ordering:strategy:${strategy}`,
            `ordering({ strategy: ${JSON.stringify(strategy)} }): strategy is 'push' or 'reject'` +
            `${strategy === 'block' ? " (a refusal is 'reject', as on count and unique)" : ''}. Using 'push'.`, { at: 'strategy' }
        );
    }
    const order = Array.isArray(field) ? field : (field != null ? [field] : []);

    if (order.length < 2) {
        return acceptsAll(
            'ordering:fields',
            'ordering() needs at least two columns, in order — ' +
            "ordering({ field: ['lo', 'mean', 'hi'] }). " +
            'Without them the constraint accepts every edit unchanged.',
            'field', { type: 'ordering', options: { strategy }, field: order, table }
        );
    }

    /**
     * The row's ordered values with `pinned` held and its neighbours pushed aside.
     * @param {number[]} values @param {number} pinned @returns {number[]}
     */
    const pushed = (values, pinned) => {
        const next = values.slice();
        for (let i = pinned - 1; i >= 0; i--) next[i] = Math.min(next[i], next[i + 1]);
        for (let i = pinned + 1; i < next.length; i++) next[i] = Math.max(next[i], next[i - 1]);
        return next;
    };
    /** @param {any} row @param {number[]} next */
    const written = (row, next) => {
        const out = { ...row };
        order.forEach((f, i) => { out[f] = rewrap(row[f], next[i]); });
        return out;
    };
    /** @param {any} row @returns {number[] | null} the values when they break the order */
    const broken = (row) => {
        const values = order.map((f) => Number(row[f]));
        if (values.some((v) => !Number.isFinite(v)) || ordered(values)) return null;
        return values;
    };
    /**
     * A broken row repaired: unchanged when it was broken before and none of its
     * ordered fields moved, false when it cannot tell which field to hold.
     * @param {any} row @param {any} before @param {number[]} values
     * @returns {any | false | undefined}
     */
    const repaired = (row, before, values) => {
        if (before && !movedFields(order, row, before).length) return undefined;
        if (strategy === 'reject') return false;
        const pinned = movedIndex(order, row, before);
        if (pinned < 0) return false;
        return written(row, pushed(values, pinned));
    };

    return defineConstraint(
        ({ data, active, oldData, activeIndex }) => {
            if (!active) {
                // No active row: judge every row the proposal changed.
                /** @type {any[] | null} */
                let out = null;
                for (const { i, row, before } of proposedRows(data, oldData)) {
                    const values = broken(row);
                    if (!values) continue;
                    const next = repaired(row, before, values);
                    if (next === false) return false;
                    if (!next) continue;
                    out = out || data.slice();
                    out[i] = next;
                }
                return out || undefined;
            }
            const values = broken(active);
            if (!values) return undefined;          // the common case
            const before = (oldData && activeIndex != null) ? oldData[activeIndex] : null;
            return repaired(active, before, values);
        },
        { type: 'ordering', options: { strategy }, field: order, table }
    );
}
