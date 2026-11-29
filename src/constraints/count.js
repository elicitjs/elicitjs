// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { warn } from '../core/dev.js';

// count: keeps the number of rows within `max`. It judges an edit that adds rows;
// rows that were already over the limit (the seed) are left as they are.
//   strategy 'replace' (default) -> keep the newest `max`
//   strategy 'reject'            -> refuse the interaction

/**
 * @param {{ max?: number, strategy?: 'replace' | 'reject' }} [options]
 * @returns {import('../types').Constraint}
 */
export function count(options = {}) {
    const { max, strategy = 'replace' } = constraintOptions('count', options);
    if (typeof max !== 'number' || Number.isNaN(max)) {
        warn(
            'count:max',
            'count() needs the most rows the table may hold — count({ max: 5 }). ' +
            'Without one the constraint accepts every edit unchanged.'
        );
        return defineConstraint(() => undefined, { type: 'count', options: { max: Infinity, strategy } });
    }

    return defineConstraint(
        ({ data, oldData }) => {
            if (data.length <= max) return undefined;      // within budget: accept as-is
            // Not this edit's doing: the rows were over the limit before it.
            if (oldData && data.length <= oldData.length) {
                warn(
                    `count:seed:${max}`,
                    `count({ max: ${max} }): the table already holds ${oldData.length} rows, more than ` +
                    `the limit, from \`data\` or setData(). They are left as they are; the rule only ` +
                    `judges an edit that adds a row. Raise \`max\` or seed fewer rows.`
                );
                return undefined;
            }
            if (strategy === 'reject') return false;       // refuse the whole interaction
            return data.slice(data.length - max);          // keep the newest `max`
        },
        { type: 'count', options: { max, strategy } }
    );
}
