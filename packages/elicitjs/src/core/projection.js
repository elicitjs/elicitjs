// @ts-check
// projection.js — the chart-level geographic projection. When `spec.projection` is
// set, geo marks place lon/lat and GeoJSON through it instead of x/y scales:
//   apply([lon, lat])  → [x, y] | null
//   invert([x, y])     → [lon, lat] | null
//   path(geometry)     → SVG path `d` string
// Accepts a name (`"mercator"`), `{ type, domain, rotate, … }`, or a d3.geo* instance.

import * as d3 from 'd3';
import { warn, warningsEnabled } from './dev.js';

/**
 * @typedef {{
 *   apply: (p: [number, number]) => [number, number] | null,
 *   invert: (p: [number, number]) => [number, number] | null,
 *   path: (object?: any) => string | null,
 *   invertible: boolean,
 *   raw: any,
 *   level?: number,
 *   shift?: [number, number]
 * }} ProjectionContext
 */

/**
 * @typedef {{
 *   type?: string | Function,
 *   domain?: any,
 *   rotate?: [number, number] | [number, number, number],
 *   parallels?: [number, number],
 *   precision?: number,
 *   clipAngle?: number,
 *   inset?: number,
 *   insetTop?: number,
 *   insetRight?: number,
 *   insetBottom?: number,
 *   insetLeft?: number,
 *   [k: string]: any
 * }} ProjectionOptions
 */

/**
 * Named projection factories. Aspect constants match Plot's scaleProjection
 * defaults (world extents → frame).
 * @type {Record<string, () => any>}
 */
const NAMED = {
    'albers-usa': () => d3.geoAlbersUsa(),
    albers: () => d3.geoAlbers(),
    'azimuthal-equal-area': () => d3.geoAzimuthalEqualArea(),
    'azimuthal-equidistant': () => d3.geoAzimuthalEquidistant(),
    'conic-conformal': () => d3.geoConicConformal(),
    'conic-equal-area': () => d3.geoConicEqualArea(),
    'conic-equidistant': () => d3.geoConicEquidistant(),
    'equal-earth': () => d3.geoEqualEarth(),
    equirectangular: () => d3.geoEquirectangular(),
    gnomonic: () => d3.geoGnomonic(),
    mercator: () => d3.geoMercator(),
    orthographic: () => d3.geoOrthographic(),
    stereographic: () => d3.geoStereographic(),
    'transverse-mercator': () => d3.geoTransverseMercator(),
    identity: () => d3.geoIdentity(),
};

/**
 * @param {string | Function | any} type
 * @returns {any}
 */
function instantiate(type) {
    if (typeof type === 'function' && typeof type.stream !== 'function') {
        // A factory (d3.geoMercator) rather than an instance.
        return type();
    }
    if (typeof type === 'string') {
        const key = type.toLowerCase();
        const factory = NAMED[key];
        if (!factory) throw new Error(`[elicit] unknown projection type: ${type}`);
        return factory();
    }
    // Live d3 projection (has .stream).
    return type;
}

/**
 * Domains already checked for ring winding. Caches the work (a `d3.geoArea` per
 * polygon each render), not just the message.
 */
const warnedDomains = new WeakSet();

/**
 * d3-geo reads a reversed exterior ring as the polygon's complement, so `fitExtent`
 * fits the world and every feature collapses to a dot. Warn about it.
 * @param {any} domain
 * @param {string | undefined} type the projection type
 */
function warnInvertedRings(domain, type) {
    if (!warningsEnabled()) return;
    // Ring winding is a spherical rule; planar `identity` data has none.
    if (type === 'identity') return;
    if (!domain || typeof domain !== 'object' || warnedDomains.has(domain)) return;
    warnedDomains.add(domain);

    const list = domain.type === 'FeatureCollection' && Array.isArray(domain.features)
        ? domain.features
        : [domain];
    const inverted = list.filter((/** @type {any} */ f) => {
        const g = f && f.type === 'Feature' ? f.geometry : f;
        if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return false;
        return d3.geoArea(g) > Math.PI; // a sane region never covers half the globe
    });
    if (!inverted.length) return;

    const names = inverted
        .map((/** @type {any} */ f, /** @type {number} */ i) =>
            (f.properties && (f.properties.name || f.properties.NAME)) || `feature ${i}`)
        .slice(0, 3);
    warn(
        'degraded-drawing', `rings:${names.join(',')}`,
        `projection domain has ${inverted.length} polygon(s) with reversed ring ` +
        `winding (${names.join(', ')}${inverted.length > 3 ? ', …' : ''}). d3 reads these as ` +
        `covering the whole globe, so the map fits the world and your features shrink to a dot. ` +
        `Rewind the exterior rings counterclockwise (RFC 7946).`
    );
}

