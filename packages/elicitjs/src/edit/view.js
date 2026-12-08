// @ts-check
// view.js — edits on the chart's view (scope 'view'), declared under `spec.view`.
// They write the domains of the x and y scales (`target: 'domain'`):
//   edit.view.zoom()   the wheel narrows / widens the domains about the pointer
//   edit.view.pan()    drag the plot to slide the domains along
// `channels` names the axes they move (default both). Both declare
// `viewport: true`, which turns on clipping.

import { makeEdit, numOf, acceptPick, warnInvalid } from './shared.js';
import { targetFields, domainsFor, orientedDomain } from './axis.js';
import { warn } from '../core/dev.js';

/** The axes a view edit can move. */
const VIEW_CHANNELS = ['x', 'y'];

/**
 * The `channels` option, vetted: only x and y, default both.
 * @param {any} channels @param {string} type @returns {string[]}
 */
function viewChannels(channels, type) {
    if (channels == null) return VIEW_CHANNELS;
    const list = Array.isArray(channels) ? channels : [channels];
    const ok = list.filter((c) => VIEW_CHANNELS.includes(c));
    if (ok.length !== list.length || !ok.length) {
        warn(
            'invalid-value', `view:channels:${type}:${list.join(',')}`,
            `edit.${type}({ channels }) takes "x", "y" or both, got ${JSON.stringify(channels)}. ` +
            `${ok.length ? 'The others are ignored.' : 'It moves both.'}`, { at: 'channels' }
        );
    }
    return ok.length ? ok : VIEW_CHANNELS;
}

/**
 * Warn on a `limit` the view edits do not take. Anything but 'declared' or an
 * array is read as no limit, as `false` is; null means that too.
 * @param {any} limit @param {string} type
 */
function checkLimit(limit, type) {
    if (limit === undefined || limit === 'declared' || limit === false || limit === null || Array.isArray(limit)) return;
    warnInvalid(`edit.${type}`, 'limit', limit, '"declared", [lo, hi] or false', 'Using false: no limit.');
}

/**
 * Warn on a zoom bound (`min`, `max`, `minSpan`) that is not a number above 0:
 * the zoom ignores it. Null says to ignore it.
 * @param {string} key @param {any} value
 */
function checkBound(key, value) {
    if (value == null || (typeof value === 'number' && value > 0)) return;
    warnInvalid('edit.view.zoom', key, value, 'a positive number', 'Ignoring it.');
}

/**
 * The widest window a zoom or pan may show: the field's domain as declared at
 * Elicit() (`'declared'`, the default), an explicit [lo, hi], or null for none.
 * @param {'declared' | any[] | false | undefined} limit
 * @param {import('../types').EditContext} ctx
 * @param {string[]} fields
 * @returns {any[] | null}
 */
function ceilingOf(limit, ctx, fields) {
    if (limit === 'declared' || limit === undefined) return declaredOf(ctx, fields);
    return Array.isArray(limit) ? limit : null;
}

/**
 * The domain the first of `fields` was declared with, or null.
 * @param {import('../types').EditContext} ctx @param {string[]} fields
 * @returns {any[] | null}
 */
function declaredOf(ctx, fields) {
    const f = ctx.seedSchema && ctx.seedSchema[fields[0]];
    return (f && f.domain) || null;
}

/**
 * Fit the window [lo, hi] inside the ceiling, keeping its span where it can: too
 * wide becomes the ceiling, an overhang slides back inside.
 * @param {number} lo @param {number} hi @param {any[] | null} ceiling
 * @returns {[number, number]}
 */
function fitWithin(lo, hi, ceiling) {
    if (!ceiling || ceiling.length < 2) return [lo, hi];
    const a = numOf(ceiling[0]);
    const b = numOf(ceiling[ceiling.length - 1]);
    const clo = Math.min(a, b);
    const chi = Math.max(a, b);
    if (!Number.isFinite(clo) || !Number.isFinite(chi)) return [lo, hi];
    if (hi - lo >= chi - clo) return [clo, chi];
    if (lo < clo) return [clo, hi + (clo - lo)];
    if (hi > chi) return [lo - (hi - chi), chi];
    return [lo, hi];
}

