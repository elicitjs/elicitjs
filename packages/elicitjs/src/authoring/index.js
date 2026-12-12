// @ts-check
// authoring/: the building blocks for writing new marks, edits, constraints and
// widgets. A grammar namespace (`plot.*`, `edit.*`, …) contains only spec keywords,
// since a JSON layer compiles its members to keywords; everything else is here.
//
//   import * as elicit from 'elicitjs';   elicit.authoring.encodeChannel(…)
//   import { encodeChannel } from 'elicitjs/authoring';

// ── Writing a mark ──────────────────────────────────────────────────────────
// Channel resolution and style. See plot/mark.js and the `Mark` interface.
export {
    // datum -> visual, through the channel's scale.
    encodeChannel,
    // an arbitrary value -> visual, for a mark that computes the points it draws.
    encodeValue,
    // the `angle` channel -> math degrees.
    encodeAngle,
    // datum -> category, the discrete-axis counterpart of encodeChannel.
    categoryOf,
    // datum -> its interval on a category axis (band, or `xOffset`/`yOffset` sub-band).
    categorySlot,
    // the standard style channels, resolved onto a scene node.
    resolveStyle,
    // the `symbol` channel -> a glyph string, and the text node that draws one.
    resolveSymbol,
    symbolNode,
    // option intake: desugar the shorthands, warn on an unknown option.
    normalizeMarkOptions,
    // the options every mark passes through verbatim.
    markCommon,
    // a handle's radius, paint and visibility (`handles: true|false|'hit'`).
    resolveHandles,
    // the xKey/yKey a mark reports back to the edit layer.
    positionalKeys, resolveValueAxis,
    // which field groups rows into a series (the line family).
    seriesFieldOf,
} from '../plot/mark.js';

// Band geometry on a discrete scale.
export {
    isBand, isDiscrete, bandwidthOf, bandStartOf, baselineOf,
} from '../core/scales.js';

// Polar geometry, for a mark drawn around a centre (arc / needle / axisRadial).
export {
    polarToXY, arcPath, arcSpine, angularBand,
} from '../plot/polar.js';

// Text measurement (one lazy context, safe under SSR). `noteBox` is `sticker`'s
// sizing rule, for sizing something else to match a note.
export { measureText, wrapText, noteBox } from '../core/measure.js';

// Option lists: every factory's vocabulary, and each chart element's.
export {
    MARK_OPTIONS, MARK_UNIVERSAL_OPTIONS, MARK_SHORTHANDS,
    ELEMENT_OPTIONS, ELEMENT_UNIVERSAL_OPTIONS,
    GUIDE_OPTIONS, GUIDE_UNIVERSAL_OPTIONS,
    EDIT_OPTIONS, EDIT_UNIVERSAL_OPTIONS, CONSTRAINT_OPTIONS,
    LAYOUT_OPTIONS, LAYOUT_UNIVERSAL_OPTIONS,
    LOOK_OPTIONS, LOOK_UNIVERSAL_OPTIONS,
    WIDGET_OPTIONS, WIDGET_UNIVERSAL_OPTIONS,
    // the JSON grammar tables `compile` reads.
    SPEC_SLOTS, SPEC_FUNCTIONS, SPEC_POSITIONAL, SPEC_OPAQUE,
} from '../vocabulary.js';
// the namespaces `compile` resolves keywords in.
export { NAMESPACES } from '../json/index.js';
// A `format` option (a function or a d3 specifier) -> a `(value) => string`.
export { resolveFormat } from '../core/format.js';

// ── Writing an edit ─────────────────────────────────────────────────────────
// An edit is a descriptor. See the `Edit` interface in types.d.ts.
export {
    // the descriptor normalizer every edit factory is built on.
    makeEdit,
    // claim an edit for one tagged handle of a multi-handle feature.
    claimEdge,
    // does an edit act on a node (its `grabs`), and which of a row's nodes it acts on.
    grabsNode, nodeForRow,
    // the single seed-and-invert core every creator builds on.
    mintDatum,
    // identity for a minted row: a fresh series key, or a fresh category.
    nextSeriesKey, nextCategory,
    // invert the pointer through one channel's scale.
    invertChannel,
    // the whole-span-move computation moveSpan and the brush drivers share.
    recenterSpan,
    // the centre of a scene node, whatever shape it is.
    markCenter,
    // the node an edit is acting on, whichever pick strategy resolved it.
    resolveMarkNode,
    // pixel -> value on an arbitrary straight track (not the scale's own range).
    linearInvert,
    // the discrete value set `cycle` steps through.
    discreteDomain,
} from '../edit/shared.js';

// A new row's starting values, from the schema.
export { schemaDefaults } from '../core/schema.js';

// Target selection and grab radius.
export { nearestMark, nearestSeries, nearestMarkOnAxis, pickThreshold } from '../edit/pick.js';

// Register a driver for a multi-event lifecycle (hover/dragstart/drag/dragend).
export { registerDriver } from '../edit/drivers/index.js';

// ── Extending the `ui` layer ────────────────────────────────────────────────
// Register an icon under a name a `ui` part takes as `icon`.
export { registerIcon } from '../ui/icons.js';

// ── Writing a widget, or a design for the built-in ones ─────────────────────
// The default widget tokens are `DEFAULT_THEME.widget`. The widgets' guides
// (`options`, `cellGrid`, …) are `guides.*`.
// A design draws every widget's parts. Register one, and name it in
// `theme.widget.design`; the node helpers draw the pieces designs share.
export { registerDesign, designNames, labelNode, checkNode, controlNodes } from '../widgets/designs.js';

// ── Chart-level services a custom mark may need ─────────────────────────────
// Project a coordinate through the chart's projection.
export { projectPoint } from '../core/projection.js';
// The theme a mark reads its default ink from.
export { themeOf, markDefaults } from '../core/theme.js';
// The one way the library talks to a spec author. Never `console.warn` directly.
export { warn } from '../core/dev.js';
