// @ts-check
// view.js — edits on the chart's view (scope 'view'), declared under `spec.view`.
// They write the domains of the x and y scales (`target: 'domain'`):
//   edit.view.zoom()   the wheel narrows / widens the domains about the pointer
//   edit.view.pan()    drag the plot to slide the domains along
// `channels` names the axes they move (default both). Both declare
// `viewport: true`, which turns on clipping.

import { makeEdit, numOf, acceptPick, acceptGesture, editOptions, DRAG_GESTURES, WHEEL_GESTURES, warnInvalid } from './shared.js';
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
 * The table-qualified fields a scale writes: `scale.fieldRefs` when resolved by
 * the engine, else `scale.fields` on `defaultTable`.
 * @param {any} scale @param {string} defaultTable
 * @returns {{ table: string, field: string }[]}
 */
function scaleFieldRefs(scale, defaultTable) {
    if (scale && Array.isArray(scale.fieldRefs) && scale.fieldRefs.length) return scale.fieldRefs;
    return targetFields(scale, undefined).map((field) => ({ table: defaultTable, field }));
}

/**
 * The domain the first of `refs` was declared with, or null.
 * @param {import('../types').SchemaSpec | null | undefined} seedSchemaSpec
 * @param {{ table: string, field: string }[]} refs
 * @param {Record<string, any> | undefined} [fallbackSeed]
 * @returns {any[] | null}
 */
function declaredForRefs(seedSchemaSpec, refs, fallbackSeed) {
    const first = refs[0];
    if (!first) return null;
    if (seedSchemaSpec && seedSchemaSpec.tables && seedSchemaSpec.tables[first.table]) {
        const f = seedSchemaSpec.tables[first.table].fields[first.field];
        return (f && f.domain) || null;
    }
    const f = fallbackSeed && fallbackSeed[first.field];
    return (f && f.domain) || null;
}

/**
 * Current domain of the first of `refs` in `schemaSpec`, or null.
 * @param {import('../types').SchemaSpec | null | undefined} schemaSpec
 * @param {{ table: string, field: string }[]} refs
 * @param {Record<string, any> | undefined} [fallbackSchema]
 * @returns {any[] | null}
 */
function currentForRefs(schemaSpec, refs, fallbackSchema) {
    const first = refs[0];
    if (!first) return null;
    if (schemaSpec && schemaSpec.tables && schemaSpec.tables[first.table]) {
        const f = schemaSpec.tables[first.table].fields[first.field];
        return (f && f.domain) || null;
    }
    const f = fallbackSchema && fallbackSchema[first.field];
    return (f && f.domain) || null;
}

/**
 * Build table-qualified domain writes for every ref on an axis.
 * @param {{ table: string, field: string }[]} refs @param {any[]} domain
 * @returns {{ table: string, field: string, domain: any[] }[]}
 */
function refWrites(refs, domain) {
    return refs.map((r) => ({ table: r.table, field: r.field, domain }));
}

/**
 * Convert table-qualified writes into the `{ domains, tables? }` shape that
 * `commitDomainEdit` expects for a single-table or multi-table edit result.
 * @param {{ table: string, field: string, domain: any[] }[]} writes
 * @param {string} primaryTable
 * @returns {{ domains: Record<string, any[]>, tables?: Record<string, { domains: Record<string, any[]> }> } | undefined}
 */
function packDomainResult(writes, primaryTable) {
    if (!writes.length) return undefined;
    /** @type {Record<string, any[]>} */
    const domains = {};
    /** @type {Record<string, { domains: Record<string, any[]> }>} */
    const tables = {};
    let hasOther = false;
    for (const w of writes) {
        if (w.table === primaryTable) {
            domains[w.field] = w.domain;
        } else {
            hasOther = true;
            if (!tables[w.table]) tables[w.table] = { domains: {} };
            tables[w.table].domains[w.field] = w.domain;
        }
    }
    return hasOther ? { domains, tables } : { domains };
}

