// mark.ts: the shared foundation every mark builds on. `encodeChannel` maps a datum
// through the engine's global per-channel scales, and `resolveStyle` resolves the
// standard style channels, so every mark encodes and styles the same way.
//
// A channel is one of:
//   { field }              a data field, through the channel's scale
//   { value }              a visual-space constant; skips the scale
//   { datum }              a data-space constant; goes through the scale, so
//                          `y: { datum: 25 }` lands at y=25, not at 25px
//   { field, scale: null } a raw field, unscaled (the datum holds a literal)
//   { fn }                 derived: fn(d, i, data) in visual space, never scaled
// `{ fn }` is read-only (it can't carry an `edit`). A top-level function shorthand
// (`fill: d => …`) desugars to `{ fn }`; `{ value: someFn }` is a constant, never called.
//
// A mark never owns data or a domain: the engine hands the rows to build(), and
// the domain lives on the spec's schema. The contract is the `Mark` interface in
// types.ts and MARK_CONTRACTS.md.
//
// pointerEvents: the engine sets 'none' on every node of a mark with no
// direct-pick edit, unless the node set its own. Don't set it on a whole mark to
// make it inert. Do set it per node on chrome (a line's path, a trend's fitted
// line) when the same feature also draws handles, or the chrome, painted last,
// eats the handles' drags.

/**
 * The standard style channels and their defaults. `undefined` leaves the
 * attribute to the renderer's default.
 */
const STYLE_DEFAULTS: Record<string, any> = {
    fill: undefined,
    stroke: undefined,
    strokeWidth: undefined,
    // A constant ('4 2') or a field through an ordinal scale onto a dash
    // vocabulary (core/encoding.ts DEFAULT_DASHES). Painted as `strokeDasharray`.
    strokeDash: undefined,
    opacity: undefined,
    fillOpacity: undefined,
    strokeOpacity: undefined
};

// The channels resolveStyle sweeps onto every scene node.
const STANDARD_STYLE_CHANNELS: string[] = Object.keys(STYLE_DEFAULTS);

// The scene field a style channel paints to, where the names differ
// (renderers/shared.ts STYLE_FIELDS).
const SCENE_FIELD: Record<string, string> = { strokeDash: 'strokeDasharray' };

// Theme helpers, re-exported so a mark imports its style vocabulary from one
// module. See core/theme.ts.
export { themeOf, markDefaults } from '../core/theme.ts';
import { themeOf } from '../core/theme.ts';

// `warn` dedups by key, so a derived fn that re-runs every render warns once.
import { warn, warningsEnabled, warnUnknownKeys } from '../core/dev.ts';

// A channel's scale is looked up through `scaleFor` (keyed by channel and field).
import { scaleFor, slotOf, slotWidthOf, bandStartOf, bandwidthOf, offsetScaleOf, baselineOf, isBand } from '../core/scales.ts';
import { MARK_OPTIONS, MARK_UNIVERSAL_OPTIONS, MARK_SHORTHANDS, ELEMENT_UNIVERSAL_OPTIONS } from '../vocabulary.ts';
import { warnOptionValue, warnOptionValues } from '../core/optionValues.ts';
import { frameSpecOf, axisOf, pairOf, PIXEL_SIZE_CHANNELS } from '../core/encoding.ts';
import type { Datum, Edit, FeatureNode, FillImage, Mark, ScaleMap } from '../types.ts';

export { seriesKeyOf } from '../core/util.ts';

/**
 * Evaluate a derived channel's `fn(d, i, data)` in visual space. A null datum, a
 * null/NaN result or a throw returns the fallback.
 * @param spec the channel spec (must have a function `fn`)
 * @param channel channel name, for the warning key
 */
function callChannelFn(
    spec: any,
    channel: string,
    datum: Datum | null,
    index: number | undefined,
    data: Datum[] | undefined,
    fallback: any,
): any {
    if (datum == null) return fallback;
    try {
        const out = spec.fn(datum, index, data);
        // A NaN is a missing value, not a coordinate: treat it like null.
        return out == null || (typeof out === 'number' && Number.isNaN(out)) ? fallback : out;
    } catch (err) {
        warn('function-threw', `fn:${channel}`, `fn on channel "${channel}" threw: ` +
            `${err instanceof Error ? err.message : err}; using the fallback.`, { at: `channels.${channel}` });
        return fallback;
    }
}

/**
 * Map a datum through one channel's global scale. Handles `{ fn }`, `{ value }`,
 * `{ datum }`, `{ field }` and `{ field, scale: null }`, and falls back when the
 * scale or value is missing. A function `value` is a constant, never called.
 * @param datum a null datum resolves constants only
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 */
export function encodeChannel(
    scales: ScaleMap,
    channels: Record<string, any>,
    channel: string,
    datum: Datum | null,
    fallback?: any,
    index?: number,
    data?: Datum[],
): any {
    if (channel !== 'x' && channel !== 'y') return encodeOwn(scales, channels, channel, datum, fallback, index, data);
    // A nested offset (`xOffset` on x) moves the position to the sub-band's
    // centre. Only on bare x/y: x1/x2 are span ends. NO_POSITION, not the
    // fallback, means "no position": a real band centre can equal the fallback.
    const at = encodeOwn(scales, channels, channel, datum, NO_POSITION, index, data);
    if (at === NO_POSITION) return fallback;
    // Only a data-space position nests: `{ fn }` and `{ value }` are already pixels.
    const own = channels[channel];
    const dataSpace = own && own.scale !== null && (own.field != null || own.datum !== undefined);
    if (dataSpace && datum && typeof at === 'number') {
        const offset = offsetScaleOf(scales, channels, channel);
        if (offset) {
            const local = offsetPixel(offset, channels, channel === 'x' ? 'xOffset' : 'yOffset', datum, index, data);
            if (local !== undefined) return at - (slotWidthOf(scales[channel]) as number) / 2 + local;
        }
    }
    return at;
}

/** What `encodeOwn` hands back for "this row has no position here". */
const NO_POSITION = Symbol('no position');

