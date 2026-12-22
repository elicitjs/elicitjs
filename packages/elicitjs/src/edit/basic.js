// @ts-check
// basic.js — the universal edits, usable on any mark with the channels they govern.
// Each factory is a preset over `makeEdit` that fixes a `gesture` and an `apply`
// mapping the gesture back to data through the channel's scale.

import { makeEdit, warnExtraArgument, markCenter, resolveMarkNode, invertChannel, recenterSpan, mintDatum, withKey, translateRow, linearInvert, channelDomain, discreteDomain, acceptPick, acceptGesture, editOptions, PICKS, STEP_GESTURES, DRAG_GESTURES, COMMIT_GESTURES, PRESET, invertAlongTrack, walkedAlongTrack, seriesKeyOf, checkOneOf, checkPositive, warnInvalid, numOf, isLon, aroundGlobe } from './shared.js';
import { when } from './when.js';
import { axisOf, screenAxisOf, pointerDegrees, unwrapDegrees, isDiscreteMeasure } from '../core/encoding.js';
import { warn } from '../core/dev.js';
import { coerceToType, fitToDomain, valueField, keyFieldOf } from '../core/schema.js';
import { clamp } from '../core/util.js';
import { isDiscrete } from '../core/scales.js';
import { moveOptions, MOVE_MODE } from '../vocabulary.js';

const warnRelativePaired = () => warn(
    'ignored-option', 'move:relative:paired',
    'move({ mode: "relative" }) is on a longitude or latitude channel. Those place through the ' +
    'projection as a pair, so there is no offset along one of them to keep, and the drag writes ' +
    'nothing. Use the default mode: "absolute".', { at: 'mode' }
);

/**
 * Move a box on a paired axis (a geoRect's west/east or south/north) by the
 * pointer's travel since the grab, keeping its size and staying inside a declared
 * domain. On a longitude domain of the whole globe it may cross the antimeridian
 * instead. Undefined when the pointer or the grab is off the projection.
 * @param {import('../types').ResolvedChannel[]} pair the two ends
 * @param {{ x: number, y: number }} pointer
 * @param {{ x: number, y: number }} grab
 * @param {Record<string, any>} start the row at dragstart
 * @returns {Record<string, number> | undefined}
 */
function translatePaired(pair, pointer, grab, start) {
    const scale = /** @type {any} */ (pair[0].scale);
    const now = scale.invertPointer(pointer);
    const then = scale.invertPointer(grab);
    if (now === undefined || then === undefined) return undefined;
    let delta = now - then;
    const from = pair.map((ch) => Number(start[ch.field]));
    if (from.some((v) => !Number.isFinite(v))) return undefined;
    // The declared domain bounds the box under a zoom (`limit`), not the window.
    const domain = scale.limit || scale.domain();
    if (domain.length) {
        const lo = Math.min(...domain), hi = Math.max(...domain);
        const round = aroundGlobe(pair[0], from[0] + delta, from[1] + delta, lo, hi);
        if (round) return { [pair[0].field]: round[0], [pair[1].field]: round[1] };
        delta = clamp(delta, lo - Math.min(...from), hi - Math.max(...from));
    }
    return { [pair[0].field]: from[0] + delta, [pair[1].field]: from[1] + delta };
}

// What a pick or gesture check says each kind of edit needs.
const WRITES_ROW = 'it writes the row the gesture names';
const STEP = 'one gesture is one step, and a drag would run it on every tick';
const DRAG = 'it follows pointer travel across a drag (or "commit" for external control)';
const PLACES = 'it places a new row at the pointer, so it names no row';
const COMMIT = 'it writes the value a commit carries';

/**
 * The selected row indices when the touched row belongs to a multi-row selection
 * (and was not explicitly single-row addressed via `chart.control`), else null.
 * @param {any} ctx
 * @returns {number[] | null}
 */
function selectedGroup(ctx) {
    if (!ctx || ctx.addressed || ctx.index == null) return null;
    const list = (ctx.grab && Array.isArray(ctx.grab.selected) && ctx.grab.selected.length > 1)
        ? ctx.grab.selected
        : ctx.selected;
    return Array.isArray(list) && list.length > 1 && list.includes(ctx.index) ? list : null;
}

/**
 * Write `value` into `field` on every selected unlocked row (returning the full
 * array), or on `ctx.datum` alone when not acting on a multi-selection.
 * @param {any} ctx @param {string} field @param {any} value
 */
function writeToSelection(ctx, field, value) {
    const group = selectedGroup(ctx);
    if (!group) return { ...ctx.datum, [field]: value };
    const set = new Set(group);
    return ctx.data.map((/** @type {any} */ d, /** @type {number} */ i) =>
        (set.has(i) && !(ctx.locked && ctx.locked(d, i)) ? { ...d, [field]: value } : d));
}

/**
 * move — inverts the pointer on each positional channel through its scale.
 *
 * Modes:
 *   - `absolute` (default): the pointer's position is the value. Takes pick
 *     `direct`, `nearest`, `sweep` or `probe`. On a track's `length` the
 *     default is relative instead.
 *   - `relative`: the value moves by the drag delta from the grab, so the grab
 *     offset is kept. For marks with area. The `move` driver anchors it at
 *     dragstart, so it is always direct-pick. On a track's `length`, the point
 *     grabbed walks along the route after the pointer, and the end moves as far.
 * @param {import('../types').MoveOptions | string | string[]} [input]
 * @param {unknown} [extra] not read; a second argument warns
 * @returns {import('../types').Edit}
 */
