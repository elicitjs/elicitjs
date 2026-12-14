/**
 * Type declarations for the AUTHORING KIT — what you build new vocabulary FROM.
 *
 * Kept out of the grammar namespaces (`plot.*`, `edit.*`, `constraints.*`,
 * `guides.*`, `elements.*`, `widgets.*`), none of which may contain anything
 * that cannot appear in a spec. See src/authoring/index.js for what each group is
 * for.
 *
 * Reachable as `elicit.authoring.*` or `import { … } from 'elicitjs/authoring'`.
 *
 * GENERATED from the JSDoc on the source modules — do not edit by hand.
 * Regenerate with `node scripts/gen-authoring-types.mjs`; `npm run check:exports`
 * fails if it drifts from the runtime barrel.
 */
// ── from src/plot/mark.js ───────────────────────────────────────────────────
/**
 * Map a datum through one channel's global scale. Handles `{ fn }`, `{ value }`,
 * `{ datum }`, `{ field }` and `{ field, scale: null }`, and falls back when the
 * scale or value is missing. A function `value` is a constant, never called.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {string} channel
 * @param {import('../types.js').Datum | null} datum a null datum resolves constants only
 * @param {any} [fallback]
 * @param {number} [index] row index, passed to a derived channel's fn
 * @param {import('../types.js').Datum[]} [data] the dataset, passed to a derived fn
 * @returns {any}
 */
export function encodeChannel(scales: import("../types.js").ScaleMap, channels: Record<string, any>, channel: string, datum: import("../types.js").Datum | null, fallback?: any, index?: number, data?: import("../types.js").Datum[]): any;
/**
 * The interval a datum occupies on a category axis: its category's band, or the
 * sub-band its `xOffset`/`yOffset` category picks inside it. A continuous offset
 * (a jitter) shifts the whole band to centre on its encoded position.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {'x' | 'y'} axis the category axis
 * @param {import('../types.js').Datum} datum
 * @param {string | undefined} key the mark's xKey/yKey fallback
 * @param {number} [index]
 * @param {import('../types.js').Datum[]} [data]
 * @param {number} [fallbackWidth] thickness with no band (bandwidthOf's fallback)
 * @returns {{ start: number, width: number }}
 */
export function categorySlot(scales: import("../types.js").ScaleMap, channels: Record<string, any>, axis: "x" | "y", datum: import("../types.js").Datum, key: string | undefined, index?: number, data?: import("../types.js").Datum[], fallbackWidth?: number): {
    start: number;
    width: number;
};
/**
 * Resolve a mark's handle options into the paint every handle node needs.
 * @param {import('../types.js').ScaleMap} scales the scale map (carries the theme)
 * @param {{ handles?: boolean | string, handleSize?: number, handleColor?: string }} options
 * @param {{ fill?: string, stroke?: string }} [fallback] the mark's own ink, when it has one
 * @returns {{ visible: boolean, grabbable: boolean, size: number, fill: string, stroke: string, strokeWidth: number }}
 */
export function resolveHandles(scales: import("../types.js").ScaleMap, options: {
    handles?: boolean | string;
    handleSize?: number;
    handleColor?: string;
}, fallback?: {
    fill?: string;
    stroke?: string;
}): {
    visible: boolean;
    grabbable: boolean;
    size: number;
    fill: string;
    stroke: string;
    strokeWidth: number;
};
/**
 * The `xKey`/`yKey` a mark reports to the edit/constraint layer: the field bound to
 * each positional channel, defaulting to the channel name. arc, needle and the geo
 * marks don't use this and say why at their own declaration.
 * @param {Record<string, any> | undefined} channels
 * @returns {{ xKey: string, yKey: string }}
 */
export function positionalKeys(channels: Record<string, any> | undefined): {
    xKey: string;
    yKey: string;
};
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
 * @param {Record<string, any> | undefined} channels
 * @param {import('../types.js').ScaleMap | null | undefined} scales
 * @param {{ orientation?: string, extent?: 'value' | 'span', single?: 'value' | 'other' }} [opts]
 * @returns {'x' | 'y'}
 */
export function resolveValueAxis(channels: Record<string, any> | undefined, scales: import("../types.js").ScaleMap | null | undefined, { orientation, extent, single }?: {
    orientation?: string;
    extent?: "value" | "span";
    single?: "value" | "other";
}): "x" | "y";
/**
 * Resolve a datum's category key on a band/point axis: the discrete counterpart to
 * `encodeChannel`. Band marks feed the key to `bandStartOf`/`bandwidthOf`.
 *   { fn }     fn(d, i, data) -> the category key
 *   { datum }  a constant category (pins every row to one band)
 *   { field }  datum[field]
 *   (none)     datum[key], else the column named after the channel (warns)
 * `{ value }` warns: a category axis has no visual-space constant; use `{ datum }`.
 * @param {Record<string, any>} channels
 * @param {string} channel
 * @param {import('../types.js').Datum | null} datum
 * @param {string | undefined} key the mark's xKey/yKey fallback
 * @param {number} [index] row index, passed to a derived channel's fn
 * @param {import('../types.js').Datum[]} [data] the dataset, passed to a derived fn
 * @returns {any} the category key, or undefined when there is nothing to resolve
 */
