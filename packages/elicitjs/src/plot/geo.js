// @ts-check
// geo.js — geographic marks. `lon`/`lat` are a paired axis: a row places through
// the chart's projection (`scales.projection`), and an edit inverts through the
// paired scales the resolver builds from it. Style channels are ordinary. A
// basemap's topology is a mark option; editable geometry lives in the dataset.
//
//   geoBasemap  — inert GeoJSON chrome (background)
//   geoTile     — inert raster tiles (Web Mercator only)
//   geoPoint    — lon/lat circles
//   geoPolygon  — GeoJSON geometries from rows, or a closed trail across rows (editable)
//   geoLine     — a trail across rows (editable), or a per-row vertex list (drawn only)
//   geoText     — labels at lon/lat
//   geoRect     — geographic box (west/south/east/north)

import { encodeChannel, resolveStyle, normalizeMarkOptions, seriesFieldOf, themeOf, markDefaults, resolveHandles, handlePaint, handlesAreAffordance, hasAnyEdit, inkOf, markCommon, rawChannel, orderFieldOf, seriesKeyOf } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { textNodeAt, TEXT_RAW_CHANNELS } from './text.js';
import { resolveFormat } from '../core/format.js';
import { warn } from '../core/dev.js';
import { projectPoint, ringPolygon } from '../core/projection.js';
import { tileCover, tileUrl } from '../core/tiles.js';
import { parsePath, flatten } from './shapes.js';

/** Series key for an ungrouped mark (one implicit series). */
const SINGLE = Symbol('single');

/** Raster tiles only register under an unrotated Web Mercator. */
function warnTilesNeedMercator() {
    warn(
        'scale-mismatch', 'geoTile:mercator',
        'geoTile needs projection: "mercator" (unrotated). Tiles are images '
        + 'baked in Web Mercator — under another projection they cannot align with '
        + 'the data, so none are drawn. Use geoBasemap({ geojson }) for vector chrome '
        + 'under other projections.', { path: 'projection' }
    );
}

/**
 * @param {import('../types').ScaleMap} scales
 * @returns {import('../core/projection.js').ProjectionContext | null}
 */
function projectionOf(scales) {
    return /** @type {any} */ (scales && scales.projection) || null;
}

/**
 * Field name from a channel, or null.
 * @param {Record<string, any>} channels
 * @param {string} name
 * @returns {string | null}
 */
function fieldOf(channels, name) {
    const spec = channels[name];
    return spec && spec.field != null ? spec.field : null;
}

/**
 * A projected path's subpaths as polylines, in pixels: what the pick layer reads.
 * Kept per geometry cell, so a region is parsed when its path changes, not each frame.
 * @type {WeakMap<object, { d: string, paths: [number, number][][], outline?: [number, number][] }>}
 */
const drawnPaths = new WeakMap();

/**
 * @param {any} cell the row's geometry cell (the cache key)
 * @param {string} d its projected path
 * @returns {{ d: string, paths: [number, number][][], outline?: [number, number][] }}
 */
function drawnPath(cell, d) {
    const keyed = !!cell && typeof cell === 'object';
    const hit = keyed ? drawnPaths.get(cell) : undefined;
    if (hit && hit.d === d) return hit;
    const segs = parsePath(d);
    const made = { d, paths: segs ? flatten(segs).filter((p) => p.length > 1) : [] };
    if (keyed) drawnPaths.set(cell, made);
    return made;
}

/**
 * A region's rings as one outline for an even-odd inside test. Each further ring
 * is reached from the first ring's start and left the same way, so that bridge is
 * crossed twice and cancels: a hole stays a hole, an island stays part of the region.
 * @param {[number, number][][]} rings
 * @returns {[number, number][]}
 */
function regionOutline(rings) {
    if (!rings.length) return [];
    const out = rings[0].slice();
    for (let k = 1; k < rings.length; k++) out.push(rings[0][0], ...rings[k], rings[k][0]);
    return out;
}

