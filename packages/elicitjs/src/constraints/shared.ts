// Helpers shared by the constraints.
import { warn } from '../core/dev.ts';
import { defineConstraint, changedCells } from './define.ts';
import type { Constraint, ConstraintContext, Datum } from '../types.ts';

/**
 * A rule built without an option it needs: warns `missing-option` and accepts
 * every edit unchanged.
 * @param key the warning's dedup key
 * @param at the option that is missing
 */
export function acceptsAll(
    key: string,
    message: string,
    at: string,
    meta: { type: string, options: Record<string, any>, field?: string | string[], table?: string },
): Constraint {
    warn('missing-option', key, message, { at });
    return defineConstraint(() => undefined, meta);
}

/**
 * Warn `invalid-value` for an option given a value it does not take. The rule
 * keeps whatever it did with the value; `then` says what that is.
 * @param type the factory name
 * @param key the option
 * @param value what was given
 * @param takes what the option takes: `"cap" or "normalize"`, `a number above 0`
 * @param then what is done instead: `Using "cap".`
 */
export function warnInvalid(type: string, key: string, value: any, takes: string, then: string): void {
    warn(
        'invalid-value', `${type}:${key}:${String(value)}`,
        `${type}({ ${key} }) is ${takes}, got ${shown(value)}. ${then}`, { at: key }
    );
}

/**
 * Warn when `strategy` is not one of `allowed`; undefined is, since the default applies.
 * @param used the strategy the rule then follows
 */
export function checkStrategy(type: string, strategy: any, allowed: string[], used: string): void {
    if (strategy === undefined || allowed.includes(strategy)) return;
    const list = allowed.map((s) => `"${s}"`);
    warnInvalid(type, 'strategy', strategy, `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`, `Using "${used}".`);
}

/** A value as the message shows it. */
const shown = (v: any): string => (typeof v === 'function' ? 'a function'
    : typeof v === 'number' && !Number.isFinite(v) ? String(v) : JSON.stringify(v) ?? String(v));

/**
 * Repair every changed cell (`changedCells`) with `fix(n, field)`, where `n` is
 * the cell as a number (a Date by its time). An unset cell, or one that is not a
 * finite number, is left alone; a Date stays a Date. The rows are copied only when
 * a cell changes.
 */
export function repairCells(ctx: ConstraintContext, fix: (n: number, field: string) => number): any[] | undefined {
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
 * @param series the column rows are grouped by, or none
 * @returns the copy, when any run changed it
 */
export function eachSeriesRun(
    data: Datum[],
    series: string | null,
    field: string,
    orderOf: (row: Datum, i: number) => number,
    eachRun: (run: number[], next: Datum[]) => boolean,
): any[] | undefined {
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
 */
export function lockedFrom(
    run: number[],
    at: number,
    step: 1 | -1,
    data: Datum[],
    locked: (row: Datum, i: number) => boolean,
): number {
    for (let k = at + step; k >= 0 && k < run.length; k += step) if (locked(data[run[k]], run[k])) return k;
    return -1;
}

/**
 * Sweep a run out from `pivot` both ways, so the pivot keeps its value. A row after
 * it takes `after(prev, cur)`, a row before it `before(ahead, cur)`, from the
 * neighbour already settled. Changes `next`; says whether anything moved.
 */
export function sweepOut(
    next: Datum[],
    run: number[],
    field: string,
    pivot: number,
    after: (prev: number, cur: number) => number,
    before: (ahead: number, cur: number) => number,
): boolean {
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
 * @param type the factory name
 * @param field the `field` option as given
 */
export function oneField(type: string, field: any): string | undefined {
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
 * @param active the proposed row
 * @param before the same row before this edit, if any
 */
export function movedFields(fields: string[], active: any, before: Datum): string[] {
    if (!active || !before) return [];
    return fields.filter((f) => numOf(before[f]) !== numOf(active[f]));
}

/** A value as a number for comparison (a Date by its time). */
export function numOf(v: any) {
    return v instanceof Date ? v.getTime() : Number(v);
}

/**
 * A number stored the way the cell held it: a Date stays a Date.
 * @param prev the cell's current value
 */
export function rewrap(prev: any, n: number): any {
    return prev instanceof Date ? new Date(n) : n;
}

/**
 * Row indices grouped by key, in row order.
 * @param accept rows to include (default all)
 */
export function groupRows(
    data: Datum[],
    keyOf: (row: Datum) => any,
    accept?: (row: Datum) => boolean,
): Map<any, number[]> {
    const groups: Map<any, number[]> = new Map();
    data.forEach((d, i) => {
        if (accept && !accept(d)) return;
        const key = keyOf(d);
        const g = groups.get(key);
        if (g) g.push(i); else groups.set(key, [i]);
    });
    return groups;
}

/** Add a delta to a cell, keeping a Date a Date. */
export function shifted(v: any, delta: number): any {
    if (v instanceof Date) return new Date(v.getTime() + delta);
    const n = Number(v);
    return Number.isFinite(n) ? n + delta : v;
}

/**
 * The rows of a proposal that are not committed rows, for a rule judging a proposal
 * with no active row (a draw, a series move, a plane rotate). `before` is the
 * committed row this one replaced at its index; none for a new row.
 * @param data the proposed rows
 * @param oldData the committed rows
 */
export function proposedRows(data: Datum[], oldData: Datum[] | undefined): { i: number, row: Datum, before: Datum }[] {
    const old = new Set(oldData || []);
    const kept = new Set(data);
    const aligned = !!oldData && data.length >= oldData.length;
    const out: { i: number, row: Datum, before: any }[] = [];
    data.forEach((row, i) => {
        if (!row || old.has(row)) return;
        const prev = aligned && oldData && i < oldData.length ? oldData[i] : undefined;
        out.push({ i, row, before: prev && !kept.has(prev) ? prev : undefined });
    });
    return out;
}

/** One way some rows break a rule: which break it is, and by how much (1 when it has no size). */
export type Break = { row: number, key: string, by?: number };

/**
 * Do the proposed rows break the rule in a new way, or a known one by more? A
 * break the edit makes smaller stands, so a rule is reached one step at a time.
 */
export function worse(next: Break[], had: Break[]): boolean {
    const known: Map<string, number> = new Map();
    for (const p of had) known.set(p.key, Math.max(known.get(p.key) ?? 0, p.by ?? 1));
    return next.some((p) => (p.by ?? 1) > (known.get(p.key) ?? 0));
}