export function categoryOf(channels: Record<string, any>, channel: string, datum: import("../types.js").Datum | null, key: string | undefined, index?: number, data?: import("../types.js").Datum[]): any;
/**
 * Encode an arbitrary value, in the field's units, through a channel's scale. For
 * parametric marks that compute points no row holds (trend, trendBand). Honours
 * `scale: null` and a missing scale like `encodeChannel`.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {string} channel
 * @param {any} value in the channel field's own units
 * @param {any} [fallback]
 * @returns {any}
 */
export function encodeValue(scales: import("../types.js").ScaleMap, channels: Record<string, any>, channel: string, value: any, fallback?: any): any;
/**
 * Resolve an angular channel to math degrees (0° = +x, CCW, y-up). Scaled when the
 * channel has a scale, so `rotate()` inverts exactly; otherwise raw degrees.
 * `theta` is a polar position (a needle's bearing, an arc's sweep); `angle` is a
 * rotation in place, with no axis or legend. Marks stamp the result on
 * `FeatureNode.angle`, the rendered rotation.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {string} channel 'angle' (rotation) or 'theta' (polar position)
 * @param {import('../types.js').Datum | null} datum
 * @param {number} [fallback=0]
 * @param {number} [index] row index, passed to a derived channel's fn
 * @param {import('../types.js').Datum[]} [data] the dataset, passed to a derived fn
 * @returns {number}
 */
export function encodeAngle(scales: import("../types.js").ScaleMap, channels: Record<string, any>, channel: string, datum: import("../types.js").Datum | null, fallback?: number, index?: number, data?: import("../types.js").Datum[]): number;
/**
 * Resolve a datum's glyph string on the `symbol` channel, or undefined when there
 * is no symbol channel or the category maps to nothing.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {import('../types.js').Datum} datum
 * @param {number} [index] row index, passed to a derived channel's fn
 * @param {import('../types.js').Datum[]} [data] the dataset, passed to a derived fn
 * @returns {string | undefined}
 */
export function resolveSymbol(scales: import("../types.js").ScaleMap, channels: Record<string, any>, datum: import("../types.js").Datum, index?: number, data?: import("../types.js").Datum[]): string | undefined;
/**
 * Build a `text` node for a glyph centred at (cx, cy), sized to a circle of radius
 * `size`. `extra` carries the caller's style/data/index/pointer fields.
 * @param {string} glyph
 * @param {number} cx @param {number} cy
 * @param {number} size the radius the mark would have used for a circle, in px
 * @param {Record<string, any>} [extra]
 * @returns {import('../types.js').FeatureNode}
 */
export function symbolNode(glyph: string, cx: number, cy: number, size: number, extra?: Record<string, any>): import("../types.js").FeatureNode;
/**
 * Resolve the standard style channels for one datum into a style object for a
 * scene node. Only declared channels (or non-undefined defaults) are included.
 * @param {import('../types.js').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {import('../types.js').Datum} datum
 * @param {Record<string, any>} [defaults] per-mark default fallbacks (e.g. fill)
 * @param {number} [index] row index, passed to a derived channel's fn
 * @param {import('../types.js').Datum[]} [data] the dataset, passed to a derived fn
 * @returns {Record<string, any>}
 */
export function resolveStyle(scales: import("../types.js").ScaleMap, channels: Record<string, any>, datum: import("../types.js").Datum, defaults?: Record<string, any>, index?: number, data?: import("../types.js").Datum[]): Record<string, any>;
/**
 * The field that groups rows into series (a line, an area, a stack segment): the
 * `series` channel, else the field behind fill, stroke, then strokeDash. `series`
 * is a raw channel (never scaled), so marks list it in `Mark.rawChannels`.
 * @param {Record<string, any>} channels the mark's channel map
 * @returns {string | null}
 */
export function seriesFieldOf(channels?: Record<string, any>): string | null;
/**
 * The options every mark passes through verbatim: id, edits, table, tip, clip, motion, contains, where.
 * Spread first in a factory's returned object; a key stated after it wins.
 *
 * `table:` names the one table a mark draws. Without it the mark takes the table
 * filling its `tableRole` (`link` declares 'links'; other marks get the primary
 * table). Names go in `table:`; roles go in `tableRole` and `Edit.table`.
 * @param {any} opts the result of normalizeMarkOptions
 * @returns {{ id: any, edits: any, table: any, tip: any, clip: any, motion: any, contains: any, where: any }}
 */