/**
 * A row's value on a geographic channel, in degrees: a column, a `{ datum }`
 * constant or a `{ fn }` result. With no channel stated it reads the column of the
 * channel's own name and says so.
 * @param {Record<string, any>} channels
 * @param {string} name `lon`, `lat`, or a box's `west` / `east` / `south` / `north`
 * @param {any} d
 * @param {number} i
 * @param {any[]} data
 * @param {string} mark the mark's keyword, for the messages
 * @returns {any}
 */
function geoValue(channels, name, d, i, data, mark) {
    const spec = channels[name];
    if (!spec) {
        if (d[name] != null) {
            warn(
                'implicit-channel', `${mark}:implicit:${name}`,
                `${mark} places rows by "${name}" but declares no ${name} channel, so it reads the ` +
                `column named "${name}". Say it: channels: { ${name}: { field: "${name}" } }. An edit ` +
                `writes only the channels a mark declares.`, { at: `channels.${name}` }
            );
        }
        return d[name];
    }
    if (spec.datum !== undefined) return spec.datum;
    if (spec.field == null && typeof spec.fn !== 'function' && spec.value !== undefined) {
        warn(
            'channel-form', `${mark}:value:${name}`,
            `${mark}: channel "${name}" is { value: ${JSON.stringify(spec.value)} }. A \`{ value }\` is a pixel, ` +
            `and a longitude or latitude has no pixel of its own: the pair goes through the projection ` +
            `together. Read as degrees here. For a constant in degrees write { datum: ${JSON.stringify(spec.value)} }.`, { at: `channels.${name}` }
        );
    }
    return rawChannel(channels, name, d, undefined, i, data);
}

/**
 * Inert basemap from static GeoJSON passed as the `geojson` option (a
 * FeatureCollection, Feature, GeometryCollection or Geometry). A FeatureCollection
 * draws one path per feature.
 *
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoBasemap(options = {}) {
    const opts = normalizeMarkOptions(options, {
        mark: 'geoBasemap', allow: MARK_OPTIONS.geoBasemap,
        // Basemap paint is chrome with no datum, so it stays a plain option, not a channel.
        except: ['stroke', 'strokeWidth', 'fill'],
    });
    const {
        channels = {},
        geojson,
        // Unset: the theme's `muted` chrome colour.
        stroke: strokeOpt,
        strokeWidth = 0.75,
        fill = '#e2e8f0',
    } = opts;
    const object = geojson || null;
    // The paths of the last frame and the projection that drew them. The engine
    // hands back the same projection while the map has not moved or resized.
    /** @type {{ projection: any, paths: (string | null)[] } | null} */
    let drawn = null;

    return {
        ...markCommon(opts),
        type: 'geoBasemap',
        // Map chrome: it draws its own GeoJSON, not the dataset's rows.
        views: 'state',
        channels,
        supportsGeo: true,
        /**
         * @param {any[]} _currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} _width
         * @param {number} _height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (_currentData, scales, _width, _height) => {
            const projection = projectionOf(scales);
            if (!projection || !object) return [];
            const stroke = strokeOpt !== undefined ? strokeOpt : themeOf(scales).muted;
            const style = resolveStyle(scales, channels, /** @type {any} */ ({}), {
                fill, stroke, strokeWidth,
            });
            const fillV = style.fill != null ? style.fill : fill;
            const strokeV = style.stroke != null ? style.stroke : stroke;
            const sw = style.strokeWidth != null ? style.strokeWidth : strokeWidth;

            // One path per Feature.
            const list = object.type === 'FeatureCollection' && Array.isArray(object.features)
                ? object.features
                : [object];

            if (!drawn || drawn.projection !== projection) {
                drawn = {
                    projection,
                    paths: list.map((/** @type {any} */ item) => {
                        const geom = item && item.type === 'Feature' ? item.geometry : item;
                        return geom ? projection.path(geom) : null;
                    }),
                };
            }
            const paths = drawn.paths;

            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            paths.forEach((d) => {
                if (!d) return;
                nodes.push({
                    type: 'path',
                    d,
                    fill: fillV,
                    stroke: strokeV,
                    strokeWidth: sw,
                    opacity: style.opacity,
                    fillOpacity: style.fillOpacity,
                    strokeOpacity: style.strokeOpacity,
                    background: true,
                    pointerEvents: 'none',
                    // No `index`: a shape here is not a dataset row, so no
                    // hover, selection or effect may reach it.
                });
            });
            return nodes;
        },
    };
}