export function move(input = {}, extra = undefined) {
    warnExtraArgument('move', extra);
    const raw = moveOptions(input);
    const preset = raw && typeof raw === 'object' ? /** @type {any} */ (raw)[PRESET] : null;
    const type = (preset && preset.type) || 'move';
    const options = editOptions(raw, type);
    const relative = options.mode === 'relative';
    if (options.mode !== null) checkOneOf(`edit.${type}`, 'mode', options.mode, MOVE_MODE, 'Using "absolute".');
    // Unstated, `mode` stays unset on the descriptor: absolute, except on a
    // track's `length`, where the `move` driver walks the grab along the route.
    const { mode, ...rest } = acceptGesture(
        relative
            ? acceptPick(options, type, ['direct'], 'a relative move measures from where you grabbed the mark; use mode: "absolute" for another pick', true)
            : acceptPick(options, type, PICKS.paint, WRITES_ROW),
        type, DRAG_GESTURES, DRAG
    );
    return makeEdit({
        type,
        ...(preset && preset.scope ? { scope: preset.scope } : {}),
        inverts: true,
        gesture: 'drag',
        mode,
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            // Multi-selection drag: when the grabbed mark belongs to a multi-row
            // selection, move every selected row together by the pointer's travel.
            const grab = /** @type {any} */ (ctx).grab;
            if (grab && Array.isArray(grab.selected) && grab.selected.length > 1
                && ctx.index != null && grab.selected.includes(ctx.index)
                && grab.start && Array.isArray(grab.startRows)) {
                const dx = ctx.pointer.x - grab.start.x;
                const dy = ctx.pointer.y - grab.start.y;
                const data = ctx.data.slice();
                let moved = false;
                for (const i of grab.selected) {
                    if (!data[i] || !grab.startRows[i]) continue;
                    if (ctx.locked && ctx.locked(data[i], i)) continue;
                    const res = translateRow(grab.startRows[i], data[i], ctx.channels, dx, dy, ctx.markChannels);
                    if (res.moved) { data[i] = res.row; moved = true; }
                }
                return moved ? data : undefined;
            }

            const next = { ...ctx.datum };
            const center = markCenter(resolveMarkNode(ctx));
            // Relative: re-encode the dragstart value, add the pointer's displacement
            // in pixels, and invert through the scale (so band axes still snap).
            const lock = relative || mode == null ? (/** @type {any} */ (ctx.session || {}).move) : null;
            const anchor = lock && lock.anchors;
            for (const ch of ctx.channels) {
                // A track's length reads the pointer along the route, not an axis.
                if (ch.name === 'length') {
                    // Relative when stated, or when unstated and the driver walked the grab.
                    const walked = anchor && anchor[ch.field] && anchor[ch.field].walk;
                    const value = relative || (mode == null && walked)
                        ? walkedAlongTrack(ch, anchor && anchor[ch.field])
                        : invertAlongTrack(ch, resolveMarkNode(ctx), ctx.datum, ctx.pointer);
                    if (value !== undefined) next[ch.field] = value;
                    continue;
                }
                if (relative) {
                    if (ch.scale && ch.scale.paired) { warnRelativePaired(); continue; }
                    const a = anchor && anchor[ch.field];
                    const axis = axisOf(ch.name);
                    if (!a || !(axis || a.radial) || !ch.scale || !ch.scale.invertible) continue;
                    const from = ch.scale.encode(a.startValue);
                    if (typeof from !== 'number' || Number.isNaN(from)) continue;
                    const moved = a.radial
                        ? (center ? Math.hypot(ctx.pointer.x - center.cx, ctx.pointer.y - center.cy) : a.startPx) - a.startPx
                        : (axis === 'x' ? ctx.pointer.x : ctx.pointer.y) - a.startPx;
                    next[ch.field] = ch.scale.invertValue(from + moved);
                    continue;
                }
                const value = invertChannel(ch, ctx.pointer, center);
                if (value !== undefined) next[ch.field] = value;
            }
            return next;
        }
    });
}

/**
 * moveSpan — moves a pair of endpoint channels (x1+x2 or y1+y2) together, keeping
 * their distance. Each tick recenters the mark's current pixel span on the pointer.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function moveSpan(options = {}) {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'moveSpan'), 'moveSpan', PICKS.paint, WRITES_ROW),
        'moveSpan', DRAG_GESTURES, DRAG
    );
    return makeEdit({
        gesture: 'drag',
        ...rest,
        type: 'moveSpan',
        inverts: true,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const [chA, chB] = ctx.channels;
            const node = resolveMarkNode(ctx);
            const span = recenterSpan(node, chA, chB, ctx.pointer, ctx.datum);
            if (!span) return undefined;
            return { ...ctx.datum, [chA.field]: span.a, [chB.field]: span.b };
        }
    });
}

/**
 * brushSpan — grab near an endpoint to resize that edge, or the body to move both.
 * The `brush` driver picks the zone at dragstart and stores it in `ctx.session.zone`.
 *
 * The pair may invert mid-drag. Only at dragend does the driver call
 * `zone: 'canonicalize'` to swap them back; sorting per tick would overwrite an edge.
 * @param {import('../types').BrushSpanOptions} [options]
 * @returns {import('../types').Edit}
 */
export function brushSpan(options = {}) {
    // Only the brush driver sets the zone, so `pick` is fixed. `edgeInset` passes
    // through onto the descriptor for the driver.
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'brushSpan'), 'brushSpan', ['brush'], 'the brush driver holds the zone it reads', true),
        'brushSpan', DRAG_GESTURES, DRAG
    );
    checkPositive('edit.brushSpan', 'edgeInset', rest.edgeInset, 'Using 8.');
    return makeEdit({
        gesture: 'drag',
        // With no `channels`, collectEdits supplies the mark's span pair.
        spans: true,
        ...rest,
        type: 'brushSpan',
        inverts: true,
        pick: 'brush',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const [chA, chB] = ctx.channels;
            const datum = ctx.datum;
            if (!chA || !chB || !datum) return undefined;
            const zone = ctx.session && ctx.session.zone;
            if (!zone) return undefined; // driver sets the lock on dragstart

            if (zone === 'canonicalize') {
                const a = datum[chA.field], b = datum[chB.field];
                if (a == null || b == null || a <= b) return undefined;
                return { ...datum, [chA.field]: b, [chB.field]: a };
            }

            if (zone === 'body') {
                const node = resolveMarkNode(ctx);
                const span = recenterSpan(node, chA, chB, ctx.pointer, ctx.datum);
                if (!span) return undefined;
                return { ...datum, [chA.field]: span.a, [chB.field]: span.b };
            }

            // zone is an edge lock: the driver names which physical field it grabbed.
            const lockedField = ctx.session && ctx.session.field;
            const target = lockedField === chA.field ? chA
                : lockedField === chB.field ? chB : null;
            if (!target) return undefined;
            const value = invertChannel(target, ctx.pointer);
            if (value === undefined) return undefined;
            return { ...datum, [target.field]: value };
        }
    });
}

