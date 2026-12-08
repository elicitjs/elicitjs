// @ts-check
// Helpers shared by the constraints.
import { warn } from '../core/dev.js';
import { defineConstraint, changedCells } from './define.js';

/**
 * A rule built without an option it needs: warns `missing-option` and accepts
 * every edit unchanged.
 * @param {string} key the warning's dedup key
 * @param {string} message
 * @param {string} at the option that is missing
 * @param {{ type: string, options: Record<string, any>, field?: string | string[], table?: string }} meta
 * @returns {import('../types').Constraint}
 */
export function acceptsAll(key, message, at, meta) {
    warn('missing-option', key, message, { at });
    return defineConstraint(() => undefined, meta);
}

/**
 * Warn `invalid-value` for an option given a value it does not take. The rule
 * keeps whatever it did with the value; `then` says what that is.
 * @param {string} type the factory name
 * @param {string} key the option
 * @param {any} value what was given
 * @param {string} takes what the option takes: `"cap" or "normalize"`, `a number above 0`
 * @param {string} then what is done instead: `Using "cap".`
 * @returns {void}
 */
export function warnInvalid(type, key, value, takes, then) {
    warn(
        'invalid-value', `${type}:${key}:${String(value)}`,
        `${type}({ ${key} }) is ${takes}, got ${shown(value)}. ${then}`, { at: key }
    );
}

/**
 * Warn when `strategy` is not one of `allowed`; undefined is, since the default applies.
 * @param {string} type @param {any} strategy @param {string[]} allowed
 * @param {string} used the strategy the rule then follows
 * @returns {void}
 */
export function checkStrategy(type, strategy, allowed, used) {
    if (strategy === undefined || allowed.includes(strategy)) return;
    const list = allowed.map((s) => `"${s}"`);
    warnInvalid(type, 'strategy', strategy, `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`, `Using "${used}".`);
}

/** A value as the message shows it. @param {any} v @returns {string} */
const shown = (v) => (typeof v === 'function' ? 'a function'
    : typeof v === 'number' && !Number.isFinite(v) ? String(v) : JSON.stringify(v) ?? String(v));

/**
 * Repair every changed cell (`changedCells`) with `fix(n, field)`, where `n` is
 * the cell as a number (a Date by its time). An unset cell, or one that is not a
 * finite number, is left alone; a Date stays a Date. The rows are copied only when
 * a cell changes.
 * @param {import('../types').ConstraintContext} ctx
 * @param {(n: number, field: string) => number} fix
 * @returns {any[] | undefined}
 */
export function repairCells(ctx, fix) {
    let out = ctx.data;
    let touched = false;
    for (const { i, field: f } of changedCells(ctx)) {
        const v = out[i][f];
        if (v == null) continue;
        const n = v instanceof Date ? v.getTime() : v;
        if (typeof n !== 'number' || !Number.isFinite(n)) continue;
        const c = fix(n, f);
        if (c === n) continue;
        if (!touched) { out = out.slice(); touched = true; }
        out[i] = { ...out[i], [f]: rewrap(v, c) };
    }
    return touched ? out : undefined;
}

/**
 * Run `eachRun` over every series of a copy of the rows: a run is the series' rows
 * whose `field` is a number, ordered by `orderOf` (given the row and its index). A
 * series with fewer than two is skipped. `eachRun` changes the copy and says whether it did.
 * @param {any[]} data
 * @param {string | null} series the column rows are grouped by, or none
 * @param {string} field
 * @param {(row: any, i: number) => number} orderOf
 * @param {(run: number[], next: any[]) => boolean} eachRun
 * @returns {any[] | undefined} the copy, when any run changed it
 */
export function eachSeriesRun(data, series, field, orderOf, eachRun) {
    const groups = groupRows(data, (d) => (series ? d[series] : null));
    const next = data.map((d) => ({ ...d }));
    let touched = false;
    for (const indices of groups.values()) {
        const run = indices
            .filter((i) => Number.isFinite(Number(next[i][field])))
            .sort((a, b) => orderOf(next[a], a) - orderOf(next[b], b));
        if (run.length < 2) continue;
        if (eachRun(run, next)) touched = true;
    }
    return touched ? next : undefined;
}

/**
 * The position in `run` of the nearest locked row from `at`, stepping by `step`
 * (1 or -1), or -1. `locked` is asked of the dataset's own rows: a context row is
 * known by identity, which a copy does not have.
 * @param {number[]} run @param {number} at @param {1 | -1} step
 * @param {any[]} data @param {(row: any, i: number) => boolean} locked
 * @returns {number}
 */
export function lockedFrom(run, at, step, data, locked) {
    for (let k = at + step; k >= 0 && k < run.length; k += step) if (locked(data[run[k]], run[k])) return k;
    return -1;
}

/**
 * Sweep a run out from `pivot` both ways, so the pivot keeps its value. A row after
 * it takes `after(prev, cur)`, a row before it `before(ahead, cur)`, from the
 * neighbour already settled. Changes `next`; says whether anything moved.
 * @param {any[]} next @param {number[]} run @param {string} field @param {number} pivot
 * @param {(prev: number, cur: number) => number} after
 * @param {(ahead: number, cur: number) => number} before
 * @returns {boolean}
 */
export function sweepOut(next, run, field, pivot, after, before) {
    let touched = false;
    for (let k = pivot + 1; k < run.length; k++) {
        const cur = Number(next[run[k]][field]);
        const fixed = after(Number(next[run[k - 1]][field]), cur);
        if (fixed !== cur) { next[run[k]][field] = rewrap(next[run[k]][field], fixed); touched = true; }
    }
    for (let k = pivot - 1; k >= 0; k--) {
        const cur = Number(next[run[k]][field]);
        const fixed = before(Number(next[run[k + 1]][field]), cur);
        if (fixed !== cur) { next[run[k]][field] = rewrap(next[run[k]][field], fixed); touched = true; }
    }
    return touched;
}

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