/**
 * A datum's position inside its parent slot, in slot-local pixels. Undefined
 * when the row has no offset value.
 * @param offset the nested scale
 */
function offsetPixel(
    offset: any,
    channels: Record<string, any>,
    name: 'xOffset' | 'yOffset',
    datum: Datum,
    index?: number,
    data?: Datum[],
): number | undefined {
    const v = categoryOf(channels, name, datum, undefined, index, data);
    if (v === undefined || v === null) return undefined;
    const p = offset.encode(v);
    return typeof p === 'number' && Number.isFinite(p) ? p : undefined;
}

/**
 * The interval a datum occupies on a category axis: its category's band, or the
 * sub-band its `xOffset`/`yOffset` category picks inside it. A continuous offset
 * (a jitter) shifts the whole band to centre on its encoded position.
 * @param axis the category axis
 * @param key the mark's xKey/yKey fallback
 * @param fallbackWidth thickness with no band (bandwidthOf's fallback)
 */
export function categorySlot(
    scales: ScaleMap,
    channels: Record<string, any>,
    axis: 'x' | 'y',
    datum: Datum,
    key: string | undefined,
    index?: number,
    data?: Datum[],
    fallbackWidth: number = 20,
): { start: number, width: number } {
    const scale = scales[axis];
    const category = categoryOf(channels, axis, datum, key, index, data);
    const start = bandStartOf(scale, category, 0);
    const width = bandwidthOf(scale, fallbackWidth);
    const offset = offsetScaleOf(scales, channels, axis);
    if (!offset) return { start, width };
    const slot = slotOf(scale, category);
    if (!slot) return { start, width };
    const name = axis === 'x' ? 'xOffset' : 'yOffset';
    if (offset.kind === 'band') {
        const sub = categoryOf(channels, name, datum, undefined, index, data);
        const at = sub == null ? null : offset(sub);
        if (at == null || Number.isNaN(at)) return { start, width };
        return { start: slot.start + at, width: offset.bandwidth() };
    }
    const local = offsetPixel(offset, channels, name, datum, index, data);
    return local === undefined ? { start, width } : { start: slot.start + local - width / 2, width };
}

/** The datum -> scaled value path for one channel, before any nested offset. */
function encodeOwn(
    scales: ScaleMap,
    channels: Record<string, any>,
    channel: string,
    datum: Datum | null,
    fallback?: any,
    index?: number,
    data?: Datum[],
): any {
    const spec = channels[channel];
    if (!spec) return fallback;
    // `expr` belongs to a JSON spec, which `compile()` lowers to `fn`.
    if (spec.expr !== undefined) {
        warn(
            'channel-form', `expr:${channel}`,
            `channel "${channel}" uses { expr: … }, which only a JSON spec reads: pass the ` +
            `spec through compile() first. In JavaScript, write { fn: (d, i, data) => … }.`, { at: `channels.${channel}` },
        );
    }
    if (spec.field === undefined) {
        // Derived channel, used as-is. Wins over value/datum.
        if (typeof spec.fn === 'function') {
            const out = callChannelFn(spec, channel, datum, index, data, NO_POSITION);
            if (out === NO_POSITION) return fallback;
            // `{ fn, frame: true }` is in a glyph box's local units, so it goes
            // through the part's frame scale like a `{ frame }` constant.
            if (frameSpecOf(spec)) {
                const scale = scales[channel];
                return scale ? scale.encode(out, fallback) : fallback;
            }
            return out;
        }
        // Visual-space constant: the value is the output.
        if (spec.value !== undefined) return spec.value;
        // Data-space constant: goes through the scale like a field value. On an
        // unscaled channel (`scale: null`) the literal is used as-is.
        if (spec.datum !== undefined) {
            if (spec.scale === null) return spec.datum;
            const scale = scales[channel];
            return scale ? scale.encode(spec.datum, fallback) : fallback;
        }
        return fallback;
    }
    const raw = datum ? datum[spec.field] : undefined;
    // A datum may lack the field (e.g. a freshly created row); fall back, not NaN.
    if (raw === undefined || raw === null) return fallback;
    // Unscaled field: the datum already holds a literal (a CSS colour, a pixel).
    if (spec.scale === null) return raw;
    // The one scale lookup for every mark channel; resolveStyle and resolveSymbol delegate here.
    const scale = scaleFor(scales, channel, spec.field);
    if (!scale) return fallback;
    return scale.encode(raw, fallback);
}

/**
 * The default handle radius. A mark's `handles` option is one of:
 *   unset   drawn where an edit reaches the row (the default)
 *   true    drawn and grabbable; drawn as ink when nothing edits the mark
 *   false   neither drawn nor grabbable
 *   'hit'   invisible but grabbable, where the shape itself is the affordance
 * `handleRule` turns the option into what a mark draws.
 */
export const HANDLE_DEFAULTS: { size: number } = { size: 5 };

/**
 * A paint value usable as a colour, or null for `none` / `transparent` / unset —
 * so a handle that takes its series' colour never copies an invisible one.
 */
export function inkOf(v: any): string | null {
    if (v == null || v === '' || v === 'none' || v === 'transparent') return null;
    return String(v);
}

/**
 * Is this datum's value for a field channel missing (null, undefined or NaN)? Such
 * a row has no position on that axis. A constant, `{ fn }` or absent channel is
 * never missing.
 */
export function missingValue(channels: Record<string, any>, name: string, datum: Datum): boolean {
    const spec = channels && channels[name];
    if (!spec || spec.field == null || !datum) return false;
    const v = datum[spec.field];
    return v == null || (typeof v === 'number' && Number.isNaN(v));
}

/**
 * Where a mark drawn at (x, y) puts a row: the one reading of `x`, `y`, `size` and
 * `angle` that its build() and nodeBox() share. Writes `cx`, `cy`, `angle` and,
 * when `size` is a number, `hw = hh = size` (the radius, never negative) into
 * `out`, and returns it. A row with no x or y value has no place: null.
 * @param out the node box, or a scratch object build() reads at once
 * @param size the default radius, or null when the mark sizes its own box
 */