/**
 * brushRect — 2-D brushSpan: grab an edge to resize one side, a corner to resize
 * two, or the body to move the rect. The brushRect driver locks the zone at
 * dragstart in `ctx.session.zone` / `ctx.session.fields`. The four channels are a
 * rect's x1/x2/y1/y2 by default; `edit.geo.brush` names a geoRect's instead.
 *
 * Options (read by the driver):
 *   resize — 'both' (default) | 'x' | 'y' | 'none'. Which axes resize.
 *   move   — true (default) | false. Whether a body drag moves the rect.
 * A disabled resize zone falls back to `body` when `move` is on.
 *
 * As with brushSpan, inverted pairs are swapped back only at dragend
 * (`zone: 'canonicalize'`).
 * @param {import('../types').BrushRectOptions} [options]
 * @returns {import('../types').Edit}
 */
export function brushRect(options = {}) {
    const preset = options && typeof options === 'object' ? /** @type {any} */ (options)[PRESET] : null;
    const type = (preset && preset.type) || 'brushRect';
    // `pick` is fixed to the driver. `resize`/`move` are restated so their
    // defaults land on the descriptor, where the driver reads them.
    const { resize = 'both', move = true, ...rest } = acceptGesture(
        acceptPick(editOptions(options, type), type, ['brushRect'],
            'the brushRect driver holds the zone it reads', true),
        type, DRAG_GESTURES, DRAG
    );
    // The driver reads a falsy resize as "both" and any other unknown one as "none".
    checkOneOf(`edit.${type}`, 'resize', resize, ['both', 'x', 'y', 'none'], `Using "${resize ? 'none' : 'both'}".`);
    checkPositive(`edit.${type}`, 'edgeInset', rest.edgeInset, 'Using 8.');
    return makeEdit({
        gesture: 'drag',
        channels: ['x1', 'x2', 'y1', 'y2'],
        ...rest,
        type,
        ...(preset && preset.scope ? { scope: preset.scope } : {}),
        inverts: true,
        resize,
        move,
        pick: 'brushRect',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const zone = ctx.session && ctx.session.zone;
            const datum = ctx.datum;
            if (!zone || !datum) return undefined;

            // Group the resolved endpoint channels by screen axis into [lo, hi] pairs.
            const xPair = ctx.channels.filter((ch) => screenAxisOf(ch.name) === 'x');
            const yPair = ctx.channels.filter((ch) => screenAxisOf(ch.name) === 'y');
            const node = resolveMarkNode(ctx);

            if (zone === 'canonicalize') {
                const out = { ...datum };
                let changed = false;
                for (const [a, b] of [xPair, yPair]) {
                    if (!a || !b) continue;
                    const va = datum[a.field], vb = datum[b.field];
                    if (va == null || vb == null || va <= vb) continue;
                    out[a.field] = vb;
                    out[b.field] = va;
                    changed = true;
                }
                return changed ? out : undefined;
            }

            if (zone === 'body') {
                // Recenter both spans on the pointer. A box on a paired axis has no
                // pixel span of its own, so it moves by the pointer's travel instead.
                const out = { ...datum };
                let placed = false;
                const st = /** @type {any} */ (ctx.session);
                for (const [a, b] of [xPair, yPair]) {
                    if (!a || !b) continue;
                    if (a.scale && a.scale.paired) {
                        const moved = st.grab && st.start ? translatePaired([a, b], ctx.pointer, st.grab, st.start) : undefined;
                        if (!moved) continue;
                        Object.assign(out, moved);
                        placed = true;
                        continue;
                    }
                    const span = recenterSpan(node, a, b, ctx.pointer, ctx.datum);
                    if (!span) continue;
                    out[a.field] = span.a;
                    out[b.field] = span.b;
                    placed = true;
                }
                return placed ? out : undefined;
            }

            // edge / corner: the driver named which field(s) the grab locked.
            const fields = (ctx.session && ctx.session.fields) || [];
            const out = { ...datum };
            let placed = false;
            for (const ch of ctx.channels) {
                if (!ch.field || !fields.includes(ch.field)) continue;
                let value = invertChannel(ch, ctx.pointer);
                if (value === undefined) continue;
                // A longitude edge stays within half a turn of where it was, so an
                // edge dragged over the antimeridian goes past 180 instead of the
                // box turning the long way round.
                const was = Number(datum[ch.field]);
                if (isLon(ch) && Number.isFinite(was)) value += 360 * Math.round((was - value) / 360);
                out[ch.field] = value;
                placed = true;
            }
            return placed ? out : undefined;
        }
    });
}

// Whether the value grows toward smaller pixels. Defaults: `right` on x, `up` on y.
/** @param {'x'|'y'} axis @param {string|undefined} increase */
function slideAxis(axis, increase) {
    const inc = increase || (axis === 'x' ? 'right' : 'up');
    return { axis, towardSmaller: inc === 'left' || inc === 'up' };
}

/**
 * Pixels of travel that sweep the whole domain: `extent`, else the composite
 * frame's `frameExtent`, else 120.
 * @param {number | undefined} extent @param {any} ch @returns {number}
 */
function slideExtent(extent, ch) {
    if (typeof extent === 'number' && extent > 0) return extent;
    const frame = ch && ch.scale && /** @type {any} */ (ch.scale).frameExtent;
    return typeof frame === 'number' && frame > 0 ? frame : 120;
}

/**
 * Session key for a relative slide's dragstart anchor. Keyed by axis + field so
 * several slides on one feature keep separate anchors.
 * @param {'x'|'y'} axis @param {string} field @returns {string}
 */
export const slideAnchorKey = (axis, field) => `${axis}:${field}`;

/**
 * slide — maps pointer travel along one axis linearly across the channel's domain.
 * The recommended edit for a magnitude channel like `size`. A relative slide takes
 * pick `direct` or `slide` (the nearest mark); an absolute one `direct`, `nearest`,
 * `sweep` or `probe`.
 *
 * Modes:
 *   - `relative` (default): the value changes by the travel since the grab. The
 *     `slide` driver anchors it at dragstart.
 *   - `absolute`: the pointer's position on a track of ±`extent` px centred on
 *     the mark is the value.
 *
 * `increase` is the direction that raises the value: `'left'|'right'` on x,
 * `'up'|'down'` on y (default `'right'` / `'up'`). `extent` is the pixel span of
 * the full domain (see `slideExtent`).
 * @param {import('../types').EditOptions & { axis?: 'x'|'y', increase?: 'left'|'right'|'up'|'down', extent?: number, mode?: 'absolute'|'relative' }} [options]
 * @returns {import('../types').Edit}
 */
