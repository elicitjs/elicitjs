// @ts-check
// axis.js — the edit on a numeric/temporal axis (scope 'axis'). It writes the
// schema's domain (`target: 'domain'`), returning { domains, resize? }:
//   edit.axis.scale()       drag an end-handle to rescale the range
// Zoom and pan are the view's (edit/view.js).

import { makeEdit, numOf, acceptPick } from './shared.js';
import { DEFAULT_MARGINS } from '../core/scene.js';

/**
 * The fields whose domain the edit writes: `field` if given, else every field on
 * the axis's scale (`scale.fields`).
 * @param {any} scale @param {string | undefined} field @returns {string[]}
 */
export function targetFields(scale, field) {
    if (field) return [field];
    return (scale && scale.fields) || [];
}

/** Set the same domain on every target field. @param {string[]} fields @param {any[]} domain */
export function domainsFor(fields, domain) {
    /** @type {Record<string, any[]>} */
    const domains = {};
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
 *
 * @param {{ field?: string, mode?: 'rescale' | 'grow', pick?: string, [k: string]: any }} [options]
 * @returns {import('../types').Edit}
 */
export function scale(options = {}) {
    // Direct-pick, claimed by the axisDrag driver by type, so the plane stays down.
    const { field, mode = 'rescale', ...rest } = acceptPick(options, 'axis.scale', ['direct'],
        'the axis-drag driver serves it from the axis\'s own handles', true);
    const MIN_PX = 6; // guard: never divide by a near-zero anchor→pointer distance
    return makeEdit({
        type: 'axis.scale',
        gesture: 'drag',
        pick: 'direct',
        scope: 'axis',
        target: 'domain',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const lock = ctx.session;
            const ch = ctx.channels[0];
            if (!lock || !lock.grabEnd || !ch || !ch.scale) return undefined;
            const fields = targetFields(ch.scale, field);
            if (!fields.length) return undefined;

            const aP = /** @type {number} */ (lock.anchorPixel);
            const aV = numOf(lock.anchorValue);
            const gV = numOf(lock.grabValue);
            const temporal = lock.anchorValue instanceof Date || lock.grabValue instanceof Date;
            const p = lock.axis === 'x' ? ctx.pointer.x : ctx.pointer.y;

            // Signed pixel distances from the anchored extreme.
            let Lp = p - aP;
            const Lg = /** @type {number} */ (lock.grabPixel) - aP;
            if (Math.abs(Lp) < MIN_PX) Lp = Lp < 0 ? -MIN_PX : MIN_PX;

            let newExtreme;
            if (mode === 'grow') {
                // Hold pixels per data unit; the chart grows to fit (below).
                const k = /** @type {number} */ (lock.pxPerUnit) || (Lg / (gV - aV || 1));
                newExtreme = aV + Lp / (k || 1);
            } else {
                // Fixed pixel range: put the grabbed value under the pointer.
                newExtreme = aV + (gV - aV) * (Lg / Lp);
            }

            const loNum = Math.min(aV, newExtreme);
            const hiNum = Math.max(aV, newExtreme);
            if (!Number.isFinite(loNum) || !Number.isFinite(hiNum) || hiNum <= loNum) return undefined;
            const domain = temporal ? [new Date(loNum), new Date(hiNum)] : [loNum, hiNum];

            /** @type {import('../types').DomainEditResult} */
            const result = { domains: domainsFor(fields, domain) };

            if (mode === 'grow') {
                // Outer chart size that fits the new domain at the locked slope.
                const k = Math.abs(/** @type {number} */ (lock.pxPerUnit) || 1);
                const inner = (hiNum - loNum) * k;
                const m = ctx.margins || DEFAULT_MARGINS;
                result.resize = lock.axis === 'x'
                    ? { width: inner + m.left + m.right }
                    : { height: inner + m.top + m.bottom };
            }
            return result;
        }
    });
}