export function placeRow<T extends Record<string, any>>(
    out: T,
    scales: ScaleMap,
    channels: Record<string, any>,
    d: Datum,
    i: number,
    rows: Datum[],
    width: number,
    height: number,
    size: number | null,
): T | null {
    if (missingValue(channels, 'x', d) || missingValue(channels, 'y', d)) return null;
    const o = out as any;
    o.cx = encodeChannel(scales, channels, 'x', d, width / 2, i, rows);
    o.cy = encodeChannel(scales, channels, 'y', d, height / 2, i, rows);
    if (size !== null) o.hw = o.hh = Math.max(0, +encodeChannel(scales, channels, 'size', d, size, i, rows) || 0);
    o.angle = encodeAngle(scales, channels, 'angle', d, 0, i, rows) || 0;
    return out;
}

/**
 * Does a mark's options carry any edit, on a channel or in `edits`? Marks use it
 * to draw no handles when nothing can grab them.
 * @param opts normalized mark options
 */
export function hasAnyEdit(opts: any): boolean {
    if (!opts) return false;
    if (Array.isArray(opts.edits) && opts.edits.length) return true;
    const channels = opts.channels || {};
    return Object.values<any>(channels).some((c) => !!(c && typeof c === 'object' && c.edit));
}

/**
 * Are a mark's handles an affordance, so they are stamped `rowHandle` and dropped
 * where no live edit reaches the row? Yes with an edit or with `handles` left at its
 * default. An explicit `handles: true` with no edit draws the dots as ink.
 * @param handlesOpt the mark's `handles` option as the author wrote it
 * @param opts the edits and channels to read
 */
export function handlesAreAffordance(
    handlesOpt: any,
    opts: { edits?: any, channels?: Record<string, any> },
): boolean {
    return handlesOpt === undefined || hasAnyEdit(opts);
}

/**
 * The one `handles` rule for every mark that draws handles. Unset, handles draw
 * when an edit can grab them; `true`, `false` and `'hit'` are as written.
 * `rowHandle` says whether they are stamped `rowHandle` (see `handlesAreAffordance`).
 * Read at build time: a composite merges edits into a part after the factory runs.
 * @param handlesOpt the mark's `handles` option as the author wrote it
 * @param opts the edits and channels to read
 */
export function handleRule(
    handlesOpt: any,
    opts: { edits?: any, channels?: Record<string, any> },
): { handles: boolean | string, rowHandle: boolean } {
    return {
        handles: handlesOpt !== undefined ? handlesOpt : hasAnyEdit(opts),
        rowHandle: handlesAreAffordance(handlesOpt, opts),
    };
}

/**
 * Resolve a mark's handle options into the paint every handle node needs.
 * @param scales the scale map (carries the theme)
 * @param fallback the mark's own ink, when it has one
 */
export function resolveHandles(
    scales: ScaleMap,
    options: { handles?: boolean | string, handleSize?: number, handleColor?: string },
    fallback: { fill?: string, stroke?: string } = {},
): { visible: boolean, grabbable: boolean, size: number, fill: string, stroke: string, strokeWidth: number } {
    const { handles = true, handleSize, handleColor } = options || {};
    const theme = themeOf(scales);
    const visible = handles !== false && handles !== 'hit';
    const grabbable = handles !== false;
    // 'hit' uses a transparent fill, not opacity 0: some hit-testers (Chromium
    // under Playwright) skip opacity:0 nodes.
    return {
        visible,
        grabbable,
        size: handleSize != null ? handleSize : HANDLE_DEFAULTS.size,
        fill: visible
            ? (handleColor || fallback.fill || theme.handle || theme.accent)
            : (grabbable ? 'transparent' : (handleColor || fallback.fill || theme.handle || theme.accent)),
        stroke: visible ? (fallback.stroke || theme.handleStroke) : 'none',
        strokeWidth: visible ? 1.25 : 0,
    };
}

/** A copy of a channel spec without its `edit`, for the copy that must not be a handle. */
export function withoutEdit(spec: any): any {
    if (!spec) return spec;
    const { edit: _edit, ...rest } = spec;
    return rest;
}

/**
 * A handle node's paint: the row's ink (else the handle fill) when drawn, nothing when `'hit'`.
 * @param handleStyle from `resolveHandles`
 * @param rowInk the row's own colour, when the handle takes it
 */
export function handlePaint(
    handleStyle: { visible: boolean, fill: string, stroke: string, strokeWidth: number },
    rowInk?: string | null,
): { fill: string, stroke: string, strokeWidth: number } {
    return {
        fill: handleStyle.visible ? (rowInk || handleStyle.fill) : 'transparent',
        stroke: handleStyle.visible ? handleStyle.stroke : 'none',
        strokeWidth: handleStyle.visible ? handleStyle.strokeWidth : 0,
    };
}

/**
 * The `xKey`/`yKey` a mark reports to the edit/constraint layer: the field bound to
 * each positional channel, defaulting to the channel name. arc, needle and the geo
 * marks don't use this and say why at their own declaration.
 */
export function positionalKeys(channels: Record<string, any> | undefined): { xKey: string, yKey: string } {
    const ch = channels || {};
    return {
        xKey: (ch.x && ch.x.field) || 'x',
        yKey: (ch.y && ch.y.field) || 'y',
    };
}

/**
 * Which axis a directional mark's value runs along.
 *   orientation  'vertical' = the value runs along y, 'horizontal' = along x.
 *                The `…Y`/`…X` factory variants pin it.
 *   extent       what an x1/x2 or y1/y2 pair means: 'value' (the pair is the
 *                value; area, rect, bar) or 'span' (the pair is the chord, so the
 *                other axis is the value; rule, tick, curve).
 *   single       what one bound positional channel means: 'value' (where the mark
 *                sits; rule, text) or 'other' (the category; waffle, dotStack, curve).
 * Precedence: orientation; a declared pair; a band scale (value on the other axis;
 * only when `scales` is passed, which counting marks skip because they answer at
 * factory time); a lone channel; else y.
 */