export function slide(options = {}) {
    const opts = editOptions(options, 'slide');
    const modeValid = checkOneOf('edit.slide', 'mode', opts.mode, ['relative', 'absolute'], 'Using "absolute".');
    const actsAbsolute = opts.mode === 'absolute' || !modeValid;
    // A relative slide needs the slide driver's anchor: `direct` (the mark under
    // the press) or `slide` (the nearest mark). An absolute one takes any row pick.
    const { axis = 'x', increase, extent, mode = 'relative', ...rest } = acceptGesture(
        actsAbsolute
            ? acceptPick(opts, 'slide', PICKS.paint, WRITES_ROW)
            : acceptPick(opts, 'slide', ['direct', 'slide'], 'a relative slide needs the slide driver\'s anchor; use mode: "absolute" for another pick', true),
        'slide', DRAG_GESTURES, DRAG
    );
    // The driver anchors a relative slide under "x" or "y"; the edit looks under its own axis.
    const axisValid = checkOneOf('edit.slide', 'axis', axis, ['x', 'y'], mode === 'relative' ? 'The drag writes nothing.' : 'Using "y".');
    const incValid = checkOneOf('edit.slide', 'increase', increase ?? undefined, ['left', 'right', 'up', 'down'], `Using "${axis === 'x' ? 'right' : 'down'}".`);
    if (axisValid && incValid && increase != null) {
        const expected = axis === 'x' ? ['left', 'right'] : ['up', 'down'];
        if (!expected.includes(increase)) {
            warnInvalid('edit.slide', 'increase', increase,
                axis === 'x' ? '"left" or "right" for axis: "x"' : '"up" or "down" for axis: "y"',
                `Using "${axis === 'x' ? 'right' : 'up'}".`);
        }
    }
    if (extent !== undefined && !(typeof extent === 'number' && extent > 0)) {
        warnInvalid('edit.slide', 'extent', extent, 'a positive number of pixels', 'Using the default: the glyph\'s radius in a composite, else 120.');
    }
    const effectiveIncrease = (axis === 'x' && (increase === 'left' || increase === 'right'))
        || (axis === 'y' && (increase === 'up' || increase === 'down'))
        ? increase : (axisValid && !incValid ? increase : undefined);
    const { towardSmaller } = slideAxis(axis, effectiveIncrease);
    // An absolute slide's track for one mark: the pixels where the value is the
    // domain's start and its end, oriented so `increase` grows the value.
    /** @param {{ cx: number, cy: number }} c @param {any} ch */
    const trackOf = (c, ch) => {
        const span = slideExtent(extent, ch);
        const centre = axis === 'x' ? c.cx : c.cy;
        return {
            pxLo: towardSmaller ? centre + span : centre - span,
            pxHi: towardSmaller ? centre - span : centre + span,
        };
    };
    const made = makeEdit({
        gesture: 'drag',
        // The slide driver claims relative mode by capability, so the plane stays down.
        pick: 'direct',
        // makeEdit passes unknown keys through, so the driver reads these too.
        axis, increase, extent, mode,
        ...rest,
        type: 'slide',
        // Interpolates across the domain without the scale's invert, so it works
        // on a colour ramp. A string, not `true`: the dead-channel guard skips it.
        inverts: 'domain',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.channels[0];
            if (!ch || !ch.field) return undefined;
            const [loVal, hiVal] = channelDomain(ch);
            const px = axis === 'x' ? ctx.pointer.x : ctx.pointer.y;
            const span = slideExtent(extent, ch);

            if (mode === 'relative') {
                // Move proportionally from the dragstart anchor.
                const anchors = /** @type {any} */ (ctx.session || {}).slide;
                const a = anchors && anchors[slideAnchorKey(axis, ch.field)];
                if (!a || typeof a.startValue !== 'number') return undefined;
                const moved = (px - a.startPx) * (towardSmaller ? -1 : 1);
                const l = numOf(loVal), h = numOf(hiVal);
                const lo = Math.min(l, h), hi = Math.max(l, h);
                const delta = (moved / span) * (h - l);
                const group = selectedGroup(ctx);
                const startRows = /** @type {any} */ (ctx).grab && /** @type {any} */ (ctx).grab.startRows;
                if (group && Array.isArray(startRows)) {
                    const set = new Set(group);
                    return ctx.data.map((d, i) => {
                        if (!set.has(i) || (ctx.locked && ctx.locked(d, i))) return d;
                        const base = startRows[i] ? numOf(startRows[i][ch.field]) : NaN;
                        if (!Number.isFinite(base)) return d;
                        const v = clamp(base + delta, lo, hi);
                        return { ...d, [ch.field]: ch.scale && ch.scale.temporal ? new Date(v) : v };
                    });
                }
                const v = clamp(a.startValue + delta, lo, hi);
                return { ...ctx.datum, [ch.field]: ch.scale && ch.scale.temporal ? new Date(v) : v };
            }

            // absolute: a track centred on the mark.
            const c = markCenter(resolveMarkNode(ctx));
            if (!c) return undefined;
            const { pxLo, pxHi } = trackOf(c, ch);
            const v = linearInvert(px, pxLo, pxHi, loVal, hiVal, ch.scale);
            if (v === undefined) return undefined;
            return writeToSelection(ctx, ch.field, v);
        }
    });
    if (!actsAbsolute) return made;
    // Where on its track the row's value sits: the pointer a keyboard step starts
    // from, so it steps from the value instead of the mark's centre. Added after
    // makeEdit: it is the edit's own inverse, not an option.
    const pointerAt = (/** @type {{ channels: import('../types').ResolvedChannel[], datum: any, node: any }} */ ctx) => {
        const ch = ctx.channels[0];
        const c = markCenter(ctx.node);
        const v = ch && ctx.datum ? numOf(ctx.datum[ch.field]) : null;
        if (!c || typeof v !== 'number' || !Number.isFinite(v)) return undefined;
        const [loVal, hiVal] = channelDomain(ch).map(numOf);
        if (hiVal === loVal) return undefined;
        const { pxLo, pxHi } = trackOf(c, ch);
        const px = pxLo + ((v - loVal) / (hiVal - loVal)) * (pxHi - pxLo);
        return axis === 'x' ? { x: px, y: c.cy } : { x: c.cx, y: px };
    };
    return /** @type {any} */ ({ ...made, pointerAt });
}