/**
 * What zoom and pan read off one axis: the fields it writes, its scale, and the
 * current domain with its pixel ends. Null when the axis can't be moved.
 * @param {import('../types').ResolvedChannel} ch
 */
function axisWindow(ch) {
    if (!ch || !ch.scale || ch.scale.kind !== 'continuous' || !ch.scale.invertible) return null;
    const fields = targetFields(ch.scale, undefined);
    if (!fields.length) return null;
    const sc = /** @type {any} */ (ch.scale);
    const dom = typeof sc.domain === 'function' ? sc.domain() : null;
    if (!dom || dom.length < 2 || typeof sc.invert !== 'function') return null;
    const r0 = Number(sc.encode(dom[0]));
    const r1 = Number(sc.encode(dom[dom.length - 1]));
    if (!Number.isFinite(r0) || !Number.isFinite(r1) || r0 === r1) return null;
    return {
        fields, sc, r0, r1,
        axis: ch.name === 'y' ? 'y' : 'x',
        lo: numOf(dom[0]),
        hi: numOf(dom[dom.length - 1]),
        temporal: dom[0] instanceof Date || dom[dom.length - 1] instanceof Date,
    };
}

/**
 * The zoom level of an axis: how many times larger than at its declared domain it
 * draws. 1 at the declared domain; null when none was declared.
 * @param {NonNullable<ReturnType<typeof axisWindow>>} win
 * @param {import('../types').EditContext} ctx
 * @returns {number | null}
 */
function levelOf(win, ctx) {
    const declared = declaredOf(ctx, win.fields);
    if (!declared || declared.length < 2) return null;
    const a = Number(win.sc.encode(declared[0]));
    const b = Number(win.sc.encode(declared[declared.length - 1]));
    const level = Math.abs(b - a) / Math.abs(win.r1 - win.r0);
    return Number.isFinite(level) && level > 0 ? level : null;
}

/**
 * A map's zoom or pan: the lon and lat domains that show the plot frame moved to
 * the pixel box (x0, y0)-(x1, y1). A projection places both axes together, so a
 * map always moves both. Undefined when the box leaves the projection.
 * @param {import('../types').EditContext} ctx
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {'declared' | any[] | false | undefined} limit
 */
function mapDomains(ctx, x0, y0, x1, y1, limit) {
    const p = ctx.projection;
    const lonScale = /** @type {any} */ (ctx.scales).lon;
    const latScale = /** @type {any} */ (ctx.scales).lat;
    if (!p || !p.invertible || !lonScale || !latScale) return undefined;
    const lonFields = targetFields(lonScale, undefined);
    const latFields = targetFields(latScale, undefined);
    if (!lonFields.length || !latFields.length) return undefined;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const w = p.invert([x0, cy]), e = p.invert([x1, cy]), n = p.invert([cx, y0]), s = p.invert([cx, y1]);
    if (!w || !e || !n || !s || !(e[0] > w[0]) || !(n[1] > s[1])) return undefined;
    const lon = fitWithin(w[0], e[0], ceilingOf(limit, ctx, lonFields));
    const lat = fitWithin(s[1], n[1], ceilingOf(limit, ctx, latFields));
    const same = (/** @type {string[]} */ fields, /** @type {number[]} */ d) => {
        const f = ctx.schema && ctx.schema[fields[0]];
        return !!(f && f.domain && +f.domain[0] === d[0] && +f.domain[f.domain.length - 1] === d[1]);
    };
    if (same(lonFields, lon) && same(latFields, lat)) return undefined;
    return { domains: { ...domainsFor(lonFields, lon), ...domainsFor(latFields, lat) } };
}

