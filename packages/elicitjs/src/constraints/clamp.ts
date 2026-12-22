import { defineConstraint, constraintOptions } from './define.ts';
import { repairCells, warnInvalid } from './shared.ts';
import type { Constraint } from '../types.ts';

// clamp: bounds every changed cell of `field` to [min, max]. An omitted bound
// falls back to the column's declared domain, and so does one that is null or
// not a number or a Date (that one warns).

/** A bound as given, or undefined when the rule cannot use it. */
function bound(key: 'min' | 'max', v: any): any {
    if (v == null) return undefined;
    const n = v instanceof Date ? v.getTime() : v;
    if (typeof n === 'number' && !Number.isNaN(n)) return v;
    warnInvalid('clamp', key, v, 'a number or a Date', "Using the column's declared domain for that bound.");
    return undefined;
}

export function clamp(options: { min?: number | Date, max?: number | Date, field?: string | string[], table?: string } = {}): Constraint {
    const { min: givenMin, max: givenMax, field, table } = constraintOptions('clamp', options);
    const min = bound('min', givenMin);
    const max = bound('max', givenMax);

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