/**
 * Raster tile basemap from a tile server. Inert chrome, like geoBasemap.
 *
 *   geoTile()                                   // OSM standard
 *   geoTile({ url: "https://…/{z}/{x}/{y}.png", attribution: "…" })
 *   geoTile({ url: (t) => `…/${t.z}/${t.x}/${t.y}.png` })
 *
 * Requires `projection: "mercator"` (unrotated); under any other projection it
 * draws nothing and warns. Attribution is drawn by default, since tile services
 * require it; pass `attribution: null` only if you credit them yourself. Public
 * OSM tiles are rate-limited: use your own server or a paid provider in production.
 *
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoTile(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoTile', allow: MARK_OPTIONS.geoTile,
        // Tile opacity is chrome, like a basemap's paint.
        except: ['opacity'] });
    const {
        channels = {},
        url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        subdomains = [],
        tileSize = 256,
        minZoom = 0,
        maxZoom = 19,
        zoomOffset = 0,
        opacity,
        attribution = '© OpenStreetMap contributors',
        attributionSize = 9,
    } = opts;

    return {
        ...markCommon(opts),
        type: 'geoTile',
        // Map chrome: it draws tiles, not the dataset's rows.
        views: 'state',
        channels,
        supportsGeo: true,
        /**
         * @param {any[]} _currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (_currentData, scales, width, height) => {
            const projection = projectionOf(scales);
            if (!projection) return [];

            const cover = tileCover(projection, width, height, {
                tileSize, minZoom, maxZoom, zoomOffset,
            });
            if (!cover) {
                warnTilesNeedMercator();
                return [];
            }

            /** @type {import('../types').FeatureNode[]} */
            const nodes = cover.tiles.map((t) => ({
                type: 'image',
                x: t.px,
                y: t.py,
                // Half-pixel overdraw hides seams between tiles at fractional pixels.
                width: t.size + 0.5,
                height: t.size + 0.5,
                href: tileUrl(url, t, subdomains),
                opacity,
                background: true,
                pointerEvents: 'none',
                key: t.key,
            }));

            if (attribution) {
                nodes.push({
                    type: 'text',
                    x: width - 4,
                    y: height - 4,
                    text: attribution,
                    fontSize: attributionSize,
                    textAnchor: 'end',
                    lineAnchor: 'bottom',
                    dominantBaseline: 'text-after-edge',
                    fill: themeOf(scales).ui.ink, stroke: themeOf(scales).ui.surface, strokeWidth: 3,
                    pointerEvents: 'none',
                });
            }
            return nodes;
        },
    };
}

