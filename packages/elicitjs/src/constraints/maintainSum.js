// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { acceptsAll, oneField, proposedRows, checkStrategy, warnInvalid } from './shared.js';
import { clamp } from '../core/util.js';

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

/**
 * A cell's share of the sum, or null for an unset cell (null, or not a number).
 * @param {any} row @param {string} field @returns {number | null}
 */
function share(row, field) {
    if (!row || row[field] == null) return null;
    const n = Number(row[field]);
    return Number.isFinite(n) ? n : null;
}

/**
 * The sum of a column over the rows `take` accepts; unset cells add nothing.
 * @param {any[]} data @param {string} field
 * @param {(row: any, i: number) => boolean} [take]
 * @returns {number}
 */
function sumOf(data, field, take) {
    let sum = 0;
    data.forEach((d, i) => {
        if (take && !take(d, i)) return;
        const n = share(d, field);
        if (n != null) sum += n;
    });
    return sum;
}

/**
 * Is a row a context row? Those are left out of the sum.
 * @param {import('../types').ConstraintContext} ctx
 * @returns {(row: any) => boolean}
 */
function contextOf(ctx) {
    const { isContext } = ctx;
    return (row) => !!isContext && isContext(row);
}

/**
 * The rows whose share a proposal changed (a new row with a share counts).
 * @param {any[]} data @param {any[] | undefined} oldData @param {string} field
 * @param {(row: any) => boolean} inContext
 * @returns {number[]}
 */
function changedShares(data, oldData, field, inContext) {
    return proposedRows(data, oldData)
        .filter(({ row, before }) => !inContext(row) && share(row, field) !== (before ? share(before, field) : null))
        .map(({ i }) => i);
}

/**
 * Judge a proposal with no active row: one changed share is run as an edit of that
 * row; several are accepted only when the sum already holds (`holds`).
 * @param {import('../types').ConstraintContext} ctx
 * @param {(sum: number) => boolean} holds
 * @param {(data: any[], i: number, value: any, field: string, locked: any, inContext: (row: any) => boolean) => any[] | undefined} atRow
 * @returns {any[] | false | undefined}
 */
function wholeTable(ctx, holds, atRow) {
    const { data, oldData, field, locked } = ctx;
    if (field == null) return undefined;
    const inContext = contextOf(ctx);
    const changed = changedShares(data, oldData, field, inContext);
    if (!changed.length) return undefined;
    if (changed.length === 1) return atRow(data, changed[0], data[changed[0]][field], field, locked, inContext);
    return holds(sumOf(data, field, (d) => !inContext(d))) ? undefined : false;
}

/**
 * @param {{ total?: number, field?: string, strategy?: 'cap' | 'normalize' | 'redistribute', table?: string }} options
 * @returns {import('../types').Constraint}
 */
export function maintainSum(options = {}) {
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
                const fixed = (/** @type {any} */ d, /** @type {number} */ i) => !!locked && locked(d, i);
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
        /**
         * @param {any[]} data @param {number} activeIndex @param {any} value @param {string} field @param {any} locked
         * @param {(row: any) => boolean} inContext
         */
        const atRow = (data, activeIndex, value, field, locked, inContext) => {
            if (value == null) return undefined;
            // Context rows are out of the sum: they neither hold a share nor give way.
            const fixed = (/** @type {any} */ d, /** @type {number} */ i) => inContext(d) || (!!locked && locked(d, i));
            // The lock will put a locked row back, so nothing gives way for it.
            if (fixed(data[activeIndex], activeIndex)) return undefined;
            // What the free rows share: the total less the locked rows' part.
            const budget = total - sumOf(data, field, (d, i) => i !== activeIndex && !inContext(d) && fixed(d, i));
            // The budget window is [min(0, budget), max(0, budget)], so a
            // negative total works too.
            const lo = Math.min(0, budget), hi = Math.max(0, budget);
            const held = clamp(Number(value) || 0, lo, hi);
            // The rows that give way: free, set, and not the one edited.
            const gives = (/** @type {any} */ d, /** @type {number} */ i) =>
                i !== activeIndex && !fixed(d, i) && share(d, field) != null;
            const others = sumOf(data, field, gives);
            const givers = data.filter(gives).length;
            const remain = clamp(budget - held, lo, hi);
            return data.map((d, i) => {
                if (i === activeIndex) return { ...d, [field]: held };
                if (!gives(d, i)) return d;
                // Proportional; an all-zero remainder is split evenly.
                const v = /** @type {number} */ (share(d, field));
                return { ...d, [field]: others !== 0 ? v * (remain / others) : remain / givers };
            });
        };
        return defineConstraint(
            (ctx) => {
                const { data, activeIndex, value, field, locked } = ctx;
                if (field == null) return undefined;
                const exact = (/** @type {number} */ sum) => Math.abs(sum - total) <= 1e-9 * Math.max(1, Math.abs(total));
                if (activeIndex == null) return wholeTable(ctx, exact, atRow);
                return atRow(data, activeIndex, value, field, locked, contextOf(ctx));
            },
            { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }

    // strategy === 'cap' (default)
    /**
     * @param {any[]} data @param {number} activeIndex @param {any} value @param {string} field
     * @param {(row: any) => boolean} inContext
     * @returns {number | undefined}
     */
    const capped = (data, activeIndex, value, field, inContext) => {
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
                const within = (/** @type {number} */ sum) => (total < 0 ? sum >= total : sum <= total);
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
