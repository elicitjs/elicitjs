// when.ts — predicates for an edit's `when`, which decides whether the edit claims
// a gesture (e.g. Alt-click deletes) without changing what it does.

import { nearestSeries, pickThreshold } from './pick.ts';
import type { EditContext } from '../types.ts';

/**
 * The proximity radius `when.near`/`when.far` arbitrate with: the active edit's
 * own `threshold` when it set one, else the shared pick default.
 */
const thresholdOf = (ctx: EditContext): number => pickThreshold(ctx.edit);

export const when = {
    plain: (ctx: EditContext) => !(ctx.event && (ctx.event.shiftKey || ctx.event.altKey || ctx.event.ctrlKey || ctx.event.metaKey)),
    shift: (ctx: EditContext) => !!(ctx.event && ctx.event.shiftKey),
    noShift: (ctx: EditContext) => !(ctx.event && ctx.event.shiftKey),
    alt: (ctx: EditContext) => !!(ctx.event && ctx.event.altKey),
    noAlt: (ctx: EditContext) => !(ctx.event && ctx.event.altKey),
    modifier: (key: string) => (ctx: EditContext) => !!(ctx.event && ctx.event[key as 'shiftKey']),
    noModifier: (key: string) => (ctx: EditContext) => !(ctx.event && ctx.event[key as 'shiftKey']),
    // Is the pointer near an existing line (within the edit's threshold)? E.g.
    // anchor({ when: when.near }) with newSeries({ when: when.far }).
    near: (ctx: EditContext) => nearestSeries(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, thresholdOf(ctx)) != null,
    far: (ctx: EditContext) => nearestSeries(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, thresholdOf(ctx)) == null,
    nearWithin: (t: number): (ctx: EditContext) => boolean => (ctx: EditContext) => nearestSeries(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, t) != null
};
