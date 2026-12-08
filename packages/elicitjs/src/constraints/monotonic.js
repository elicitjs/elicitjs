// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { eachSeriesRun, lockedFrom, sweepOut, numOf, rewrap, oneField } from './shared.js';
import { warn } from '../core/dev.js';

// monotonic: a field only goes one way along `along`, per series.
//
//   monotonic({ field: 'p', along: 'x' })              // non-decreasing in x
//   monotonic({ field: 'p', along: 'x', direction: 'down' }) // non-increasing
//   monotonic({ field: 'p' })                          // in row order
//
// Repairs by pushing the rows the moved point crossed. Rows are ordered by
// `along`; with no `along`, by their position in the table.

/**
 * @param {{ field?: string, along?: string, direction?: 'up' | 'down',
 *   series?: string | null, table?: string }} [options]
 *   field   the value that must not reverse (default: the column the edit writes).
 *   along   the column the rows are ordered by (default: row order).
 *   direction  'up' = non-decreasing (default), 'down' = non-increasing.
 *   series  group rows by this field first, so each line is judged on its own.
 *   table   the table the rule is about, by name or role (default: the primary table).
 * @returns {import('../types').Constraint}
 */
export function monotonic(options = {}) {
    const { field: named, along, direction = 'up', series = null, table } = constraintOptions('monotonic', options);
    const field = oneField('monotonic', named);
    if (direction !== 'up' && direction !== 'down') {
        warn(
            'invalid-value', `monotonic:direction:${direction}`,
            `monotonic({ direction: ${JSON.stringify(direction)} }): direction is 'up' or 'down'. Using 'up'.`, { at: 'direction' }
        );
    }
    const up = direction !== 'down';

    return defineConstraint(
        ({ data, activeIndex, field, locked, schema }) => {
            if (!data || data.length < 2 || field == null) return undefined;
            // No such column: every row would sort as equal, and the rule would
            // judge array order instead.
            if (along != null && !(schema && schema[along]) && !data.some((d) => d && d[along] !== undefined)) {
                warn(
                    'unknown-column', `monotonic:along:${along}`,
                    `monotonic({ along: "${along}" }): no row has a "${along}" column, so the rows ` +
                    `cannot be ordered along it and the rule reads them in array order. Name the ` +
                    `column the curve runs along: monotonic({ field: "${field}", along: "…" }).`, { at: 'along' }
                );
            }

            // One run per series, ordered by `along`, else by row order.
            const orderOf = along != null ? (/** @type {any} */ d) => numOf(d[along]) : (/** @type {any} */ _d, /** @type {number} */ i) => i;
            return eachSeriesRun(data, series, field, orderOf, (run, next) => {
                // Sweep out from the moved point so it keeps its value; with no
                // moved point in this series, sweep from the start.
                const at = run.indexOf(/** @type {number} */(activeIndex));
                let touched = false;

                // Locked rows don't move (the lock runs last), so cap the active
                // value by the nearest locked row on each side instead of pushing it.
                if (at >= 0 && locked) {
                    let v = Number(next[run[at]][field]);
                    const above = lockedFrom(run, at, 1, data, locked);
                    if (above >= 0) {
                        const bound = Number(next[run[above]][field]);
                        v = up ? Math.min(v, bound) : Math.max(v, bound);
                    }
                    const below = lockedFrom(run, at, -1, data, locked);
                    if (below >= 0) {
                        const bound = Number(next[run[below]][field]);
                        v = up ? Math.max(v, bound) : Math.min(v, bound);
                    }
                    if (v !== Number(next[run[at]][field])) { next[run[at]][field] = rewrap(next[run[at]][field], v); touched = true; }
                }

                return sweepOut(next, run, field, at >= 0 ? at : 0,
                    (prev, cur) => (up ? Math.max(cur, prev) : Math.min(cur, prev)),
                    (ahead, cur) => (up ? Math.min(cur, ahead) : Math.max(cur, ahead))) || touched;
            });
        },
        { type: 'monotonic', options: { direction, along, series }, field, table }
    );
}