export function markCommon(opts: any): {
    id: any;
    edits: any;
    table: any;
    tip: any;
    clip: any;
    motion: any;
    contains: any;
    where: any;
};
/**
 * Desugar top-level style shorthands (`fill: 'steelblue'`, `size: 9`) into
 * `channels`, and return new options with the shorthands stripped. An explicit
 * channel wins; a function becomes `{ fn }`, any other value `{ value }`. A
 * `width` / `height` / `cornerRadius` field with no `scale` becomes `scale: null` (pixels).
 *
 * `except` keeps named shorthands as top-level options, for a mark where the name
 * is chrome rather than per-datum style (an axis's `stroke` paints its spine).
 * Pass `mark` and `allow` for unknown-option diagnostics (see warnUnknownOptions).
 * @param {any} [options]
 * @param {{ except?: string[], mark?: string, allow?: string[] }} [opts]
 * @returns {any}
 */
export function normalizeMarkOptions(options?: any, { except, mark, allow }?: {
    except?: string[];
    mark?: string;
    allow?: string[];
}): any;
// ── from src/core/scales.js ─────────────────────────────────────────────────
/**
 * @param {any} scale
 * @returns {boolean}
 */
export function isBand(scale: any): boolean;
/**
 * Discrete positional scale (band or point): a category per slot, not a number
 * line. The two share every geometry rule except the half-bandwidth offset.
 * @param {any} scale
 * @returns {boolean}
 */
export function isDiscrete(scale: any): boolean;
/**
 * Thickness a band occupies (bar width/height); fallback for non-band scales.
 * @param {any} scale
 * @param {any} [fallback]
 * @returns {any}
 */
export function bandwidthOf(scale: any, fallback?: any): any;
/**
 * Leading pixel edge of a value's slot (`encode` returns a band's centre). Use
 * this instead of hand-rolling `scale(d[key])`.
 *   band  -> the category's interval start
 *   point -> the tick itself (no width to offset from)
 *   other -> encode(value), i.e. the position IS the edge
 * @param {any} scale
 * @param {any} value
 * @param {any} [fallback]
 * @returns {any}
 */
export function bandStartOf(scale: any, value: any, fallback?: any): any;
/**
 * Pixel baseline (value origin) of a value scale — where a bar starts from.
 * Uses 0 when in the domain, clamped into the range so bars never escape it.
 * A scale that cannot place 0 (log) takes the range end nearest zero.
 * With no scale on that axis (a `{ fn }`-only value channel resolves none) the
 * caller's fallback stands in, rather than a crash in `range()`.
 * @param {any} valueScale
 * @param {number} [fallback]
 * @returns {number}
 */
export function baselineOf(valueScale: any, fallback?: number): number;
// ── from src/plot/polar.js ──────────────────────────────────────────────────
/**
 * Pixel point at radius `r` and math-degrees `deg` about (cx, cy).
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number} deg
 * @returns {{ x: number, y: number }}
 */
export function polarToXY(cx: number, cy: number, r: number, deg: number): {
    x: number;
    y: number;
};
/**
 * SVG path `d` for an annular sector (or a simple arc when innerRadius is 0).
 * Outer rim from startDeg → endDeg, optional inner rim back. Used by axisRadial
 * bands and the arc (pie/donut) mark.
 * @param {number} cx
 * @param {number} cy
 * @param {number} outerRadius
 * @param {number} startDeg
 * @param {number} endDeg
 * @param {{ innerRadius?: number }} [opts]
 * @returns {string}
 */
export function arcPath(cx: number, cy: number, outerRadius: number, startDeg: number, endDeg: number, opts?: {
    innerRadius?: number;
}): string;
/**
 * SVG path `d` for a stroked arc (spine only — no pie fill).
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 * @param {number} startDeg
 * @param {number} endDeg
 * @returns {string}
 */
export function arcSpine(cx: number, cy: number, radius: number, startDeg: number, endDeg: number): string;
/**
 * Angular interval [lo, hi] in degrees for one category on an angle scale
 * (band → band edges; point → midpoints between neighbours; continuous → null).
 * @param {any} scale
 * @param {any} value
 * @returns {[number, number] | null}
 */
export function angularBand(scale: any, value: any): [number, number] | null;
// ── from src/core/measure.js ────────────────────────────────────────────────
/**
 * The rendered width of a string, in px.
 * @param {string} text
 * @param {{ fontSize?: number, fontFamily?: string, fontWeight?: string | number }} [font]
 * @returns {number}
 */
export function measureText(text: string, font?: {
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: string | number;
}): number;
/**
 * Break a string into lines that fit `maxWidth`: greedy word wrap, honouring typed
 * newlines, hard-breaking a word too long for the box. With no `maxWidth` it only
 * splits on newlines.
 *
 * @param {string} text
 * @param {{ maxWidth?: number, fontSize?: number, fontFamily?: string, fontWeight?: string | number }} [opts]
 * @returns {string[]} at least one line (possibly empty), never null
 */
export function wrapText(text: string, opts?: {
    maxWidth?: number;
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: string | number;
}): string[];
/**
 * The box a padded note of text occupies: `measureBlock` plus padding and minimums.
 * This is `sticker`'s sizing rule; use it in a `{ fn }` channel to size a mark to
 * its text the way a sticker is sized:
 *
 *   rect({ channels: { width: { fn: d => noteBox(d.label).width } } })
 *
 * Defaults match `sticker`'s; change both together.
 *
 * @param {string} text
 * @param {{ padding?: number, maxWidth?: number, minWidth?: number, minHeight?: number,
 *   fontSize?: number, fontFamily?: string, lineHeight?: number }} [opts]
 * @returns {{ block: { lines: string[], width: number, height: number, lineHeight: number }, width: number, height: number }}
 */
