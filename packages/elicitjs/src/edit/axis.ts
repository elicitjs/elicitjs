// axis.ts — the edit on a numeric/temporal axis (scope 'axis'). It writes the
// schema's domain (`target: 'domain'`), returning { domains, resize? }:
//   edit.axis.scale()       drag an end-handle to rescale the range
// Zoom and pan are the view's (edit/view.ts).

import { makeEdit, numOf, acceptPick, acceptGesture, editOptions, DRAG_GESTURES, checkOneOf } from './shared.ts';
import { DEFAULT_MARGINS } from '../core/scene.ts';
import { rescaled } from '../core/scales.ts';
import { domainDirection } from '../core/encoding.ts';
import type { DomainEditResult, Edit, EditContext, Scale } from '../types.ts';

/**
 * A window [lo, hi] as a domain that runs the way `like` runs: high to low on a
 * reversed axis. Dates when `temporal`.
 */
export function orientedDomain(lo: number, hi: number, like: any[], temporal: boolean): any[] {
    const ends = domainDirection(like) === -1 ? [hi, lo] : [lo, hi];
    return temporal ? ends.map((n) => new Date(n)) : ends;
}

/**
 * The fields whose domain the edit writes: `field` if given, else every field on
 * the axis's scale (`scale.fields`).
 */
export function targetFields(scale: Scale, field: string | undefined): string[] {
    if (field) return [field];
    return (scale && scale.fields) || [];
}

/** Set the same domain on every target field. */
export function domainsFor(fields: string[], domain: any[]) {
    const domains: Record<string, any[]> = {};
    for (const f of fields) domains[f] = domain;
    return domains;
}

/**
 * edit.axis.scale — drag an end-handle to change the axis's range. The axisDrag
 * driver stores the grabbed handle's dragstart snapshot in ctx.session.
 *
 *   rescale (default) — the pixel range is fixed; the other end keeps its value
 *     and the grabbed end follows the pointer.
 *   grow — pixels-per-unit is fixed and the chart resizes (`resize` in the result).
 */
export function scale(options: { field?: string, mode?: 'rescale' | 'grow', pick?: string, [k: string]: any } = {}): Edit {
    // Direct-pick, claimed by the axisDrag driver by type, so the plane stays down.
    const { field, mode = 'rescale', ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'axis.scale'), 'axis.scale', ['direct'],
            'the axis-drag driver serves it from the axis\'s own handles', true),
        'axis.scale', DRAG_GESTURES, 'it follows pointer travel across a drag (or "commit" for external control)'
    );
    checkOneOf('edit.axis.scale', 'mode', mode, ['rescale', 'grow'], 'Using "rescale".');
    const MIN_PX = 6; // guard: never divide by a near-zero anchor→pointer distance
    return makeEdit({
        gesture: 'drag',
        ...rest,
        type: 'axis.scale',
        pick: 'direct',
        scope: 'axis',
        target: 'domain',
        apply: (ctx: EditContext) => {
            const lock = ctx.session;
            const ch = ctx.channels[0];
            if (!lock || !lock.grabEnd || !ch || !ch.scale) return undefined;
            const fields = targetFields(ch.scale, field);
            if (!fields.length) return undefined;

            const aP = lock.anchorPixel as number;
            const gP = lock.grabPixel as number;
            const temporal = lock.anchorValue instanceof Date || lock.grabValue instanceof Date;
            const p = lock.axis === 'x' ? ctx.pointer.x : ctx.pointer.y;

            // Signed pixel distance from the anchored extreme. The handle stays on its
            // own side of the anchor, and off it by MIN_PX: no flip, no division by ~0.
            const side = gP < aP ? -1 : 1;
            const Lp = side * Math.max(MIN_PX, side * (p - aP));

            // Work through the scale, so a log axis moves in decades: a copy (unclamped)
            // with the anchor value at the anchor pixel and the grabbed value at
            // `grabbedAt`, read at pixel `read`.
            const at = (grabbedAt: number, read: number) => {
                const through = rescaled(ch.scale, {
                    domain: [lock.anchorValue, lock.grabValue], range: [aP, grabbedAt],
                }) as any;
                if (typeof through.clamp === 'function') through.clamp(false);
                return through.invert(read);
            };
            const newExtreme = numOf(mode === 'grow'
                // Hold the slope; the grabbed end goes to the pointer.
                ? at(gP, aP + Lp)
                // Fixed pixel range: put the grabbed value under the pointer.
                : at(aP + Lp, gP));

            const aV = numOf(lock.anchorValue);
            const loNum = Math.min(aV, newExtreme);
            const hiNum = Math.max(aV, newExtreme);
            if (!Number.isFinite(loNum) || !Number.isFinite(hiNum) || hiNum <= loNum) return undefined;
            // A reversed axis (declared high to low) stays reversed.
            const domain = orientedDomain(loNum, hiNum, (ch.scale as any).domain(), temporal);

            const refs = !field && Array.isArray((ch.scale as any).fieldRefs) && (ch.scale as any).fieldRefs.length
                ? (ch.scale as any).fieldRefs as Array<{ table: string; field: string }>
                : null;
            const primaryTable = (ctx as any).table || (ctx.schemaSpec && ctx.schemaSpec.primary) || 'data';
            const result: DomainEditResult = { domains: {} };
            if (refs) {
                const others: Record<string, { domains: Record<string, any[]> }> = {};
                for (const r of refs) {
                    if (r.table === primaryTable) result.domains[r.field] = domain;
                    else {
                        if (!others[r.table]) others[r.table] = { domains: {} };
                        others[r.table].domains[r.field] = domain;
                    }
                }
                if (Object.keys(others).length) result.tables = others;
            } else {
                result.domains = domainsFor(fields, domain);
            }

            if (mode === 'grow') {
                // Outer chart size that fits the new domain at the locked slope.
                const inner = Math.abs(Lp);
                const m = ctx.margins || DEFAULT_MARGINS;
                result.resize = lock.axis === 'x'
                    ? { width: inner + m.left + m.right }
                    : { height: inner + m.top + m.bottom };
            }
            return result;
        }
    });
}