/**
 * resize — inverts the pointer's distance from the mark centre to the channel's
 * value. The radial counterpart to `slide`, which is usually preferred.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function resize(options = {}) {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'resize'), 'resize', PICKS.paint, WRITES_ROW),
        'resize', DRAG_GESTURES, DRAG
    );
    return makeEdit({
        gesture: 'drag',
        ...rest,
        type: 'resize',
        inverts: true,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.channels[0];
            // resolveMarkNode, not ctx.node: a plane pick carries no node.
            const c = markCenter(resolveMarkNode(ctx));
            if (!ch || !ch.scale || !ch.scale.invertible || !c) return undefined;
            const radius = Math.hypot(ctx.pointer.x - c.cx, ctx.pointer.y - c.cy);
            return writeToSelection(ctx, ch.field, ch.scale.invertValue(radius));
        }
    });
}

/**
 * rotate — inverts the pointer's angle about a pivot through the channel's scale
 * (whose range is in degrees).
 *
 * Options:
 *   pivot: 'plot' (default) — plot centre; 'mark' — markCentre of the hit node
 *   fold:  true (default) — fold into (-90, 90] for direction-agnostic lines;
 *          false — full-circle degrees for gauges/dials
 *   pick:  'plane' (default), or a pick that names a row: 'direct' (a needle
 *          handle), 'nearest', 'sweep', 'probe'. A gesture that targets a row
 *          writes that row only; one with no row writes every row.
 *   relativeTo: another angular channel; the value is the absolute angle from it.
 * @param {import('../types').RotateOptions} [options]
 * @returns {import('../types').Edit}
 */
export function rotate(options = {}) {
    const { relativeTo, pivot = 'plot', fold = true, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'rotate'), 'rotate', [...PICKS.paint, 'plane'],
            'it writes the row the gesture names, or every row on the plane'),
        'rotate', DRAG_GESTURES, DRAG
    );
    checkOneOf('edit.rotate', 'pivot', pivot, ['plot', 'mark'], 'Using "plot".');
    const pointerAngle = (/** @type {import('../types').EditContext} */ ctx) => {
        let cx = (ctx.width || 0) / 2;
        let cy = (ctx.height || 0) / 2;
        if (pivot === 'mark') {
            const c = markCenter(resolveMarkNode(ctx));
            if (c) { cx = c.cx; cy = c.cy; }
        }
        let deg = pointerDegrees(ctx.pointer, { cx, cy });
        if (fold) {
            if (deg > 90) deg -= 180;
            else if (deg <= -90) deg += 180;
        } else {
            // Unwrap onto the channel's degree span so dragging past an end clamps
            // there instead of wrapping across ±180°.
            const scale = /** @type {any} */ (ctx.channels[0] && ctx.channels[0].scale);
            const range = scale && typeof scale.range === 'function' ? scale.range() : null;
            if (range && range.length >= 2
                && typeof range[0] === 'number' && typeof range[range.length - 1] === 'number') {
                deg = unwrapDegrees(deg, range[0], range[range.length - 1]);
            }
        }
        return deg;
    };
    return makeEdit({
        gesture: 'drag',
        pick: 'plane',
        ...rest,
        type: 'rotate',
        inverts: true,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.channels[0];
            const scale = ch && ch.scale;
            if (!scale || !scale.invertible) return undefined;
            const deg = pointerAngle(ctx);
            const writeOne = (/** @type {any} */ d) => {
                if (!relativeTo) {
                    return { ...d, [ch.field]: scale.invertValue(deg) };
                }
                const refSpec = ctx.markChannels[relativeTo];
                const refField = refSpec ? refSpec.field : null;
                const refScale = ctx.scales[relativeTo];
                const refDeg = refField != null && refScale?.encode ? refScale.encode(d[refField]) : 0;
                const delta = Math.abs(deg - refDeg);
                return { ...d, [ch.field]: scale.invertValue(delta) };
            };
            // A targeted row (a grabbed needle, a row the driver chose): that row, or
            // every selected row when dragging part of a multi-selection.
            if (ctx.index != null) {
                if (!ctx.datum) return undefined;
                const group = selectedGroup(ctx);
                if (group) {
                    const set = new Set(group);
                    return ctx.data.map((d, i) => (set.has(i) && !(ctx.locked && ctx.locked(d, i)) ? writeOne(d) : d));
                }
                return writeOne(ctx.datum);
            }
            // No row targeted: the whole table turns together.
            if (!ctx.data.length) return undefined;
            return ctx.data.map(writeOne);
        }
    });
}

/**
 * The values `cycle` steps through. A continuous scale's domain is two ends, not
 * a list, so there the list is the field's own declared categories, and a field
 * with none has nothing to step through.
 * @param {import('../types').ResolvedChannel} ch
 * @param {Record<string, any> | undefined} schema the target table's field map
 * @returns {any[] | null}
 */
function cycleDomain(ch, schema) {
    const scale = /** @type {any} */ (ch.scale);
    // A colour ramp is continuous too, though it cannot invert.
    if (!scale || !(scale.kind === 'continuous' || scale.ramp)) return discreteDomain(ch, schema);
    const spec = schema && ch.field != null ? schema[ch.field] : null;
    // The field's data type, not a scale type.
    const listed = spec && isDiscreteMeasure(spec.type)
        && Array.isArray(spec.domain) && spec.domain.length;
    if (listed) return spec.domain;
    warn(
        'edit-never-fires', `cycle:continuous:${ch.field}`,
        `cycle() is on channel "${ch.name}", whose field "${ch.field}" is continuous: it has a range, ` +
        `not a list of values to step through, so the click writes nothing. Use slide() or move() ` +
        `for a number, or declare the field categorical or ordinal with a domain.`
    );
    return null;
}