export function resolveValueAxis(
    channels: Record<string, any> | undefined,
    scales: ScaleMap | null | undefined,
    { orientation, extent = 'value', single = 'value' }: { orientation?: string, extent?: 'value' | 'span', single?: 'value' | 'other' } = {},
): 'x' | 'y' {
    if (orientation === 'horizontal') return 'x';
    if (orientation === 'vertical') return 'y';
    const ch = channels || {};
    const other = (a: 'x' | 'y'): 'x' | 'y' => (a === 'x' ? 'y' : 'x');
    const xPair = !!(ch.x1 || ch.x2), yPair = !!(ch.y1 || ch.y2);
    if (xPair !== yPair) {
        const pairAxis = xPair ? 'x' : 'y';
        return extent === 'span' ? other(pairAxis) : pairAxis;
    }
    if (scales) {
        const xBand = isBand(scales.x), yBand = isBand(scales.y);
        if (xBand && !yBand) return 'y';
        if (yBand && !xBand) return 'x';
    }
    const hasX = !!ch.x, hasY = !!ch.y;
    if (hasX !== hasY) {
        const bound = hasX ? 'x' : 'y';
        return single === 'value' ? bound : other(bound);
    }
    return 'y';
}

/**
 * Does a mark declare a span on `axis`: an `x1`/`x2` (or `y1`/`y2`) channel? One end
 * is enough; `spanEnds` puts the other at the baseline.
 */
export function hasSpan(channels: Record<string, any> | undefined, axis: 'x' | 'y'): boolean {
    return !!(channels && (channels[`${axis}1`] || channels[`${axis}2`]));
}

/**
 * A span's two ends on `axis`, in px. An end with no channel is the axis's
 * baseline (`baselineOf`), the one rule for every mark that draws a span.
 *   base     the baseline to use, when the mark has its own (default: `baselineOf(scales[axis])`)
 *   missing  what a declared end with a missing value reads as (default: the baseline;
 *            `null` breaks a band)
 */
export function spanEnds(
    scales: ScaleMap,
    channels: Record<string, any>,
    axis: 'x' | 'y',
    datum: Datum,
    index?: number,
    data?: Datum[],
    { base, missing }: { base?: number, missing?: number | null } = {},
): [any, any] {
    const baseline = base !== undefined ? base : baselineOf(scales && scales[axis]);
    const fallback = missing !== undefined ? missing : baseline;
    const end = (name: string) => (channels[name]
        ? encodeChannel(scales, channels, name, datum, fallback, index, data)
        : baseline);
    return [end(`${axis}1`), end(`${axis}2`)];
}

/** The `orientation` word for a value axis (the inverse of `resolveValueAxis`). */
export const orientationOf = (axis: 'x' | 'y'): 'horizontal' | 'vertical' => (axis === 'x' ? 'horizontal' : 'vertical');

/**
 * A `…X` / `…Y` variant keyword: `factory` with `orientation` pinned, so
 * `oriented(bar, 'vertical')(o)` is `bar({ ...o, orientation: 'vertical' })`.
 * A function declaration, so it is hoisted for the marks that call it at load.
 */
export function oriented(
    factory: (options?: any) => Mark,
    orientation: 'horizontal' | 'vertical',
): (options?: any) => Mark {
    return (options = {}) => factory({ ...options, orientation });
}

/**
 * Resolve a datum's category key on a band/point axis: the discrete counterpart to
 * `encodeChannel`. Band marks feed the key to `bandStartOf`/`bandwidthOf`.
 *   { fn }     fn(d, i, data) -> the category key
 *   { datum }  a constant category (pins every row to one band)
 *   { field }  datum[field]
 *   (none)     datum[key], else the column named after the channel (warns)
 * `{ value }` warns: a category axis has no visual-space constant; use `{ datum }`.
 * @param key the mark's xKey/yKey fallback
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 * @returns the category key, or undefined when there is nothing to resolve
 */
export function categoryOf(
    channels: Record<string, any>,
    channel: string,
    datum: Datum | null,
    key: string | undefined,
    index?: number,
    data?: Datum[],
): any {
    const spec = channels ? channels[channel] : undefined;
    const column = key != null ? key : channel;
    if (key == null && datum && datum[channel] !== undefined) {
        warn(
            'implicit-channel', `implicitcol:${channel}`,
            `a mark places rows on the "${channel}" category axis but declares no ` +
            `"${channel}" channel, so it is reading the column named "${channel}" implicitly. ` +
            `Declare it — channels: { ${channel}: { field: "${channel}" } } — so the spec says ` +
            `which column the mark draws (and which one an edit would write).`, { at: `channels.${channel}` }
        );
    }
    const fallback = datum ? datum[column] : undefined;
    if (!spec) return fallback;
    if (spec.field === undefined) {
        if (typeof spec.fn === 'function') {
            return callChannelFn(spec, channel, datum, index, data, fallback);
        }
        if (spec.datum !== undefined) return spec.datum;
        if (spec.value !== undefined) {
            warn(
                'channel-form', `catvalue:${channel}`,
                `channel "${channel}" is a CATEGORY axis on this mark, and { value: … } is a ` +
                `visual-space constant — there is no visual constant for "which band". Use ` +
                `{ datum: … } to pin every row to one category, or { field: "…" } to read it ` +
                `from the data.`, { at: `channels.${channel}` }
            );
            return fallback;
        }
        return fallback;
    }
    const raw = datum ? datum[spec.field] : undefined;
    return raw === undefined || raw === null ? fallback : raw;
}

/**
 * Encode an arbitrary value, in the field's units, through a channel's scale. For
 * parametric marks that compute points no row holds (trend, trendBand). Honours
 * `scale: null` and a missing scale like `encodeChannel`.
 * @param value in the channel field's own units
 */