export function noteBox(text: string, opts?: {
    padding?: number;
    maxWidth?: number;
    minWidth?: number;
    minHeight?: number;
    fontSize?: number;
    fontFamily?: string;
    lineHeight?: number;
}): {
    block: {
        lines: string[];
        width: number;
        height: number;
        lineHeight: number;
    };
    width: number;
    height: number;
};
// ── from src/vocabulary.js ──────────────────────────────────────────────────
/** Options every mark accepts. (`constraints` belongs on the spec, not a mark.)
 *  @type {string[]} */
export const MARK_UNIVERSAL_OPTIONS: string[];
/** Top-level constant shorthands every mark desugars into channels
 *  (`fill: 'red'` -> `channels.fill = { value: 'red' }`). `size` and the text
 *  names are read by the marks themselves; `angle` is a rotation in place.
 *  @type {string[]} */
export const MARK_SHORTHANDS: string[];
/** Options every chart element accepts. `field` and `table` name what its edits write.
 *  @type {string[]} */
export const ELEMENT_UNIVERSAL_OPTIONS: string[];
/** Options every guide accepts. @type {string[]} */
export const GUIDE_UNIVERSAL_OPTIONS: string[];
/** Each mark's options beyond the universal ones and the shorthands. `…X`/`…Y`
 *  variants share their bare mark's entry.
 *  @type {Record<string, string[]>} */
export const MARK_OPTIONS: Record<string, string[]>;
/** Each chart element's options beyond the universal ones.
 *  @type {Record<string, string[]>} */
export const ELEMENT_OPTIONS: Record<string, string[]>;
/** Each guide's options beyond the universal ones.
 *  @type {Record<string, string[]>} */
export const GUIDE_OPTIONS: Record<string, string[]>;
/** The options every widget reads. `stage` is per widget: `lineCone` owns its stages.
 *  @type {string[]} */
export const WIDGET_UNIVERSAL_OPTIONS: string[];
/** Each widget's options beyond the universal ones. The seed is `value`, the range `domain`.
 *  @type {Record<string, string[]>} */
export const WIDGET_OPTIONS: Record<string, string[]>;
/** The options every edit honours: the descriptor fields the engine reads off any
 *  edit. Options only some edits read are in `EDIT_OPTIONS`; a driver's own knobs
 *  are in its `Driver.options`.
 *  @type {string[]} */
export const EDIT_UNIVERSAL_OPTIONS: string[];
/** Each edit's options beyond `EDIT_UNIVERSAL_OPTIONS`, keyed by its dotted `type`.
 *  A type with no entry is not validated.
 *  @type {Record<string, string[]>} */
export const EDIT_OPTIONS: Record<string, string[]>;
/** Constraints: the options each reads beyond `CONSTRAINT_UNIVERSAL_OPTIONS`.
 *  `field` is one name or an ordered list, and omitting it means "the column the
 *  dispatching edit writes".
 *  @type {Record<string, string[]>} */
export const CONSTRAINT_OPTIONS: Record<string, string[]>;
/** Spatial layout processes (`spec.layout`): what every layout reads, then each one's own.
 *  `where` picks the rows a layout acts on; `table` is ignored by a scoped layout.
 *  @type {string[]} */
export const LAYOUT_UNIVERSAL_OPTIONS: string[];
/** Keyed by type: a scoped layout's type is its dotted path (`network.layered`).
 *  @type {Record<string, string[]>} */
export const LAYOUT_OPTIONS: Record<string, string[]>;
/** Looks (`spec.looks`, experimental): what every look reads, then each one's own.
 *  @type {string[]} */
export const LOOK_UNIVERSAL_OPTIONS: string[];
/** @type {Record<string, string[]>} */
export const LOOK_OPTIONS: Record<string, string[]>;
/** An option key that holds factory results: the namespaces its descriptors are
 *  looked up in, and the signature of a function given in their place.
 *  `marks` and `parts` also take elements, as the engine does.
 *  @type {Record<string, { ns: string[], fn?: string[] | string }>} */
export const SPEC_SLOTS: Record<string, {
    ns: string[];
    fn?: string[] | string;
}>;
/** Every option that takes a function, by owner. An owner is a keyword's dotted
 *  path (`plot.rect`, `guides.rule`, `edit.stack.cut`), a kind (`mark`, `channel`,
 *  `axis`, `grid`, `legend`, `tip`, `outline`, `widget`) or `spec` for the top level.
 *  A function reference anywhere else is an error.
 *  @type {Record<string, Record<string, string[] | string>>} */