/**
 * cycle — on click, advance the channel to the next value in its domain.
 * The domain comes from `discreteDomain`, which falls back to the schema when
 * the channel has no scale. A continuous channel has no list to step through:
 * it warns and writes nothing.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function cycle(options = {}) {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'cycle'), 'cycle', PICKS.row, WRITES_ROW),
        'cycle', STEP_GESTURES, STEP
    );
    return makeEdit({
        gesture: 'click',
        ...rest,
        type: 'cycle',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.channels[0];
            if (!ch || !ctx.datum) return undefined;
            const domain = cycleDomain(ch, ctx.schema);
            if (!domain || !domain.length) return undefined;
            const i = domain.indexOf(ctx.datum[ch.field]);
            return writeToSelection(ctx, ch.field, domain[(i + 1) % domain.length]);
        }
    });
}

// ── The creator contract ────────────────────────────────────────────────────
// Every creator is a thin wrapper over `mintDatum` (shared.js):
//   1. Pick the gesture and `pick`; set `scope: 'line'` for series grouping.
//   2. Auxiliary fields (a series key) go in `defaults`; an already-resolved
//      position goes in `seed`. Only `seed` counts as a placed position.
//   3. `const datum = mintDatum(ctx, { defaults, seed });`
//   4. `return datum ? [...ctx.data, datum] : undefined;`
// Set `cardinality: 'append'` only when the gesture mints a single row.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * create — a plane gesture that mints a new datum: the pointer is inverted through
 * each positional channel, and `defaults` fill the other fields. `gesture` is
 * 'click' (default) or 'dblclick'.
 * @param {import('../types').CreateOptions} [options]
 * @returns {import('../types').Edit}
 */
export function create(options = {}) {
    const preset = options && typeof options === 'object' ? /** @type {any} */ (options)[PRESET] : null;
    const type = (preset && preset.type) || 'create';
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(editOptions(options, type), type, PICKS.place, PLACES),
        type, STEP_GESTURES, STEP
    );
    return makeEdit({
        gesture: 'click',
        // resolveChannels drops any the feature doesn't encode.
        channels: ['x', 'y', 'xOffset', 'yOffset'],
        pick: 'plane',
        // On the descriptor for the create guards.
        defaults,
        ...rest,
        type,
        ...(preset && preset.scope ? { scope: preset.scope } : {}),
        cardinality: 'append',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            // undefined => no positionable channel, nothing to append.
            const datum = mintDatum(ctx, { defaults });
            return datum ? [...ctx.data, datum] : undefined;
        }
    });
}

/**
 * The channels a toggle compares. With channels that collectEdits supplied
 * (`slotted`), only the ones on a band or point scale (a bar's category and
 * group, on x or y), or all of them when none is.
 * @param {import('../types').EditContext} ctx
 * @returns {import('../types').ResolvedChannel[]}
 */
function slotChannels(ctx) {
    if (!(ctx.edit && ctx.edit.slotted)) return ctx.channels;
    const categories = ctx.channels.filter((ch) => isDiscrete(ch.scale));
    return categories.length ? categories : ctx.channels;
}

/**
 * toggle — the pointer names a slot; a datum in that slot is removed, otherwise
 * one is minted there. A slot is the tuple of the governed channels' values:
 * the channel the edit is placed on, its `channels`, or else `slotChannels`.
 * `pick: 'probe'` previews the toggle on hover.
 * @param {import('../types').ToggleOptions} [options]
 * @returns {import('../types').Edit}
 */
export function toggle(options = {}) {
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'toggle'), 'toggle', PICKS.place, PLACES),
        'toggle', STEP_GESTURES, STEP
    );
    return makeEdit({
        gesture: 'click',
        pick: 'plane',
        defaults, // exposed on the descriptor for the create guards (see create)
        ...rest,
        type: 'toggle',
        // No default channels: a toggle placed on a channel reads that channel, and
        // one in `edits` takes the mark's position channels (collectEdits, `slot`).
        slot: true,
        // Mints or drops a row per click, so there is no single active datum.
        cardinality: 'toggle',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const channels = slotChannels(ctx);
            const datum = mintDatum({ ...ctx, channels }, { defaults });
            if (!datum) return undefined; // no positionable channel: no slot named

            const keys = channels.map((ch) => ch.field);
            // Compared as keys, so two Dates for one moment are one slot.
            const occupant = ctx.data.findIndex((d) => keys.every((k) => seriesKeyOf(d[k]) === seriesKeyOf(datum[k])));
            return occupant >= 0
                ? ctx.data.filter((_, i) => i !== occupant)
                : [...ctx.data, datum];
        }
    });
}

/**
 * duplicate — Alt+drag (by default) clones the grabbed row — or every selected
 * row when dragging part of a multi-selection — and drags the copy(ies) across
 * the mark's positional channels while leaving the original row(s) untouched.
 *
 * Options:
 *   defaults — field overrides applied to the copied row(s).
 *   mode     — 'relative' (default): the copy moves by drag travel from the press;
 *              'absolute': single-row copy jumps to the pointer's inverted value.
 *   when     — defaults to `when.alt`. Pass another predicate, or `null` for plain drag.
 * @param {import('../types').DuplicateOptions} [options]
 * @returns {import('../types').Edit}
 */
export function duplicate(options = {}) {
    const { defaults = {}, mode: rawMode, when: givenWhen, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'duplicate'), 'duplicate', ['direct'], 'duplicate clones the mark you grab', true),
        'duplicate', DRAG_GESTURES, DRAG
    );
    checkOneOf('edit.duplicate', 'mode', rawMode, MOVE_MODE, 'Using "relative".');
    const mode = rawMode === 'absolute' ? 'absolute' : 'relative';
    const made = makeEdit({
        gesture: 'drag',
        channels: ['x', 'y', 'xOffset', 'yOffset', 'x1', 'x2', 'y1', 'y2', 'lon', 'lat'],
        defaults,
        mode,
        ...rest,
        type: 'duplicate',
        inverts: true,
        pick: 'direct',
        cardinality: 'append',
        when: givenWhen === undefined ? when.alt : givenWhen,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const lock = ctx.session && /** @type {any} */ (ctx.session).duplicate;
            if (!lock || !Array.isArray(lock.sources) || !lock.sources.length) return undefined;
            const dx = ctx.pointer.x - lock.grab.x;
            const dy = ctx.pointer.y - lock.grab.y;
            const center = markCenter(resolveMarkNode(ctx));
            /** @param {any} srcRow @param {any} baseRow */
            const place = (srcRow, baseRow) => {
                if (mode === 'absolute' && lock.sources.length === 1) {
                    const next = { ...baseRow };
                    for (const ch of ctx.channels) {
                        const v = invertChannel(ch, ctx.pointer, center);
                        if (v !== undefined) next[ch.field] = v;
                    }
                    return next;
                }
                return translateRow(srcRow, baseRow, ctx.channels, dx, dy, ctx.markChannels).row;
            };

            if (!lock.created) {
                const nextData = ctx.data.slice();
                const keyField = keyFieldOf(ctx.schema);
                for (const { row } of lock.sources) {
                    const base = { ...structuredClone(row), ...defaults };
                    if (keyField && !Object.prototype.hasOwnProperty.call(defaults, keyField)) {
                        delete base[keyField];
                    }
                    const placed = place(row, base);
                    const keyed = withKey(placed, ctx.schema, nextData);
                    if (!keyed) return undefined;
                    nextData.push(keyed);
                }
                return nextData;
            }

            const count = lock.sources.length;
            const startIdx = ctx.data.length - count;
            if (startIdx < 0) return undefined;
            const nextData = ctx.data.slice();
            for (let k = 0; k < count; k++) {
                const existing = nextData[startIdx + k];
                if (!existing) return undefined;
                nextData[startIdx + k] = place(lock.sources[k].row, existing);
            }
            return nextData;
        },
    });
    // Claims the drag stroke when its `when` accepts, so a sibling `move` on the
    // same mark leaves the original row untouched during Alt+drag.
    return /** @type {any} */ ({ ...made, claimsStroke: true });
}