/**
 * edit.view.zoom — the wheel narrows or widens the view about the value under the
 * pointer. With both axes it scales them by one factor. Undoable (ticks
 * coalesce); `setDomain` is its external twin. A plane edit that never raises
 * the plane. Declared under `view: { edits: [...] }`.
 *
 *   channels the axes it zooms: ['x', 'y'] (default), ['x'] or ['y']
 *   factor   how much one notch (100 px of wheel delta) scales the span (default 1.2)
 *   limit    the widest the domain may zoom OUT to: 'declared' (the field's domain
 *            as declared at Elicit(), the default), an explicit [lo, hi], or
 *            false for no limit
 *   minSpan  the narrowest span it may zoom IN to, in data units (default: none)
 *   min, max the zoom levels it stops at, as multiples of the declared view
 *   mode     'domain' (default) moves positions only; 'magnify' also scales sizes
 * @param {import('../types').ViewZoomOptions} [options]
 * @returns {import('../types').Edit}
 */
export function zoom(options = {}) {
    const { channels, factor = 1.2, limit = 'declared', minSpan, min, max, mode = 'domain', ...rest } = acceptPick(options, 'view.zoom', ['plane'],
        'a wheel tick has no press', true);
    if (mode !== 'domain' && mode !== 'magnify') {
        warn('invalid-value', `view:zoom:mode:${mode}`, `edit.view.zoom({ mode }) is "domain" or "magnify", got ${JSON.stringify(mode)}. Using "domain".`, { at: 'mode' });
    }
    checkLimit(limit, 'view.zoom');
    // A factor at or below 0 gives no zoom step the wheel can use.
    if (!(Number(factor) > 0)) warnInvalid('edit.view.zoom', 'factor', factor, 'a positive number', 'The wheel cannot zoom by it.');
    checkBound('min', min);
    checkBound('max', max);
    checkBound('minSpan', minSpan);
    return makeEdit({
        type: 'view.zoom',
        gesture: 'wheel',
        pick: 'plane',
        scope: 'view',
        target: 'domain',
        inverts: true,
        viewport: true,
        ...rest,
        channels: viewChannels(channels, 'view.zoom'),
        ...(mode === 'magnify' ? { magnifies: true } : {}),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const wins = ctx.channels.map(axisWindow).filter((w) => !!w);
            if (!wins.length && !ctx.projection) return undefined;
            // A Shift-wheel arrives as horizontal travel in most browsers.
            const delta = Number(ctx.deltaY) || Number(ctx.deltaX) || 0;
            if (!delta) return undefined;
            let k = Math.pow(factor, delta / 100);
            if (ctx.projection) {
                // A map: one factor about the pointer, held between the zoom levels.
                const level = ctx.projection.level || 1;
                if (typeof max === 'number' && max > 0) k = Math.max(k, level / max);
                if (typeof min === 'number' && min > 0) k = Math.min(k, level / min);
                const { x, y } = ctx.pointer;
                return mapDomains(ctx, x * (1 - k), y * (1 - k), x + (Number(ctx.width) - x) * k, y + (Number(ctx.height) - y) * k, limit);
            }
            // One factor for every axis, held between the zoom levels.
            const levels = wins.map((w) => levelOf(/** @type {any} */ (w), ctx)).filter((l) => l != null);
            if (levels.length) {
                if (typeof max === 'number' && max > 0) k = Math.max(k, Math.max(.../** @type {number[]} */ (levels)) / max);
                if (typeof min === 'number' && min > 0) k = Math.min(k, Math.min(.../** @type {number[]} */ (levels)) / min);
            }
            /** @type {Record<string, any[]>} */
            const domains = {};
            for (const win of wins) {
                const { fields, sc, axis, r0, r1, lo, hi, temporal } = /** @type {NonNullable<typeof win>} */ (win);
                // Scale the span about the pointer in pixel space, so log/time axes work.
                const p = axis === 'x' ? ctx.pointer.x : ctx.pointer.y;
                const a = numOf(sc.invert(p + (r0 - p) * k));
                const b = numOf(sc.invert(p + (r1 - p) * k));
                let nlo = Math.min(a, b);
                let nhi = Math.max(a, b);
                if (typeof minSpan === 'number' && minSpan > 0 && nhi - nlo < minSpan) {
                    const mid = (nlo + nhi) / 2;
                    nlo = mid - minSpan / 2;
                    nhi = mid + minSpan / 2;
                }
                // Zoom-out ceiling: the declared domain (or an explicit one). Last, so
                // widening to `minSpan` beside an edge slides back inside it.
                [nlo, nhi] = fitWithin(nlo, nhi, ceilingOf(limit, ctx, fields));
                if (!Number.isFinite(nlo) || !Number.isFinite(nhi) || nhi <= nlo) continue;
                if (nlo === Math.min(lo, hi) && nhi === Math.max(lo, hi)) continue;
                Object.assign(domains, domainsFor(fields, orientedDomain(nlo, nhi, [lo, hi], temporal)));
            }
            return Object.keys(domains).length ? { domains } : undefined;
        }
    });
}

