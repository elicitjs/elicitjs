---
paths:
  - "packages/elicitjs/src/plot/**"
  - "packages/elicitjs/src/widgets/**"
  - "packages/elicitjs/src/core/measure.js"
---

# Marks and glyphs

The contract is the `Mark` interface in `src/types.d.ts` (prose at the top of `src/plot/mark.js`); per-mark contracts are in `MARK_CONTRACTS.md`.

## Mark or option?

Decide by the data model, not the look. A new mark when the data model changes; an option when only geometry does. A closed region is `path({ closed: true })`, with `polygon` as its preset: still one row per vertex. `link` is a mark because its geometry joins another table. `dotStack` is a mark because one row = one token. A stacked bar is a channel (`stack`), not a mark, because one row is still one value and one rect. `barX`/`barY` are one factory.

## Adding a mark — checklist

- Factory returns a `Mark`; annotate `@returns {import('../types').Mark}`, never `any`. `build(currentData, scales, width, height)` is the one required method.
- Spread `markCommon(opts)` first in the returned object — it passes `id`/`edits`/`table`/`tip`/`clip`/`motion`/`where` through verbatim. Never return them by hand or drop one. A key stated after the spread still wins.
- `where` is applied in one place, `applyWhere` (`engine/features.js`), at assembly: it wraps `build` to drop nodes of rows not taken (as fold does) and `nodeBox` to answer null for them, and stamps `takesRow`. A mark never reads `where` itself. A series mark warns and keeps every row. Ports and boxes resolve per row (`engine/nodes.js`).
- Add options to `MARK_OPTIONS` in `src/vocabulary.js`, a `YourMarkOptions` interface in `types.d.ts`, and call `normalizeMarkOptions(options, { mark, allow: MARK_OPTIONS.yourMark })`. `mark` without `allow` disables unknown-option checks and warns. A wrong list entry gives a false positive; `check:warnings` catches that over the docs.
- Resolve position/style through `encodeChannel` / `resolveStyle` / `categoryOf` (see the scales rule).
- Set `discreteScale: 'band'` (needs an interval) or `'point'` (needs a tick). A mark that merely spans (`rule`) leaves it undefined so a `composite` can stamp one.
- Declare `requires` (`kind`, `match: 'all' | 'any'`) when the geometry needs a scale capability; `warnScaleRequirements` reports the mismatch. Declare a capability, never a scale type.
- Stamp `type: 'yourMark'`.
- Can it draw network nodes? Declare `nodeBox(row, index, rows, scales, width, height)` from the same channels `build()` reads.
- Series marks set `seriesKey`, `order`, `supportsSeries: true`.
- Orientation: answer through `resolveValueAxis` (`plot/mark.js`) with the `extent`/`single` arguments; take `orientation: 'horizontal' | 'vertical'` ('vertical' = value runs along y); export `fooX`/`fooY` as `oriented(foo, 'horizontal' | 'vertical')` (`plot/mark.js`) where there is a natural direction. Variants are spec keywords.
- Don't set `pointerEvents` to make a mark inert; the engine does it.
- A mark node's `index` is a dataset row index and nothing else: effects, hover and selection all key on it. The one exception is an element's editable node (`views: 'scale'`: a category label, its remove glyph, a legend chip's add and remove), which carries `index: 0` so direct dispatch takes it and names no row. Chrome that draws its own data (`geoBasemap`'s shapes, `geoTile`'s tiles) stamps no `index` and declares `views: 'state'`, so the state and ghost passes skip it.

## Marks are inert

- A mark never attaches its own edit, not even a manipulation-focused one. Staging goes on the edit (`edit.trend.slope({ stage: 1 })`), never on the mark.
- A mark with no direct-pick edit gets `pointerEvents: 'none'` from the engine unless it set a value itself. Load-bearing: lines draw after circles, so an inert whisker would otherwise swallow a sibling handle's drag.

## Handles

- `resolveHandles` (`plot/mark.js`) is the one source of a handle's radius (`HANDLE_DEFAULTS.size`), paint (`theme.handle`/`theme.handleStroke`) and visibility. `handleRule` is the one `handles` rule: unset = drawn where an edit reaches the row; `true | false | 'hit'` = drawn+grabbable (ink when nothing edits the mark) / neither / invisible-but-grabbable. Read it in `build()`, from `this.edits`: a composite merges edits into a part after the factory runs. Every mark that draws a handle takes `handleSize` and `handleColor`. No hard-coded radius or colour.
- A handle whose travel isn't a scale stamps `node.dm` (the descriptor `linearInvert` inverts through), which `guide: { track: true }` draws.
- A node drawn only to be grabbed is stamped `rowHandle: true`; the engine drops it where no active edit reaches the row (locked, context, or not-yet-live stage). Don't stamp nodes that are the data's ink (a point's circle, a needle): they always draw and stay out of `handleRule`. A needle is one shape, its hub included, so it takes `handleSize` (the hub's radius) but not `handles` or `handleColor`. `handleRule` returns the stamp (`handlesAreAffordance`): explicit `handles: true` on an uneditable mark draws the dots as ink.

## Spans

- A mark that takes an `x1`/`x2` (`y1`/`y2`) pair spans from one end alone: `hasSpan` says a span is declared, `spanEnds` reads both ends and puts a missing one at the baseline. Bar, rect, tick, area, curve and rule use them; don't restate the rule in a mark. `resolveValueAxis` picks the axis from the half pair.

## Counting marks (`waffle`, `dotStack`)

- Orientation comes from the channel map at factory time (`channels.y && !channels.x`), never from the scales in `build()` — `Mark.countAxis` sets the count scale's range before any build runs, and both must read the same value.
- `waffle` binds `count`; `unit` is the exchange rate (warn when the domain is not a whole number of units). `dotStack` binds nothing — one row = one token; `resolveScales` synthesises the scale from `countPitch` (`2r + gap`). Two marks because two data models.
- The count axis is opt-in (`axes: { count: true }`), built through `axis()` directly with its direction in its anchor (`axisX`/`axisY` would overwrite `channel`).

## Stacks

- `plot/stack.js` is the one stack structure for stacked bars and pies: `groupByPosition` (the encoding is the grouping — no `groupBy` option anywhere), `stackOrder`/`orderMembers` (the order), `stackLayout` (shares and bounds in data units), `stackDescriptor`.
- The `stack` channel (raw, categorical or ordinal) names each part and sets its order: the schema domain, else first appearance. On `bar` binding it is what stacks; `arc` always stacks and reads it only for order. Never infer the stack field from `fill`/`series`.
- `edit.stack.cut` writes the new part's category into the `stack` field and refuses (warns) without one. It picks a category that sorts next to the cut part, so the parts don't reorder.
- The mark stamps `node.stack`; `edit.stack.{cut,edge,merge}` invert through it. `geometry` is pure data (`{ kind: 'linear', axis }` / `{ kind: 'angular', … }`), never a closure; edits re-derive magnitudes from live `ctx.data` each tick. The pointer → cumulative inversion is a table keyed by `kind`.
- Totals are preserved by arithmetic; don't use `maintainSum` (it sums the whole dataset).

## Text

- Measurement lives only in `core/measure.js`, with the 2D context created lazily behind `typeof document` (the docs site server-renders, and `check:warnings` can't see a server-side crash).
- A wrapped label is one node with `lines[]` + `lineHeight`; `text` stays the whole string. Never one node per line.
- A mark that also draws a label must not hand its whole channel map to it — split channels by what the paint means (`sticker` splits box from label).
- When a sticker pins a width, the wrap width is the box's own width.

## Shapes

- `plot.shape` draws one path per row from the `symbol` channel (d3 shape names or SVG path strings; the shorthand sets one shape or a function of the row). There is no `path` option. `plot/shapes.js` keeps unit form; `placeShape` bakes size, angle and position into `d`, plus an outline `points` polygon (`polygon: true`) and `cx`/`cy`. No `angle` on the node; never `d` without `points`. Declares `nodeBox`. `point` draws `symbol` as text and warns if it resolves to a path.

## Tracks

- `plot.track` draws a value as a length along a route (`plot/track.js`, geometry in `plot/trackGeometry.js`). The `length` channel's range is `[0, 1]` (`channelRange`): the fraction of the route's readable length. Rows share a scale only when their routes are the same length; that is the author's route, not a mark option.
- Each `M` in `path` starts a lane. Only lanes count; `join` (`'round' | 'straight' | 'none'`) draws between them and holds no value. `path` is in pixels unless x, y or size is bound, then unit form placed by `placeShape`.
- Each row emits a `hit` path over the whole route and the bar. All hit paths go beneath all bars, since routes can run under other rows. Both nodes stamp `node.track` (`{ lanes, total, slack }`, plain data).
- An absolute `move` on `length` inverts through `node.track` (`invertAlongTrack` in `edit/shared.js`): the nearest point, followed from the row's current value so a drag doesn't jump to a lane that only passes close by. `slide` needs nothing (it interpolates the domain).
- `move()` on `length` is relative unless it says `mode: 'absolute'`: the `move` driver builds a walk of the route at dragstart (lanes and joins, `walkOfTrack`), and each tick walks the grabbed point locally after the pointer (`followWalk`), never jumping. During a drag the walk runs on past both ends in a straight line, so a grab offset never stops the bar short of 0 or full. The value moves by the readable length walked (`walkedAlongTrack`).
- `guide: { track: true }` on the edit draws the whole route beneath the bar (`trackGuide` in `edit/guide.js`): the bar's ink and width at low opacity, a `background` node, unless the author restyles the part.
- `motion: true` eases a track's bar by `node.reach` (px along the route); `carry.js` redraws `d` with `barOfTrack`. The one exception to "the grabbed row is never eased": a bar in the hand fills along its route.

## Glyphs (`composite`)

- Prefer a `composite` of ordinary marks over one clever mark. Each handle is its own feature, so a drag on one doesn't touch another. Only when several handles must live on one feature over one datum (derived positions: `trend`, `area` edges) use the node `channel` tag, arbitrated with `claimEdge(edit, name)` from `edit/shared.js` — never a hand-written `when` on `ctx.node.channel` (a plane/probe edit has no node, and that guard would kill it).
- Box mode: a part that states a channel in local units (`frame: -0.4` or `scale: 'frame'`) puts the composite in box mode; the composite's own `x`/`y`/`size` then define a per-row box and local parts sit at its origin by default. The discriminator is `frameSpecOf` over the parts — never a channel the composite declares (plain glyphs set `x`/`y` on the composite so parts inherit them).
- A local channel is a real invertible scale (`createFrameScale`), stamped as `node.frame` so the universal edits invert through it. `'frame'` is a channel-side marker only; `resolveScales` skips it before `bucketOf`. Never compute glyph-local pixels from a radius and reverse them in an edit.
- The box draws one invisible `hit: true` circle per row beneath the parts, so an edit on the composite's `x`/`y`/`size` can grab the whole glyph. It sets `pointerEvents` only when grabbable.
- A glyph paints as one object: `composite` stamps a `glyph` key and `paintOrder` (`core/scene.js`) orders by row, then part. Paint only — dispatch, picking, ghosting stay per feature. The box stays at the bottom of the group.
- `ports` on a composite go to one feature (the box in box mode, else the first part declaring `nodeBox`). The universal `contains` option sugar is forwarded there too, and spatial layouts (`spec.layout`) space and fit the glyph as a whole: the union of every part's box over the row (`extentRule` in `engine/nodes.js`).
- `clip`, `motion` and `where` on a composite are stamped on every part that states none, so a preset must forward all three.
- Presets (`node`, `sticker`, `face`) only compose ordinary marks; they offer nothing plain marks can't and read no schema. There is no `edit.face.*`.

## Images

- Pictures follow CSS. The `image` channel is a shape's background-image; `src` is `plot.image`'s <img>. Both are raw URLs (`rawChannel`), never scaled. Their settings are channel params, not mark options: `fit` (object-fit values; default `cover` on `image`, `contain` on `src`), `position` (CSS keywords and percentages), and on `image` only, `repeat`. `imageSettings` reads and checks them; `resolveImage(channels, name, …)` stamps `node.fillImage`.
- A mark that draws a picture channel lists it in `rawChannels`; that is the declaration `warnImageSupport` (`core/guards.js`) reads. No separate flag.
- `fillImage` replaces the fill, like `fillGradient`; an effect's fill still wins. The box is the node's own (`fillBox` in `renderers/shared.js`): a path needs outline `points`, which is why `arc` has no image.
- `plot.image` is a rect node with `fillImage`, so it picks, outlines and eases as a rect.

## Typable surfaces

- `editText` declares `inline: true`; the engine flags nodes of a feature carrying it as `node.editText`, and renderers route dblclick by that flag. Never let a mark decide (`hasEditText`) or branch on `e.type === 'editText'`.
- Put `editText` on the shape you grab (a sticker's rect), not its label — a text node's hit disc sits dead centre and would eat the drag.
- The editor opens with the column's value: the tagging pass stamps `node.editValue`; `node.text` wins where both exist. Single-line opens selected; multiline places the caret.
- A typable node with no box (a path) must state `editBox`. A box whose text sits at one side states `editBox.textAnchor` (a legend chip's rename is typed over its label).
- The editor stands in for the text it replaces: the node itself if it is text, else the inert text of the same row in the same glyph (`node.glyph`) or mark. It takes that text's font, colour and place, hides it while open, and grows as you type.
