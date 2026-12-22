// trend.ts — edits on a `trend` / `trendBand` mark (scope 'trend'). Each inverts
// the pointer through the x/y scales and solves for one line parameter:
//   intercept       hold the slope; put the line's value at the handle's x under the pointer.
//   slope           turn the line about the pivot through the pointer.
//   interceptSpread band half-width: the band's edge at the handle's x under the pointer.
//   slopeSpread     band half-width in slope units: the band's edge under the pointer.
//
// The pivot is where the intercept handle is drawn (`node.pivot`): at `anchor`, or on
// the line nearest it when that is outside the plot. A drag measures at the pointer's
// own x, so any slope is reachable. Within VERTICAL_EPS_PX of the pivot column a
// rotation holds. A pinned parameter (no field) is never written.

import { makeEdit, claimEdge, acceptPick, acceptGesture, editOptions, PICKS, DRAG_GESTURES } from './shared.ts';
import { anchorsOf, valueAt, readParams } from '../plot/trendGeometry.ts';
import type { Edit, EditContext, TrendEditOptions } from '../types.ts';

// Pixel distance from the pivot column within which the line counts as vertical.
const VERTICAL_EPS_PX = 1;

/**
 * The column a parameter channel names, or null when the channel is pinned to a
 * constant / absent (nothing to write). Read off the edit's resolved channels;
 * the mark's own map answers only for a parameter an author's `channels` left out.
 */
function fieldOf(ctx: EditContext, name: string): string | null {
    const resolved = (ctx.channels || []).find((ch) => ch.name === name);
    if (resolved) return resolved.field;
    const spec = ctx.markChannels && ctx.markChannels[name];
    return spec && spec.field != null ? spec.field : null;
}

function paramOf(ctx: EditContext, name: string, fallback: number) {
    const spec = ctx.markChannels && ctx.markChannels[name];
    if (!spec) return fallback;
    if (spec.field != null) {
        const v = ctx.datum ? Number(ctx.datum[spec.field]) : NaN;
        return Number.isFinite(v) ? v : fallback;
    }
    const constant = Number(spec.datum !== undefined ? spec.datum : spec.value);
    return Number.isFinite(constant) ? constant : fallback;
}

/**
 * The frame every trend edit solves in: current params and bounds, the pivot and its
 * value, the handle's x, and the pointer in data units. Null when the y axis can't invert.
 *
 * `px` is the pointer's x in data units; null when there is no invertible x axis.
 * `turn` is the pointer's x for a rotation, null within VERTICAL_EPS_PX of the pivot.
 */
function frameOf(
    ctx: EditContext,
    opts: { anchor?: number },
): { a: number, b: number, aLo: number, aHi: number, bLo: number, bHi: number, pivot: number, at: number, px: number | null, turn: number | null, yv: number, yPivot: number } | null {
    const xScale = ctx.scales.x;
    const yScale = ctx.scales.y;
    if (!yScale || !yScale.invertible) return null;

    const node = ctx.node || null;
    const { anchor } = anchorsOf(ctx.scales, { anchor: node ? node.anchor : undefined });
    // The edit's own `anchor` wins; else where the handles say; else the mark's anchor.
    const pivot = opts.anchor != null ? Number(opts.anchor) : (node && node.pivot != null ? Number(node.pivot) : anchor);
    const at = opts.anchor != null ? Number(opts.anchor) : (node && node.at != null ? Number(node.at) : pivot);
    const params = ctx.datum && ctx.markChannels
        ? readParams(ctx.datum, ctx.markChannels, ctx.scales)
        : null;
    const a = paramOf(ctx, 'intercept', 0);
    const b = paramOf(ctx, 'slope', 0);

    let px: number | null = (xScale && xScale.invertible) ? Number(xScale.invertValue(ctx.pointer.x)) : null;
    if (px != null && !Number.isFinite(px)) px = null;
    // Within VERTICAL_EPS_PX of the pivot column, measured in pixels, a rotation holds.
    let turn: number | null = px;
    if (turn != null && !(nearColumn(xScale, turn, pivot) >= VERTICAL_EPS_PX)) turn = null;

    return {
        a, b,
        aLo: params ? params.aLo : a, aHi: params ? params.aHi : a,
        bLo: params ? params.bLo : b, bHi: params ? params.bHi : b,
        pivot, at, px, turn,
        yv: Number(yScale.invertValue(ctx.pointer.y)),
        yPivot: valueAt({ a, b }, pivot),
    };
}

