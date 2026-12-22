// @ts-check
// line.js — edits on series marks (scope 'line'):
//   anchor       — add one point to a line (click)
//   newSeries    — seed a whole flat line from sampled positions (dblclick)
//   draw         — author a line by dragging, or reshape one near the press
//   sweep        — repaint each point the pointer crosses (drag)
//   removeSeries — delete a whole line (click)
//   moveSeries   — drag a whole line or closed region (drag)

import { warn } from '../core/dev.js';
import { makeEdit, warnExtraArgument, schemaDefaults, nextSeriesKey, lastFreeSeries, seriesKeyOf, numOf, invertChannel, mintDatum, withKey, rowPixel, andWhen, acceptPick, acceptGesture, editOptions, PICKS, STEP_GESTURES, DRAG_GESTURES, PRESET, checkOneOf, checkNonNegative } from './shared.js';
import { moveOptions } from '../vocabulary.js';
import { nearestSeries, nearestMark, nearestMarkOnAxis, resolveThreshold } from './pick.js';
import { SERIES_GRAB } from './drivers/moveSeries.js';
import { resolveSamples } from '../core/samples.js';
import { move } from './basic.js';

// What a pick or gesture check says these edits need.
const PLACES = 'it places points at the pointer; `into` chooses the line';
const STEP = 'one gesture is one step, and a drag would run it on every tick';
const DRAG = 'it follows pointer travel across a drag (or "commit" for external control)';

/**
 * anchor — add one point to a line, at the inverted pointer.
 *   into 'nearest' -> attach to the closest line within `threshold`, else start a
 *                     new series.
 *   into 'new'     -> always start a new series.
 * Appends; the mark's `order` sorts the points.
 * @param {import('../types').AnchorOptions} [options]
 * @returns {import('../types').Edit}
 */
export function anchor(options = {}) {
    const opts = editOptions(options, 'line.anchor');
    const { into = 'nearest', series: seriesField, ...rest } =
        acceptGesture(acceptPick(opts, 'line.anchor', PICKS.place, PLACES), 'line.anchor', STEP_GESTURES, STEP);
    // Only "nearest" attaches to a line.
    checkOneOf('edit.line.anchor', 'into', into, ['nearest', 'new'], 'Using "new".');
    const threshold = resolveThreshold(opts.threshold);
    return makeEdit({
        gesture: 'click',
        channels: ['x', 'y'],
        pick: 'plane',
        into,
        ...rest,
        type: 'line.anchor',
        scope: 'line',
        cardinality: 'append',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const sField = seriesField || ctx.seriesKey || null;
            let seriesVal = null;
            if (into === 'nearest') {
                // Appending breaks no locked row, so locked lines count here.
                seriesVal = nearestSeries(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, threshold, { includeLocked: true });
                // Freehand (connect: 'sequence'): a far click extends the last free line.
                if (seriesVal == null && ctx.connect === 'sequence' && sField && (ctx.data || []).length) {
                    seriesVal = lastFreeSeries(ctx.data, sField, ctx.locked);
                }
            }
            if (seriesVal == null) seriesVal = nextSeriesKey(ctx.data, sField, ctx.schema);
            if (seriesVal === undefined) return undefined; // closed domain exhausted

            // The series goes in `defaults`, not `seed`: it must not count as placed.
            const datum = mintDatum(ctx, { defaults: sField ? { [sField]: seriesVal } : {} });
            if (!datum) return undefined;
            return [...ctx.data, datum];
        }
    });
}

/**
 * newSeries — seed a whole flat line: one point per sampled domain position, all
 * at the pointer's value. Pair with `sweep` to shape it.
 *   along / value  : the axis the line runs along, and the value axis. Default x/y.
 *   samples        : passed to resolveSamples (default: the scale's ticks).
 * @param {import('../types').NewSeriesOptions} [options]
 * @returns {import('../types').Edit}
 */