/**
 * Points at lon/lat. Pair with `edit.geo.move` / `edit.geo.create`.
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoPoint(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoPoint', allow: MARK_OPTIONS.geoPoint });
    const { channels = {} } = opts;
    const lonKey = fieldOf(channels, 'lon') || 'lon';
    const latKey = fieldOf(channels, 'lat') || 'lat';

    return {
        ...markCommon(opts),
        type: 'geoPoint',
        channels,
        supportsGeo: true,
        lonKey,
        latKey,
        xKey: lonKey,
        yKey: latKey,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height) => {
            const projection = projectionOf(scales);
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            const geoDefaults = markDefaults(scales, 'geoPoint', { fill: themeOf(scales).ink });
            currentData.forEach((d, i) => {
                const lon = geoValue(channels, 'lon', d, i, currentData, 'geoPoint');
                const lat = geoValue(channels, 'lat', d, i, currentData, 'geoPoint');
                const pt = projectPoint(projection, lon, lat);
                if (!pt) return;
                const style = resolveStyle(scales, channels, d, geoDefaults, i, currentData);
                nodes.push({
                    type: 'circle',
                    cx: pt.x,
                    cy: pt.y,
                    r: encodeChannel(scales, channels, 'size', d, 5, i, currentData),
                    ...style,
                    data: d,
                    index: i,
                });
            });
            return nodes;
        },
    };
}

/**
 * A region on the map. Two forms, picked by the channels:
 *
 *   geometry   -> one region per row, from a GeoJSON Polygon / MultiPolygon cell.
 *                 For regions you already have: drawn, and edited as whole rows.
 *
 *   lon / lat  -> one region across rows per `series`, a row per vertex: a geoLine
 *                 with `closed: true`. `edit.geo.move` drags a vertex,
 *                 `edit.geo.moveSeries` the whole region, `edit.geo.draw` adds one.
 *
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoPolygon(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoPolygon', allow: MARK_OPTIONS.geoPolygon });
    const { channels = {}, handles, handleSize, handleColor } = opts;
    if (channels.lon && channels.lat) {
        return { ...geoLine({ ...options, handles, handleSize, handleColor, closed: true }), type: 'geoPolygon' };
    }
    // A region from a geometry cell has no vertex rows, so nothing to put a handle on.
    const given = { handles, handleSize, handleColor };
    const handleKeys = Object.keys(given).filter((k) => /** @type {any} */ (given)[k] !== undefined);
    if (handleKeys.length) {
        warn(
            'ignored-option', 'geoPolygon:geometry:handles',
            `geoPolygon({ ${handleKeys.join(', ')} }): a region drawn from a \`geometry\` cell has no vertex rows, ` +
            'so it draws no handles. Handles apply to the lon/lat form, where each vertex is a row.'
        );
    }
    const geomKey = fieldOf(channels, 'geometry') || 'geometry';

    return {
        ...markCommon(opts),
        type: 'geoPolygon',
        channels,
        supportsGeo: true,
        geometryKey: geomKey,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales) => {
            const projection = projectionOf(scales);
            if (!projection) return [];
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            currentData.forEach((d, i) => {
                const geometry = d[geomKey];
                if (!geometry) return;
                const pathD = projection.path(geometry);
                if (!pathD) return;
                const style = resolveStyle(scales, channels, d, {
                    fill: '#93c5fd',
                    stroke: '#1e3a8a',
                    strokeWidth: 0.75,
                }, i, currentData);
                const drawn = drawnPath(geometry, pathD);
                if (!drawn.outline) drawn.outline = regionOutline(drawn.paths);
                nodes.push({
                    type: 'path',
                    d: pathD,
                    // The drawn outline, so the pick layer finds the region.
                    ...(drawn.outline.length > 2 ? { points: drawn.outline, polygon: true, closed: true } : {}),
                    ...style,
                    data: d,
                    index: i,
                });
            });
            return nodes;
        },
    };
}

/**
 * Order a series' rows for connection: by the `order` channel's column when one is
 * given, else array order as drawn (a geo trail's natural default).
 * @template {{ d: any }} P
 * @param {P[]} group
 * @param {Record<string, any>} channels
 * @returns {P[]}
 */
function orderRows(group, channels) {
    const field = orderFieldOf(channels);
    if (!field) return group;
    return group.slice().sort((a, b) => {
        const av = a.d[field], bv = b.d[field];
        if (av == null || bv == null) return 0;
        return av < bv ? -1 : av > bv ? 1 : 0;
    });
}

