// @ts-check
import { defineConstraint, constraintOptions, changedCells } from './define.js';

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
    const originMs = /** @type {any} */ (origin) instanceof Date ? /** @type {any} */ (origin).getTime() : origin;
    // A grid point has no more decimals than the step and origin do. Rounding to
    // that drops float noise: 3 * 0.1 is 0.30000000000000004.
    const places = Math.min(100, Math.max(decimalsOf(step), decimalsOf(originMs)));

    return defineConstraint(
        (ctx) => {
            if (!(step > 0)) return undefined;
            const cells = changedCells(ctx);
            if (!cells.length) return undefined;
            let out = ctx.data;
            let touched = false;
            for (const { i, field: f } of cells) {
                const v = out[i][f];
                if (v == null) continue;
                const n = v instanceof Date ? v.getTime() : v;
                if (typeof n !== 'number' || !Number.isFinite(n)) continue;
                const raw = originMs + Math.round((n - originMs) / step) * step;
                const snapped = Number.isFinite(raw) ? Number(raw.toFixed(places)) : raw;
                if (snapped === n) continue;
                const stored = v instanceof Date ? new Date(snapped) : snapped;
                if (!touched) { out = out.slice(); touched = true; }
                out[i] = { ...out[i], [f]: stored };
            }
            return touched ? out : undefined;
        },
        { type: 'snap', options: { step, origin }, field, table }
    );
}