export function encodeValue(
    scales: ScaleMap,
    channels: Record<string, any>,
    channel: string,
    value: any,
    fallback?: any,
): any {
    if (value === undefined || value === null) return fallback;
    const spec = channels[channel];
    if (spec && spec.scale === null) return value;
    const scale = scales[channel];
    if (!scale) return fallback;
    return scale.encode(value, fallback);
}

/**
 * Resolve an angular channel to math degrees (0° = +x, CCW, y-up). Scaled when the
 * channel has a scale, so `rotate()` inverts exactly; otherwise raw degrees.
 * `theta` is a polar position (a needle's bearing, an arc's sweep); `angle` is a
 * rotation in place, with no axis or legend. Marks stamp the result on
 * `FeatureNode.angle`, the rendered rotation.
 * @param channel 'angle' (rotation) or 'theta' (polar position)
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 */
export function encodeAngle(
    scales: ScaleMap,
    channels: Record<string, any>,
    channel: string,
    datum: Datum | null,
    fallback: number = 0,
    index?: number,
    data?: Datum[],
): number {
    if (!channels || !channels[channel]) return fallback;
    // scales is an index signature — an angular scale is optional.
    const scale = (scales as any)[channel];
    if (scale) return encodeChannel(scales, channels, channel, datum, fallback, index, data);
    const spec = channels[channel];
    // Derived angle — fn returns degrees directly (visual space, no scale).
    if (typeof spec.fn === 'function') {
        return +callChannelFn(spec, channel, datum, index, data, fallback);
    }
    if (spec.field != null) {
        const v = datum ? datum[spec.field] : undefined;
        return v == null ? fallback : +v;
    }
    if (spec.value !== undefined) return +spec.value;
    return fallback;
}

/**
 * Resolve a datum's glyph string on the `symbol` channel, or undefined when there
 * is no symbol channel or the category maps to nothing.
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 */
export function resolveSymbol(
    scales: ScaleMap,
    channels: Record<string, any>,
    datum: Datum,
    index?: number,
    data?: Datum[],
): string | undefined {
    if (!channels || !channels.symbol) return undefined;
    const glyph = encodeChannel(scales, channels, 'symbol', datum, undefined, index, data);
    return (glyph == null || glyph === '') ? undefined : String(glyph);
}

/**
 * Build a `text` node for a glyph centred at (cx, cy), sized to a circle of radius
 * `size`. `extra` carries the caller's style/data/index/pointer fields.
 * @param size the radius the mark would have used for a circle, in px
 */
export function symbolNode(
    glyph: string,
    cx: number,
    cy: number,
    size: number,
    extra: Record<string, any> = {},
): FeatureNode {
    return {
        type: 'text',
        x: cx,
        y: cy,
        text: glyph,
        fontSize: Math.max(1, size * 2),
        textAnchor: 'middle',
        dominantBaseline: 'central',
        ...extra,
    };
}

/**
 * Resolve the standard style channels for one datum into a style object for a
 * scene node. Only declared channels (or non-undefined defaults) are included.
 * @param defaults per-mark default fallbacks (e.g. fill)
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 */
export function resolveStyle(
    scales: ScaleMap,
    channels: Record<string, any>,
    datum: Datum,
    defaults: Record<string, any> = {},
    index?: number,
    data?: Datum[],
): Record<string, any> {
    const style: Record<string, any> = {};
    for (const ch of STANDARD_STYLE_CHANNELS) {
        const fallback = ch in defaults ? defaults[ch] : STYLE_DEFAULTS[ch];
        const value = encodeChannel(scales, channels, ch, datum, fallback, index, data);
        if (value !== undefined) style[SCENE_FIELD[ch] || ch] = value;
    }
    return style;
}

// Pictures follow CSS. `src` is an <img>'s source (`plot.image`); `image` is a
// shape's background-image. Either channel takes its settings as params:
//   fit       object-fit / background-size: cover | contain | fill | none | scale-down
//   position  object-position / background-position: 'center', 'bottom', '25% 75%', …
//   repeat    background-repeat (`image` only): no-repeat | repeat | repeat-x | repeat-y

const IMAGE_FITS: string[] = ['cover', 'contain', 'fill', 'none', 'scale-down'];
const IMAGE_REPEATS: string[] = ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'];

/** Each picture channel's default fit. */
const DEFAULT_FIT: Record<string, 'cover' | 'contain' | 'fill'> = { image: 'cover', src: 'contain' };

const POSITION_WORD: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };

/**
 * A CSS position ('center', 'bottom left', '25% 75%') as [x, y] fractions of the
 * room left over in the box. Null when it cannot be read.
 */
export function parsePosition(value: any): [number, number] | null {
    const parts = String(value).trim().toLowerCase().split(/\s+/);
    if (!parts.length || parts.length > 2) return null;
    const amount = (t: string) => {
        if (t in POSITION_WORD) return POSITION_WORD[t];
        const m = /^(-?\d*\.?\d+)%$/.exec(t);
        return m ? +m[1] / 100 : null;
    };
    const vals = parts.map(amount);
    if (vals.some((v) => v == null)) return null;
    if (parts.length === 1) {
        const [t] = parts;
        if (t === 'top' || t === 'bottom') return [0.5, vals[0] as number];
        return [vals[0] as number, 0.5];
    }
    // 'top left' reads as 'left top'.
    const swap = parts[0] === 'top' || parts[0] === 'bottom' || parts[1] === 'left' || parts[1] === 'right';
    const [a, b] = vals as number[];
    return swap ? [b, a] : [a, b];
}

/**
 * Read a picture's settings, warning on a value CSS would not take.
 * @param spec the channel spec (or a guide's options)
 * @param owner who it belongs to, for the message
 * @param repeats whether `repeat` applies
 */