/**
 * A line over geographic positions. Two forms, picked by the channels:
 *
 *   lon / lat               -> one trail across rows per `series`, ordered by the
 *                              `order` channel, else array order. A vertex is a row,
 *                              so `edit.geo.draw` adds rows and `edit.geo.move` drags
 *                              one by its handle. `closed` joins the last vertex to
 *                              the first and fills the region (see geoPolygon).
 *
 *   coordinates / geometry  -> one line per row, from its vertex list ([[lon,lat], …])
 *                              or LineString geometry. For lines you already have:
 *                              it is drawn, and its vertices are not edited.
 *
 * Vertex handles follow `line`'s rule: unset, they draw where an edit reaches the
 * row; `true` draws them (as ink when nothing edits the mark); `false` hides them;
 * `'hit'` keeps them grabbable but unseen. A map line follows the projection, so it
 * takes no `curve`.
 *
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoLine(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoLine', allow: MARK_OPTIONS.geoLine });
    const {
        channels: authored = {},
        // Unset: handles draw only when an edit can grab them.
        handles: handlesOpt,
        handleSize,
        handleColor,
        closed = false,
    } = opts;
    // A map line runs along great circles, so a curve has nothing to bend.
    let channels = authored;
    if (authored.curve) {
        warn(
            'ignored-channel', 'geoLine:curve',
            'geoLine: a map line follows the projection (great circles, clipped at the antimeridian), ' +
            'so a `curve` channel does not apply to it and is ignored.', { at: 'channels.curve' }
        );
        const { curve: _curve, ...rest } = authored;
        channels = rest;
    }
    const coordsKey = fieldOf(channels, 'coordinates') || 'coordinates';
    const geomKey = fieldOf(channels, 'geometry') || null;

    // Row-connecting mode: positions come one-per-row off lon/lat.
    const rowMode = !!(channels.lon && channels.lat);
    const lonKey = fieldOf(channels, 'lon') || 'lon';
    const latKey = fieldOf(channels, 'lat') || 'lat';
    const seriesField = seriesFieldOf(channels);
    if (!rowMode && closed) {
        warn(
            'ignored-option', 'geoLine:closed:coordinates',
            'geoLine({ closed }) applies to the lon/lat form, where each vertex is a row. A line from a ' +
            '`coordinates` or `geometry` cell is drawn as given, so `closed` is ignored (use geoPolygon for a region).', { at: 'closed' }
        );
    }
    /**
     * The vertex handles' paint and whether they are an affordance, decided at
     * build time: a composite merges edits into a part after the factory runs.
     * @param {any} self the mark as built
     * @param {import('../types').ScaleMap} scales
     */
    const vertexStyle = (self, scales) => {
        const editsNow = { edits: self && self.edits, channels: (self && self.channels) || channels };
        // A vertex of a cell's line is not a row, so no edit reaches it: unset draws
        // none, and `true` draws them as ink.
        const handles = handlesOpt !== undefined ? handlesOpt : rowMode && hasAnyEdit(editsNow);
        return {
            style: resolveHandles(scales, { handles, handleSize, handleColor }),
            rowHandle: rowMode && handlesAreAffordance(handlesOpt, editsNow),
        };
    };

    if (rowMode) {
        return {
            ...markCommon(opts),
            type: 'geoLine',
            channels,
            handles: handlesOpt,
            // Read raw (no scale), like `line`'s / `area`'s / `link`'s.
            rawChannels: ['series', 'order'],
            supportsGeo: true,
            lonKey,
            latKey,
            xKey: lonKey,
            yKey: latKey,
            seriesKey: seriesField,
            // A trail joins its rows in order: a line edit extends it freehand.
            connect: 'sequence',
            supportsSeries: true,
            /**
             * @param {any[]} currentData
             * @param {import('../types').ScaleMap} scales
             * @returns {import('../types').FeatureNode[]}
             */
            build(currentData, scales) {
                const projection = projectionOf(scales);
                if (!projection) return [];

                /** @type {{ d: any, i: number, x: number, y: number, lon: any, lat: any, series: any }[]} */
                const placed = [];
                currentData.forEach((d, i) => {
                    const lon = geoValue(channels, 'lon', d, i, currentData, 'geoLine');
                    const lat = geoValue(channels, 'lat', d, i, currentData, 'geoLine');
                    const pt = projectPoint(projection, lon, lat);
                    if (!pt) return;
                    placed.push({ d, i, x: pt.x, y: pt.y, lon, lat, series: seriesField ? d[seriesField] : SINGLE });
                });

                // Grouped by key (a Date by its time), tagged with the first raw value.
                /** @type {Map<any, any[]>} */
                const groups = new Map();
                for (const p of placed) {
                    const k = seriesKeyOf(p.series);
                    const g = groups.get(k);
                    if (g) { g.push(p); p.series = g[0].series; } else groups.set(k, [p]);
                }

                /** @type {import('../types').FeatureNode[]} */
                const nodes = [];
                const { style: handleStyle, rowHandle } = vertexStyle(this, scales);
                for (const group of groups.values()) {
                    if (group.length < 2) continue; // nothing to connect
                    const pts = orderRows(group, channels);
                    const style = resolveStyle(scales, channels, group[0].d, {
                        stroke: themeOf(scales).accent,
                        strokeWidth: 2,
                    }, group[0].i, currentData);
                    // A geographic line (great circles, antimeridian clipping) via
                    // d3-geo. Closed, it is a ring wound so d3-geo fills the region
                    // and not the globe.
                    const lonLat = pts.map((p) => /** @type {[number, number]} */ ([p.lon, p.lat]));
                    const geometry = closed ? ringPolygon(lonLat) : { type: 'LineString', coordinates: lonLat };
                    const pathD = projection.path(geometry);
                    if (!pathD) continue;
                    // `points` is the drawn line, for the pick layer: a region's
                    // outline, or one node per stretch where the line is cut.
                    const { paths } = drawnPath(null, pathD);
                    const pieces = closed
                        ? [{ d: pathD, points: regionOutline(paths) }]
                        : paths.length > 1
                            ? paths.map((points) => ({ d: `M${points.map((p) => `${p[0]},${p[1]}`).join('L')}`, points }))
                            : [{ d: pathD, points: paths[0] || [] }];
                    for (const piece of pieces) {
                        nodes.push({
                            type: 'path',
                            ...piece,
                            ...style,
                            // A closed trail fills: the author's fill, else a tint of its stroke.
                            ...(closed
                                ? { closed: true, polygon: true, ...(channels.fill ? {} : { fill: style.stroke, fillOpacity: 0.15 }) }
                                : { fill: 'none' }),
                            // Chrome: the handles take the presses, and a whole-line drag
                            // finds the line from the pointer.
                            pointerEvents: 'none',
                            // Lets proximity tell which line this is.
                            series: group[0].series,
                        });
                    }
                }

                if (handleStyle.grabbable) {
                    placed.forEach((p) => {
                        const paint = resolveStyle(scales, channels, p.d, { stroke: themeOf(scales).accent }, p.i, currentData);
                        nodes.push({
                            type: 'circle',
                            cx: p.x,
                            cy: p.y,
                            r: handleStyle.size,
                            ...handlePaint(handleStyle, handleColor || inkOf(paint.stroke)),
                            data: p.d,
                            index: p.i,
                            // Dropped by the engine where no live edit reaches the row.
                            rowHandle,
                        });
                    });
                }
                return nodes;
            },
        };
    }

    return {
        ...markCommon(opts),
        type: 'geoLine',
        channels,
        supportsGeo: true,
        handles: handlesOpt,
        coordinatesKey: coordsKey,
        geometryKey: geomKey,
        supportsSeries: false,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @returns {import('../types').FeatureNode[]}
         */
        build(currentData, scales) {
            const projection = projectionOf(scales);
            if (!projection) return [];
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            const { style: handleStyle, rowHandle } = vertexStyle(this, scales);
            currentData.forEach((d, i) => {
                // The row's line as GeoJSON: a MultiLineString keeps its parts apart.
                /** @type {{ type: string, coordinates: any[] } | null} */
                let geometry = null;
                /** The cell it came from. @type {any} */
                let cell = null;
                const g = geomKey ? d[geomKey] : null;
                if (g && g.coordinates && (g.type === 'LineString' || g.type === 'MultiLineString')) {
                    geometry = g;
                    cell = g;
                } else if (Array.isArray(d[coordsKey])) {
                    geometry = { type: 'LineString', coordinates: d[coordsKey] };
                    cell = d[coordsKey];
                }
                if (!geometry) return;
                /** @type {[number, number][]} */
                const coords = geometry.type === 'MultiLineString' ? geometry.coordinates.flat() : geometry.coordinates;
                if (!coords.length) return;

                const pathD = projection.path(geometry);
                const style = resolveStyle(scales, channels, d, {
                    fill: 'none',
                    stroke: themeOf(scales).accent,
                    strokeWidth: 2,
                }, i, currentData);
                if (pathD) {
                    // One node per drawn stretch, each with the polyline the pick layer reads.
                    const { paths } = drawnPath(cell, pathD);
                    const stretches = paths.length > 1
                        ? paths.map((points) => ({ d: `M${points.map((p) => `${p[0]},${p[1]}`).join('L')}`, points }))
                        : [{ d: pathD, ...(paths[0] ? { points: paths[0] } : {}) }];
                    for (const stretch of stretches) {
                        nodes.push({
                            type: 'path',
                            ...stretch,
                            ...style,
                            fill: 'none',
                            data: d,
                            index: i,
                            pointerEvents: 'stroke',
                        });
                    }
                }

                if (handleStyle.grabbable) {
                    coords.forEach((c) => {
                        const pt = projectPoint(projection, c[0], c[1]);
                        if (!pt) return;
                        nodes.push({
                            type: 'circle',
                            cx: pt.x,
                            cy: pt.y,
                            r: handleStyle.size,
                            ...handlePaint(handleStyle, handleColor || inkOf(style.stroke)),
                            data: d,
                            index: i,
                            rowHandle,
                        });
                    });
                }
            });
            return nodes;
        },
    };
}

