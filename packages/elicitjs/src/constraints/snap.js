// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { repairCells, warnInvalid } from './shared.js';

// snap: rounds every changed cell of `field` to the nearest multiple of `step`
// from `origin`. A Date stays a Date (the grid is in milliseconds).

/**
 * How many decimal places a number is written with (0.25 -> 2, 1e-7 -> 7).
 * @param {number} x @returns {number}
 */
function decimalsOf(x) {
    if (!Number.isFinite(x)) return 0;
    const s = String(x);
    const e = s.indexOf('e-');
    const mantissa = e >= 0 ? s.slice(0, e) : s;
    const dot = mantissa.indexOf('.');
    return (dot >= 0 ? mantissa.length - dot - 1 : 0) + (e >= 0 ? Number(s.slice(e + 2)) : 0);
}

/**
 * @param {{ step?: number, origin?: number, field?: string | string[], table?: string }} [options]
 * @returns {import('../types').Constraint}
 */
export function snap(options = {}) {
    const { step = 1, origin = 0, field, table } = constraintOptions('snap', options);
    if (!(step > 0)) warnInvalid('snap', 'step', step, 'a number above 0', 'The rule changes nothing.');
    const originMs = /** @type {any} */ (origin) instanceof Date ? /** @type {any} */ (origin).getTime() : origin;
    // A grid point has no more decimals than the step and origin do. Rounding to
    // that drops float noise: 3 * 0.1 is 0.30000000000000004.
    const places = Math.min(100, Math.max(decimalsOf(step), decimalsOf(originMs)));

    return defineConstraint(
        (ctx) => {
            if (!(step > 0)) return undefined;
            return repairCells(ctx, (n) => {
                const raw = originMs + Math.round((n - originMs) / step) * step;
                return Number.isFinite(raw) ? Number(raw.toFixed(places)) : raw;
            });
        },
        { type: 'snap', options: { step, origin }, field, table }
    );
}