export function imageSettings(
    spec: any,
    owner: string,
    defaultFit: 'cover' | 'contain' | 'fill',
    repeats: boolean,
): { fit: string, position: [number, number], repeat: string } {
    let fit = spec.fit == null || spec.fit === true ? defaultFit : spec.fit;
    if (!IMAGE_FITS.includes(fit)) {
        warn('invalid-value', `fit:${owner}:${fit}`, `${owner}: fit is one of ${IMAGE_FITS.join(', ')}, not ` +
            `${JSON.stringify(fit)}. Using "${defaultFit}".`);
        fit = defaultFit;
    }
    let position = [0.5, 0.5] as [number, number];
    if (spec.position != null) {
        const read = parsePosition(spec.position);
        if (read) position = read;
        else warn('invalid-value', `position:${owner}:${spec.position}`, `${owner}: position takes CSS keywords and ` +
            `percentages ('center', 'bottom left', '25% 75%'), not ${JSON.stringify(spec.position)}. Using "center".`);
    }
    let repeat = 'no-repeat';
    if (spec.repeat != null) {
        if (!repeats) warn('ignored-option', `repeat:${owner}`, `${owner}: repeat applies to a background image; ignored.`);
        else if (IMAGE_REPEATS.includes(spec.repeat)) repeat = spec.repeat;
        else warn('invalid-value', `repeat:${owner}:${spec.repeat}`, `${owner}: repeat is one of ${IMAGE_REPEATS.join(', ')}, ` +
            `not ${JSON.stringify(spec.repeat)}. Using "no-repeat".`);
    }
    return { fit, position, repeat };
}

/**
 * A picture channel for one row (`image` or `src`), as the node's `fillImage`:
 * the picture painted in the node's box in place of its fill. Both are raw
 * channels (a URL), so a mark that reads one lists it in `Mark.rawChannels`.
 */
export function resolveImage(
    channels: Record<string, any>,
    name: 'image' | 'src',
    datum: Datum,
    index?: number,
    data?: Datum[],
): { fillImage?: FillImage } {
    const spec = channels[name];
    if (!spec) return {};
    const href = rawChannel(channels, name, datum, undefined, index, data);
    if (href == null || href === '') return {};
    const settings = imageSettings(spec, `channel "${name}"`, DEFAULT_FIT[name], name === 'image');
    return { fillImage: { href: String(href), ...settings } as FillImage };
}

/**
 * The field that groups rows into series (a line, an area, a stack segment): the
 * `series` channel, else the field behind fill, stroke, then strokeDash. `series`
 * is a raw channel (never scaled), so marks list it in `Mark.rawChannels`.
 * @param channels the mark's channel map
 */
export function seriesFieldOf(channels: Record<string, any> = {}): string | null {
    return (channels.series && channels.series.field)
        || (channels.fill && channels.fill.field)
        || (channels.stroke && channels.stroke.field)
        // A line dashed by category is one line per category too.
        || (channels.strokeDash && channels.strokeDash.field)
        || null;
}

/**
 * Order one series' points for its path. An `order` channel wins; otherwise
 * `connect: 'domain'` sorts by the domain axis's pixel position (so an ordinal axis
 * follows its domain order) and 'sequence' keeps data order. Shared by line and area.
 * @param group placed rows, with the domain axis encoded into cx / cy
 * @param connect 'domain' | 'sequence'
 */
export function orderSeries<P extends { d: Datum, cx: number | null, cy: number | null }>(
    group: P[],
    connect: string,
    domainAxis: 'x' | 'y',
    channels: Record<string, any>,
): P[] {
    const field = orderFieldOf(channels);
    if (field) {
        return [...group].sort((a, b) => {
            const av = a.d[field], bv = b.d[field];
            return av < bv ? -1 : av > bv ? 1 : 0;
        });
    }
    if (connect === 'domain') {
        const key = domainAxis === 'x' ? 'cx' : 'cy';
        return [...group].sort((a, b) => Number(a[key]) - Number(b[key]));
    }
    return group;
}

/**
 * The pixel of a span endpoint along its screen axis, whichever family places it:
 * `x1`/`y2` through its own scale, a box's `west`/`north` through the projection
 * with the row's value on the partner axis. Undefined when it cannot be placed.
 */
export function encodeEdge(
    scales: ScaleMap,
    channels: Record<string, any>,
    name: string,
    datum: Datum,
): number | undefined {
    const pair = pairOf(name);
    if (!pair) return encodeChannel(scales, channels, name, datum);
    const spec = channels[name];
    const scale = spec && spec.field != null ? scaleFor(scales, name, spec.field) : null;
    if (!scale || !scale.paired || !datum) return undefined;
    // Any field channel on the partner axis gives the row's other coordinate.
    const other = Object.keys(channels).find((n) => axisOf(n) === pair.partner && channels[n] && channels[n].field != null);
    return other ? scale.encode(datum[spec.field], undefined, datum[channels[other].field]) : undefined;
}

/**
 * Read an unscaled channel: a field's value, a `{ fn }` result, a `{ value }`
 * constant, else the fallback. The unscaled counterpart of `encodeChannel`.
 * A mark that reads a channel through this must list it in `Mark.rawChannels`, or
 * the resolver builds a scale nothing uses.
 * @param index row index, passed to a derived channel's fn
 * @param data the dataset, passed to a derived fn
 */
export function rawChannel(
    channels: Record<string, any>,
    name: string,
    datum: Datum,
    fallback: any,
    index?: number,
    data?: Datum[],
): any {
    const spec = channels[name];
    if (!spec) return fallback;
    if (spec.field != null) {
        const v = datum[spec.field];
        return v == null ? fallback : v;
    }
    // Derived channel — fn(d, i, data) computed in visual space (no scale here anyway).
    if (typeof spec.fn === 'function') {
        return callChannelFn(spec, name, datum, index, data, fallback);
    }
    if (spec.value !== undefined) return spec.value;
    // `{ datum }` has no scale to go through here; warn instead of treating it as `{ value }`.
    if (spec.datum !== undefined) {
        warn(
            'channel-form', `rawdatum:${name}`,
            `channel "${name}" is read unscaled by this mark — its value IS the output — so ` +
            `{ datum: … } has nothing to go through. Use { value: … } for a constant.`, { at: `channels.${name}` }
        );
    }
    return fallback;
}