/**
 * Compute table-qualified domain writes for a zoom by span multiplier `k`
 * (`k < 1` zooms in, `k > 1` zooms out) about `about` (inner px).
 * Shared by `edit.view.zoom()` and `chart.view.zoomBy()`.
 * @param {{
 *   scales: any,
 *   projection?: any,
 *   width: number,
 *   height: number,
 *   schemaSpec?: import('../types').SchemaSpec,
 *   seedSchemaSpec?: import('../types').SchemaSpec,
 *   schema?: Record<string, any>,
 *   seedSchema?: Record<string, any>,
 *   table?: string,
 * }} env
 * @param {number} k span multiplier (< 1 narrows / zooms in, > 1 widens / zooms out)
 * @param {{ about: { x: number, y: number }, channels?: string[], limit?: 'declared' | any[] | false, minSpan?: number, min?: number, max?: number }} opts
 * @returns {{ table: string, field: string, domain: any[] }[]}
 */
export function computeZoomWrites(env, k, opts) {
    const { scales, projection, width, height, schemaSpec, seedSchemaSpec, schema, seedSchema } = env;
    const primaryTable = env.table || (schemaSpec && schemaSpec.primary) || 'data';
    const { about, channels = VIEW_CHANNELS, limit = 'declared', minSpan, min, max } = opts;
    if (!Number.isFinite(k) || k <= 0 || k === 1) return [];

    if (projection) {
        const lonScale = scales && scales.lon;
        const latScale = scales && scales.lat;
        if (!projection.invertible || !lonScale || !latScale) return [];
        const lonRefs = scaleFieldRefs(lonScale, primaryTable);
        const latRefs = scaleFieldRefs(latScale, primaryTable);
        if (!lonRefs.length || !latRefs.length) return [];
        const level = projection.level || 1;
        if (typeof max === 'number' && max > 0) k = Math.max(k, level / max);
        if (typeof min === 'number' && min > 0) k = Math.min(k, level / min);
        const { x, y } = about;
        const x0 = x * (1 - k), y0 = y * (1 - k);
        const x1 = x + (Number(width) - x) * k, y1 = y + (Number(height) - y) * k;
        return mapWrites(projection, lonRefs, latRefs, x0, y0, x1, y1, limit, schemaSpec, seedSchemaSpec, schema, seedSchema);
    }

    const wins = channels
        .map((name) => {
            const sc = scales && scales[name];
            if (!sc || sc.kind !== 'continuous' || !sc.invertible) return null;
            const refs = scaleFieldRefs(sc, primaryTable);
            if (!refs.length) return null;
            const dom = typeof sc.domain === 'function' ? sc.domain() : null;
            if (!dom || dom.length < 2 || typeof sc.invert !== 'function') return null;
            const r0 = Number(sc.encode(dom[0]));
            const r1 = Number(sc.encode(dom[dom.length - 1]));
            if (!Number.isFinite(r0) || !Number.isFinite(r1) || r0 === r1) return null;
            return {
                refs, sc, r0, r1,
                axis: name === 'y' ? 'y' : 'x',
                lo: numOf(dom[0]),
                hi: numOf(dom[dom.length - 1]),
                temporal: dom[0] instanceof Date || dom[dom.length - 1] instanceof Date,
            };
        })
        .filter((w) => !!w);
    if (!wins.length) return [];

    const levels = wins.map((w) => {
        const win = /** @type {NonNullable<typeof w>} */ (w);
        const declared = declaredForRefs(seedSchemaSpec, win.refs, seedSchema);
        if (!declared || declared.length < 2) return null;
        const a = Number(win.sc.encode(declared[0]));
        const b = Number(win.sc.encode(declared[declared.length - 1]));
        const lv = Math.abs(b - a) / Math.abs(win.r1 - win.r0);
        return Number.isFinite(lv) && lv > 0 ? lv : null;
    }).filter((l) => l != null);
    if (levels.length) {
        if (typeof max === 'number' && max > 0) k = Math.max(k, Math.max(.../** @type {number[]} */ (levels)) / max);
        if (typeof min === 'number' && min > 0) k = Math.min(k, Math.min(.../** @type {number[]} */ (levels)) / min);
    }

    /** @type {{ table: string, field: string, domain: any[] }[]} */
    const out = [];
    for (const w of wins) {
        const { refs, sc, axis, r0, r1, lo, hi, temporal } = /** @type {NonNullable<typeof w>} */ (w);
        const p = axis === 'x' ? about.x : about.y;
        const a = numOf(sc.invert(p + (r0 - p) * k));
        const b = numOf(sc.invert(p + (r1 - p) * k));
        let nlo = Math.min(a, b);
        let nhi = Math.max(a, b);
        if (typeof minSpan === 'number' && minSpan > 0 && nhi - nlo < minSpan) {
            const mid = (nlo + nhi) / 2;
            nlo = mid - minSpan / 2;
            nhi = mid + minSpan / 2;
        }
        const ceiling = limit === 'declared' || limit === undefined
            ? declaredForRefs(seedSchemaSpec, refs, seedSchema)
            : (Array.isArray(limit) ? limit : null);
        [nlo, nhi] = fitWithin(nlo, nhi, ceiling);
        if (!Number.isFinite(nlo) || !Number.isFinite(nhi) || nhi <= nlo) continue;
        if (nlo === Math.min(lo, hi) && nhi === Math.max(lo, hi)) continue;
        out.push(...refWrites(refs, orientedDomain(nlo, nhi, [lo, hi], temporal)));
    }
    return out;
}