export const SPEC_FUNCTIONS: Record<string, Record<string, string[] | string>>;
/** A factory's leading positional parameters, by dotted path. In JSON each is a
 *  key of the descriptor: `edit.custom(fn, options)` <-> `{ "type": "custom", "fn": … }`.
 *  A `when` or `format` member listed here is called; one that is not is the value itself.
 *  @type {Record<string, string[]>} */
export const SPEC_POSITIONAL: Record<string, string[]>;
/** Keys whose value is the author's data, so `compile()` never looks inside:
 *  rows, schemas, GeoJSON, constants and themes.
 *  @type {string[]} */
export const SPEC_OPAQUE: string[];
// ── from src/json/index.js ──────────────────────────────────────────────────
export type Namespaces = {
    plot: any;
    elements: any;
    guides: any;
    looks: any;
    layout: any;
    constraints: any;
    edit: any;
    widgets: any;
    format: any;
    renderers: Record<string, new () => any>;
};
/**
 * @typedef {{ plot: any, elements: any, guides: any, looks: any, layout: any, constraints: any, edit: any,
 *   widgets: any, format: any, renderers: Record<string, new () => any> }} Namespaces
 */
/** The library's own namespaces, which `compile` resolves keywords in.
 *  @type {Namespaces} */
export const NAMESPACES: Namespaces;
// ── from src/core/format.js ─────────────────────────────────────────────────
/**
 * Resolve a format option into a `(value) => string` function.
 *   - function  → used as-is
 *   - string    → d3.format(specifier)
 *   - null or undefined → String(v) (null/undefined → '')
 */
export declare function resolveFormat(format: string | ((v: any) => string) | null | undefined): (v: any) => string;
// ── from src/edit/shared.js ─────────────────────────────────────────────────
/**
 * Does this edit act on this node? An edit with no `grabs` acts on every node.
 * @param {any} edit @param {any} node
 * @returns {boolean}
 */
export function grabsNode(edit: any, node: any): boolean;
/**
 * The node an edit acts on for a row: of the row's nodes, the one it `grabs` (a
 * stack's boundary, an area's y2 handle), a node tagged for it first. `ref`
 * narrows it to one handle (`{ channel?, side? }`).
 * @param {any[] | null | undefined} nodes the mark's built nodes
 * @param {any} edit
 * @param {number | null | undefined} row
 * @param {{ channel?: any, side?: any } | null} [ref]
 * @returns {any | null}
 */
export function nodeForRow(nodes: any[] | null | undefined, edit: any, row: number | null | undefined, ref?: {
    channel?: any;
    side?: any;
} | null): any | null;
/**
 * Normalize an edit spec into the canonical Edit descriptor the engine routes to.
 *
 * Unknown keys pass through onto the descriptor, which is how a driver reads its
 * per-edit options (`edgeInset`, `resize`, …). Canonical keys always win over a
 * raw spread value.
 * @param {any} spec
 * @returns {import('../types.js').Edit}
 */
export function makeEdit(spec: any): import("../types.js").Edit;
/**
 * Restrict an edit to one tagged handle of a multi-handle feature (an area's
 * y1/y2 edges): it `grabs` only an untagged node or one tagged `name`, and its
 * apply does nothing on another. `when` stays the author's.
 * @param {any} edit
 * @param {string} name the `channel` tag this edit owns
 * @returns {any}
 */
export function claimEdge(edit: any, name: string): any;
/**
 * A series key not already in the data, for a new line.
 *
 * With a declared domain, the first unused category (`nextCategory`, honouring
 * `open`); a closed, exhausted domain returns undefined and warns. Without one,
 * the smallest unused non-negative integer.
 * @param {any[]} data
 * @param {string | null} seriesField
 * @param {Record<string, any> | null} [schema] the table's field schema
 * @returns {any} the key, or undefined when a closed domain is exhausted
 */
export function nextSeriesKey(data: any[], seriesField: string | null, schema?: Record<string, any> | null): any;
/**
 * A category for a row an edit is minting: the first declared category no row uses.
 * When they run out:
 *   closed (default) — return undefined so the caller refuses.
 *   open — mint a placeholder name that collides with nothing, to rename later.
 *
 * @param {any[]} data
 * @param {string | null | undefined} field
 * @param {any[]} domain the field's declared/resolved domain
 * @param {{ open?: boolean, label?: string | ((n: number) => string) }} [options]
 *   `label` is the placeholder stem, or a function of the placeholder's number
 * @returns {any} the category, or undefined when a closed domain is exhausted
 */
export function nextCategory(data: any[], field: string | null | undefined, domain: any[], { open, label }?: {
    open?: boolean;
    label?: string | ((n: number) => string);
}): any;
/**
 * Mint one new datum, the core every creator builds on. Layers, later wins:
 *   1. `schemaDefaults(ctx.schema)` — every declared field at its default.
 *   2. `defaults` — the creator's non-positional seed and any extent a rect needs.
 *   3. `seed` — values already resolved (a box's four sides, a series key). Counts as placed.
 *   4. the inverted pointer, per positional channel.
 *   5. the identity key, when the table declares one (`nextCategory` placeholder).
 * Returns undefined when nothing could be placed, or when a closed key vocabulary
 * is exhausted.
 * @param {import('../types.js').EditContext} ctx
 * @param {{ defaults?: Record<string, any>, seed?: Record<string, any>, label?: string }} [opts]
 * @returns {Record<string, any> | undefined}
 */