/**
 * Wrap a fitted/translated d3 projection in the chart's apply/invert/path API.
 * @param {any} projection
 * @returns {ProjectionContext}
 */
function expose(projection) {
    const path = d3.geoPath(projection);
    const invertible = typeof projection.invert === 'function';
    return {
        apply(p) {
            if (!p || p[0] == null || p[1] == null) return null;
            const out = projection(p);
            if (!out || out[0] == null || out[1] == null) return null;
            if (!Number.isFinite(out[0]) || !Number.isFinite(out[1])) return null;
            return /** @type {[number, number]} */ (out);
        },
        invert(p) {
            if (!invertible || !p || p[0] == null || p[1] == null) return null;
            const out = projection.invert(p);
            if (!out || out[0] == null || out[1] == null) return null;
            if (!Number.isFinite(out[0]) || !Number.isFinite(out[1])) return null;
            return /** @type {[number, number]} */ (out);
        },
        path(object) {
            if (object == null) return null;
            return path(object);
        },
        invertible,
        raw: projection
    };
}

/**
 * Build the chart's projection context from `spec.projection` and the plot frame.
 * Returns null when no projection is configured.
 *
 * @param {string | ProjectionOptions | any | null | undefined} projectionOpt
 * @param {{ width: number, height: number }} dims inner plot size (margins already subtracted)
 * @returns {ProjectionContext | null}
 */
export function createProjection(projectionOpt, dims) {
    if (projectionOpt == null) return null;

    // Already a ProjectionContext (re-entrant / test helper).
    if (typeof projectionOpt === 'object'
        && typeof projectionOpt.apply === 'function'
        && typeof projectionOpt.invert === 'function'
        && projectionOpt.raw) {
        return /** @type {ProjectionContext} */ (projectionOpt);
    }

    // Live d3 projection passed directly.
    if (typeof projectionOpt === 'function' && typeof projectionOpt.stream === 'function') {
        return expose(projectionOpt);
    }
    if (typeof projectionOpt === 'object' && typeof projectionOpt.stream === 'function') {
        return expose(projectionOpt);
    }

    /** @type {ProjectionOptions} */
    let options = {};
    /** @type {string | Function | any} */
    let type = projectionOpt;
    let domain;
    let inset = 0;
    let insetTop, insetRight, insetBottom, insetLeft;

    if (typeof projectionOpt === 'object' && projectionOpt !== null) {
        ({
            type,
            domain,
            inset = 0,
            insetTop = inset,
            insetRight = inset,
            insetBottom = inset,
            insetLeft = inset,
            ...options
        } = { type: undefined, domain: undefined, ...projectionOpt });
        if (type == null) return null;
    } else {
        insetTop = insetRight = insetBottom = insetLeft = 0;
    }

    const projection = instantiate(type);
    const {
        rotate,
        parallels,
        precision = 0.15,
        clipAngle,
    } = options;

    if (precision != null && typeof projection.precision === 'function') {
        projection.precision(precision);
    }
    if (rotate != null && typeof projection.rotate === 'function') {
        projection.rotate(rotate);
    }
    if (parallels != null && typeof projection.parallels === 'function') {
        projection.parallels(parallels);
    }
    if (clipAngle != null && typeof projection.clipAngle === 'function') {
        projection.clipAngle(clipAngle);
    }

    const width = Math.max(0, dims.width - (insetLeft || 0) - (insetRight || 0));
    const height = Math.max(0, dims.height - (insetTop || 0) - (insetBottom || 0));

    if (domain != null && typeof projection.fitExtent === 'function') {
        warnInvertedRings(domain, type);
        projection.fitExtent(
            [[insetLeft || 0, insetTop || 0], [(insetLeft || 0) + width, (insetTop || 0) + height]],
            domain
        );
    } else if (typeof projection.fitSize === 'function') {
        // Default fit: unit sphere / world, then nudge by insets via translate.
        try {
            projection.fitSize([width, height], { type: 'Sphere' });
        } catch {
            // Some projections (albers-usa) reject Sphere; leave default scale.
        }
        if ((insetLeft || 0) || (insetTop || 0)) {
            const t = projection.translate();
            projection.translate([t[0] + (insetLeft || 0), t[1] + (insetTop || 0)]);
        }
    }

    return expose(projection);
}

