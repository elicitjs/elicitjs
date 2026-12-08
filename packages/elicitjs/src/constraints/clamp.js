// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { repairCells } from './shared.js';

// clamp: bounds every changed cell of `field` to [min, max]. An omitted bound
// falls back to the column's declared domain.

/**
 * @param {{ min?: number, max?: number, field?: string | string[], table?: string }} [options]
 * @returns {import('../types').Constraint}
 */
export function clamp(options = {}) {
    const { min, max, field, table } = constraintOptions('clamp', options);

    return defineConstraint(
        (ctx) => repairCells(ctx, (n, f) => {
            const domain = ctx.domains ? ctx.domains[f] : ctx.domain;
            let lo = min;
            let hi = max;
            if (lo === undefined && domain) lo = Math.min(...domain);
            if (hi === undefined && domain) hi = Math.max(...domain);
            let c = n;
            if (lo !== undefined) c = Math.max(lo, c);
            if (hi !== undefined) c = Math.min(hi, c);
            return c;
        }),
        { type: 'clamp', options: { min, max }, field, table }
    );
}
