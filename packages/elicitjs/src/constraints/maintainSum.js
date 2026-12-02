// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { oneField } from './shared.js';
import { warn } from '../core/dev.js';

// maintainSum: holds the sum of `field` to `total`.
//   'cap' (default)  bound the touched row by the remaining budget
//   'normalize'      scale every value so the sum equals `total`
//   'redistribute'   hold the edited value, scale the others to fill the rest
// `field` defaults to the column the dispatching edit writes. A null cell is
// unset, not zero: it is left out of the sum and never written. A locked row
// keeps its value (the lock runs last), so its share comes off the budget and
// only the free rows are scaled.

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
 * @param {{ total?: number, field?: string, strategy?: 'cap' | 'normalize' | 'redistribute', table?: string }} options
 * @returns {import('../types').Constraint}
 */
export function maintainSum(options = {}) {
    const { total, field: named, strategy = 'cap', table } = constraintOptions('maintainSum', options);
    const field = oneField('maintainSum', named);
    if (typeof total !== 'number') {
        warn(
            'missing-option', 'maintainSum:target',
            'maintainSum() needs the total the rows must sum to — maintainSum({ total: 100 }). ' +
            'Without one the constraint accepts every edit unchanged.', { at: 'total' }
        );
        return defineConstraint(() => undefined, { type: 'maintainSum', options: { total, strategy }, field, table });
    }

    if (strategy === 'normalize') {
        return defineConstraint(
            ({ data, field, locked }) => {
                if (field == null) return undefined;
                const fixed = (/** @type {any} */ d, /** @type {number} */ i) => !!locked && locked(d, i);
                // Locked rows keep their share; the free rows are scaled to the rest.
                const held = sumOf(data, field, fixed);
                const free = sumOf(data, field, (d, i) => !fixed(d, i));
                if (free === 0) return undefined;
                const scale = (total - held) / free;
                if (scale === 1) return undefined;
                return data.map((d, i) => {
                    const n = share(d, field);
                    return n == null || fixed(d, i) ? d : { ...d, [field]: n * scale };
                });
            },
            { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }

    if (strategy === 'redistribute') {
        return defineConstraint(
            ({ data, activeIndex, value, field, locked }) => {
                if (field == null || activeIndex == null || value == null) return undefined;
                const fixed = (/** @type {any} */ d, /** @type {number} */ i) => !!locked && locked(d, i);
                // The lock will put a locked row back, so nothing gives way for it.
                if (fixed(data[activeIndex], activeIndex)) return undefined;
                // What the free rows share: the total less the locked rows' part.
                const budget = total - sumOf(data, field, (d, i) => i !== activeIndex && fixed(d, i));
                // The budget window is [min(0, budget), max(0, budget)], so a
                // negative total works too.
                const lo = Math.min(0, budget), hi = Math.max(0, budget);
                const held = Math.max(lo, Math.min(hi, Number(value) || 0));
                // The rows that give way: free, set, and not the one edited.
                const gives = (/** @type {any} */ d, /** @type {number} */ i) =>
                    i !== activeIndex && !fixed(d, i) && share(d, field) != null;
                const others = sumOf(data, field, gives);
                const givers = data.filter(gives).length;
                const remain = Math.max(lo, Math.min(hi, budget - held));
                return data.map((d, i) => {
                    if (i === activeIndex) return { ...d, [field]: held };
                    if (!gives(d, i)) return d;
                    // Proportional; an all-zero remainder is split evenly.
                    const v = /** @type {number} */ (share(d, field));
                    return { ...d, [field]: others !== 0 ? v * (remain / others) : remain / givers };
                });
            },
            { type: 'maintainSum', options: { total, strategy }, field, table }
        );
    }

    // strategy === 'cap' (default)
    return defineConstraint(
        ({ data, activeIndex, value, field }) => {
            if (field == null || activeIndex == null || value == null) return undefined;

            // Sum of every row except the touched one.
            const sumOthers = sumOf(data, field, (_d, i) => i !== activeIndex);
            // Headroom runs toward the total's sign.
            if (total < 0) {
                const headroom = Math.min(0, total - sumOthers);
                return Math.max(value, headroom);
            }
            const headroom = Math.max(0, total - sumOthers);
            return Math.min(value, headroom);
        },
        { type: 'maintainSum', options: { total, strategy: 'cap' }, field, table }
    );
}