/**
 * Project a lon/lat pair through the chart projection. Returns null if missing.
 * @param {ProjectionContext | null | undefined} projection
 * @param {number} lon
 * @param {number} lat
 * @returns {{ x: number, y: number } | null}
 */
export function projectPoint(projection, lon, lat) {
    if (!projection || lon == null || lat == null) return null;
    const xy = projection.apply([+lon, +lat]);
    if (!xy) return null;
    return { x: xy[0], y: xy[1] };
}

/**
 * A closed ring of `[lon, lat]` vertices as a GeoJSON Polygon. d3-geo reads a ring
 * wound the other way as everything but the region, so a ring covering more than
 * half the globe is reversed: a drawn region means the smaller side.
 * @param {[number, number][]} coords the vertices, first not repeated
 * @returns {{ type: 'Polygon', coordinates: [number, number][][] }}
 */
export function ringPolygon(coords) {
    const ring = coords.length ? [...coords, coords[0]] : [];
    const polygon = { type: /** @type {'Polygon'} */ ('Polygon'), coordinates: [ring] };
    if (ring.length > 3 && d3.geoArea(/** @type {any} */ (polygon)) > 2 * Math.PI) polygon.coordinates = [ring.slice().reverse()];
    return polygon;
}

/**
 * Invert a plot-pixel pointer to lon/lat. Returns null outside the projection.
 * @param {ProjectionContext | null | undefined} projection
 * @param {{ x: number, y: number }} pointer
 * @returns {{ lon: number, lat: number } | null}
 */
export function invertPoint(projection, pointer) {
    if (!projection || !pointer) return null;
    const ll = projection.invert([pointer.x, pointer.y]);
    if (!ll) return null;
    return { lon: ll[0], lat: ll[1] };
}

/**
 * Geographic AABB → screen rectangle: the pixel bounding box of the four projected
 * corners. Exact on a cylindrical projection, where a lon/lat box is a rectangle;
 * elsewhere the box's edges can bow past it.
 * @param {ProjectionContext | null | undefined} projection
 * @param {number} west
 * @param {number} south
 * @param {number} east
 * @param {number} north
 * @returns {{ x: number, y: number, width: number, height: number } | null}
 */