export function mintDatum(ctx: import("../types.js").EditContext, { defaults, seed, label }?: {
    defaults?: Record<string, any>;
    seed?: Record<string, any>;
    label?: string;
}): Record<string, any> | undefined;
/**
 * The scene node an edit is acting on: `ctx.node`, which every driver that finds
 * a row passes too, else the row's node the edit grabs (a gesture sent with a row
 * and no node).
 * @param {import('../types.js').EditContext} ctx
 * @returns {any | null}
 */
export function resolveMarkNode(ctx: import("../types.js").EditContext): any | null;
/**
 * Centre of a scene node: circles / needles carry cx/cy; rects carry
 * x/y/width/height; paths may stamp cx/cy for angular edits about a pivot; a text
 * mark carries a bare x/y anchor.
 * @param {any} node
 * @returns {{ cx: number, cy: number } | null}
 */
export function markCenter(node: any): {
    cx: number;
    cy: number;
} | null;
/**
 * Map a pixel on a track [pxAt0 → pxAt1] linearly to a value in [loVal → hiVal],
 * clamped to the track. Used by `slide`. Domain-linear on purpose: the track is a
 * UI segment, not the scale's pixel range.
 * @param {number} px current pixel position on the track
 * @param {number} pxAt0 the pixel where the value is `loVal`
 * @param {number} pxAt1 the pixel where the value is `hiVal`
 * @param {any} loVal domain value at `pxAt0`
 * @param {any} hiVal domain value at `pxAt1`
 * @param {any} [scale] the channel's scale: it decides the value's type (see `lerpOnScale`)
 * @returns {any} the value, or undefined for a zero-length track
 */
export function linearInvert(px: number, pxAt0: number, pxAt1: number, loVal: any, hiVal: any, scale?: any): any;
/**
 * The discrete values a channel steps through (what `cycle` advances along): the
 * scale's domain, else the field's schema domain. Channels with `scale: null` or
 * raw channels have no scale, so the schema fallback is the normal path for them.
 * @param {import('../types.js').ResolvedChannel | null | undefined} ch
 * @param {Record<string, any> | undefined} [schema] the target table's field map
 * @returns {any[] | null}
 */
export function discreteDomain(ch: import("../types.js").ResolvedChannel | null | undefined, schema?: Record<string, any> | undefined): any[] | null;
/**
 * Invert the pointer through one channel's scale. Pass `center` for radial
 * channels (`size`, `angle`) that need a pivot.
 * @param {import('../types.js').ResolvedChannel} ch
 * @param {{ x: number, y: number }} pointer
 * @param {{ cx: number, cy: number } | null} [center]
 * @returns {any}
 */
export function invertChannel(ch: import("../types.js").ResolvedChannel, pointer: {
    x: number;
    y: number;
}, center?: {
    cx: number;
    cy: number;
} | null): any;
/**
 * Recenter a mark's pixel span on the pointer and invert both endpoints to data.
 * Used by `moveSpan` and the body zone of `brushSpan` / `brushRect`.
 *
 * The span width comes from the datum (the node is the fallback) and stays rigid
 * at the range edges; a span wider than the range pins to it. Returns a ≤ b.
 * @param {any} node the mark's current scene node (rect: x/y/width/height)
 * @param {import('../types.js').ResolvedChannel} chA
 * @param {import('../types.js').ResolvedChannel} chB
 * @param {{ x: number, y: number }} pointer
 * @param {any} [datum] the row, for the span's data-space width
 * @returns {{ a: any, b: any } | undefined}
 */
export function recenterSpan(node: any, chA: import("../types.js").ResolvedChannel, chB: import("../types.js").ResolvedChannel, pointer: {
    x: number;
    y: number;
}, datum?: any): {
    a: any;
    b: any;
} | undefined;
// ── from src/core/schema.js ─────────────────────────────────────────────────
/**
 * The starting values a minted datum gets from the dataset schema: every declared
 * field, set to its explicit `default` when given, else `null` (present but unset,
 * to be set later by an edit; a boolean's is false). Returns {} when no schema is
 * declared.
 * @param {Record<string, import('../types.js').FieldSchema> | undefined} schema
 * @returns {Record<string, any>}
 */
export function schemaDefaults(schema: Record<string, import("../types.js").FieldSchema> | undefined): Record<string, any>;
// ── from src/edit/pick.js ───────────────────────────────────────────────────
/**
 * The datum index of the nearest mark within `threshold`, or null. `series`
 * restricts the search to one line's handles.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {any} [series] restrict to marks with this `series` key
 * @returns {number | null}
 */