/**
 * Labels at lon/lat. Only the position is projected; everything else comes from
 * `textNodeAt` (text.js), so editText(), edit.geo.move() and cycle() work as on
 * `text`. `dx`/`dy` nudge the glyph without moving its lon/lat.
 *
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoText(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoText', allow: MARK_OPTIONS.geoText });
    const { channels = {}, format: formatOpt } = opts;
    const lonKey = fieldOf(channels, 'lon') || 'lon';
    const latKey = fieldOf(channels, 'lat') || 'lat';
    const format = resolveFormat(formatOpt);

    return {
        ...markCommon(opts),
        type: 'geoText',
        channels,
        rawChannels: TEXT_RAW_CHANNELS,
        supportsGeo: true,
        lonKey,
        latKey,
        xKey: lonKey,
        yKey: latKey,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales) => {
            const projection = projectionOf(scales);
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            currentData.forEach((d, i) => {
                const lon = geoValue(channels, 'lon', d, i, currentData, 'geoText');
                const lat = geoValue(channels, 'lat', d, i, currentData, 'geoText');
                const pt = projectPoint(projection, lon, lat);
                if (!pt) return;
                nodes.push(textNodeAt(scales, channels, d, i, pt.x, pt.y, { format, data: currentData }));
            });
            return nodes;
        },
    };
}

/**
 * A lon/lat box as a GeoJSON Polygon. d3-geo joins vertices by great circles, so
 * the north and south edges get a vertex every degree to follow their parallels.
 * Wound so d3-geo fills the box, not its complement.
 * @param {number} west @param {number} south @param {number} east @param {number} north
 * @returns {{ type: 'Polygon', coordinates: [number, number][][] }}
 */