/**
 * The field a line-family mark sorts its points by: the `order` channel's field, or
 * null (the mark then follows its `connect` mode). `order` is a raw channel, so
 * marks list it in `Mark.rawChannels`.
 */
export function orderFieldOf(channels: Record<string, any> = {}): string | null {
    return (channels.order && channels.order.field) || null;
}

/**
 * The options every mark passes through verbatim: id, edits, table, tip, clip, motion, contains, where.
 * Spread first in a factory's returned object; a key stated after it wins.
 *
 * `table:` names the one table a mark draws. Without it the mark takes the table
 * filling its `tableRole` (`link` declares 'links'; other marks get the primary
 * table). Names go in `table:`; roles go in `tableRole` and `Edit.table`.
 * @param opts the result of normalizeMarkOptions
 */
export function markCommon(opts: any): { id: any, edits: any, table: any, tip: any, clip: any, motion: any, contains: any, where: any } {
    return {
        id: opts.id,
        // Mark-level edits (joint / arbitrary); channel-level edits live in
        // channels[ch].edit. Both are gathered by the engine via collectEdits.
        edits: opts.edits,
        table: opts.table,
        // A tooltip for this mark's rows: `true`, the columns to show, or a
        // function of the row. The engine desugars it into `guides.tip({ mark })`.
        tip: opts.tip,
        // `false` draws this mark past the clip (an annotation in the margin):
        // the engine stamps its nodes `unclipped`, as it does a chart element's.
        clip: opts.clip,
        // `true` eases this mark's drawn nodes to where they belong, and draws a
        // grabbed row at the pointer (engine/carry.ts). `spec.motion` keeps the clock.
        motion: opts.motion,
        // Sugar for hierarchy containers: `true`, `(d, i, rows) => boolean`, or
        // `{ where?, padding?, fit? }`. Desugars at chart assembly (engine/features.ts).
        contains: opts.contains,
        // `(d, i, rows) => boolean`: the rows this mark draws. The engine applies it
        // to the mark's build and nodeBox (engine/features.ts `applyWhere`).
        where: opts.where,
    };
}

/**
 * Option names that are wrong in a known way (old names and common guesses), each
 * with its correction.
 */
const MISTAKEN_OPTIONS: Record<string, string> = {
    color: 'there is no `color` channel — use `fill` (or `stroke` for a line).',
    data: 'a mark never owns data. Put `data` on the Elicit spec; the engine hands the rows to every mark.',
    onChange: 'put `onChange` on the Elicit spec, not on a mark.',
    domain: "a domain describes the DATA, so it lives on the spec's schema: schema: { field: { domain: [...] } }.",
    range: 'a range belongs to the scale: channels.<name>.scale = { range: [...] }.',
    scale: 'a scale is per channel: channels.<name>.scale, or spec.scales for the whole chart.',
    channel: 'did you mean `channels`? (Axis/grid/legend marks take a singular `channel`; data marks take a `channels` map.)',
    edit: 'attach an edit to a channel — y: { field: "…", edit: move() } — or pass several with `edits: [...]`.',
    r: 'the radius channel is `size` (px), on every mark.',
    handleRadius: "a sub-element's radius is `handleSize`.",
    order: 'order is a CHANNEL — it names the column to sort by: '
        + 'channels: { order: { field: "…" } }. The MODE (sort by the domain axis, or '
        + 'connect in array order) is the `connect` option: connect: "domain" | "sequence".',
    series: 'series is a CHANNEL — it names a column, and `channels` is the only place '
        + 'a mark names one: channels: { series: { field: "…" } }.',
    z: 'the grouping channel is `series`: channels: { series: { field: "…" } }.',
    constraints: 'a constraint is a DATASET invariant — it gates every edit from every '
        + 'mark, whichever one declared it — so writing it inside a mark says something '
        + 'the engine does not mean. Put it on the Elicit spec: constraints: [...].',
    dodge: 'dodging is a chart-level spatial layout process, not a mark option. '
        + 'Add layout.dodge() to spec.layout: layout: [layout.dodge({ gap: 8 })].',
    arrange: 'arrangements are chart-level spatial layout processes, not mark options. '
        + 'Add layout.row(), layout.column(), layout.grid() or layout.pack() to spec.layout.',
    layout: 'layout is a chart-level option, not a mark option. Put it on the chart spec: layout: [...].',
    value: 'a constant belongs on a channel: channels.<name> = { value: … } for visual space, { datum: … } for data space.',
    field: 'a field belongs on a channel: channels.<name> = { field: "…" }.',
    ...positionalCorrections(),
};

/**
 * The positional names (`ruleY({ y: 50 })`), each with the same correction:
 * a `{ datum }` or `{ field }` channel, or a guide for a plain reference line.
 */
function positionalCorrections(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const ch of ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'theta', 'radius', 'lon', 'lat']) {
        out[ch] = `positional channels are not top-level shorthands (only style names like ` +
            `fill/stroke/size are). For a constant in the field's own units, write ` +
            `channels: { ${ch}: { datum: … } } — it goes THROUGH the scale, so it lands where ` +
            `that value is. For a column, channels: { ${ch}: { field: "…" } }. And for a plain ` +
            `reference line, a guide is the mark-free way to say it: guides.rule({ ${ch}: … }).`;
    }
    return out;
}

/**
 * Warn about options a mark would silently ignore. `allow` is the mark's own
 * option vocabulary on top of the universal options and style shorthands; a `mark`
 * with no `allow` disables the check, and warns that it did.
 * @param mark the factory name, for the message
 * @param options the RAW options, before shorthands are stripped
 * @param allow mark-specific option names
 */
function warnUnknownOptions(mark: string | undefined, options: any, allow: string[] | undefined): void {
    if (!options || !warningsEnabled()) return;
    const name = mark || 'this mark';
    if (mark && !allow) {
        warn(
            'authoring', `noallow:${mark}`,
            `${name}() calls normalizeMarkOptions without an \`allow\` list, which turns off ` +
            `its unknown-option diagnostics. Declare the mark's own option vocabulary in ` +
            `MARK_OPTIONS (src/vocabulary.js) and pass it as \`allow\`.`
        );
    }
    warnUnknownKeys(options, {
        call: name, id: `opt:${name}`, what: 'mark', subject: 'Mark', mistaken: MISTAKEN_OPTIONS,
        known: allow ? [...MARK_UNIVERSAL_OPTIONS, ...MARK_SHORTHANDS, ...allow] : null,
    });
    if (mark && allow) warnMarkValues(mark, options, allow);
}

