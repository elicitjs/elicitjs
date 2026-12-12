// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { acceptsAll, checkStrategy } from './shared.js';
import { COUNT_STRATEGY } from '../vocabulary.js';
import { warn } from '../core/dev.js';

// count: keeps the number of rows within `max`. It judges an edit that adds rows;
// rows that were already over the limit (the seed) are left as they are. Context
// rows (`spec.context`) are reference data, so they are not counted.
//   strategy 'replace' (default) -> keep the newest `max`; a locked row is never
//                                   dropped, so when locked rows fill `max` it refuses
//   strategy 'reject'            -> refuse the interaction

/**
 * @param {import('../types').CountOptions} [options]
 * @returns {import('../types').Constraint}
 */
export function count(options = {}) {
    const { max, strategy = 'replace', table } = constraintOptions('count', options);
    checkStrategy('count', strategy, COUNT_STRATEGY, 'replace');
    if (typeof max !== 'number' || Number.isNaN(max)) {
        return acceptsAll(
            'count:max',
            'count() needs the most rows the table may hold — count({ max: 5 }). ' +
            'Without one the constraint accepts every edit unchanged.',
            'max', { type: 'count', options: { max: Infinity, strategy }, table }
        );
    }

    return defineConstraint(
        ({ data, oldData, isContext, locked }) => {
            const inContext = (/** @type {any} */ d) => !!isContext && isContext(d);
            // Context rows are locked, so a proposal keeps every one of them.
            const context = (oldData || []).filter(inContext).length;
            const rows = data.length - context;
            if (rows <= max) return undefined;      // within budget: accept as-is
            // Not this edit's doing: the rows were over the limit before it.
            const before = oldData ? oldData.length - context : 0;
            if (oldData && rows <= before) {
                warn(
                    'seed-rows', `count:seed:${max}`,
                    `count({ max: ${max} }): the table already holds ${before} rows, more than ` +
                    `the limit, from \`data\` or setData(). They are left as they are; the rule only ` +
                    `judges an edit that adds a row. Raise \`max\` or seed fewer rows.`
                );
                return undefined;
            }
            if (strategy === 'reject') return false;       // refuse the whole interaction
            // Keep the newest `max` rows, every context row and every locked row.
            const keep = lockedRows(data, oldData, locked);
            const fixed = data.filter((d, i) => keep.has(i) && !inContext(d)).length;
            if (fixed >= max) {
                warn(
                    'write-refused', `count:locked:${max}`,
                    `count({ max: ${max} }): ${fixed} locked rows already fill the table, and a locked ` +
                    `row is never dropped, so the new row was refused. Raise \`max\` or lock fewer rows.`
                );
                return false;
            }
            let drop = rows - max;
            return data.filter((d, i) => {
                if (drop <= 0 || inContext(d) || keep.has(i)) return true;
                drop--;
                return false;
            });
        },
        { type: 'count', options: { max, strategy }, table }
    );
}

/**
 * Indices of the proposed rows that are locked: a committed locked row kept as is,
 * or one an in-place edit replaced at its own index (the lock restores it later).
 * @param {any[]} data
 * @param {any[] | undefined} oldData
 * @param {((row: any, i: number) => boolean) | null | undefined} locked
 * @returns {Set<number>}
 */
function lockedRows(data, oldData, locked) {
    /** @type {Set<number>} */
    const out = new Set();
    if (!locked || !oldData) return out;
    oldData.forEach((row, i) => {
        if (!locked(row, i)) return;
        const j = data.indexOf(row);
        if (j >= 0) out.add(j);
        else if (i < data.length && oldData.indexOf(data[i]) < 0) out.add(i);
    });
    return out;
}
