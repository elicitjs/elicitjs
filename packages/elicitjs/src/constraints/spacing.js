// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { eachSeriesRun, lockedFrom, sweepOut, rewrap, oneField, warnInvalid } from './shared.js';
import { clamp } from '../core/util.js';

// spacing: adjacent values of a field stay at least `min` apart (in data units).
//
//   spacing({ field: 'x', min: 5 })    // no two points closer than 5 in x
//
// Repairs by pushing neighbours away from the moved row.

/**
 * @param {{ field?: string, min?: number, series?: string | null, table?: string }} [options]
 *   field   the field whose values must stay apart (default: the column the edit writes).
 *   min     the smallest allowed gap, in data units (default 1).
 *   series  group rows by this field first, so each line is judged on its own.
 * @returns {import('../types').Constraint}
 */
export function spacing(options = {}) {
    const { field: named, min = 1, series = null, table } = constraintOptions('spacing', options);
    // 0 is a gap of nothing, so the rule has nothing to do; below that is a mistake.
    if (!(min >= 0)) warnInvalid('spacing', 'min', min, 'a number of 0 or more', 'The rule changes nothing.');
    const field = oneField('spacing', named);

    return defineConstraint(
        ({ data, activeIndex, field, domain, locked }) => {
            if (!data || data.length < 2 || !(min > 0) || field == null) return undefined;
            const bounds = Array.isArray(domain) && domain.length >= 2
                ? [Math.min(...domain.map(Number)), Math.max(...domain.map(Number))]
                : null;

            return eachSeriesRun(data, series, field, (d) => Number(d[field]), (run, next) => {
                // Push out from the moved row so it keeps the value it was given;
                // with nothing moved, settle the run from its low end.
                const at = run.indexOf(/** @type {number} */(activeIndex));
                let touched = false;

                // Cap the dragged value k·min inside each wall (k = rows up to and
                // including it), so the push never carries a neighbour past one. A
                // wall is the domain's edge, or the nearest locked row on each side:
                // the lock runs last and would put that row back.
                if (at >= 0) {
                    let lo = bounds ? bounds[0] + at * min : -Infinity;
                    let hi = bounds ? bounds[1] - (run.length - 1 - at) * min : Infinity;
                    if (locked) {
                        const above = lockedFrom(run, at, 1, data, locked);
                        if (above >= 0) hi = Math.min(hi, Number(next[run[above]][field]) - (above - at) * min);
                        const below = lockedFrom(run, at, -1, data, locked);
                        if (below >= 0) lo = Math.max(lo, Number(next[run[below]][field]) + (at - below) * min);
                    }
                    const v = Number(next[run[at]][field]);
                    const capped = clamp(v, lo, hi);
                    if (Number.isFinite(capped) && capped !== v) { next[run[at]][field] = rewrap(next[run[at]][field], capped); touched = true; }
                }

                return sweepOut(next, run, field, at >= 0 ? at : 0,
                    (prev, cur) => (cur < prev + min ? prev + min : cur),
                    (ahead, cur) => (cur > ahead - min ? ahead - min : cur)) || touched;
            });
        },
        { type: 'spacing', options: { min, series }, field, table }
    );
}
