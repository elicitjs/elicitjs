// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { warn } from '../core/dev.js';

// count: keeps the number of rows within `max`. It judges an edit that adds rows;
// rows that were already over the limit (the seed) are left as they are. Context
// rows (`spec.context`) are reference data, so they are not counted.
//   strategy 'replace' (default) -> keep the newest `max`
//   strategy 'reject'            -> refuse the interaction

/**
 * @param {{ max?: number, strategy?: 'replace' | 'reject', table?: string }} [options]
 * @returns {import('../types').Constraint}
 */
export function count(options = {}) {
    const { max, strategy = 'replace', table } = constraintOptions('count', options);
    if (typeof max !== 'number' || Number.isNaN(max)) {
        warn(
            'missing-option', 'count:max',
            'count() needs the most rows the table may hold — count({ max: 5 }). ' +
            'Without one the constraint accepts every edit unchanged.', { at: 'max' }
        );
        return defineConstraint(() => undefined, { type: 'count', options: { max: Infinity, strategy }, table });
    }

    return defineConstraint(
        ({ data, oldData, isContext }) => {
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
            // Keep the newest `max` rows, and every context row.
            let drop = rows - max;
            return data.filter((d) => {
                if (drop <= 0 || inContext(d)) return true;
                drop--;
                return false;
            });
        },
        { type: 'count', options: { max, strategy }, table }
    );
}