/**
 * Warn on a mark's options, and on the style constants in its channels
 * (`size: { value: 'big' }`), whose value is not of the declared type. A mark the
 * library does not have (`authoring`) is checked only where it reads what every mark does.
 */
function warnMarkValues(mark: string, options: any, allow: string[]): void {
    const ours = Object.hasOwn(MARK_OPTIONS, mark);
    const shared = [...MARK_UNIVERSAL_OPTIONS, ...MARK_SHORTHANDS];
    warnOptionValues('plot', mark, options, ours ? [...shared, ...allow] : shared.filter((k) => !allow.includes(k)), mark);
    for (const [name, spec] of Object.entries(options.channels || {}) as [string, any][]) {
        if (!spec || typeof spec !== 'object' || !MARK_SHORTHANDS.includes(name) || typeof spec.value === 'function') continue;
        warnOptionValue({ space: 'plot', name: mark, key: name, value: spec.value, call: mark, at: `channels.${name}.value` });
    }
}

/**
 * A string inside a channel map always names a field. Copy before applying
 * defaults so a shared options object can be reused by another mark.
 */
export function fieldChannels(channels: Record<string, any>): Record<string, any> {
    const out = { ...channels };
    for (const name of Object.keys(out)) {
        if (typeof out[name] === 'string') out[name] = { field: out[name] };
    }
    return out;
}

/**
 * Desugar top-level style shorthands (`fill: 'steelblue'`, `size: 9`) into
 * `channels`, and return new options with the shorthands stripped. An explicit
 * channel wins; a function becomes `{ fn }`, any other value `{ value }`. A
 * `width` / `height` / `cornerRadius` field with no `scale` becomes `scale: null` (pixels).
 *
 * `except` keeps named shorthands as top-level options, for a mark where the name
 * is chrome rather than per-datum style (an axis's `stroke` paints its spine).
 * Pass `mark` and `allow` for unknown-option diagnostics (see warnUnknownOptions).
 */
export function normalizeMarkOptions(
    options: any = {},
    { except = [], mark, allow }: { except?: string[], mark?: string, allow?: string[] } = {},
): any {
    warnUnknownOptions(mark, options, allow);
    const { channels = {}, ...rest } = options;
    // A lone edit has warned; the marks read a list.
    if (rest.edits != null && !Array.isArray(rest.edits)) rest.edits = rest.edits ? [rest.edits] : undefined;
    const merged = fieldChannels(channels);
    for (const ch of MARK_SHORTHANDS) {
        if (rest[ch] === undefined || except.includes(ch)) continue;
        // An explicit channel for this name wins over the shorthand.
        if (merged[ch] === undefined) {
            merged[ch] = typeof rest[ch] === 'function' ? { fn: rest[ch] } : { value: rest[ch] };
        }
        delete rest[ch];
    }
    // A box's px size or corner radius bound to a field with no scale reads the field
    // as pixels, so every reader sees `scale: null`. A local (`frame`) size is the composite's.
    for (const ch of PIXEL_SIZE_CHANNELS) {
        const spec = merged[ch];
        if (spec && typeof spec === 'object' && spec.field != null
            && spec.scale === undefined && spec.frame === undefined) {
            merged[ch] = { ...spec, scale: null };
        }
    }
    return { ...rest, channels: merged };
}

/**
 * A box mark's px option (`width`, `height`, `cornerRadius`) as its channel, unless
 * the channel is stated. A function is a derived channel, as with the shorthands.
 * @param channels the mark's channel map, changed in place
 * @param value the option
 */
export function optionChannel(channels: Record<string, any>, name: string, value: any) {
    if (value === undefined || channels[name]) return;
    channels[name] = typeof value === 'function' ? { fn: value } : { value };
}

/**
 * A row's corner radius in px: the `cornerRadius` channel, else the theme's.
 * @param fallback the theme's `marks.<mark>.cornerRadius`
 */
export function cornerRadiusOf(
    scales: ScaleMap,
    channels: Record<string, any>,
    datum: Datum,
    index: number,
    data: Datum[],
    fallback: number | undefined,
): number | undefined {
    return channels.cornerRadius
        ? encodeChannel(scales, channels, 'cornerRadius', datum, 0, index, data)
        : fallback;
}

/**
 * Validate a chart element's options (`views: 'scale'`). The diagnostics half of
 * normalizeMarkOptions, without the shorthand desugar: an element has no datum,
 * and must not accept the mark style shorthands.
 * @param element the factory name, for the message
 * @param allow the element's own option vocabulary
 */
export function warnUnknownElementOptions(element: string, options: any, allow: string[]): void {
    warnUnknownKeys(options, {
        call: element, id: `opt:${element}`, what: 'chart element', mistaken: MISTAKEN_OPTIONS,
        known: [...ELEMENT_UNIVERSAL_OPTIONS, ...allow],
    });
    warnOptionValues('elements', element, options, [...ELEMENT_UNIVERSAL_OPTIONS, ...allow], element);
}

/**
 * A chart element's edit list: `edit` and `edits` flattened into one array, with
 * the element's `channel` injected into any edit that names none, so
 * `resolveChannels` can find the edit's scale (an element has no channel map).
 * @param options the element's raw options (read `edit` and `edits`)
 * @param channel the scale the element draws
 */
export function elementEdits(options: any, channel: string): Edit[] {
    const raw = [options && options.edit, options && options.edits];
    return raw
        .flat(Infinity)
        .filter((e) => e && typeof ((e as any).apply) === 'function')
        .map((e) => ((e as any).channels ? e : { ...(e as any), channels: [channel] }));
}
