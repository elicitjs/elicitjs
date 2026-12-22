import { defineConstraint, constraintOptions } from './define.ts';
import { acceptsAll, oneField, proposedRows, checkStrategy, warnInvalid } from './shared.ts';
import { clamp } from '../core/util.ts';
import type { Constraint, ConstraintContext, Datum } from '../types.ts';

// maintainSum: holds the sum of `field` to `total`.
//   'cap' (default)  bound the touched row by the remaining budget
//   'normalize'      scale every value so the sum equals `total`
//   'redistribute'   hold the edited value, scale the others to fill the rest
// `field` defaults to the column the dispatching edit writes. A null cell is
// unset, not zero: it is left out of the sum and never written. A locked row
// keeps its value (the lock runs last), so its share comes off the budget and
// only the free rows are scaled. Context rows (`spec.context`) are reference data,
// not answers: they are left out of the sum and never written.
// A proposal with no active row (a draw, a series move) that changes one row's
// share is treated as an edit of that row. When several changed and the sum is
// off, 'cap' and 'redistribute' refuse it: nothing says which row to hold.

/** A cell's share of the sum, or null for an unset cell (null, or not a number). */
function share(row: Datum, field: string): number | null {
    if (!row || row[field] == null) return null;
    const n = Number(row[field]);
    return Number.isFinite(n) ? n : null;
}

/** The sum of a column over the rows `take` accepts; unset cells add nothing. */
function sumOf(data: Datum[], field: string, take?: (row: Datum, i: number) => boolean): number {
    let sum = 0;
    data.forEach((d, i) => {
        if (take && !take(d, i)) return;
        const n = share(d, field);
        if (n != null) sum += n;
    });
    return sum;
}

/** Is a row a context row? Those are left out of the sum. */
function contextOf(ctx: ConstraintContext): (row: Datum) => boolean {
    const { isContext } = ctx;
    return (row) => !!isContext && isContext(row);
}

/** The rows whose share a proposal changed (a new row with a share counts). */
function changedShares(
    data: Datum[],
    oldData: Datum[] | undefined,
    field: string,
    inContext: (row: Datum) => boolean,
): number[] {
    return proposedRows(data, oldData)
        .filter(({ row, before }) => !inContext(row) && share(row, field) !== (before ? share(before, field) : null))
        .map(({ i }) => i);
}

/**
 * Judge a proposal with no active row: one changed share is run as an edit of that
 * row; several are accepted only when the sum already holds (`holds`).
 */
function wholeTable(
    ctx: ConstraintContext,
    holds: (sum: number) => boolean,
    atRow: (data: Datum[], i: number, value: any, field: string, locked: any, inContext: (row: Datum) => boolean) => any[] | undefined,
): any[] | false | undefined {
    const { data, oldData, field, locked } = ctx;
    if (field == null) return undefined;
    const inContext = contextOf(ctx);
    const changed = changedShares(data, oldData, field, inContext);
    if (!changed.length) return undefined;
    if (changed.length === 1) return atRow(data, changed[0], data[changed[0]][field], field, locked, inContext);
    return holds(sumOf(data, field, (d) => !inContext(d))) ? undefined : false;
}