function lonLatBox(west, south, east, north) {
    const steps = Math.max(1, Math.ceil(east - west));
    /** @type {[number, number][]} */
    const top = [];
    /** @type {[number, number][]} */
    const bottom = [];
    for (let k = 0; k <= steps; k++) {
        const lon = west + ((east - west) * k) / steps;
        top.push([lon, north]);
        bottom.push([lon, south]);
    }
    return { type: 'Polygon', coordinates: [[[west, south], ...top, ...bottom.reverse()]] };
}

/**
 * A geographic box from west/south/east/north. West lies west of east; a box
 * across the antimeridian takes an east past 180.
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function geoRect(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'geoRect', allow: MARK_OPTIONS.geoRect });
    const { channels = {} } = opts;
    const westKey = fieldOf(channels, 'west') || 'west';
    const southKey = fieldOf(channels, 'south') || 'south';
    const eastKey = fieldOf(channels, 'east') || 'east';
    const northKey = fieldOf(channels, 'north') || 'north';

    return {
        ...markCommon(opts),
        type: 'geoRect',
        channels,
        supportsGeo: true,
        westKey,
        southKey,
        eastKey,
        northKey,
        xKey: westKey,
        yKey: southKey,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales) => {
            const projection = projectionOf(scales);
            const { accent } = themeOf(scales);
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            currentData.forEach((d, i) => {
                const w0 = geoValue(channels, 'west', d, i, currentData, 'geoRect');
                const s0 = geoValue(channels, 'south', d, i, currentData, 'geoRect');
                const e0 = geoValue(channels, 'east', d, i, currentData, 'geoRect');
                const n0 = geoValue(channels, 'north', d, i, currentData, 'geoRect');
                if (w0 == null || s0 == null || e0 == null || n0 == null) return;
                if (!projection) return;
                // West lies west of east. Swapped by more than half the globe, it is
                // likely a box across the antimeridian written the GeoJSON bbox way.
                if (+w0 > +e0 && w0 - e0 > 180) {
                    warn(
                        'invalid-value', 'geoRect:west-east',
                        `geoRect: west ${w0} lies east of east ${e0}. The box is drawn between them, ` +
                        `${w0 - e0} degrees wide, the long way round the globe.`,
                        { at: 'channels.west', hint: `For the ${360 - (w0 - e0)} degree box across the antimeridian, write east past 180: west ${w0}, east ${+e0 + 360}.` }
                    );
                }
                // Normalise, so a box dragged inside-out still draws as a box.
                const west = Math.min(w0, e0), east = Math.max(w0, e0);
                const south = Math.min(s0, n0), north = Math.max(s0, n0);
                const style = resolveStyle(scales, channels, d, {
                    // A tint of the accent, unless the author gives a fill.
                    ...(channels.fill ? {} : { fill: accent, fillOpacity: 0.2 }),
                    stroke: accent,
                    strokeWidth: 1.5,
                }, i, currentData);
                const pathD = projection.path(lonLatBox(west, south, east, north));
                if (!pathD) return;
                nodes.push({
                    type: 'path',
                    d: pathD,
                    ...style,
                    data: d,
                    index: i,
                    pointerEvents: 'none',
                });
                // The hit target is a rect around each piece drawn: one, or two where
                // the box is cut at the antimeridian.
                for (const piece of drawnPath(null, pathD).paths) {
                    const xs = piece.map((p) => p[0]), ys = piece.map((p) => p[1]);
                    const x = Math.min(...xs), y = Math.min(...ys);
                    const width = Math.max(...xs) - x, height = Math.max(...ys) - y;
                    if (!(width > 0) || !(height > 0)) continue;
                    nodes.push({
                        type: 'rect',
                        x, y, width, height,
                        fill: 'transparent',
                        stroke: 'transparent',
                        data: d,
                        index: i,
                    });
                }
            });
            return nodes;
        },
    };
}