export function nearestMark(marks: any[], px: number, py: number, threshold: number, series?: any): number | null;
/**
 * The `series` key of the line closest to the pointer within `threshold`, or null.
 * Measured to the line's path, falling back to handle centres for a one-point series.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {{ includeLocked?: boolean }} [options] `includeLocked`: also consider
 *   locked lines (for append-only edits like anchor).
 * @returns {any | null}
 */
export function nearestSeries(marks: any[], px: number, py: number, threshold: number, options?: {
    includeLocked?: boolean;
}): any | null;
/**
 * The datum index of the nearest mark measured along one axis only (the sweep
 * target). Any datum-bearing node with a `markCenter` is eligible.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {'x' | 'y'} axis
 * @param {any} [series] restrict to marks with this `series` key (series-locked sweep)
 * @param {(mark: any) => boolean} [accept] a further filter (e.g. one edge's handles)
 * @returns {number | null}
 */
export function nearestMarkOnAxis(marks: any[], px: number, py: number, threshold: number, axis: "x" | "y", series?: any, accept?: (mark: any) => boolean): number | null;
/**
 * The snap radius for an edit: its `threshold`, else `fallback` (a driver may
 * pass a tighter default).
 * @param {import('../types.js').Edit | null | undefined} edit
 * @param {number} [fallback]
 * @returns {number}
 */
export function pickThreshold(edit: import("../types.js").Edit | null | undefined, fallback?: number): number;
// ── from src/edit/drivers/index.js ──────────────────────────────────────────
export type DriverSession = {
    get: () => any;
    set: (patch: any) => void;
    clear: () => void;
};
export type DriverPreview = {
    /**
     * the parked proposal:
     * the rows it would commit and the table they replace (which may not be the mark's).
     */
    get: () => {
        table: string;
        rows: any[];
    } | null;
    clear: () => boolean;
};
export type DriverStage = {
    get: () => number;
    set: (n: number) => void;
    next: () => void;
};
export type DriverContext = {
    feature: any;
    event: any;
    edits: import("../types.js").Edit[];
    marks: any[];
    /**
     * every row-drawing node over the feature's table (including sibling `where`-split marks)
     */
    tableMarks?: any[] | undefined;
    /**
     * true when multiple tables carry active plane selection edits
     */
    multiTableBrush?: boolean | undefined;
    data: any[];
    scales: import("../types.js").ScaleMap;
    /**
     * plot inner width in px
     */
    width?: number | undefined;
    /**
     * plot inner height in px
     */
    height?: number | undefined;
    /**
     * selected row indices in the feature's table, ascending
     */
    selected?: number[] | undefined;
    /**
     * the datum a direct gesture landed on, or null
     * for a plane gesture, where the driver resolves its own target.
     */
    index: number | null;
    session: DriverSession;
    preview: DriverPreview;
    stage: DriverStage;
    /**
     * `node` is the scene node the driver chose, handed to the edit as `ctx.node`
     */
    runEdit: (edit: import("../types.js").Edit, index: number | null, at?: {
        x: number;
        y: number;
    }, node?: any) => boolean;
    previewEdit: (edit: import("../types.js").Edit, index: number | null, node?: any) => boolean;
    reachable?: ((edit: import("../types.js").Edit, index: number | null, node?: any) => string[] | null) | undefined;
};
export type Driver = {
    name: string;
    /**
     * a capability
     * claim on an edit not addressed by pick name (never re-test `pick`)
     */
    wants?: ((edit: import("../types.js").Edit) => boolean) | undefined;
    /**
     * the session keys this driver owns; its
     * `session.clear()` nulls exactly these
     */
    sessionKeys?: string[] | undefined;
    /**
     * the per-edit knobs this driver reads off the
     * descriptor (`edgeInset`, `resize`, …); unknown-option warnings skip them
     */
    options?: string[] | undefined;
    onEvent: (ctx: DriverContext) => boolean;
    /**
     * writes a selection into its session, so its
     * edits get a catchment guide
     */
    selects?: boolean | undefined;
    /**
     * only chooses the row, so
     * `chart.control(name, index)` can run its edits on a named row directly
     */
    targetsRow?: boolean | undefined;
    /**
     * the cursor over what this driver's edits act on:
     * the node for a direct pick, the plane for any other. A session `cursor`
     * overrides it on the plane per hover
     */
    cursor?: string | undefined;
    /**
     * optional guide overlay drawn while this driver's session is active
     */
    guide?: ((info: any, edit: import("../types.js").Edit, ctx: any) => import("../types.js").FeatureNode[]) | undefined;
};
/**
 * Register a custom driver, or replace a built-in with the same `name`.
 * @param {Driver} driver
 */
export function registerDriver(driver: Driver): void;
// ── from src/ui/icons.js ────────────────────────────────────────────────────
/**
 * Register an icon under `name`, so a `ui` part takes `icon: name`. `path` is
 * SVG path data on a 16 x 16 grid, drawn as a stroke in the current colour.
 * @param {string} name
 * @param {string} path
 * @returns {void}
 */