export function maintainSum(options: { total?: number, field?: string, strategy?: 'cap' | 'normalize' | 'redistribute', table?: string } = {}): Constraint {
    const { total, field: named, strategy = 'cap', table } = constraintOptions('maintainSum', options);
    const field = oneField('maintainSum', named);
    checkStrategy('maintainSum', strategy, ['cap', 'normalize', 'redistribute'], 'cap');
    if (typeof total !== 'number') {
        return acceptsAll(
            'maintainSum:target',
            'maintainSum() needs the total the rows must sum to — maintainSum({ total: 100 }). ' +
            'Without one the constraint accepts every edit unchanged.',
            'total', { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }
    // NaN or an infinite total would be written into the rows.
    if (!Number.isFinite(total)) {
        warnInvalid('maintainSum', 'total', total, 'a finite number', 'The constraint accepts every edit unchanged.');
        return defineConstraint(() => undefined, { type: 'maintainSum', options: { strategy }, field, table });
    }

    if (strategy === 'normalize') {
        return defineConstraint(
            (ctx) => {
                const { data, field, locked } = ctx;
                if (field == null) return undefined;
                const inContext = contextOf(ctx);
                const fixed = (d: Datum, i: number) => !!locked && locked(d, i);
                // Locked rows keep their share; the free rows are scaled to the rest.
                // Context rows are in neither.
                const held = sumOf(data, field, (d, i) => !inContext(d) && fixed(d, i));
                const free = sumOf(data, field, (d, i) => !inContext(d) && !fixed(d, i));
                if (free === 0) return undefined;
                const scale = (total - held) / free;
                if (scale === 1) return undefined;
                return data.map((d, i) => {
                    const n = share(d, field);
                    return n == null || inContext(d) || fixed(d, i) ? d : { ...d, [field]: n * scale };
                });
            },
            { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }

    if (strategy === 'redistribute') {
        const atRow = (
            data: Datum[],
            activeIndex: number,
            value: any,
            field: string,
            locked: any,
            inContext: (row: Datum) => boolean,
        ) => {
            if (value == null) return undefined;
            // Context rows are out of the sum: they neither hold a share nor give way.
            const fixed = (d: Datum, i: number) => inContext(d) || (!!locked && locked(d, i));
            // The lock will put a locked row back, so nothing gives way for it.
            if (fixed(data[activeIndex], activeIndex)) return undefined;
            // What the free rows share: the total less the locked rows' part.
            const budget = total - sumOf(data, field, (d, i) => i !== activeIndex && !inContext(d) && fixed(d, i));
            // The budget window is [min(0, budget), max(0, budget)], so a
            // negative total works too.
            const lo = Math.min(0, budget), hi = Math.max(0, budget);
            const held = clamp(Number(value) || 0, lo, hi);
            // The rows that give way: free, set, and not the one edited.
            const gives = (d: Datum, i: number) =>
                i !== activeIndex && !fixed(d, i) && share(d, field) != null;
            const others = sumOf(data, field, gives);
            const givers = data.filter(gives).length;
            const remain = clamp(budget - held, lo, hi);
            return data.map((d, i) => {
                if (i === activeIndex) return { ...d, [field]: held };
                if (!gives(d, i)) return d;
                // Proportional; an all-zero remainder is split evenly.
                const v = share(d, field) as number;
                return { ...d, [field]: others !== 0 ? v * (remain / others) : remain / givers };
            });
        };
        return defineConstraint(
            (ctx) => {
                const { data, activeIndex, value, field, locked } = ctx;
                if (field == null) return undefined;
                const exact = (sum: number) => Math.abs(sum - total) <= 1e-9 * Math.max(1, Math.abs(total));
                if (activeIndex == null) return wholeTable(ctx, exact, atRow);
                return atRow(data, activeIndex, value, field, locked, contextOf(ctx));
            },
            { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }

    // strategy === 'cap' (default)
    const capped = (
        data: Datum[],
        activeIndex: number,
        value: any,
        field: string,
        inContext: (row: Datum) => boolean,
    ): number | undefined => {
        // A context row is locked: the lock puts it back.
        if (value == null || inContext(data[activeIndex])) return undefined;
        // Sum of every answer row except the touched one.
        const sumOthers = sumOf(data, field, (d, i) => i !== activeIndex && !inContext(d));
        // Headroom runs toward the total's sign.
        if (total < 0) return Math.max(value, Math.min(0, total - sumOthers));
        return Math.min(value, Math.max(0, total - sumOthers));
    };
    return defineConstraint(
        (ctx) => {
            const { data, activeIndex, value, field } = ctx;
            if (field == null) return undefined;
            if (activeIndex == null) {
                const within = (sum: number) => (total < 0 ? sum >= total : sum <= total);
                return wholeTable(ctx, within, (rows, i, v, f, _locked, inContext) => {
                    const n = capped(rows, i, v, f, inContext);
                    return n === undefined || n === v ? undefined
                        : rows.map((d, j) => (j === i ? { ...d, [f]: n } : d));
                });
            }
            return capped(data, activeIndex, value, field, contextOf(ctx));
        },
        { type: 'maintainSum', options: { total, strategy: 'cap' }, field, table }
    );
}
