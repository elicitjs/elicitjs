// @ts-check
// edit/geo.js — geo edits (scope 'geo'). Longitude and latitude are a paired axis
// (core/scales.js: createPairedScale), so a map edit is a universal edit with the
// geographic channels named for it. Each one here is that preset: `move`, `create`,
// `draw`, `moveSeries` and `brush` add no write path of their own.

import { makeEdit, mintDatum, andWhen, invertChannel, acceptPick, acceptGesture, PICKS, STEP_GESTURES, aroundGlobe } from './shared.js';
import { rectAt } from './pick.js';
import { move as moveEdit, create as createEdit, brushRect } from './basic.js';
import { draw as drawLine, moveSeries as moveLine } from './line.js';
import { warn } from '../core/dev.js';

const POINT = ['lon', 'lat'];
const BOX = ['west', 'east', 'south', 'north'];

/**
 * move — drag a row to the lon/lat under the pointer. `move` on `lon` and `lat`.
 * @param {import('../types').MoveOptions} [options]
 * @returns {import('../types').Edit}
 */
export function move(options = {}) {
    // Longitude and latitude place as a pair, so there is no offset along one to keep.
    if (options.mode === 'relative') {
        warn(
            'ignored-option', 'geo.move:relative',
            'edit.geo.move({ mode: "relative" }) is not a mode a map position has: longitude and ' +
            'latitude go through the projection together, so the row follows the pointer. Ignoring mode.', { at: 'mode' }
        );
        options = { ...options, mode: 'absolute' };
    }
    return moveEdit(/** @type {any} */ ({ channels: POINT, scope: 'geo', ...options, type: 'geo.move' }));
}

/**
 * create — a click on the map adds a row at that lon/lat. `create` on `lon` and `lat`.
 * @param {import('../types').CreateOptions} [options]
 * @returns {import('../types').Edit}
 */
export function create(options = {}) {
    return createEdit(/** @type {any} */ ({ channels: POINT, scope: 'geo', ...options, type: 'geo.create' }));
}

/**
 * draw — drag across the map to draw a line: one row per vertex, sampled every
 * `minDist` px. `line.draw` on `lon` and `lat`. Each stroke starts a new line
 * (`into: 'new'`); with `into: 'nearest'` a press near a line repaints its points.
 * The mark is a geoLine with `lon`/`lat` channels, and a `series` channel when
 * the chart holds more than one line.
 * @param {import('../types').GeoDrawOptions} [options]
 * @returns {import('../types').Edit}
 */
export function draw(options = {}) {
    return drawLine(/** @type {any} */ ({
        along: 'lon', value: 'lat', into: 'new', threshold: 24, scope: 'geo', ...options, type: 'geo.draw',
    }));
}

/**
 * moveSeries — drag a whole map line, or a region by its inside.
 * `line.moveSeries` on `lon` and `lat`.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function moveSeries(options = {}) {
    return moveLine(/** @type {any} */ ({ channels: POINT, scope: 'geo', ...options, type: 'geo.moveSeries' }));
}

/**
 * brush — resize a geoRect by an edge or corner, or move it by its body.
 * `brushRect` on `west`, `east`, `south` and `north`.
 * @param {import('../types').GeoBrushOptions} [options]
 * @returns {import('../types').Edit}
 */
export function brush(options = {}) {
    return brushRect(/** @type {any} */ ({ channels: BOX, scope: 'geo', ...options, type: 'geo.brush' }));
}

/**
 * A span moved, then trimmed, to lie inside its channel's declared domain. On a
 * longitude domain of the whole globe it may cross the antimeridian instead. With
 * no declared domain it comes back as it is.
 * @param {import('../types').ResolvedChannel} ch
 * @param {number} lo @param {number} hi
 * @returns {[number, number]}
 */
function within(ch, lo, hi) {
    // The declared domain under a zoom (`limit`), not the window.
    const bound = ch.scale && (ch.scale.limit || (typeof ch.scale.domain === 'function' ? ch.scale.domain() : null));
    const domain = Array.isArray(bound) ? bound.map(Number) : [];
    if (domain.length < 2 || domain.some((v) => !Number.isFinite(v))) return [lo, hi];
    const min = Math.min(...domain), max = Math.max(...domain);
    const round = aroundGlobe(ch, lo, hi, min, max);
    if (round) return round;
    const by = lo < min ? min - lo : hi > max ? max - hi : 0;
    return [Math.max(min, lo + by), Math.min(max, hi + by)];
}

/**
 * createRect — a click on open map mints a box centred on the pointer, moved
 * inside a declared domain where it would cross it.
 * `width` / `height` are spans in degrees (default 10 × 6).
 * @param {import('../types').GeoCreateRectOptions} [options]
 * @returns {import('../types').Edit}
 */
export function createRect(options = {}) {
    const {
        defaults = {},
        // Default spans in degrees when minting a new box.
        width = 10,
        height = 6,
        edgeInset = 8,
        ...rest
    } = /** @type {any} */ (acceptGesture(acceptPick(options, 'geo.createRect', PICKS.place,
        'it places a new box at the pointer, so it names no row'), 'geo.createRect', STEP_GESTURES,
        'one gesture is one box, and a drag would run it on every tick'));
    return makeEdit({
        type: 'geo.createRect',
        gesture: 'click',
        inverts: true,
        channels: BOX,
        pick: 'plane',
        scope: 'geo',
        cardinality: 'append',
        ...rest,
        // Not on an existing box (the raised plane also receives those clicks).
        when: andWhen(
            (/** @type {import('../types').EditContext} */ ctx) => rectAt(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, edgeInset) == null,
            options.when,
        ),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            /** @type {Record<string, import('../types').ResolvedChannel>} */
            const by = {};
            for (const ch of ctx.channels) by[ch.name] = ch;
            if (BOX.some((name) => !by[name])) {
                warn(
                    'edit-never-fires', 'geo.createRect:channels',
                    'edit.geo.createRect needs west, east, south and north channels bound to fields on its ' +
                    'geoRect; one is missing, so no box is added.'
                );
                return undefined;
            }
            // The pointer's lon and lat, each read through its own channel.
            const lon = invertChannel(by.west, ctx.pointer);
            const lat = invertChannel(by.south, ctx.pointer);
            if (lon === undefined || lat === undefined) return undefined;
            const [west, east] = within(by.west, lon - width / 2, lon + width / 2);
            const [south, north] = within(by.south, lat - height / 2, lat + height / 2);
            const datum = mintDatum({ ...ctx, channels: [] }, {
                defaults,
                seed: {
                    [by.west.field]: west,
                    [by.east.field]: east,
                    [by.south.field]: south,
                    [by.north.field]: north,
                },
            });
            return datum ? [...ctx.data, datum] : undefined;
        },
    });
}