export function newSeries(options = {}) {
    const opts = editOptions(options, 'line.newSeries');
    const { along = 'x', value = 'y', samples, series: seriesField, ...rest } =
        acceptGesture(acceptPick(opts, 'line.newSeries', PICKS.place, PLACES), 'line.newSeries', STEP_GESTURES, STEP);
    checkOneOf('edit.line.newSeries', 'along', opts.along, ['x', 'y'], 'The edit may write nothing.');
    checkOneOf('edit.line.newSeries', 'value', opts.value, ['x', 'y'], 'The edit may write nothing.');
    return makeEdit({
        gesture: 'dblclick',
        channels: [along, value],
        pick: 'plane',
        ...rest,
        type: 'line.newSeries',
        // Many rows at once, so no single active datum.
        cardinality: 'appendMany',
        scope: 'line',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const sField = seriesField || ctx.seriesKey || null;
            // Resolved channels only: one the mark doesn't encode as a field has no column.
            const domainField = ctx.channels.find((c) => c.name === along)?.field;
            const valueField = ctx.channels.find((c) => c.name === value)?.field;
            const domainScale = ctx.scales[along];
            const valueScale = ctx.scales[value];
            if (!domainScale || !domainField) return undefined;

            const positions = resolveSamples(domainScale, samples);
            if (!positions.length) return undefined;

            // Flat line at the clicked value, else the value domain's start.
            const seedVisual = value === 'x' ? ctx.pointer.x : ctx.pointer.y;
            const seedValue = valueScale && valueScale.invertible
                ? valueScale.invertValue(seedVisual)
                : (valueScale && valueScale.domain ? valueScale.domain()[0] : null);
            const seriesVal = nextSeriesKey(ctx.data, sField, ctx.schema);
            if (seriesVal === undefined) return undefined; // closed domain exhausted

            const rows = [...ctx.data];
            for (const pos of positions) {
                const datum = { ...schemaDefaults(ctx.schema) };
                if (sField) datum[sField] = seriesVal;
                datum[domainField] = pos;
                if (valueField) datum[valueField] = seedValue;
                const keyed = withKey(datum, ctx.schema, rows);
                if (!keyed) return undefined; // closed key vocabulary exhausted
                rows.push(keyed);
            }
            return rows;
        }
    });
}

/**
 * draw — author or reshape lines by dragging. The draw driver picks the mode at
 * dragstart and stores it in ctx.session:
 *   near a line (within `threshold`) -> edit: repaint that line's nearest point.
 *   empty space (or `into: 'new'`)   -> draw a new line:
 *       domain order   -> upsert each `samples` column the pointer crosses.
 *       sequence order -> append a point every `minDist` px (freehand).
 *   along / value  : the axis the line runs along, and the value axis. Default x/y.
 *   channels       : governed channels (default [along, value]); freehand needs both.
 *   samples        : domain grid for you-draw-it (resolveSamples; default = ticks).
 *   minDist        : freehand pointer-sampling distance in px (default 8).
 *   threshold      : proximity radius for the edit-vs-draw decision (default 40).
 *   into           : 'nearest' (default, near edits / far draws) | 'new' (always draw).
 *   defaults       : values for the other columns of each row a stroke adds.
 * @param {import('../types').DrawOptions} [options]
 * @returns {import('../types').Edit}
 */