/** Pixels between two data xs along x; with no x scale, 0 or Infinity. */
function nearColumn(xScale: any, x: number, from: number) {
    return (xScale && xScale.encode)
        ? Math.abs(Number(xScale.encode(x)) - Number(xScale.encode(from)))
        : (x === from ? 0 : Infinity);
}

/**
 * How far the band's edge on the pointer's side sits from the line at x, beyond the
 * intercept spread: the slope bounds' share.
 */
function slopeShare(f: NonNullable<ReturnType<typeof frameOf>>, x: number, above: boolean) {
    return above
        ? Math.max(f.bLo * x, f.bHi * x) - f.b * x
        : f.b * x - Math.min(f.bLo * x, f.bHi * x);
}

/**
 * Write a partial onto the touched datum, or onto every row when there is none.
 * A pinned parameter (no field) is skipped.
 * @param byChannel channel name -> value
 */
function writeParams(ctx: EditContext, byChannel: Record<string, number>): any {
    const patch: Record<string, number> = {};
    let any = false;
    for (const [name, value] of Object.entries(byChannel)) {
        const field = fieldOf(ctx, name);
        if (field == null || !Number.isFinite(value)) continue;
        patch[field] = value;
        any = true;
    }
    if (!any) return undefined;
    if (ctx.datum) return { ...ctx.datum, ...patch };
    if (!ctx.data.length) return undefined;
    return ctx.data.map((d) => ({ ...d, ...patch }));
}

/**
 * Build one trend edit: the scope, the handle tag it claims, and its solve.
 * @param claims the `channel` tag on the handle this edit owns
 * @param writes every parameter channel it writes, its own first
 */
function trendEdit(
    type: string,
    claims: string,
    solve: (frame: NonNullable<ReturnType<typeof frameOf>>, ctx: EditContext) => Record<string, number> | undefined,
    options: any,
    writes: string[] = [claims],
): Edit {
    const { anchor, ...rest } = acceptGesture(
        acceptPick(editOptions(options, type), type, [...PICKS.row, 'plane'],
            'it writes the row the gesture names, or every row on the plane'),
        type, DRAG_GESTURES, 'it follows pointer travel across a drag (or "commit" for external control)'
    );
    return claimEdge(makeEdit({
        type,
        gesture: 'drag',
        pick: 'direct',
        scope: 'trend',
        channels: writes,
        ...rest,
        apply: (ctx: EditContext) => {
            const frame = frameOf(ctx, { anchor });
            if (!frame) return undefined;
            const out = solve(frame, ctx);
            return out ? writeParams(ctx, out) : undefined;
        }
    }), claims);
}

/**
 * edit.trend.intercept — translate the line: hold the slope and put the line's
 * value at the handle's x under the pointer.
 */
export function intercept(options: TrendEditOptions = {}): Edit {
    return trendEdit('trend.intercept', 'intercept',
        (f) => ({ intercept: f.yv - f.b * f.at }), options);
}

/**
 * edit.trend.slope — turn the line about the pivot through the pointer; the
 * intercept is recomputed to keep the pivot fixed.
 */
export function slope(options: TrendEditOptions = {}): Edit {
    return trendEdit('trend.slope', 'slope', (f) => {
        if (f.turn == null) return undefined;
        const b = (f.yv - f.yPivot) / (f.turn - f.pivot);
        // The pivot holds because the intercept moves too, so both are its channels.
        return { slope: b, intercept: f.yPivot - b * f.pivot };
    }, options, ['slope', 'intercept']);
}

/**
 * edit.trend.interceptSpread — band half-width: the band's edge at the handle's x
 * goes under the pointer.
 */
export function interceptSpread(options: TrendEditOptions = {}): Edit {
    return trendEdit('trend.interceptSpread', 'interceptSpread', (f) => {
        const gap = f.yv - valueAt(f, f.at);
        return { interceptSpread: Math.max(0, Math.abs(gap) - slopeShare(f, f.at, gap >= 0)) };
    }, options);
}

/**
 * edit.trend.slopeSpread — band half-width in slope units: the band's edge goes
 * under the pointer. It holds at x = 0, where the slope spread adds no width.
 */
export function slopeSpread(options: TrendEditOptions = {}): Edit {
    return trendEdit('trend.slopeSpread', 'slopeSpread', (f, ctx) => {
        if (f.px == null || !(nearColumn(ctx.scales.x, f.px, 0) >= VERTICAL_EPS_PX)) return undefined;
        const gap = f.yv - valueAt(f, f.px);
        const intercepts = gap >= 0 ? f.aHi - f.a : f.a - f.aLo;
        return { slopeSpread: Math.max(0, (Math.abs(gap) - intercepts) / Math.abs(f.px)) };
    }, options);
}