/**
 * remove — deletes the targeted datum. `pick` is 'direct' (the clicked mark),
 * 'nearest' or 'probe'. When another click edit is on the mark, split them with `when`
 * (e.g. `cycle({ when: when.noAlt })` + `remove({ when: when.alt })`).
 *
 * `children` says what becomes of the nodes inside a removed tree node: 'remove'
 * (default) removes them with it; 'keep' moves them up to its parent. The engine
 * does either (`checkRows`, `keptChildren` in engine/tables.js), in the same step.
 * @param {import('../types').RemoveOptions} [options]
 * @returns {import('../types').Edit}
 */
export function remove(options = {}) {
    const given = acceptGesture(
        acceptPick(editOptions(options, 'remove'), 'remove', PICKS.row, WRITES_ROW),
        'remove', STEP_GESTURES, STEP
    );
    checkOneOf('edit.remove', 'children', given.children, ['remove', 'keep'], 'Using "remove".');
    return makeEdit({
        gesture: 'click',
        ...given,
        type: 'remove',
        cardinality: 'delete',
        children: given.children === 'keep' ? 'keep' : 'remove',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            if (ctx.index == null) return undefined; // no target resolved
            const group = selectedGroup(ctx);
            if (group) {
                const set = new Set(group);
                return ctx.data.filter((d, i) => !set.has(i) || (ctx.locked && ctx.locked(d, i)));
            }
            return ctx.data.filter((_, i) => i !== ctx.index);
        }
    });
}

/**
 * The apply shared by `set` and `editText`: write `ctx.value` into the first
 * channel's field.
 * @param {import('../types').EditContext} ctx
 * @returns {any}
 */
function writeValue(ctx) {
    const ch = ctx.channels[0];
    if (!ch || !ch.field || ctx.value === undefined || !ctx.datum) return undefined;
    const spec = ctx.schema ? ctx.schema[ch.field] : undefined;
    // Coerce to the field's measure; refuse a value the measure can't hold.
    const value = coerceToType(ctx.value, spec);
    // A draft half typed ("-" on the way to "-5") is not drawn, and says nothing:
    // the commit warns if it still can't be written.
    if (value === undefined && ctx.preview) return undefined;
    if (value === undefined) {
        warn(
            'type-mismatch', `${ctx.edit ? ctx.edit.type : 'set'}:value:${ch.field}`,
            `${ctx.edit ? ctx.edit.type : 'set'}(): a ${spec && spec.type} field "${ch.field}" cannot hold ` +
            `${JSON.stringify(ctx.value)}, so nothing is written.`
        );
        return undefined;
    }
    // Outside the declared domain: a closed list refuses it, a range clamps it.
    // A zoom narrows the drawn domain, not the limit (`valueField`).
    const limited = valueField(spec, ctx.seedSchema ? ctx.seedSchema[ch.field] : undefined);
    const fit = fitToDomain(value, limited);
    if (!fit.ok && ctx.preview) return undefined;
    if (!fit.ok) {
        warn(
            'out-of-domain', `${ctx.edit ? ctx.edit.type : 'set'}:domain:${ch.field}`,
            `${ctx.edit ? ctx.edit.type : 'set'}(): ${JSON.stringify(value)} is not in the domain of ` +
            `"${ch.field}" (${JSON.stringify(limited && limited.domain)}), so nothing is written. Add it to the ` +
            `domain, or declare the field open: true.`
        );
        return undefined;
    }
    return { ...ctx.datum, [ch.field]: fit.value };
}

/**
 * set — write the value carried on the `commit` gesture (`ctx.value`) into the
 * channel's field. External controls drive it with `chart.control(name).set(value)`;
 * `chart.control(name).accepts()` reads the scale's domain for valid choices.
 *
 * Placed on any channel (`fill: { field:'group', edit: set() }`) or at mark level
 * (`edits: [set({ channels:['fill'] })]`).
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function set(options = {}) {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'set'), 'set', ['direct'], COMMIT),
        'set', COMMIT_GESTURES, COMMIT
    );
    return makeEdit({
        pick: 'direct',
        ...rest,
        type: 'set',
        gesture: 'commit',
        apply: writeValue
    });
}

/**
 * editText — write a typed string into the text channel's field. The renderer runs
 * the inline editor (double-click, Enter/blur commits, Esc cancels) and emits one
 * `commit` gesture with the value in `ctx.value`.
 *
 * Placed on the text channel (`text: { field:'label', edit: editText() }`) or at
 * mark level (`edits: [editText({ channels:['text'] })]`).
 *
 * `inline: true` opens the editor on every node of the feature carrying the edit,
 * so the typable shape is wherever the edit is placed.
 *
 * `multiline: true`: Enter inserts a newline (Cmd/Ctrl+Enter, a blur or a press
 * outside commits; Escape cancels).
 *
 * `overflow` says what typing does when the text outgrows its box: `'grow'`
 * (default) grows the field, and a sticker's box, downward; `'scroll'` keeps the
 * box's size and scrolls inside it (and a sticker clips its text at rest).
 *
 * While typing, the draft is drawn in place (`ctx.preview`); only the commit writes.
 * @param {import('../types').EditTextOptions} [options]
 * @returns {import('../types').Edit}
 */