export function draw(options = {}) {
    const preset = options && typeof options === 'object' ? /** @type {any} */ (options)[PRESET] : null;
    const type = (preset && preset.type) || 'line.draw';
    const opts = editOptions(options, type);
    // The draw driver holds the stroke this edit reads; no other driver can serve it.
    const {
        along = 'x', value = 'y', samples, minDist = 8,
        into = 'nearest', series: seriesField, ...rest
    } = acceptGesture(
        acceptPick(opts, type, ['draw'], 'the draw driver holds the stroke it reads', true),
        type, DRAG_GESTURES, DRAG
    );
    // The draw driver always draws only on "new".
    checkOneOf(`edit.${type}`, 'into', into, ['nearest', 'new'], 'Using "nearest".');
    checkNonNegative(`edit.${type}`, 'minDist', opts.minDist, 'Using 8.');
    if (type === 'line.draw') {
        checkOneOf('edit.line.draw', 'along', opts.along, ['x', 'y'], 'The draw may write nothing.');
        checkOneOf('edit.line.draw', 'value', opts.value, ['x', 'y'], 'The draw may write nothing.');
    }
    const step = typeof minDist === 'number' && Number.isFinite(minDist) && minDist >= 0 ? minDist : 8;
    // Seed values for the other columns of each row a stroke adds.
    const defaults = /** @type {any} */ (opts).defaults || {};
    return makeEdit({
        gesture: 'drag',
        channels: [along, value],
        into,
        ...rest,
        type,
        cardinality: 'appendMany',
        inverts: true,
        pick: 'draw',
        scope: (preset && preset.scope) || 'line',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const st = ctx.session;
            if (!st) return undefined; // engine sets the per-drag lock on dragstart
            const sField = seriesField || ctx.seriesKey || null;
            const freehandLine = ctx.connect === 'sequence';
            // A new line's series key is resolved on the first tick.
            let seriesVal = st.drawSeries;
            if (st.mode === 'draw' && seriesVal == null) {
                seriesVal = st.drawContinue ? lastFreeSeries(ctx.data, sField, ctx.locked) : undefined;
                if (seriesVal === undefined) seriesVal = nextSeriesKey(ctx.data, sField, ctx.schema);
                if (seriesVal === undefined) return undefined; // closed domain exhausted
                st.drawSeries = seriesVal;
            }

            /** @type {Record<string, import('../types').ResolvedChannel>} */
            const byName = {};
            for (const c of ctx.channels) byName[c.name] = c;

            // Edit mode: rewrite the locked series' nearest point (by column, or in
            // 2D for freehand).
            if (st.mode === 'edit') {
                const idx = freehandLine
                    ? nearestMark(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, Infinity, seriesVal)
                    : nearestMarkOnAxis(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, Infinity, along, seriesVal);
                if (idx == null || ctx.data[idx] == null) return undefined;
                const datum = { ...ctx.data[idx] };
                for (const ch of ctx.channels) {
                    // A domain line paints only the value axis.
                    if (!freehandLine && ch.name !== value) continue;
                    const v = invertChannel(ch, ctx.pointer);
                    if (v !== undefined) datum[ch.field] = v;
                }
                return ctx.data.map((d, i) => (i === idx ? datum : d));
            }

            // Freehand: append a pointer sample once it has moved `minDist`.
            if (freehandLine) {
                const px = ctx.pointer.x, py = ctx.pointer.y;
                if (st.lastX != null && st.lastY != null) {
                    const moved = Math.hypot(px - st.lastX, py - st.lastY);
                    if (moved < step) return undefined; // too close — skip
                }
                const datum = mintDatum(ctx, { defaults: { ...defaults, ...(sField ? { [sField]: seriesVal } : {}) } });
                if (!datum) return undefined;
                st.lastX = px; st.lastY = py;
                return [...ctx.data, datum];
            }

            // Domain line: upsert the sample columns the pointer has crossed.
            const dCh = byName[along], vCh = byName[value];
            if (!dCh || !vCh || !dCh.scale || !vCh.scale
                || !dCh.scale.invertible || !vCh.scale.invertible) return undefined;
            const positions = resolveSamples(ctx.scales[along], samples);
            if (!positions.length) return undefined;

            const dCur = dCh.scale.invertValue(along === 'x' ? ctx.pointer.x : ctx.pointer.y);
            const v = vCh.scale.invertValue(value === 'x' ? ctx.pointer.x : ctx.pointer.y);

            // Fill every column since the last tick, so a fast drag skips none.
            const nearest = () => {
                let best = null, bd = Infinity;
                for (const p of positions) {
                    const d = Math.abs(numOf(p) - numOf(dCur));
                    if (d < bd) { bd = d; best = p; }
                }
                return best == null ? [] : [best];
            };
            let targets;
            if (st.lastDomain == null) {
                targets = nearest();
            } else {
                const lo = Math.min(numOf(st.lastDomain), numOf(dCur));
                const hi = Math.max(numOf(st.lastDomain), numOf(dCur));
                targets = positions.filter((p) => numOf(p) >= lo && numOf(p) <= hi);
                if (!targets.length) targets = nearest();
            }
            st.lastDomain = dCur;

            const data = ctx.data.slice();
            for (const pos of targets) {
                const idx = data.findIndex((row) =>
                    (!sField || seriesKeyOf(row[sField]) === seriesKeyOf(seriesVal)) && numOf(row[dCh.field]) === numOf(pos));
                // A row already there keeps its values; a new one takes the defaults.
                const datum = { ...schemaDefaults(ctx.schema), ...(idx >= 0 ? data[idx] : defaults) };
                if (sField) datum[sField] = seriesVal;
                datum[dCh.field] = pos;
                datum[vCh.field] = v;
                if (idx >= 0) { data[idx] = datum; continue; }
                const keyed = withKey(datum, ctx.schema, data);
                if (!keyed) return undefined; // closed key vocabulary exhausted
                data.push(keyed);
            }
            return data;
        }
    });
}

/**
 * sweep — a drag that repaints the value of each point the pointer crosses.
 * An absolute `move` with `pick: 'sweep'`.
 * @param {import('../types').MoveOptions} [options]
 * @param {unknown} [extra] not read; a second argument warns
 * @returns {import('../types').Edit}
 */