/**
 * Compute table-qualified domain writes for a pan by `(dx, dy)` in inner pixels
 * (content moves by `(dx, dy)`, matching dragging the plot by `(dx, dy)`).
 * Shared by `edit.view.pan()` and `chart.view.panBy()`.
 * @param {{
 *   scales: any,
 *   projection?: any,
 *   width: number,
 *   height: number,
 *   schemaSpec?: import('../types').SchemaSpec,
 *   seedSchemaSpec?: import('../types').SchemaSpec,
 *   schema?: Record<string, any>,
 *   seedSchema?: Record<string, any>,
 *   table?: string,
 * }} env
 * @param {number} dx @param {number} dy
 * @param {{ channels?: string[], limit?: 'declared' | any[] | false }} [opts]
 * @returns {{ table: string, field: string, domain: any[] }[]}
 */
export function computePanWrites(env, dx, dy, opts = {}) {
    const { scales, projection, width, height, schemaSpec, seedSchemaSpec, schema, seedSchema } = env;
    const primaryTable = env.table || (schemaSpec && schemaSpec.primary) || 'data';
    const { channels = VIEW_CHANNELS, limit = 'declared' } = opts;
    if (!(dx || dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return [];

    if (projection) {
        const lonScale = scales && scales.lon;
        const latScale = scales && scales.lat;
        if (!projection.invertible || !lonScale || !latScale) return [];
        const lonRefs = scaleFieldRefs(lonScale, primaryTable);
        const latRefs = scaleFieldRefs(latScale, primaryTable);
        if (!lonRefs.length || !latRefs.length) return [];
        return mapWrites(projection, lonRefs, latRefs, -dx, -dy, Number(width) - dx, Number(height) - dy, limit, schemaSpec, seedSchemaSpec, schema, seedSchema);
    }

    /** @type {{ table: string, field: string, domain: any[] }[]} */
    const out = [];
    for (const name of channels) {
        const sc = scales && scales[name];
        if (!sc || sc.kind !== 'continuous' || !sc.invertible) continue;
        const refs = scaleFieldRefs(sc, primaryTable);
        if (!refs.length) continue;
        const dom = typeof sc.domain === 'function' ? sc.domain() : null;
        if (!dom || dom.length < 2 || typeof sc.invert !== 'function') continue;
        const r0 = Number(sc.encode(dom[0]));
        const r1 = Number(sc.encode(dom[dom.length - 1]));
        if (!Number.isFinite(r0) || !Number.isFinite(r1) || r0 === r1) continue;
        const d = name === 'y' ? dy : dx;
        if (!d) continue;
        const lo = numOf(dom[0]);
        const hi = numOf(dom[dom.length - 1]);
        const temporal = dom[0] instanceof Date || dom[dom.length - 1] instanceof Date;
        const a = numOf(sc.invert(r0 - d));
        const b = numOf(sc.invert(r1 - d));
        const ceiling = limit === 'declared' || limit === undefined
            ? declaredForRefs(seedSchemaSpec, refs, seedSchema)
            : (Array.isArray(limit) ? limit : null);
        const [nlo, nhi] = fitWithin(Math.min(a, b), Math.max(a, b), ceiling);
        if (!Number.isFinite(nlo) || !Number.isFinite(nhi) || nhi <= nlo) continue;
        if (nlo === Math.min(lo, hi) && nhi === Math.max(lo, hi)) continue;
        out.push(...refWrites(refs, orientedDomain(nlo, nhi, [lo, hi], temporal)));
    }
    return out;
}

/**
 * Table-qualified map domain writes for moving the plot frame to `(x0, y0)-(x1, y1)`.
 * @param {any} p
 * @param {{ table: string, field: string }[]} lonRefs
 * @param {{ table: string, field: string }[]} latRefs
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {'declared' | any[] | false | undefined} limit
 * @param {import('../types').SchemaSpec | undefined} schemaSpec
 * @param {import('../types').SchemaSpec | undefined} seedSchemaSpec
 * @param {Record<string, any> | undefined} schema
 * @param {Record<string, any> | undefined} seedSchema
 */
function mapWrites(p, lonRefs, latRefs, x0, y0, x1, y1, limit, schemaSpec, seedSchemaSpec, schema, seedSchema) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const w = p.invert([x0, cy]), e = p.invert([x1, cy]), n = p.invert([cx, y0]), s = p.invert([cx, y1]);
    if (!w || !e || !n || !s || !(e[0] > w[0]) || !(n[1] > s[1])) return [];
    const ceil = (/** @type {{ table: string, field: string }[]} */ refs) =>
        limit === 'declared' || limit === undefined
            ? declaredForRefs(seedSchemaSpec, refs, seedSchema)
            : (Array.isArray(limit) ? limit : null);
    const lon = fitWithin(w[0], e[0], ceil(lonRefs));
    const lat = fitWithin(s[1], n[1], ceil(latRefs));
    const same = (/** @type {{ table: string, field: string }[]} */ refs, /** @type {number[]} */ d) => {
        const cur = currentForRefs(schemaSpec, refs, schema);
        return !!(cur && cur.length >= 2 && +cur[0] === d[0] && +cur[cur.length - 1] === d[1]);
    };
    if (same(lonRefs, lon) && same(latRefs, lat)) return [];
    return [...refWrites(lonRefs, lon), ...refWrites(latRefs, lat)];
}

/**
 * Snapshot of the chart's current view: zoom level(s), domains, and whether any
 * axis moved off its declared domain.
 * @param {any} scales
 * @param {import('../types').SchemaSpec} schemaSpec
 * @param {import('../types').SchemaSpec} seedSchemaSpec
 * @param {number} width @param {number} height
 * @returns {import('../types').ViewState}
 */
export function viewStateOf(scales, schemaSpec, seedSchemaSpec, width, height) {
    const clone = (/** @type {any[] | null} */ d) => (Array.isArray(d) ? d.map((v) => (v instanceof Date ? new Date(v.getTime()) : v)) : null);
    const sameDom = (/** @type {any[] | null} */ a, /** @type {any[] | null} */ b) =>
        !!a && !!b && a.length === b.length && a.every((v, i) => +v === +b[i]);
    const p = scales && scales.projection;
    if (p) {
        const lv = Number.isFinite(p.level) && p.level > 0 ? p.level : 1;
        const lonRefs = scaleFieldRefs(scales.lon, schemaSpec.primary);
        const latRefs = scaleFieldRefs(scales.lat, schemaSpec.primary);
        let lonDom = currentForRefs(schemaSpec, lonRefs);
        let latDom = currentForRefs(schemaSpec, latRefs);
        if ((!lonDom || !latDom) && p.invertible && width > 0 && height > 0) {
            const w = p.invert([0, height / 2]), e = p.invert([width, height / 2]);
            const n = p.invert([width / 2, 0]), s = p.invert([width / 2, height]);
            if (!lonDom && w && e) lonDom = [w[0], e[0]];
            if (!latDom && s && n) latDom = [s[1], n[1]];
        }
        const declLon = declaredForRefs(seedSchemaSpec, lonRefs);
        const declLat = declaredForRefs(seedSchemaSpec, latRefs);
        const curLon = currentForRefs(schemaSpec, lonRefs);
        const curLat = currentForRefs(schemaSpec, latRefs);
        const zoomed = Math.abs(lv - 1) > 1e-6
            || (declLon ? !sameDom(curLon, declLon) : !!curLon)
            || (declLat ? !sameDom(curLat, declLat) : !!curLat);
        return {
            level: lv,
            levels: { x: null, y: null, lon: lv, lat: lv },
            domains: { x: null, y: null, lon: clone(lonDom), lat: clone(latDom) },
            zoomed,
        };
    }

    /** @type {{ x: number | null, y: number | null }} */
    const levels = { x: null, y: null };
    /** @type {{ x: any[] | null, y: any[] | null }} */
    const domains = { x: null, y: null };
    let zoomed = false;
    for (const axis of /** @type {('x' | 'y')[]} */ (['x', 'y'])) {
        const sc = scales && scales[axis];
        if (!sc || typeof sc.domain !== 'function') continue;
        const dom = sc.domain();
        domains[axis] = clone(dom);
        if (sc.kind !== 'continuous' || !sc.invertible || !Array.isArray(dom) || dom.length < 2) continue;
        const refs = scaleFieldRefs(sc, schemaSpec.primary);
        const declared = declaredForRefs(seedSchemaSpec, refs);
        if (!declared || declared.length < 2) continue;
        const r0 = Number(sc.encode(dom[0])), r1 = Number(sc.encode(dom[dom.length - 1]));
        const a = Number(sc.encode(declared[0])), b = Number(sc.encode(declared[declared.length - 1]));
        const lv = Math.abs(r1 - r0) > 0 ? Math.abs(b - a) / Math.abs(r1 - r0) : NaN;
        if (Number.isFinite(lv) && lv > 0) levels[axis] = lv;
        if (!sameDom(dom, declared)) zoomed = true;
    }
    const present = [levels.x, levels.y].filter((l) => l != null);
    const moved = present.filter((l) => Math.abs(/** @type {number} */ (l) - 1) > 1e-6);
    const level = moved.length === 1
        ? /** @type {number} */ (moved[0])
        : moved.length > 1
            ? Math.min(.../** @type {number[]} */ (moved))
            : (present.length ? /** @type {number} */ (present[0]) : 1);
    return { level, levels, domains, zoomed };
}

/**
 * The target `{ table, field }` refs to restore on `chart.view.reset()`.
 * @param {any} scales
 * @param {import('../types').SchemaSpec} schemaSpec
 * @param {string[]} channels
 * @returns {{ table: string, field: string }[]}
 */
export function viewResetRefs(scales, schemaSpec, channels = VIEW_CHANNELS) {
    /** @type {{ table: string, field: string }[]} */
    const out = [];
    const seen = new Set();
    const add = (/** @type {{ table: string, field: string }[]} */ refs) => {
        for (const r of refs) {
            const k = `${r.table}\0${r.field}`;
            if (!seen.has(k)) { seen.add(k); out.push(r); }
        }
    };
    if (scales && scales.projection) {
        if (scales.lon) add(scaleFieldRefs(scales.lon, schemaSpec.primary));
        if (scales.lat) add(scaleFieldRefs(scales.lat, schemaSpec.primary));
        return out;
    }
    for (const axis of channels) {
        const sc = scales && scales[axis];
        if (!sc || sc.kind !== 'continuous') continue;
        add(scaleFieldRefs(sc, schemaSpec.primary));
    }
    return out;
}

/** Declared view options keyed by `edit.apply` (survives collectEdits' shallow copy without adding an unknown option key). */
/** @type {WeakMap<Function, { channels?: string[], limit?: any, minSpan?: number, min?: number, max?: number }>} */
const viewOptsByApply = new WeakMap();

/**
 * The declared options of an `edit.view.zoom` or `edit.view.pan`, or null.
 * @param {import('../types').Edit | null | undefined} edit
 */
export function viewOptionsOf(edit) {
    return edit && typeof edit.apply === 'function' ? (viewOptsByApply.get(edit.apply) || null) : null;
}

/**
 * edit.view.zoom — the wheel narrows or widens the view about the value under the
 * pointer. With both axes it scales them by one factor. Undoable (ticks
 * coalesce); `chart.view.zoomBy()` and `setDomain()` are its external twins.
 * A plane edit that never raises the plane. Declared under `view: { edits: [...] }`.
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
    const { channels, factor = 1.2, limit = 'declared', minSpan, min, max, mode = 'domain', ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'view.zoom'), 'view.zoom', ['plane'],
            'a wheel tick has no press', true),
        'view.zoom', WHEEL_GESTURES, 'it zooms on wheel ticks (or "commit" for external control)'
    );
    if (mode !== 'domain' && mode !== 'magnify') {
        warn('invalid-value', `view:zoom:mode:${mode}`, `edit.view.zoom({ mode }) is "domain" or "magnify", got ${JSON.stringify(mode)}. Using "domain".`, { at: 'mode' });
    }
    checkLimit(limit, 'view.zoom');
    // A factor at or below 0 gives no zoom step the wheel can use.
    if (!(Number(factor) > 0)) warnInvalid('edit.view.zoom', 'factor', factor, 'a positive number', 'The wheel cannot zoom by it.');
    checkBound('min', min);
    checkBound('max', max);
    checkBound('minSpan', minSpan);
    const chs = viewChannels(channels, 'view.zoom');
    const apply = (/** @type {import('../types').EditContext} */ ctx) => {
        // A Shift-wheel arrives as horizontal travel in most browsers.
        const delta = Number(ctx.deltaY) || Number(ctx.deltaX) || 0;
        if (!delta) return undefined;
        const k = Math.pow(factor, delta / 100);
        const table = /** @type {any} */ (ctx).table || (ctx.schemaSpec && ctx.schemaSpec.primary) || 'data';
        const writes = computeZoomWrites(
            { scales: ctx.scales, projection: ctx.projection, width: Number(ctx.width), height: Number(ctx.height), schemaSpec: ctx.schemaSpec, seedSchemaSpec: /** @type {any} */ (ctx).seedSchemaSpec, schema: ctx.schema, seedSchema: ctx.seedSchema, table },
            k,
            { about: ctx.pointer, channels: ctx.channels.map((c) => c.name), limit, minSpan, min, max },
        );
        return packDomainResult(writes, table);
    };
    viewOptsByApply.set(apply, { channels: chs, limit, minSpan, min, max });
    return makeEdit({
        gesture: 'wheel',
        ...rest,
        type: 'view.zoom',
        pick: 'plane',
        scope: 'view',
        target: 'domain',
        inverts: true,
        viewport: true,
        channels: chs,
        ...(mode === 'magnify' ? { magnifies: true } : {}),
        apply,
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
    const { channels, limit = 'declared', ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'view.pan'), 'view.pan', ['pan'],
            'the pan driver moves the whole view, so it picks no target', true),
        'view.pan', DRAG_GESTURES, 'it follows pointer travel across a drag (or "commit" for external control)'
    );
    checkLimit(limit, 'view.pan');
    const chs = viewChannels(channels, 'view.pan');
    const apply = (/** @type {import('../types').EditContext} */ ctx) => {
        const from = ctx.session && ctx.session.panFrom;
        if (!from) return undefined;
        const table = /** @type {any} */ (ctx).table || (ctx.schemaSpec && ctx.schemaSpec.primary) || 'data';
        const writes = computePanWrites(
            { scales: ctx.scales, projection: ctx.projection, width: Number(ctx.width), height: Number(ctx.height), schemaSpec: ctx.schemaSpec, seedSchemaSpec: /** @type {any} */ (ctx).seedSchemaSpec, schema: ctx.schema, seedSchema: ctx.seedSchema, table },
            ctx.pointer.x - from.x,
            ctx.pointer.y - from.y,
            { channels: ctx.channels.map((c) => c.name), limit },
        );
        return packDomainResult(writes, table);
    };
    viewOptsByApply.set(apply, { channels: chs, limit });
    return makeEdit({
        gesture: 'drag',
        ...rest,
        type: 'view.pan',
        pick: 'pan',
        scope: 'view',
        target: 'domain',
        inverts: true,
        viewport: true,
        channels: chs,
        apply,
    });
}