export function editText(options = {}) {
    const given = acceptGesture(
        acceptPick(editOptions(options, 'editText'), 'editText', ['direct'], COMMIT),
        'editText', COMMIT_GESTURES, COMMIT
    );
    checkOneOf('edit.editText', 'overflow', given.overflow, ['grow', 'scroll'], 'Using "grow".');
    return makeEdit({
        pick: 'direct',
        channels: ['text'],
        inline: true,
        ...given,
        type: 'editText',
        gesture: 'commit',
        overflow: given.overflow === 'scroll' ? 'scroll' : 'grow',
        apply: writeValue
    });
}


/**
 * rank — reorder by dragging along a rank axis. Inverts the pointer to a slot and
 * shifts the rows in between by one place, so ranks stay unique. Returns the full
 * dataset. Place on the rank channel: `y: { field: 'rank', edit: rank() }`.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function rank(options = {}) {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'rank'), 'rank', PICKS.row, WRITES_ROW),
        'rank', DRAG_GESTURES, DRAG
    );
    return makeEdit({
        type: 'rank',
        inverts: true,
        gesture: 'drag',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.channels[0];
            if (!ch || !ctx.datum || ctx.index == null) return undefined;
            const f = ch.field;
            if (!f) return undefined;
            const nextRank = invertChannel(ch, ctx.pointer);
            if (nextRank === undefined) return undefined;
            const oldRank = ctx.datum[f];
            if (oldRank === nextRank) return undefined;
            // Shift, not swap, so the result doesn't depend on drag speed. Slot
            // order is the declared domain, else the ranks in play, sorted.
            const declared = discreteDomain(ch, ctx.schema);
            const order = declared && declared.length
                ? declared
                : [...new Set(ctx.data.map((d) => d[f]))].sort((a, b) => Number(a) - Number(b));
            const from = order.indexOf(oldRank);
            const to = order.indexOf(nextRank);
            if (from < 0 || to < 0) {
                // Unknown slots: fall back to the swap, which is always a permutation.
                return ctx.data.map((d, i) => {
                    if (i === ctx.index) return { ...d, [f]: nextRank };
                    if (d[f] === nextRank) return { ...d, [f]: oldRank };
                    return d;
                });
            }
            return ctx.data.map((d, i) => {
                if (i === ctx.index) return { ...d, [f]: nextRank };
                const k = order.indexOf(d[f]);
                if (k < 0) return d;
                if (from < to && k > from && k <= to) return { ...d, [f]: order[k - 1] };
                if (from > to && k >= to && k < from) return { ...d, [f]: order[k + 1] };
                return d;
            });
        }
    });
}

/**
 * select — click a mark to make it the selected row. Selection is engine state
 * (ui.selection), not a data column: apply() returns `{ index, exclusive, toggle }`
 * under `target: 'selection'`, so no `change` fires and nothing enters undo.
 *
 * By default a click replaces the selection, clicking the selected row clears
 * it, and Shift- or Meta-click adds or removes a row (`multi: true`, matching
 * `brushSelect`). `multi: false` ignores modifiers; `toggle: false` never
 * deselects; `exclusive: false` always adds.
 *
 * `edit.legend.category()` targets the selected row by default.
 * @param {import('../types').SelectEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function select(options = {}) {
    const { exclusive = true, toggle = true, multi = true, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'select'), 'select', PICKS.row, WRITES_ROW),
        'select', STEP_GESTURES, STEP
    );
    return makeEdit({
        gesture: 'click',
        pick: 'direct',
        ...rest,
        type: 'select',
        target: 'selection',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            if (ctx.index == null) return undefined;
            // Under `multi`, the modifier decides per click.
            const e = /** @type {any} */ (ctx.event) || {};
            const additive = multi && !!(e.shiftKey || e.metaKey);
            return { index: ctx.index, exclusive: additive ? false : exclusive, toggle };
        }
    });
}

/**
 * brushSelect — drag a marquee rectangle (`rect`), 1D band (`x` or `y`), or
 * freehand polygon (`lasso`) to select every mark inside. Works across any
 * positional scale because hit-testing runs in rendered pixel space.
 *
 * Options:
 *   shape     — 'rect' (default) | 'lasso' | 'x' | 'y'
 *   multi     — true (default): Shift- or Meta-drag adds to the selection
 *   exclusive — true (default): a plain brush replaces; false always adds
 *   clear     — true (default): clicking empty space clears the selection
 *   live      — true (default): update selection while dragging, else on release
 * @param {import('../types').BrushSelectOptions} [options]
 * @returns {import('../types').Edit}
 */
export function brushSelect(options = {}) {
    const {
        shape: rawShape,
        multi = true,
        exclusive = true,
        clear = true,
        live = true,
        ...rest
    } = acceptGesture(
        acceptPick(editOptions(options, 'brushSelect'), 'brushSelect', ['brushSelect'], 'the brushSelect driver tracks the brush region', true),
        'brushSelect', DRAG_GESTURES, DRAG
    );
    checkOneOf('edit.brushSelect', 'shape', rawShape, ['rect', 'lasso', 'x', 'y'], 'Using "rect".');
    const shape = rawShape === 'lasso' || rawShape === 'x' || rawShape === 'y' ? rawShape : 'rect';
    return makeEdit({
        gesture: 'drag',
        shape,
        multi,
        exclusive,
        clear,
        live,
        ...rest,
        type: 'brushSelect',
        pick: 'brushSelect',
        target: 'selection',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const st = ctx.session && /** @type {any} */ (ctx.session).brushSelect;
            if (!st) return undefined;
            if (st.clear) return { clear: true };
            const hits = Array.isArray(st.hits) ? st.hits : [];
            const base = Array.isArray(st.base) ? st.base : [];
            const indices = base.length
                ? [...new Set([...base, ...hits])].sort((a, b) => a - b)
                : hits;
            return { indices, exclusive: true, ...(st.tableOnly ? { tableOnly: true } : {}) };
        },
    });
}

/**
 * custom — an arbitrary apply over the full EditContext.
 * @param {(ctx: import('../types').EditContext) => any} fn
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function custom(fn, options = {}) {
    const opts = options == null ? {}
        : (typeof options === 'object' && !Array.isArray(options) ? options
            : (warnInvalid('edit.custom', 'options', options, 'an options object', 'Using defaults.'), {}));
    return makeEdit({
        type: 'custom',
        gesture: 'drag',
        ...opts,
        apply: fn
    });
}
