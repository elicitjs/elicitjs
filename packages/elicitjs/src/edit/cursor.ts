// cursor.ts — the default pointer cursor for a set of edits, read from what the
// edits declare: gesture, travel axis, channels, cardinality, driver. An edit's own
// `cursor` wins.

import { axisOf, offsetParentOf } from '../core/encoding.ts';
import { isDiscrete } from '../core/scales.ts';
import { resolveChannels } from './route.ts';
import { driverFor } from './drivers/index.ts';
import type { Edit, FeatureNode, ScaleMap } from '../types.ts';
import type { Feature } from '../core/engine/types.ts';

const AXIS_CURSOR: Record<string, string> = { x: 'ew-resize', y: 'ns-resize' };

/**
 * The axes a drag edit moves the pointer along. A declared travel `axis` (slide)
 * wins; otherwise the axes of the channels it writes. Empty when unknown.
 */
function travelAxes(edit: any, feature: Feature, scales: ScaleMap): string[] {
    if (edit.axis === 'x' || edit.axis === 'y') return [edit.axis];
    return resolveChannels(edit.channels, (feature && feature.channels) || {}, scales, feature)
        .map((ch) => axisOf(ch.name) || offsetParentOf(ch.name) || '')
        .filter(Boolean);
}

/**
 * One cursor for the drag edits: a resize arrow when they all travel one
 * cartesian axis, else `move`.
 */
function dragCursor(drags: any[], feature: Feature, scales: ScaleMap): string {
    const axes: Set<string> = new Set();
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
 */
function placesFreely(edit: Edit, feature: Feature, scales: ScaleMap): boolean {
    const positions = resolveChannels(edit.channels, (feature && feature.channels) || {}, scales, feature)
        .filter((ch) => axisOf(ch.name) || offsetParentOf(ch.name));
    return !positions.length || positions.some((ch) => !isDiscrete(ch.scale));
}

/**
 * The cursor a driver declares for its edits (duplicate → `copy`, connect →
 * `alias`, draw → `crosshair`), or null.
 */
function driverCursor(edits: Edit[]): string | null {
    for (const e of edits) {
        const d = driverFor(e);
        if (d && d.cursor) return d.cursor;
    }
    return null;
}

/**
 * The cursor for a node given the direct edits on its mark, or null when no
 * edit acts on the node. The caller passes only the edits whose `when` accepts
 * (see `hoverCursor` in core/engine/dispatch.ts).
 *
 * Order: an edit that claims the stroke (duplicate) leaves out the other drags;
 * then an edit's own `cursor`; its driver's `cursor`; a drag's travel axis
 * (x → `ew-resize`, y → `ns-resize`, both or unknown → `move`); a typed edit →
 * `text`; a click → `pointer`. An edit with `grabs` counts only on the nodes it accepts.
 * @param edits the mark's active direct edits
 */
export function cursorFor(edits: Edit[], feature: Feature, scales: ScaleMap, node?: FeatureNode): string | null {
    return cursorOf(edits, feature, scales, node).cursor;
}

/**
 * `cursorFor`, and whether the cursor was declared (an edit's own or its
 * driver's), which beats a node's own `cursor`.
 */
export function cursorOf(
    edits: Edit[],
    feature: Feature,
    scales: ScaleMap,
    node?: FeatureNode,
): { cursor: string | null, declared: boolean } {
    let live = node
        ? edits.filter((e) => typeof e.grabs !== 'function' || e.grabs(node))
        : edits;
    if (!live.length) return { cursor: null, declared: false };
    // A press runs only the edit that claims the stroke.
    if (live.some((e) => (e as any).claimsStroke)) {
        live = live.filter((e) => (e as any).claimsStroke || e.gesture !== 'drag');
    }
    const own = live.find((e) => e.cursor);
    if (own) return { cursor: own.cursor as string, declared: true };
    const drags = live.filter((e) => e.gesture === 'drag');
    const declared = driverCursor(drags);
    if (declared) return { cursor: declared, declared: true };
    if (drags.length) return { cursor: dragCursor(drags, feature, scales), declared: false };
    if (live.some((e) => (e as any).inline)) return { cursor: 'text', declared: false };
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
 * @param groups active
 *   non-direct edits per feature
 */
export function planeCursorFor(groups: { feature: Feature, edits: Edit[] }[], scales: ScaleMap): string | null {
    for (const { edits } of groups) {
        const own = edits.find((e) => e.cursor);
        if (own) return own.cursor as string;
    }
    const all = groups.flatMap((g) => g.edits).filter((e) => POINTER_GESTURES.has(e.gesture));
    if (!all.length) return null;
    const declared = driverCursor(all);
    if (declared) return declared;
    const cursors: Set<string> = new Set();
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
