// @ts-check
// cursor.js — the default pointer cursor for a set of edits, read from what the
// edits declare: gesture, travel axis, channels, cardinality, driver. An edit's own
// `cursor` wins.

import { axisOf, offsetParentOf } from '../core/encoding.js';
import { isDiscrete } from '../core/scales.js';
import { resolveChannels } from './route.js';
import { driverFor } from './drivers/index.js';

/** @type {Record<string, string>} */
const AXIS_CURSOR = { x: 'ew-resize', y: 'ns-resize' };

/**
 * The axes a drag edit moves the pointer along. A declared travel `axis` (slide)
 * wins; otherwise the axes of the channels it writes. Empty when unknown.
 * @param {any} edit
 * @param {any} feature
 * @param {import('../types').ScaleMap} scales
 * @returns {string[]}
 */
function travelAxes(edit, feature, scales) {
    if (edit.axis === 'x' || edit.axis === 'y') return [edit.axis];
    return resolveChannels(edit.channels, (feature && feature.channels) || {}, scales, feature)
        .map((ch) => axisOf(ch.name) || offsetParentOf(ch.name) || '')
        .filter(Boolean);
}

/**
 * One cursor for the drag edits: a resize arrow when they all travel one
 * cartesian axis, else `move`.
 * @param {any[]} drags
 * @param {any} feature
 * @param {import('../types').ScaleMap} scales
 * @returns {string}
 */
function dragCursor(drags, feature, scales) {
    const axes = new Set();
    for (const e of drags) {
        const own = travelAxes(e, feature, scales);
        if (!own.length) return 'move';
        own.forEach((a) => axes.add(a));
    }
    const [only] = axes;
    return axes.size === 1 && AXIS_CURSOR[only] ? AXIS_CURSOR[only] : 'move';
}

/** The gestures a pointer makes; `wheel` and `commit` show no cursor. */
const POINTER_GESTURES = new Set(['drag', 'click', 'dblclick']);

/** Creators that place a new row where the pointer is. */
const PLACES = new Set(['append', 'appendMany', 'toggle']);

/**
 * Whether a placing edit writes a position on a continuous scale. A click that
 * only picks a band or point slot chooses an option instead.
 * @param {any} edit
 * @param {any} feature
 * @param {import('../types').ScaleMap} scales
 * @returns {boolean}
 */
function placesFreely(edit, feature, scales) {
    const positions = resolveChannels(edit.channels, (feature && feature.channels) || {}, scales, feature)
        .filter((ch) => axisOf(ch.name) || offsetParentOf(ch.name));
    return !positions.length || positions.some((ch) => !isDiscrete(ch.scale));
}

/**
 * The cursor a driver declares for its edits (duplicate → `copy`, connect →
 * `alias`, draw → `crosshair`), or null.
 * @param {import('../types').Edit[]} edits
 * @returns {string | null}
 */
function driverCursor(edits) {
    for (const e of edits) {
        const d = driverFor(e);
        if (d && d.cursor) return d.cursor;
    }
    return null;
}

/**
 * The cursor for a node given the direct edits on its mark, or null when no
 * edit acts on the node. The caller passes only the edits whose `when` accepts
 * (see `hoverCursor` in core/engine/dispatch.js).
 *
 * Order: an edit that claims the stroke (duplicate) leaves out the other drags;
 * then an edit's own `cursor`; its driver's `cursor`; a drag's travel axis
 * (x → `ew-resize`, y → `ns-resize`, both or unknown → `move`); a typed edit →
 * `text`; a click → `pointer`. An edit with `grabs` counts only on the nodes it accepts.
 * @param {import('../types').Edit[]} edits the mark's active direct edits
 * @param {any} feature
 * @param {import('../types').ScaleMap} scales
 * @param {any} [node]
 * @returns {string | null}
 */
export function cursorFor(edits, feature, scales, node) {
    return cursorOf(edits, feature, scales, node).cursor;
}

/**
 * `cursorFor`, and whether the cursor was declared (an edit's own or its
 * driver's), which beats a node's own `cursor`.
 * @param {import('../types').Edit[]} edits
 * @param {any} feature
 * @param {import('../types').ScaleMap} scales
 * @param {any} [node]
 * @returns {{ cursor: string | null, declared: boolean }}
 */
export function cursorOf(edits, feature, scales, node) {
    let live = node
        ? edits.filter((e) => typeof e.grabs !== 'function' || e.grabs(node))
        : edits;
    if (!live.length) return { cursor: null, declared: false };
    // A press runs only the edit that claims the stroke.
    if (live.some((e) => /** @type {any} */ (e).claimsStroke)) {
        live = live.filter((e) => /** @type {any} */ (e).claimsStroke || e.gesture !== 'drag');
    }
    const own = live.find((e) => e.cursor);
    if (own) return { cursor: /** @type {string} */ (own.cursor), declared: true };
    const drags = live.filter((e) => e.gesture === 'drag');
    const declared = driverCursor(drags);
    if (declared) return { cursor: declared, declared: true };
    if (drags.length) return { cursor: dragCursor(drags, feature, scales), declared: false };
    if (live.some((e) => /** @type {any} */ (e).inline)) return { cursor: 'text', declared: false };
    return { cursor: 'pointer', declared: false };
}

/**
 * The plane's cursor, from the plane-picked edits of every mark, or null when
 * none acts on a pointer gesture. The caller passes only the edits whose `when`
 * accepts.
 *
 * Order: an edit's own `cursor`; its driver's `cursor` (draw → `crosshair`); the
 * travel axis of drags whose driver only chooses a row (nearest, sweep); an edit
 * that places a row at a continuous position → `crosshair`, one that only picks
 * band or point slots (a Likert scale, a grid of cells) → `pointer`; a drag on
 * the plane itself (rotate) → `grab`; any other pointer edit → `pointer`.
 * @param {{ feature: any, edits: import('../types').Edit[] }[]} groups active
 *   non-direct edits per feature
 * @param {import('../types').ScaleMap} scales
 * @returns {string | null}
 */
export function planeCursorFor(groups, scales) {
    for (const { edits } of groups) {
        const own = edits.find((e) => e.cursor);
        if (own) return /** @type {string} */ (own.cursor);
    }
    const all = groups.flatMap((g) => g.edits).filter((e) => POINTER_GESTURES.has(e.gesture));
    if (!all.length) return null;
    const declared = driverCursor(all);
    if (declared) return declared;
    /** @type {Set<string>} */
    const cursors = new Set();
    for (const { feature, edits } of groups) {
        const drags = edits.filter((e) => {
            const d = driverFor(e);
            return e.gesture === 'drag' && !!(d && d.targetsRow);
        });
        if (drags.length) cursors.add(dragCursor(drags, feature, scales));
    }
    if (cursors.size) {
        const [only] = cursors;
        return cursors.size === 1 ? only : 'move';
    }
    const placing = groups.flatMap(({ feature, edits }) => edits
        .filter((e) => POINTER_GESTURES.has(e.gesture) && e.gesture !== 'drag' && e.cardinality && PLACES.has(e.cardinality))
        .map((e) => placesFreely(e, feature, scales)));
    if (placing.length) return placing.some(Boolean) ? 'crosshair' : 'pointer';
    if (all.some((e) => e.gesture === 'drag' && e.pick === 'plane')) return 'grab';
    return 'pointer';
}
