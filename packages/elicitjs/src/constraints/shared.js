// @ts-check
// Helpers shared by the row-coupling constraints.
import { warn } from '../core/dev.js';

/**
 * The one column a single-column rule is about. A list is a mistake there (only
 * its first name would be read), so it warns and takes the first.
 * @param {string} type the factory name
 * @param {any} field the `field` option as given
 * @returns {string | undefined}
 */
export function oneField(type, field) {
    if (!Array.isArray(field)) return field;
    warn(
        'invalid-value', `${type}:field:list`,
        `${type}({ field: [${field.map((f) => `"${f}"`).join(', ')}] }): this rule is about one column, ` +
        `so only "${field[0]}" is read. Declare one ${type}() per column.`, { at: 'field' }
    );
    return field[0];
}

/**
 * The columns of `fields` whose value differs between the proposed row and the
 * committed one. Empty when there is no committed row (a create) or nothing moved.
 * @param {string[]} fields
 * @param {any} active the proposed row
 * @param {any} before the same row before this edit, if any
 * @returns {string[]}
 */
export function movedFields(fields, active, before) {
    if (!active || !before) return [];
    return fields.filter((f) => numOf(before[f]) !== numOf(active[f]));
}

/** A value as a number for comparison (a Date by its time). @param {any} v */
export function numOf(v) {
    return v instanceof Date ? v.getTime() : Number(v);
}

/**
 * A number stored the way the cell held it: a Date stays a Date.
 * @param {any} prev the cell's current value @param {number} n @returns {any}
 */
export function rewrap(prev, n) {
    return prev instanceof Date ? new Date(n) : n;
}

/**
 * Row indices grouped by key, in row order.
 * @param {any[]} data
 * @param {(row: any) => any} keyOf
 * @param {(row: any) => boolean} [accept] rows to include (default all)
 * @returns {Map<any, number[]>}
 */
export function groupRows(data, keyOf, accept) {
    /** @type {Map<any, number[]>} */
    const groups = new Map();
    data.forEach((d, i) => {
        if (accept && !accept(d)) return;
        const key = keyOf(d);
        const g = groups.get(key);
        if (g) g.push(i); else groups.set(key, [i]);
    });
    return groups;
}

/**
 * Add a delta to a cell, keeping a Date a Date.
 * @param {any} v @param {number} delta @returns {any}
 */
export function shifted(v, delta) {
    if (v instanceof Date) return new Date(v.getTime() + delta);
    const n = Number(v);
    return Number.isFinite(n) ? n + delta : v;
}

/**
 * The rows of a proposal that are not committed rows, for a rule judging a proposal
 * with no active row (a draw, a series move, a plane rotate). `before` is the
 * committed row this one replaced at its index; none for a new row.
 * @param {any[]} data the proposed rows
 * @param {any[] | undefined} oldData the committed rows
 * @returns {{ i: number, row: any, before: any }[]}
 */
export function proposedRows(data, oldData) {
    const old = new Set(oldData || []);
    const kept = new Set(data);
    const aligned = !!oldData && data.length >= oldData.length;
    /** @type {{ i: number, row: any, before: any }[]} */
    const out = [];
    data.forEach((row, i) => {
        if (!row || old.has(row)) return;
        const prev = aligned && oldData && i < oldData.length ? oldData[i] : undefined;
        out.push({ i, row, before: prev && !kept.has(prev) ? prev : undefined });
    });
    return out;
}