/**
 * edit.view.pan — drag the plot to slide the view. One drag is one undo step.
 * Served by the pan driver (`pick: 'pan'`); a press on a mark with an accepting
 * direct edit still grabs the mark. Declared under `view: { edits: [...] }`.
 *
 * Each tick shifts by the pointer's travel since the last tick, through the live
 * scale, so a mid-drag zoom composes.
 *
 *   channels the axes it pans: ['x', 'y'] (default), ['x'] or ['y']
 *   limit    how far it may pan: 'declared' (the declared domain, the default),
 *            an explicit [lo, hi], or false for no limit
 * @param {import('../types').ViewPanOptions} [options]
 * @returns {import('../types').Edit}
 */
export function pan(options = {}) {
    const { channels, limit = 'declared', ...rest } = acceptPick(options, 'view.pan', ['pan'],
        'the pan driver moves the whole view, so it picks no target', true);
    checkLimit(limit, 'view.pan');
    return makeEdit({
        type: 'view.pan',
        gesture: 'drag',
        pick: 'pan',
        scope: 'view',
        target: 'domain',
        inverts: true,
        viewport: true,
        ...rest,
        channels: viewChannels(channels, 'view.pan'),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const from = ctx.session && ctx.session.panFrom;
            if (!from) return undefined;
            if (ctx.projection) {
                // A map: the frame moves against the pointer.
                const dx = ctx.pointer.x - from.x;
                const dy = ctx.pointer.y - from.y;
                if (!(dx || dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return undefined;
                return mapDomains(ctx, -dx, -dy, Number(ctx.width) - dx, Number(ctx.height) - dy, limit);
            }
            /** @type {Record<string, any[]>} */
            const domains = {};
            for (const ch of ctx.channels) {
                const win = axisWindow(ch);
                if (!win) continue;
                const { fields, sc, axis, r0, r1, lo, hi, temporal } = win;
                const d = axis === 'x' ? ctx.pointer.x - from.x : ctx.pointer.y - from.y;
                if (!d || !Number.isFinite(d)) continue;
                // The window moves against the pointer.
                const a = numOf(sc.invert(r0 - d));
                const b = numOf(sc.invert(r1 - d));
                const [nlo, nhi] = fitWithin(Math.min(a, b), Math.max(a, b), ceilingOf(limit, ctx, fields));
                if (!Number.isFinite(nlo) || !Number.isFinite(nhi) || nhi <= nlo) continue;
                if (nlo === Math.min(lo, hi) && nhi === Math.max(lo, hi)) continue;
                Object.assign(domains, domainsFor(fields, orientedDomain(nlo, nhi, [lo, hi], temporal)));
            }
            return Object.keys(domains).length ? { domains } : undefined;
        }
    });
}