export function projectBounds(projection, west, south, east, north) {
    if (!projection) return null;
    const corners = [
        projectPoint(projection, west, south),
        projectPoint(projection, west, north),
        projectPoint(projection, east, south),
        projectPoint(projection, east, north),
    ];
    if (corners.some((c) => !c)) return null;
    const xs = corners.map((c) => /** @type {{ x: number, y: number }} */ (c).x);
    const ys = corners.map((c) => /** @type {{ x: number, y: number }} */ (c).y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * The visible window of a map: the lon and lat domains a zoom, a pan or
 * `setDomain` wrote.
 * @typedef {{ lon: [number, number], lat: [number, number] }} MapWindow
 */

/**
 * `base` moved so `win` fills the plot: one scale about one point, in pixels, so
 * it works for any projection. On a cylindrical projection (mercator) the window
 * is a rectangle and the fit is exact; elsewhere its bounding box is fitted.
 * `level` is how many times larger than `base` it draws.
 * @param {ProjectionContext} base
 * @param {MapWindow} win
 * @param {{ width: number, height: number }} dims
 * @returns {ProjectionContext}
 */
function fitWindow(base, win, dims) {
    const r = projectBounds(base, win.lon[0], win.lat[0], win.lon[1], win.lat[1]);
    if (!r || !(r.width > 0) || !(r.height > 0)) return base;
    const k = Math.min(dims.width / r.width, dims.height / r.height);
    if (!Number.isFinite(k) || k <= 0) return base;
    const bx = dims.width / 2 - k * (r.x + r.width / 2);
    const by = dims.height / 2 - k * (r.y + r.height / 2);
    const raw = base.raw;
    const moved = d3.geoTransform({
        point(x, y) { this.stream.point(x * k + bx, y * k + by); },
    });
    const path = d3.geoPath({ stream: (/** @type {any} */ out) => raw.stream(moved.stream(out)) });
    return {
        apply(p) {
            const q = base.apply(p);
            return q ? [q[0] * k + bx, q[1] * k + by] : null;
        },
        invert(p) {
            if (!p || p[0] == null || p[1] == null) return null;
            return base.invert([(p[0] - bx) / k, (p[1] - by) / k]);
        },
        path(object) {
            return object == null ? null : path(object);
        },
        invertible: base.invertible,
        // What the tile layer reads: the scale as drawn.
        raw: typeof raw.scale === 'function' ? { scale: () => raw.scale() * k, stream: raw.stream } : raw,
        level: k,
        shift: [bx, by],
    };
}

/**
 * The chart's projection for this frame: `spec.projection` as declared, or moved
 * to show `win` when the lon and lat domains have been written.
 * @param {string | ProjectionOptions | any | null | undefined} projectionOpt
 * @param {{ width: number, height: number }} dims
 * @param {MapWindow | null} win
 * @returns {ProjectionContext | null}
 */
export function createViewProjection(projectionOpt, dims, win) {
    const declared = typeof projectionOpt === 'string'
        || (!!projectionOpt && typeof projectionOpt === 'object' && typeof projectionOpt.stream !== 'function' && !projectionOpt.raw);
    // A live d3 projection can be changed between frames with no sign, so it is made each time.
    if (!declared) return makeViewProjection(projectionOpt, dims, win);
    const key = `${dims.width}|${dims.height}|${win ? [...win.lon, ...win.lat].join(',') : ''}`;
    if (typeof projectionOpt === 'string') {
        const name = `${projectionOpt}|${key}`;
        if (!namedViews.has(name)) {
            if (namedViews.size >= 32) namedViews.clear();
            namedViews.set(name, makeViewProjection(projectionOpt, dims, win));
        }
        return namedViews.get(name) || null;
    }
    let views = lastViews.get(projectionOpt);
    if (!views) lastViews.set(projectionOpt, views = new Map());
    if (!views.has(key)) {
        // A frame may ask at two sizes (before and after legends take their room).
        if (views.size >= 4) views.clear();
        views.set(key, makeViewProjection(projectionOpt, dims, win));
    }
    return views.get(key) || null;
}

/**
 * The projections made from each declared `projection` option, by the plot's
 * size and the map's window. A drag redraws a map many times;
 * making the projection again fits its whole `domain` again. The same object
 * back also tells a mark its shapes have not moved. The option is read as
 * declared: changing the object in place is not seen.
 * @type {WeakMap<object, Map<string, ProjectionContext | null>>}
 */
const lastViews = new WeakMap();
/** The same for a projection named by a string. @type {Map<string, ProjectionContext | null>} */
const namedViews = new Map();

/**
 * @param {string | ProjectionOptions | any | null | undefined} projectionOpt
 * @param {{ width: number, height: number }} dims
 * @param {MapWindow | null} win
 * @returns {ProjectionContext | null}
 */
function makeViewProjection(projectionOpt, dims, win) {
    const base = createProjection(projectionOpt, dims);
    if (!base || !win || typeof base.raw.stream !== 'function') return base;
    const view = fitWindow(base, win, dims);
    if (view === base || !(/** @type {number} */ (view.level) > 1)) return view;
    // A projection made here can be made again, finer: curves are resampled in
    // the base's pixels, which the view draws `level` times larger.
    const own = typeof projectionOpt === 'string'
        ? { type: projectionOpt }
        : (projectionOpt && typeof projectionOpt === 'object' && typeof projectionOpt.stream !== 'function' && !projectionOpt.raw ? projectionOpt : null);
    if (!own) return view;
    const fine = createProjection({ ...own, precision: (own.precision != null ? own.precision : 0.15) / /** @type {number} */ (view.level) }, dims);
    return fine ? fitWindow(fine, win, dims) : view;
}