export function sweep(options = {}, extra = undefined) {
    warnExtraArgument('line.sweep', extra);
    const opts = editOptions(moveOptions(options), 'line.sweep');
    // The sweep driver sets no grab anchor, so only absolute mode works.
    let next = opts;
    if (next.mode === 'relative') {
        warn(
            'ignored-option', 'sweep:relative',
            'edit.line.sweep({ mode: "relative" }) is not a mode a sweep has — the pointer\'s ' +
            'POSITION is the value it paints. Ignoring mode.', { at: 'mode' }
        );
        next = { ...next, mode: 'absolute' };
    }
    // A sweep is a move served by the sweep driver; for another pick, use move().
    next = acceptPick(next, 'line.sweep', ['sweep'], 'it is a move served by the sweep driver; use edit.move() for another pick', true);
    // A scoped edit's type is its dotted path, so drivers that claim `move` skip it.
    return move(/** @type {any} */ ({ pick: 'sweep', ...next, [PRESET]: { type: 'line.sweep', scope: 'line' } }));
}

/**
 * removeSeries — delete every row in the target datum's series.
 *   gesture : default 'click'; split with `when` if another click edit shares the mark.
 * @param {import('../types').RemoveSeriesOptions} [options]
 * @returns {import('../types').Edit}
 */
export function removeSeries(options = {}) {
    const { series: seriesField, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'line.removeSeries'), 'line.removeSeries', PICKS.row, 'it removes the series of the row the gesture names'),
        'line.removeSeries', STEP_GESTURES, STEP);
    return makeEdit({
        gesture: 'click',
        ...rest,
        type: 'line.removeSeries',
        scope: 'line',
        cardinality: 'delete',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            if (ctx.datum == null) return undefined; // no target resolved
            const sField = seriesField || ctx.seriesKey || null;
            // No series field: delete just the targeted row.
            if (!sField) return ctx.data.filter((_, i) => i !== ctx.index);
            const key = seriesKeyOf(ctx.datum[sField]);
            return ctx.data.filter((d) => seriesKeyOf(d[sField]) !== key);
        }
    });
}

/**
 * moveSeries — drag a whole line, or a closed region by its inside: every row of
 * the series moves by the pointer's travel since the press. Each vertex is placed
 * through its channels, so a declared domain still limits it. A press away from
 * any line is left to the mark's other edits.
 *   channels  : the positional channels moved (default x and y).
 *   threshold : how near an open line counts as on it, in px (default 6).
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function moveSeries(options = {}) {
    const preset = options && typeof options === 'object' ? /** @type {any} */ (options)[PRESET] : null;
    const type = (preset && preset.type) || 'line.moveSeries';
    const opts = editOptions(options, type);
    const rest = acceptGesture(
        acceptPick(opts, type, ['moveSeries'],
            'the moveSeries driver holds the press it measures from', true),
        type, DRAG_GESTURES, DRAG
    );
    const threshold = rest.threshold != null ? rest.threshold : SERIES_GRAB;
    return makeEdit({
        gesture: 'drag',
        channels: ['x', 'y'],
        ...rest,
        type,
        inverts: true,
        scope: (preset && preset.scope) || 'line',
        threshold,
        pick: 'moveSeries',
        // Only where there is a line to grab, so a draw or a create beside it still fires.
        // Kept on `accepts`, leaving `when` purely the author's.
        accepts: (/** @type {import('../types').EditContext} */ ctx) =>
            nearestSeries(ctx.marks || [], ctx.pointer.x, ctx.pointer.y, threshold) != null,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const lock = ctx.session && /** @type {any} */ (ctx.session).moveSeries;
            if (!lock) return undefined; // the driver sets it at dragstart
            const dx = ctx.pointer.x - lock.grab.x;
            const dy = ctx.pointer.y - lock.grab.y;
            const data = ctx.data.slice();
            let moved = false;
            for (const [i, start] of lock.rows) {
                if (!data[i] || (ctx.locked && ctx.locked(data[i], i))) continue;
                // From where the row stood at the press, so a drag back restores it.
                const at = rowPixel(ctx.channels, start);
                if (!at) continue;
                const pointer = { x: at.x + dx, y: at.y + dy };
                const next = { ...data[i] };
                for (const ch of ctx.channels) {
                    const v = invertChannel(ch, pointer);
                    if (v !== undefined) next[ch.field] = v;
                }
                data[i] = next;
                moved = true;
            }
            return moved ? data : undefined;
        }
    });
}
