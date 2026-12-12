# `authoring.*` exports: decision list (D8)

## Phase 6 decision, 11 December 2026

The authoring kit now exports **77 runtime names**. The 41 helpers marked
**drop** below remain internal to the library. This breaks direct imports from
`elicitjs/authoring` and calls through the root or bundled `authoring` namespace.
The [changelog](packages/elicitjs/CHANGELOG.md#unreleased) lists every removal,
the seven associated TypeScript types and migration options.

The decision keeps 44 established helpers and metadata exports plus the 33
helpers documented in `/authoring#helpers`. The MCP catalog and widget recipes
read the grammar metadata. The square example uses `positionalKeys` and forwards
row indices and data to derived channels.

Use the chart's public hit query for picking, `categorySlot` for grouped bands
and `projectPoint` with the chart projection for geographic marks. Custom
geometry, sampling, grouping and validation can live with the extension.
The packed consumer check compares all three entry points and verifies that
representative internal names are absent from JavaScript and TypeScript.

The counts in the original inventory describe the 8 December search. A follow-up
scan of docs, browser checks, scripts, the skill and MCP source found no calls
through the public kit to the 41 removed helpers. Internal tests can still import
the implementation modules. External applications may need to migrate.

## Original inventory, 8 December 2026

Recomputed on `fix/audit-decisions` after the seven unused names were dropped.

### How usage was counted

A script (`scratchpad/usage.mjs`) took every name `src/authoring/index.js` re-exports and searched for
it as a whole word in `packages/elicitjs/test`, `packages/elicitjs/scripts`, root `scripts`,
`packages/elicitjs/browser`, `apps/docs` (pages, examples, `api.tsx`, `lib`, generators and
`explorations`), `packages/mcp` and `packages/elicitjs/skills`. It skipped `node_modules`, `.next*`, `out`,
`dist`, the vendored library bundles in `apps/docs/explorations/*/vendor/`, and generated files
(`authoring/index.d.ts`, `*.generated.*`, `spec.schema.json`, `references/warnings.md`, the MCP index).
I then read each hit and threw out the ones that are not a use of the export:

- `warn`: the English word only. No test, docs page or MCP file imports it.
- `measureText`: a canvas stub's `ctx.measureText` (a renderer test, the MCP runtime).
- `categorySlot`, `resolveStyle`, `markCommon`, `encodeChannel`: some hits are comments only (the last three also have real docs uses).
- `resolveHandles`: `test/allow-lists.test.js` matches the call's text in the library source; it does not call the export.
- `resolveFormat`: `test/json-compile.test.js` asserts that it is *not* in `format`.
- `valueAt`, `sampleLines`: a parameter and a local variable with the same name.
- `mintDatum` appeared in prose about the creation tutorial. The authoring kit exports it.

**Result:** there were 125 exports; 59 are used outside `src` and 66 are not. Of the 66, the seven
below are removed now and **59 remain for decision**. The audit counted 53 (46 left after the seven).
My count is stricter: comments, prose, matching on library source text, and
same-named locals do not count.

**Note on test uses:** most tests import from the source file (`../src/edit/pick.js`), not
through `authoring`. Dropping such an export does not touch the test. Examples of tests that do go through the barrel include `resolveValueAxis`,
`designNames`, `registerDesign`, `registerDriver` and `registerIcon`.

Already removed (D8 part 1): `invertPoint`, `AXIS_CHROME`, `isWebMercator`, `DEFAULT_PICK_THRESHOLD`,
`STANDARD_STYLE_CHANNELS`, `degToRad`, `paramChannels`.

Recommendations:
- **keep and document**: an author writing a custom mark, edit, driver, guide or constraint needs it, and `apps/docs/app/authoring` should show it.
- **keep**: already documented, or used by a docs example or the MCP.
- **drop**: an internal detail nobody can use without reading the source.

Totals. For the 59 used nowhere: keep and document 27, drop 32. For the 59 used somewhere: keep 44;
keep and document 6 (used only by a test, an exploration or an example scope: `bandwidthOf`, `baselineOf`,
`resolveValueAxis`, `nextCategory`, `wrapText`, `noteBox`); drop 9 (used only by tests that import the
source file: `slotOf`, `slotWidthOf`, `LINK_SHAPES`, `stackOrder`, `distanceToMark`, `hitTest`,
`createProjection`, `tileCover`, `tileUrl`). Phase 6 applied all 41 removals.

---

## Encoding a datum (scales and channels)

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `encodeChannel` | Maps a datum through one channel's scale to a visual value. | docs: authoring page, `api.tsx`, example a-custom-square-mark; `/api` page | **keep**: the core of a custom mark. |
| `encodeValue` | Encodes an arbitrary value, not a row's, through a channel's scale. | nowhere | **keep and document**: a mark that computes its own points (a fitted curve) needs it. |
| `encodeAngle` | Resolves the `angle` channel to math degrees. | docs: authoring `api.tsx` | **keep**. |
| `categoryOf` | A datum's category on a band or point axis. | nowhere | **keep and document**: the counterpart of `encodeChannel` for a category axis, and the rules require it. |
| `categorySlot` | The pixel interval a datum takes on a category axis, offsets included. | nowhere (a comment in `test/offset.test.js`) | **keep and document**: a band mark that honours `xOffset`/`yOffset` needs it. |
| `positionalKeys` | The `xKey`/`yKey` a mark reports to edits and constraints. | custom square example | **keep and document**: the `Mark` contract (`xKey`, in `api.tsx`) asks for these, and the rules say to take them from here. |
| `resolveValueAxis` | Which axis a directional mark's value runs along. | test: orientation (through `authoring`) | **keep and document**: a custom directional mark answers orientation the library's way. |
| `orientationOf` | Turns `'x'`/`'y'` into `'horizontal'`/`'vertical'`. | nowhere | **drop**: a one-line ternary. |
| `seriesFieldOf` | The field that groups rows into series. | nowhere | **keep and document**: a custom line-family mark needs the same series rule as `line`. |

## Band and slot geometry

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `isBand` | Is this scale a band scale. | nowhere | **keep and document**: the rules tell a mark to read this, not `scale.type`. |
| `isDiscrete` | Is this scale band or point. | nowhere | **keep and document**: same reason. |
| `bandwidthOf` | A band's thickness, with a fallback for other scales. | explorations gallery only | **keep and document**: any bar-like custom mark needs it. |
| `bandStartOf` | The leading pixel edge of a value's slot. | nowhere | **keep and document**: pairs with `bandwidthOf`. |
| `baselineOf` | The pixel a value bar starts from (0, clamped). | test: audit-pass-core (by path) | **keep and document**: a bar-like mark needs it. |
| `bandSpan` | A category's interval, or the whole axis. | nowhere | **drop**: only `tick` uses it; `categorySlot` covers the author's case. |
| `rangeExtent` | The min and max of a scale's range. | nowhere | **drop**: two lines over `scale.range()`. |
| `slotOf` | One category's pixel interval on a discrete axis. | test: offset (by path) | **drop**: `categorySlot` is the author's entry point and is built on it. |
| `slotWidthOf` | One category's slot width on a discrete axis. | test: offset (by path) | **drop**: same reason. |
| `offsetScaleOf` | The offset scale nested inside an axis for a mark. | nowhere | **drop**: `categorySlot` handles offsets. |

## Building a mark: options, style, handles, theme, warnings

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `normalizeMarkOptions` | Turns style shorthands into channels and warns on unknown options. | docs: authoring page, `api.tsx`, a-custom-square-mark; needle example | **keep**. |
| `markCommon` | The options every mark passes through unchanged. | docs: authoring page, a-custom-square-mark; needle example | **keep**. |
| `resolveStyle` | Resolves the style channels onto a scene node. | docs: authoring page, `api.tsx`, a-custom-square-mark; needle example | **keep**. |
| `resolveSymbol` | A datum's glyph string from the `symbol` channel. | nowhere | **keep and document**: a custom mark that honours `symbol`. |
| `symbolNode` | Builds the text node that draws a glyph. | nowhere | **keep and document**: pairs with `resolveSymbol`. |
| `resolveHandles` | A handle's radius, paint and visibility from `handles` / `handleSize` / `handleColor`. | nowhere (a text match in a test) | **keep and document**: the rules require every mark that draws a handle to use it. |
| `HANDLE_DEFAULTS` | The default handle radius. | nowhere | **drop**: `resolveHandles` returns the radius. |
| `warnUnknownElementOptions` | The unknown-option check for a chart element. | nowhere | **drop**: there is no custom element to write, and no docs for one. |
| `themeOf` | The theme a mark's `build` sees. | nowhere | **keep and document**: a custom mark takes its default ink from it. |
| `markDefaults` | A mark's default style with `theme.marks[name]` layered on. | nowhere | **keep and document**: what a custom mark passes to `resolveStyle` as defaults. |
| `warn` | The library's one way to report a problem to the spec author. | nowhere (the `authoring` warning code points to /authoring) | **keep and document**: "no silent degradation" applies to custom marks too, and the `authoring` warning code sends readers to this guide. |

## Polar geometry

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `polarToXY` | The pixel point at a radius and angle about a centre. | nowhere (the needle gauge example now draws its fill with `track`) | **keep**. |
| `arcPath` | The SVG path for an annular sector. | nowhere (the needle gauge example now draws its fill with `track`) | **keep**. |
| `arcSpine` | The SVG path for a stroked arc, no fill. | nowhere | **keep and document**: the stroked sibling of `arcPath`, for a custom dial. |
| `angularBand` | One category's angular interval on an angle scale. | nowhere | **keep and document**: `categorySlot`'s counterpart for a custom radial mark on categories. |
| `arcSpan` | Reads a needle's or axisRadial's `arc` / `start` / `end` options. | nowhere | **drop**: option parsing for two built-in marks. |
| `needleTriangle` | The needle's tapered triangle. | nowhere | **drop**: the needle mark's own shape. |

## Parametric lines (`trend`, `trendBand`)

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `readParams` | Reads one row's intercept, slope and their bounds. | nowhere | **drop**: tied to `trend`'s channel shape. |
| `anchorsOf` | The two x positions a trend's handles use. | nowhere | **drop**: `trend`'s handle placement. |
| `valueAt` | `a + b·x` for a param row. | nowhere | **drop**: one line. |
| `lineSegment` | The line `y = a + b·x` clipped to the plot. | nowhere | **drop**: only useful with the param rows above. |
| `envelopePolygon` | The envelope polygon of a line family. | nowhere | **drop**: `trendBand`'s geometry. |
| `nestedEnvelopes` | Nested envelopes for a shaded band. | nowhere | **drop**: `trendBand`'s geometry. |
| `sampleLines` | Draws sample lines from a line family. | nowhere | **drop**: `trendBand`'s `samples` option. |

## Links and curves

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `LINK_SHAPES` | The table of connector shapes `link` draws. | tests: audit-pass-net, linkRouter, turned-boxes (all by path) | **drop**. The comment says "a new connector shape is a row here", but the only way to add one is to change this object, and `LINK_CURVES` (the names that warnings and types list) is fixed at import. If the owner wants custom link shapes, that needs a register function, which is a new name. |
| `sampleQuadratic` | Samples a quadratic Bézier into a polyline. | nowhere | **drop**: only there for `LINK_SHAPES` rows; goes with it. |
| `sampleCubic` | Samples a cubic Bézier into a polyline. | nowhere | **drop**: same reason. |

## Stacks

All six together or none: they are one structure, and a custom stacked mark that `edit.stack.*`
can edit would need every one of them.

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `groupByPosition` | Which rows form one stack group. | nowhere | **drop** (with the set): bar and arc cover stacking, and no docs page shows a custom stacked mark. |
| `stackFieldOf` | The `stack` channel's field. | nowhere | **drop** (with the set). |
| `stackOrder` | The stack field's category order. | test: stack-channel (by path) | **drop** (with the set). |
| `orderMembers` | Sorts a group's rows by stack order. | nowhere | **drop** (with the set). |
| `stackLayout` | One group's shares and running bounds. | nowhere | **drop** (with the set). |
| `stackDescriptor` | What a segment node stamps so `edit.stack.*` can invert it. | nowhere | **drop** (with the set). |

## Text

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `measureText` | A string's rendered width in px. | nowhere (canvas stubs only) | **keep and document**: a custom mark or guide that sizes a label. The public-api rule names it as authoring. |
| `wrapText` | Word-wraps a string to a width. | explorations gallery (a tip `text` function) | **keep and document**: same use. |
| `noteBox` | The box `sticker` sizes a note to. | docs example scope (`apps/docs/lib/elicitScope.ts`), MCP scope (`packages/mcp/src/scope.js`), explorations | **keep and document**: both example scopes expose it. |

## Option lists and the JSON grammar

The MCP reads every one of these through `E.authoring` (`packages/mcp/src/catalog.js`). A package
may not import another by path, so these must stay exported.

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `MARK_OPTIONS` | Each mark's option names. | tests, `check-exports`, `gen-spec-schema`, docs `gen-api-index`, MCP | **keep**. |
| `MARK_UNIVERSAL_OPTIONS` | Options every mark takes. | same | **keep**. |
| `MARK_SHORTHANDS` | Style names that become channels. | tests, scripts, MCP | **keep**. |
| `ELEMENT_OPTIONS` | Each chart element's option names. | tests, scripts, docs generator, MCP | **keep**. |
| `ELEMENT_UNIVERSAL_OPTIONS` | Options every element takes. | scripts, docs generator, MCP | **keep**. |
| `GUIDE_OPTIONS` | Each guide's option names. | tests, scripts, docs generator, MCP | **keep**. |
| `GUIDE_UNIVERSAL_OPTIONS` | Options every guide takes. | tests, scripts, docs generator, MCP | **keep**. |
| `EDIT_OPTIONS` | Each edit's option names, by dotted type. | tests, scripts, docs generator, MCP | **keep**. |
| `EDIT_UNIVERSAL_OPTIONS` | The descriptor fields every edit takes. | tests, scripts, docs generator, MCP | **keep**. |
| `CONSTRAINT_OPTIONS` | Each constraint's option names. | tests, scripts, docs generator, MCP | **keep**. |
| `LAYOUT_OPTIONS` | Each layout's option names. | tests, scripts, docs generator, MCP | **keep**. |
| `LAYOUT_UNIVERSAL_OPTIONS` | Options every layout takes. | tests, scripts, docs generator, MCP | **keep**. |
| `LOOK_OPTIONS` | Each look's option names. | tests, scripts, docs generator, MCP | **keep**. |
| `LOOK_UNIVERSAL_OPTIONS` | Options every look takes. | tests, scripts, docs generator, MCP | **keep**. |
| `WIDGET_OPTIONS` | Each widget's option names. | tests, scripts, MCP (catalog, recipes, README) | **keep**. |
| `WIDGET_UNIVERSAL_OPTIONS` | Options every widget takes. | tests, scripts, MCP | **keep**. |
| `SPEC_SLOTS` | Options that hold another factory's result. | tests, scripts, docs `gen-json-api`, MCP | **keep**. |
| `SPEC_FUNCTIONS` | Options that take a function. | same | **keep**. |
| `SPEC_POSITIONAL` | Positional factory arguments in JSON. | same | **keep**. |
| `SPEC_OPAQUE` | Options that hold the author's data, passed through as is. | scripts, MCP | **keep**. |
| `NAMESPACES` | The namespaces `compile` resolves keywords in. | tests, scripts, docs generator, MCP | **keep**. |
| `resolveFormat` | Turns a `format` option (function or d3 specifier) into a formatter. | packed consumer fixture | **keep and document**: a custom guide or mark that takes `format` should read it the library's way. |

## Writing an edit

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `makeEdit` | Builds the edit descriptor every edit is made from. | docs: authoring page, examples, `api.tsx`; editing `api.tsx`; `/api` page | **keep**. |
| `invertChannel` | Inverts the pointer through one channel's scale. | docs: authoring page, `api.tsx`, example snap-drag | **keep**. |
| `recenterSpan` | Recentres a pixel span on the pointer and inverts both ends. | docs: authoring page, `api.tsx` | **keep**. |
| `markCenter` | The centre of a scene node, whatever its shape. | docs: authoring page, `api.tsx` | **keep**. |
| `schemaDefaults` | A new row's starting values from the schema. | docs: authoring page, `api.tsx`; test (by path) | **keep**. |
| `nextSeriesKey` | A series key not yet in the data. | docs: authoring page; test (by path) | **keep**. |
| `nextCategory` | The first declared category no row uses. | test: series-keys (by path) | **keep and document**: a custom creator on a category field needs it; documented next to `nextSeriesKey`. |
| `mintDatum` | Mints one new row: schema defaults, then `defaults`, then the inverted pointer. | authoring guide | **keep and document**: the core every creator is built on. A custom create edit needs it. |
| `claimEdge` | Keeps an edit to one tagged handle of a multi-handle feature. | nowhere | **keep and document**: the authoring page's "Glyphs" section tells readers to "use `node.channel` with a `when` guard", which the marks rule forbids (a plane or probe edit has no node). It should point to `claimEdge`. |
| `grabsNode` | Does this edit act on this node. | nowhere | **keep and document**: a custom driver that picks a node must respect `grabs`. |
| `nodeForRow` | The node an edit acts on for a row. | nowhere | **keep and document**: a custom driver going from a row to the node to pass to `runEdit`. |
| `resolveMarkNode` | The node an edit is acting on: `ctx.node`, else the row's grabbed node. | nowhere | **keep and document**: a custom edit that reads node geometry keeps working under `chart.control`. |
| `linearInvert` | A pixel on a straight track turned into a value. | nowhere | **keep and document**: a custom slide-like edit along a node's track (`node.dm`). |
| `discreteDomain` | The values a discrete channel steps through. | nowhere | **keep and document**: the edits rule says a discrete edit reads its domain from here. |
| `channelDomain` | A channel's `[lo, hi]` domain, falling back to `[0, 1]`. | nowhere | **drop**: reads an internal `domainConfig`; constraints clamp writes anyway. |
| `acceptPick` | Drops a `pick` an edit factory cannot honour, and warns. | nowhere | **drop**: vets options inside the built-in factories. A custom edit author sets their own pick. |
| `acceptGesture` | Drops a `gesture` an edit factory cannot honour, and warns. | nowhere | **drop**: same reason. |
| `PICKS` | The pick sets `acceptPick` checks against. | nowhere | **drop**: goes with `acceptPick`. |
| `STEP_GESTURES` | The gestures a click edit may take. | nowhere | **drop**: goes with `acceptGesture`. |
| `andWhen` | Combines an edit's own guard with the author's `when`. | nowhere | **drop**: one line. |
| `nudgeTarget` | Where one keyboard step moves the pointer. | nowhere | **drop**: the engine's keyboard step; a custom edit gets it for free. |

## Picking and drivers

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `registerDriver` | Registers a custom driver. | docs: authoring page, example, `api.tsx`; editing `api.tsx`; `/api` page; test | **keep**. |
| `nearestMark` | The nearest mark's row index within a threshold. | docs: authoring page, `api.tsx`, example click-nearest-driver | **keep**. |
| `nearestSeries` | The nearest line's series key. | docs: authoring page | **keep**. |
| `nearestMarkOnAxis` | The nearest mark measured along one axis. | docs: authoring page; test (by path) | **keep**. |
| `pickThreshold` | An edit's snap radius: its `threshold`, else a fallback. | nowhere | **keep and document**: a custom driver's grab radius. The click-nearest-driver example hard-codes `48` instead. |
| `distanceToMark` | Distance from the pointer to one node, by node type. | tests (by path) | **drop**: `nearestMark` and its siblings are the author's entry point. |
| `hitTest` | The topmost editable node under the pointer, for canvas. | tests (by path) | **drop**: renderers are not pluggable; the canvas renderer is its only user. |
| `edgeInsetOf` | The width of a brush's edge zone. | nowhere | **drop**: only the brush drivers read it. |

## UI and widgets

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `registerIcon` | Registers an icon a `ui` part can name. | docs: ui page, `api.tsx`; tests | **keep**. |
| `registerDesign` | Registers a widget design. | docs: widgets page, example, `api.tsx`; authoring page; test | **keep**. |
| `designNames` | The names of the registered designs. | docs: widgets `api.tsx`; test (through `authoring`) | **keep**. |
| `labelNode` | A design's label node. | docs: widgets page, example, `api.tsx` | **keep**. |
| `checkNode` | A design's tick node. | docs: widgets page, `api.tsx` | **keep**. |
| `controlNodes` | A design's empty radio or checkbox. | docs: widgets page, `api.tsx` | **keep**. |
| `widgetLook` | A widget's tokens, design and theme. | nowhere | **drop**: there is no `widgets.custom`, so nothing outside the built-in widgets can use it. |

## Maps

| Name | What it is | Used outside `src` | Recommendation |
| --- | --- | --- | --- |
| `projectPoint` | Projects a lon/lat pair through the chart's projection. | nowhere | **keep and document**: a custom geo mark places rows with it (`ctx.projection`). |
| `projectBounds` | The pixel box of a lon/lat box. | nowhere | **drop**: only the geo box mark uses it; an author can project the corners with `projectPoint`. |
| `createProjection` | Builds the chart's projection from `spec.projection`. | tests (by path) | **drop**: the engine builds it; an author receives it. |
| `tileCover` | The tiles covering the plot, with their placement. | test (by path) | **drop**: `geoTile`'s internals. |
| `tileUrl` | Fills in a tile URL template. | test (by path) | **drop**: `geoTile`'s internals. |