export function registerIcon(name: string, path: string): void;
// ── from src/widgets/designs.js ─────────────────────────────────────────────
/**
 * A label centred on (x, y), wrapped to `width` when given.
 * @param {any} text @param {number} x @param {number} y
 * @param {import('../types.js').WidgetTokens} t
 * @param {{ width?: number, anchor?: 'start' | 'middle' | 'end', fill?: string,
 *   fontSize?: number, fontWeight?: number | string }} [o]
 * @returns {import('../types.js').FeatureNode}
 */
export function labelNode(text: any, x: number, y: number, t: import("../types.js").WidgetTokens, o?: {
    width?: number;
    anchor?: "start" | "middle" | "end";
    fill?: string;
    fontSize?: number;
    fontWeight?: number | string;
}): import("../types.js").FeatureNode;
/**
 * A tick, centred on (cx, cy), drawn on the accent.
 * @param {number} cx @param {number} cy @param {import('../types.js').WidgetTokens} t
 * @returns {import('../types.js').FeatureNode}
 */
export function checkNode(cx: number, cy: number, t: import("../types.js").WidgetTokens): import("../types.js").FeatureNode;
/**
 * An empty control: a radio's ring or a checkbox's square, centred on (cx, cy).
 * The answer's ink is a mark drawn over it (`answer`).
 * @param {number} cx @param {number} cy @param {'radio' | 'check'} control
 * @param {boolean} selected @param {import('../types.js').WidgetTokens} t
 * @returns {import('../types.js').FeatureNode[]}
 */
export function controlNodes(cx: number, cy: number, control: "radio" | "check", selected: boolean, t: import("../types.js").WidgetTokens): import("../types.js").FeatureNode[];
/**
 * Register a widget design under `name`, so `theme.widget.design: name` draws
 * the widgets with it. State only the parts that differ: the rest come from
 * `extends` (default `'ring'`). With `theme`, the design also registers a named
 * theme, so `theme: name` selects the design and its tokens in one word.
 * @param {string} name
 * @param {import('../types.js').WidgetDesign} design
 * @returns {void}
 */
export function registerDesign(name: string, design: import("../types.js").WidgetDesign): void;
/** The names of the registered designs. @returns {string[]} */
export function designNames(): string[];
// ── from src/core/projection.js ─────────────────────────────────────────────
/**
 * The visible window of a map: the lon and lat domains a zoom, a pan or
 * `setDomain` wrote.
 */
export type MapWindow = {
    lon: [number, number];
    lat: [number, number];
};
export type ProjectionContext = {
    apply: (p: [number, number]) => [number, number] | null;
    invert: (p: [number, number]) => [number, number] | null;
    path: (object?: any) => string | null;
    invertible: boolean;
    raw: any;
    level?: number;
    shift?: [number, number];
};
export type ProjectionOptions = {
    type?: string | Function;
    domain?: any;
    rotate?: [number, number] | [number, number, number];
    parallels?: [number, number];
    precision?: number;
    clipAngle?: number;
    inset?: number;
    insetTop?: number;
    insetRight?: number;
    insetBottom?: number;
    insetLeft?: number;
    [k: string]: any;
};
/**
 * Project a lon/lat pair through the chart projection. Returns null if missing.
 * @param {ProjectionContext | null | undefined} projection
 * @param {number} lon
 * @param {number} lat
 * @returns {{ x: number, y: number } | null}
 */
export function projectPoint(projection: ProjectionContext | null | undefined, lon: number, lat: number): {
    x: number;
    y: number;
} | null;
// ── from src/core/theme.js ──────────────────────────────────────────────────
/**
 * The theme a mark's build() sees, stamped on the scale map by the engine.
 * DEFAULT_THEME for a bare scale map (a mark tested in isolation).
 * @param {any} scales
 * @returns {import('../types.js').Theme}
 */
export function themeOf(scales: any): import("../types.js").Theme;
/**
 * A mark's default style object: its own built-in fallbacks, with any
 * `theme.marks[name]` overrides layered on top. The result is what the mark hands
 * to resolveStyle as `defaults`, so a per-datum channel still wins over both.
 * @param {any} scales
 * @param {string} name mark name, e.g. 'bar'
 * @param {Record<string, any>} fallbacks the mark's built-in defaults (may read theme tokens)
 * @returns {Record<string, any>}
 */
export function markDefaults(scales: any, name: string, fallbacks: Record<string, any>): Record<string, any>;
// ── from src/core/dev.js ────────────────────────────────────────────────────
export type WarningCode = import("../index.js").WarningCode;
export type WarningRecord = import("../index.js").WarningRecord;
/**
 * Warn once per `key`. The `[elicit] code:` prefix is added here — call sites pass the
 * message only. `info.path` is a path from the spec root; `info.at` is one inside the
 * current `warnScope`. `info.hint` replaces the code's own fix.
 * @param {WarningCode} code
 * @param {string} key dedup key; include the mark/feature so two bad marks both report
 * @param {string} message
 * @param {{ path?: string, at?: string, hint?: string }} [info]
 * @returns {void}
 */
export function warn(code: WarningCode, key: string, message: string, info?: {
    path?: string;
    at?: string;
    hint?: string;
}): void;
