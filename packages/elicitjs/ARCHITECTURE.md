# ElicitJS — Architecture

**This document is a summary of the architecture of the library.** It describes how ElicitJS is
layered, what each layer owns, and the invariants that hold the design together. For installation
and a first example, see [README.md](README.md). For the full public API with live, editable
examples, see [elicitjs.github.io](https://elicitjs.github.io/) (source in `apps/docs` at the repo root).

ElicitJS is decoupled from any single rendering framework. It maintains an internal abstract
**scene graph** of shapes to draw, which a pluggable renderer (the default is D3/SVG) translates
into pixels.

---

## The core idea: an edit is the inverse of encoding

At the factory boundary, `fieldChannels` expands strings inside `channels` to `{ field }` before applying defaults. Style options on the mark retain their literal meaning. The schema expands measurement names, numeric pairs and string lists before resolving domains and references. Neither step inspects rows. The recorder preserves both spellings and converts short `move` calls to ordinary JSON edit descriptors.

Every mark reads a **channel** surface: a channel is a constant (`fill: "red"`) or a data field through a scale (`y: { field: "n" }`). Encoding maps **data → visual**. An **edit** attached to a channel maps a **gesture → data**, back through the *same* scale. That symmetry is the whole model:

```javascript
schema: { n: { type: "quantitative", domain: [0, 100] } }   // what n IS
y: { field: "n", edit: move() }
//   ── encode: n → pixel ──┘  └─ edit: drag pixel → n
```

This is also why the channel map is called `channels` rather than Vega-Lite's
`encoding`. A channel here is **bidirectional**: it encodes data → visual *and* it
carries the edit that maps a gesture → data back through the same scale.
`encoding` would name only half of what the map does. The inner forms are
Vega-Lite's exactly — `{field}`, `{value}`, `{datum}` — so the object is familiar
even though the key differs.

Note what the channel does *not* carry. A field's **data type** and its **domain** describe the data, not one mark's view of it, so they are declared once on the spec's `schema`. The **scale** is then derived: a categorical field on a bar's x is a band (a bar needs the interval), on a dot's x it is a point (a dot wants the tick). Name a scale explicitly only when you want something else — `scale: "log"`, `scale: { type: "symlog" }` (log-like, but it spans zero and negatives, which `log` cannot), `scale: { type: "sqrt", range: [4, 20] }`, or a live `d3.scaleBand().padding(0.3)`, which is adopted as you built it. For a colour channel, set the palette with `scale: { scheme: "tableau10" }` (categorical) or `scale: { scheme: "RdBu" }` (a ColorBrewer diverging / sequential set — discrete for ordinal domains, a two-stop ramp for continuous; add `reverse: true` to flip direction), or a raw `scale: { range: [...] }`. For a value read against a reference — a difference, an error, a surprise — `scale: { type: "diverging", pivot: 0 }` gives each side of the pivot its own half of the ramp, so the pivot keeps the neutral colour even on a lopsided domain like `[-2, 10]` (one ramp stretched across both halves would put "neutral" at 4). The **`symbol`** channel is the same idea for glyphs: a category → an emoji / unicode shape through an ordinal scale, so any shape mark (`point`, `dotStack`, `waffle`) can draw a glyph in place of its circle/rect. Give it glyphs with `scale: { range: ["😢","😐","😊"] }` or a named `scale: { scheme: "faces" }`; edit the underlying category with `cycle()` / `legend()`.

---

## The three kinds of feature

Everything the engine builds is a **feature**, and every feature declares what it
*views*. That one word (`views`) is the whole taxonomy:

| `views` | Public name | Spec key | One node per | Its channels name | Writes |
|---|---|---|---|---|---|
| `'data'` | **mark** — `plot.*` | `marks` | a row | columns of a table | rows |
| `'scale'` | **element** — `elements.*` | `elements` | a tick / swatch | *(a singular `channel`)* | the schema's domain |
| `'state'` | **guide** — `guides.*` | `guides` | a derived statement | expressions over chart state | **nothing** |

> A **mark** draws the data. An **element** draws a scale. A **guide** draws the
> rule and the state — what the interaction is doing, what it is allowed to do,
> and what is left to do.

All three share one `build(rows, scales, width, height, ctx)` signature, so they
differ in what they *mean*, never in how the engine calls them.

**Why a guide is not just a derived mark.** Being derived is not the
discriminator — a mark channel can already be derived (`{ fn }`). The
discriminators are **arity** and **writability**:

- a `{ fn }` channel is per-**row**, and its mark may still carry an `edit`;
- a guide's expressions are per-**chart**, and it can never carry one.

So a guide has no `table`, no channel map, no `edits` and no row — by
construction, not by convention. That is what makes read-only a property of the
kind rather than a discipline the author has to keep.

The category earns its own namespace because the things a reader needs while
forming a belief are all of this shape: how many tokens are left
(`guides.remaining`), where a running sum would land against its target, how far a
drag may still go (an edit's `guide`), what range is acceptable (`guides.region`).
Guides reach the scene from three places, all producing the same shape:
`spec.guides` (the author declares one), `Constraint.guide` (a rule draws its own
bound), and `Edit.guide` (an edit draws its own catchment or track).

---

## The public surface: grammar vs authoring kit

Each namespace holds exactly one kind of thing, so its members *are* the grammar's
keywords — `plot.*` is marks, `edit.*` is edits, and so on. Anything you would only
reach for while **writing** new vocabulary lives in `authoring.*` (also importable
as `elicitjs/authoring`): `encodeChannel`, `makeEdit`, `resolveHandles`,
`registerDriver`, and the rest.

That split is not cosmetic. The JSON spec layer (`src/json/`, `compile(json)`)
compiles a keyword to a factory, so a namespace's members are spec keywords — `plot.arcPath` would read
as a mark that draws nothing. Keeping the split honest keeps the JS API and the
grammar the same list. The same reasoning drives one name per thing: an alias is a
second keyword for one concept, which is free to remove now and permanent later.

Every factory's option list lives in `src/vocabulary.ts`, which imports nothing. The JSON
layer reads its grammar tables there (`SPEC_FUNCTIONS`, `SPEC_SLOTS`, `SPEC_POSITIONAL`,
`SPEC_OPAQUE`), and `npm run check:exports` holds the runtime exports, `src/api.ts` and
`vocabulary.ts` together.

---

## Layers

ElicitJS is layered for extensibility:

1. **Core engine (`elicit.Elicit`)** — split into a **dataset** (`src/core/dataset.ts`: schema, rows, lock, context, constraints, undo history, selection) and any number of **charts** over it (`src/core/elicit.ts`, which wires the engine modules in `src/core/engine/`). `Elicit.dataset(spec)` builds a dataset and `ds.chart(spec)` a chart; `Elicit(spec)` is both in one call and returns the chart. The dataset deep-copies the spec's rows into a reactive store; each chart resolves one **global scale per channel** (Observable-Plot model), rebuilds the scene each render, and routes gesture events to the matching edits. The unidirectional flow: `gesture → invert through scale → data-space proposal → data invariants → commit → re-render`.

   **One schema.** The schema is the contract of the elicited dataset: every field's measurement type and domain. It is what lets a chart resolve its scales and mint rows from *zero* starter data. A scale is one **encoding**: a `(channel, field)` pair. Two marks stating the same encoding share one scale, so a shared colour means a shared value; two marks putting *different* fields on `fill` are two encodings, so they get two scales, two colour families and two legends. **Positional** channels are the exception and union by axis — an error bar's `mean`, `lo` and `hi` share one y axis that spans all three, which is the intent.

   **One dataset.** A chart draws exactly one dataset — even a slider elicits a one-row dataset — so `data` lives on the dataset spec, never on a mark. Several charts may draw the same dataset: a commit from any of them redraws the others, and they share the rows, the schema (so domains, and a zoom), constraints, lock, context, undo history, selection and (when linked) hover. Marks, size, theme, guides, effects and stages stay per chart; hover does too unless `effects.hovered.link` is on, which is the default once a second chart draws the dataset. Each mark is a *view* over those rows: it encodes some columns, and where a channel carries an `edit`, it writes them back. Several marks over the same rows is the point, not a special case: a glyph is just marks that encode different columns of one row (see `composite`), and they all re-derive from the committed data on the next render.

   **Structures.** A bare field map is a single-table schema. `structure: "network"` declares a table of nodes and its links tables, and `data` becomes one array per table name. A links table names its ends by column type (`source`/`target`) and states facts as root keys (`directed`, `multi`, `selfLoops`, `tree`). A hierarchy is a network with a links table declared `nesting: true` (or `tree: true`), one row per containment, its ends typed `parent`/`child`. `normalizeSchema` resolves every links table once (`spec.links`). Marks, edits and constraints each see one table. A mark names it with `table:`, or takes the only table that fits what its factory declares (`link` reads the links table; with several it must be named). A chart draws a tree as containers only when it declares `layout.hierarchy.contain()` or a mark's `contains`.

   **Locked rows (`lock`).** Some rows are *given* rather than elicited — the record so far, the points already measured, last quarter's actuals. `lock: "seed"` fixes the rows the chart was seeded with while leaving every row an edit *adds* free; `lock: (d) => d.year <= 1990` locks rows by what they are. A lock is a property of the data, so it sits on the dataset spec beside `data` and `schema`, and it has two halves, both automatic: a **dataset invariant** run last on every commit (so it outranks every other repair — a gesture that spans locked and free rows keeps its changes to the free ones and snaps the locked ones back; deleting a locked row is rejected), and a **pointer** policy (a locked row's marks aren't grabbable, show no editable cursor, and are skipped by proximity picking — so `nearest` / `sweep` / `draw` never target one). That last part is what makes a you-draw-it chart work: because the seeded line is invisible to picking, a drag beside it doesn't grab a frozen line, it starts drawing. `setData` re-seeds the dataset, so it re-takes a `"seed"` lock. See the locked-rows section of the docs (`/editing/existence#seed` in elicitjs-docs).

   **Context rows.** Reference data that is drawn but never elicited — observed history behind a forecast — is a set of rows of the elicited table, marked by `spec.context` (`true` for every seeded row, or a predicate over the seed). They share the table's columns, are locked, and are left out of `getData()`, `onChange` and the index-addressed selection/control API. Membership is decided once over the seed and held as row identity (the lock returns a locked row as the same object), so an answer moved into the predicate's region stays an answer; undo carries it as indices and `setData` keeps the context rows.

   **Domains are editable from outside.** `ds.setDomain(field, domain | null)` goes through the same domain commit a handle drag (`edit.axis.scale`) or the wheel (`edit.view.zoom`) takes — undoable, notified, reflowed in every chart — and `null` restores the domain declared in the schema.

   **Cells are writable from outside.** `ds.set(field, value, { index, table })` writes one existing cell: coerced to the field's type, run through the table's constraints and then the lock (no edit, so no edit-scoped `constrain`), one undo step, every chart redrawn. `chart.control` / `chart.emit` are the other external route: they replay a gesture on one chart.

   **A hierarchy across charts.** Node boxes are settled in one chart's pixels. The chart that committed the change owns the layout; for data from outside (the seed, `setData`, `set`) the first chart to render node boxes takes it. Only the owner re-settles at render time; the others draw the stored boxes.

2. **Abstract scene graph (`src/core/scene.ts`)** — a flat, layout-calculated collection of abstract nodes (`circle`, `rect`, `line`, `path`, `text`, `image`), independent of the DOM or any renderer.

3. **Marks (`elicit.plot.*`)** — pure data-to-geometry factories on a shared foundation (`src/plot/mark.ts`): every mark resolves its channels through `encodeChannel` and the standard style surface (`fill`, `stroke`, `strokeWidth`, `opacity`, …) the same way. Marks compose across scale types and orientations.
   - `point` → `circle` or centred `rect` (`shape: 'circle'|'square'`; scatter; x/y/size/fill/stroke channels). An `angle` channel orients squares (and symbol glyphs) about their centre — circles are rotation-invariant. Add a `symbol` channel and it draws a glyph (emoji / unicode shape) per datum instead of a circle/square.
   - `ellipse` → a dot with **two independent radii** (`rx` / `ry`, falling back to `size`), so each is its own magnitude channel with its own field and its own edit — a shape that widens on one drag and flattens on another is two elicited numbers in one mark (per-axis uncertainty; a face's eye). Carries `angle`, and a rotated ellipse is hit-tested in its own frame.
   - `curve` / `curveX` / `curveY` → a segment that **bends**: a tick's chord plus a `curvature` channel, dimensionless (the apex's offset as a fraction of the half-chord, so it stays proportional when the span changes; positive bows to the LEFT of travel). `angle` tilts it about the chord midpoint and is baked into the geometry, because neither renderer rotates a path node. Emits the visible path plus a fat transparent HIT path (with a sampled `points` polyline, since the pick layer can't hit a bare `d`).
   - `face` → an expressive emotion glyph (Chernoff-style), and a **preset rather than a mark**: it returns a `composite` in **box mode** — a `point` head, two `ellipse` eyes, two `tickY` brows, a `curveY` mouth — each placed in the glyph's own local units. Its six params (`mouthCurve`, `mouthAsym`, `eyeScale`, `eyeSquint`, `browHeight`, `browTilt`) are channels forwarded to a concrete channel on one of those parts, so each is edited by **directly manipulating the feature** with the ordinary edits (`slide` on a curvature, a radius or a tilt, `move`/`resize` on the composite's own x/y/size) — there is no `edit.face.*`. Two params sharing a part (a brow's height and tilt) read different COMPONENTS of one drag — one on `axis: 'x'`, one on `axis: 'y'` — which is the rule for two edits sharing a mark. `face()` is the two-field emotion preset (mouthCurve ← valence, eyeScale ← arousal). Its centre is placed by x/y when present, so a plot of faces is a small-multiple or an emotion-space scatter.
   - `bar` / `barY` / `barX` → `rect` (band axis = category + thickness, linear axis = value — or an explicit start/end span via x1/x2 or y1/y2; orientation auto-detected). The `stack` channel stacks the bars sharing a band on each other's cumulative total; the band IS the grouping, and the `stack` field names each segment and sets its order (its schema domain, else first appearance). It is `xOffset`'s counterpart along the value axis. Without it, rows sharing a band overlap and the mark warns. A stacked bar takes the `edit.stack.*` family below.
   - `rect` / `rectX` / `rectY` → the generalized bar: each axis independently resolves a **span** (x1/x2, y1/y2), a **band**, or a baseline→value length, so a rectangle can span both axes (heatmap cells, 2-D regions, binned histograms). Carries `angle` like other geometry marks. `brushRect()` adds composable 2-D editing — grab an **edge** to resize a side, a **corner** for two extents, the **body** to move; `resize` (`'both'`/`'x'`/`'y'`/`'none'`) and `move` (bool) make it opt-in.
   - `tick` / `tickX` / `tickY` → `line` (a bar's zero-thickness sibling); optional `angle` rotates about the segment midpoint.
   - `text` / `textX` / `textY` → a per-datum `text` label (string at x/y; `text`/`fontSize`/`textAnchor`/`lineAnchor`/`dx`/`dy` raw, `angle` in math degrees, `format` a d3-format string or function for display). Editable like any mark: `move` to reposition, a value channel sharing the label's field for a draggable numeric readout, `cycle`/`rotate`, or `editText()` to double-click-and-retype (an inline input; the renderer owns the keyboard lifecycle and emits a `commit` gesture).
   - `line` / `lineY` / `lineX` / `path` / `polygon` → a connecting `path` per series plus one `circle` handle per datum; grouped by `series`, ordered by `order`. `closed: true` joins each series' last point to its first and fills the inside (the author's `fill`, else a tint of the stroke); `polygon` is `path` with it set. The node keeps its `points` and gains `closed` and `polygon`, so the renderers close the curve and the pick layer tests the inside.
   - `area` / `areaY` / `areaX` → a filled path per series (the distributional sibling of `line`), sharing its `series` / `order` / `curve` / handle machinery. Fills to the value axis's baseline — or, given an endpoint **pair** on that axis (`y1` + `y2`, or `x1` + `x2`), **between** them: the uncertainty band, a confidence interval or fan chart. That is the same span-vs-baseline split `bar` and `rect` make, spelled the same way, rather than a separate band mark forking this one. The pair shares the value axis's scale (so it resolves exactly like `y`), declaring one picks the value axis on its own (with one end given, the other is the baseline), and each declared edge gets a handle — so the interval is elicited by dragging its ends. Pair with `ordering({ lower, upper })` so it can't be turned inside-out.
   - `rule` / `ruleX` / `ruleY` → a straight reference line at a data value (`y: { datum: 50 }`), or a **span** segment (a stem / whisker) between `y1`/`y2` (or `x1`/`x2`) at a category. An ordinary editable mark: put an `edit` on an endpoint and the cap becomes a handle.
   - `composite` → a **glyph**: a named group of ordinary marks as `parts` (a stem, a whisker, a dot, two caps). Composite-level `channels` (and style/`angle` shorthands) trickle into every part at desugar time — declare a shared `angle` / `x` / `fill` once; part keys win; inherited `edit`s attach to the last part only. Each part encodes some columns of the same rows; a part whose channel carries an `edit` is a handle. It desugars into its parts as plain features — `Elicit` flattens them — so nothing about a glyph reaches the engine. Drag one handle and the rest re-derive from the changed row (lollipop, error bar, rotating `+`). Because each handle is its own mark, dragging one cannot move another: dispatch already routes a gesture to the feature owning the node you touched.
     It has a second mode, **one rule apart**, for a glyph whose parts are placed relative to the glyph rather than to the data (a face's eye is not "at y = 0.16 of the data", it is "16% of the way up *this* face"). A part states a channel in LOCAL units (`frame: -0.4`, or the long `scale: 'frame'`) and the composite becomes a **box**: its own `x`/`y`/`size` place and size one per row instead of trickling down — x/y in `[-1, 1]` from the centre with **y up**, magnitudes as a fraction of the half-size, `angle`/`curvature` in their own units on a scale private to that part (which is how two mirrored brows take opposite ranges without colliding on a shared axis). A local part that states no x/y sits at the ORIGIN, so parts never repeat the composite's placement; a part with no local channel at all keeps its ordinary global build. Each local channel becomes a **real, invertible scale** (`createFrameScale`), stamped on the nodes as `node.frame`, so `move`/`slide`/`rotate`/`resize` invert through the very object that encoded — "an edit is the inverse of encoding" holds inside a glyph with no second inversion path. `resolveScales` skips a local channel before bucketing, so glyph geometry never widens an axis domain or conjures an axis. Box mode emits the **box** first (it feeds the global resolver the composite's own fields, and draws one invisible hit circle per row so an edit on x/y/size picks the whole glyph up) followed by the wrapped parts, each built once per row. What switches the mode is a part asking for local units — never a channel the composite happens to declare, since several plain glyphs set `x`/`y` on the composite precisely so the parts inherit them.
   - `dotStack` / `dotStackY` / `dotStackX` → a stacked dot plot (token counter): one datum per token, tokens sharing a slot stack into a countable column (drop with `create`, take back with `remove`).
   - `waffle` / `waffleY` / `waffleX` → a bar subdivided into a grid of uniform, touching cells (`shape: 'square'` or `'circle'`) where one cell is a fixed quantity (`unit`); `value / unit` cells fill, laid out `multiple` across the band (auto-sized square, width ≤ bandwidth) — exact counting and proportion picking. Drive it with `edit.waffle.fill()`, which maps the pointer to the exact cell (row + column) and fills up to and including it, consistently for click and drag.
   - `needle` → a pivoted gauge/dial pointer (one path: a round hub that tapers to the tip). Encodes a value on `theta` (degrees via the channel scale; default range `[180, 0]` = left→right through the top). The sweep is the theta scale's range: set `scale.range` to turn it. Optional `x`/`y` place the pivot on categorical or linear axes. Pair with `axisRadial` for chrome and `text` for a center readout.
   - `arc` / `donut` → stacked angular slices (part-to-whole). Magnitudes on the `theta` channel's field normalize to a full or partial circle; `innerRadius` makes a donut. (The magnitude channel is `theta`, the polar POSITION, read raw and normalized by the mark; `angle` means a rotation in place. There is no `pie`: a full pie IS `arc()`.) Pass `edits: [edit.stack.cut(), edit.stack.edge(), edit.stack.merge()]` to cut a slice in two, drag a boundary, or merge two back together (see `edit.stack.*` below) — a pie divides a total the same way a stacked bar does.
   - `geoBasemap` / `geoTile` / `geoPoint` / `geoPolygon` / `geoLine` / `geoText` / `geoRect` → geographic marks for map elicitation. Chart-level `projection` (`"mercator"`, `{ type, domain, … }`, or a live d3.geo* instance) builds a shared `{ apply, invert, path }` context. `lon` and `lat` are a **paired axis** on it: a mark's `lon`/`lat` channels (and a box's `west`/`east`, `south`/`north`) resolve to paired scales (`createPairedScale` in `core/scales.ts`) that carry the usual capability flags plus `paired`, so edits, guards and external control read them like any scale. One of the pair has no pixel alone: `encode` takes the partner's value, and a gesture inverts off the whole pointer (`invertChannel`). A declared `lon`/`lat` domain clamps an edit; none is inferred from the data. **Basemap topology is a mark option** — `geoBasemap({ geojson: featureCollection })` (FeatureCollection draws one path per feature). Load your own GeoJSON (`fetch` / `import`) and pass it in; fit with `projection: { type: "mercator", domain: geojson }`. Editable lon/lat, GeoJSON geometries, coordinate lists, and geographic AABBs live on the **dataset**. Pair with `edit.geo.*`. `geoLine` reads its shape from its channels: `lon`/`lat` → **one path across the rows** in `order` (else array order), grouped by `series` — the geographic connected scatter, the geo sibling of `path`, and the editable form: a vertex is a row, so `edit.geo.draw` adds rows, `edit.geo.move` drags one by its handle and `remove` drops one. `coordinates`/`geometry` → **one line per row** from a vertex list, for lines you already have; it is drawn and its vertices are not edited. A map line follows the projection, so it takes no `curve`; its vertex handles follow `line`'s `handles` rule. `closed: true` on the `lon`/`lat` form makes a region (a ring wound so d3-geo fills the small side), and a `geoPolygon` with `lon`/`lat` channels is that form; with a `geometry` channel it draws GeoJSON, a region per row. `geoTile({ url })` is a **raster** basemap — the Leaflet model, a pyramid of `{z}/{x}/{y}` images (OSM by default, or any tile server) laid behind the marks, keyed so on-screen tiles survive a re-render without re-fetching. It **requires `projection: "mercator"`**: a tile is a picture pre-baked in Web Mercator, so under any other projection it cannot register with the data — the mark verifies the projection by *behaviour* (probing that lon/lat land where the Mercator formula says, which rejects an equirectangular that agrees on the equator, and an oblique rotation) and warns instead of drawing a misaligned map. Attribution is a licence condition of every tile service and is drawn by default; public OSM tiles are rate-limited, so point `url` at your own server for production. `geoText` is the `text` mark with the projection doing the placement: position is the only thing a projection changes about a label, so it shares `text.ts`'s node builder (`textNodeAt`) and inherits the whole text surface unchanged — `editText()` to retype content, `cycle()` for a categorical label, `rotate()` on `angle`, `dx`/`dy` to nudge the glyph off its anchor. Pair it with a sibling `geoPoint` over the same rows and dragging the dot carries the label. GeoJSON must use RFC 7946 ring winding: a reversed exterior ring reads to d3 as the polygon's *complement* (it "covers the globe"), which silently fits the projection to the whole world — `createProjection` dev-warns and names the offending features. `geoBasemap` / `geoTile` are **map chrome** (not ChartElements, not create targets): they stay pointer-transparent unless they encode dataset rows.
   - `shape` → one path per row centred at x/y: a d3 symbol name or an SVG path, from the `symbol` channel (a field through a scale, or the shorthand: one shape or a function of the row). `size` is the radius of the box it fits; `angle` rotates it.
   - `track` → a value as a length along a route: the `path` option (each `M` a lane, `join` between lanes), and the `length` channel is the fraction drawn. `move` on `length` drags the end of the bar along the route.
   - `node` / `link` / `sticker` → network marks. `node` is a dot with a label (a preset over `composite`); `sticker` is a rounded note box whose size follows its text. `link` draws one row of the links table between the two nodes it names (`curve`, `arrow`, `inset`). A `ports` channel on a node mark says where links may meet it. Pair with `edit.network.*`. Under a hierarchy, container eligibility lives in `constraints.contain(...)` (or the mark-level `contains` option sugar), and spatial settling lives in `spec.layout` (`layout.*`): `dodge`, `row`, `column`, `grid`, `pack`, `tidy` and `custom` work on any table, `layout.network.*` places a network's nodes by its links, and `layout.hierarchy.contain` sizes containers.
   - `trend` / `trendBand` → an intercept-then-slope line: `{ intercept, slope }` with an intercept handle (translate) and a slope handle (rotate about the anchor), stageable via the edits. `trendBand` adds a spread around the line. Pair with `edit.trend.*`.
   - Correlation fan / cone beliefs are composed as `widgets.lineCone` (a recipe over `trend` + stages), not a standalone mark.
3b. **Chart elements (`elicit.elements.*`)** — scale chrome, not data marks. They view a SCALE (`views: 'scale'`), take a singular `channel`, paint CHROME (not desugared channels), and their edits target the schema DOMAIN (`edit.axis.*`). See the `ChartElement` interface in `src/types.ts`.
   - `axis` / `axisX` / `axisY` / `grid` / `gridX` / `gridY` → composable axis & gridline chrome (or use the global `axes` convenience). Pass an `edit` to make an axis **interactive** — see `edit.axis.*` below.
   - `legend` / `legendColor` / `legendSize` / `legendSymbol` → a key for one ENCODING
     (a `(channel, field)` pair), which may reserve layout space. Usually you do not
     compose one: declare it where the encoding is (`fill: { field, legend: true }`) or
     chart-wide with `legends: true`, and `core/legends.ts` builds it. Compose one to
     place it yourself, or to key an encoding a preset declared.
   - `axisRadial` → circular / semicircular axis chrome (arc spine, ticks, labels, optional colored categorical bands). Sibling of `axisX`/`axisY`; reads the `theta` scale. Optional x/y **placement** channels draw one ring per row (small-multiple needles) — a documented exception to “element has no channel map.”

4. **Edits (`elicit.edit.*`)** — a gesture that writes a channel back to the data. An edit is a small descriptor `{ gesture, channels, when, pick, scope, constrain, guide, apply }`, declared **co-located** on a channel (`channels.y.edit = move()`) or at **mark level** (`edits: [...]`).
   - **Universal** edits (any mark): `move`, `moveSpan` / `brushSpan` (move / edge-resize a 1-D span), `brushRect` (composable 2-D edge/corner/body editing of a rect's four extents), `resize`, `rotate` (pointer angle about the plot centre — or `pivot: 'mark'` — → a channel value; `fold: false` for full-circle dials; `pick: 'direct'` for a needle handle), `slide` (a drag along one axis changes a value that is not a position: a curvature, a radius, a tilt), `cycle`, `create`, `toggle` (click a slot to pick or un-pick it), `remove`, `editText` (retype a text mark's content), `rank` (drag to reorder a ranked slot), `select`, `set`, `custom`.
   - **Line-scoped** edits, namespaced as `edit.line.*` so their scope is visible: `anchor` (add one point), `newSeries` (seed a whole line), `draw` (author a line by dragging), `sweep` (you-draw-it repaint), `removeSeries` (delete a whole line), `moveSeries` (drag a whole line, or a closed one by its inside: its driver finds the series under the pointer and the edit moves every row of it by the pointer's travel since the press).
   - **Scale- and axis-scoped** edits — the one family that writes the **schema's domain**, not a datum (they carry `target: 'domain'`). `edit.axis.scale()` drags a numeric/temporal axis's end-handle to grow/shrink its range (`mode: 'grow'` resizes the chart instead of rescaling in place); it is axis-scoped because a positional RANGE is an axis's alone. `edit.view.zoom()` (the wheel) and `edit.view.pan()` (a drag) move the x and y domains as a window; they are declared under `spec.view`, which becomes a feature that draws nothing and views the scales, so a chart with no axes zooms too. `edit.view.zoom({ mode: 'magnify' })` also scales pixel lengths: marks build at the declared domain and their nodes are mapped to the view (`core/magnify.ts`). `edit.scale.categories()` adds / renames / removes categories on any element drawing a discrete scale — an axis or a legend, since the domain belongs to the scale rather than to the chrome (reusing the `editText` inline-typing lifecycle; rename relabels matching rows and remove deletes them, across every column on the scale and every table it spans; `mode: 'grow'` grows the chart by one band-step per category instead of re-dividing it — e.g. extending a 5-point Likert scale to 7). The domain lives on the schema and scales re-resolve every render, so the grid, guides and marks reflow for free. Read the reshaped domain with `ds.getSchema()`.
   - **Waffle-scoped** edit, namespaced as `edit.waffle.*`: `edit.waffle.fill()` fills a `waffle` up to (and including) the exact cell under the pointer — it reads the grid geometry the mark stamps on each cell, so it resolves row *and* column instead of rounding a 1-D value.
   - **Stack-scoped** edits, namespaced as `edit.stack.*`, for any mark that divides one total among a group of rows — a `bar` with a `stack` channel, or an `arc`/`donut` (which always stacks; there `stack` only orders the slices). Those are the same structure (a group partitioning a total along a 1-D parameter: data units up an axis, degrees around a ring), so one family serves both: `cut()` clicks inside a segment to divide it there, `edge()` drags a boundary to move value across it, `merge()` double-clicks one to fuse the two back together. All three preserve the group's total by construction — no `maintainSum` is involved, and none would help, since its modes sum over the whole dataset rather than the group a gesture landed in. Each interior boundary gets a grab handle (*n* segments → *n* − 1 handles; a pie's seam is the layout's fixed anchor); `handles: 'hit'` keeps them grabbable but invisible. The mark stamps `node.stack` — the group's members plus a pure-data geometry descriptor — and the edits invert through it, the same arrangement as a composite's `node.frame`.
     - A `cut` mints a row, and takes its category from the schema's **domain** rather than the keyboard: a closed domain hands out the values that group doesn't yet use and refuses the cut once they run out; `open: true` on the field makes the domain a starting set instead, so each cut appends a new category (and the seed-data out-of-domain check is skipped). That makes `cut` the one non-axis edit carrying `target: 'domain'` — it writes the schema and the rows together, and the engine commits both or neither.
   - **Legend-scoped** edits, namespaced as `edit.legend.*`, use a legend as an input: `category()` picks a category from a discrete legend, `value()` picks a value from a colour ramp.
   - **Trend-scoped** edits, namespaced as `edit.trend.*`: `intercept`, `slope`, `interceptSpread`, `slopeSpread`. Each inverts the pointer through the x/y scales and solves for one line parameter.
   - **Network-scoped** edits, namespaced as `edit.network.*`: `connect()` drags from a node's port to another node and adds a link row, `rewire()` drags a link's end onto another node (or into empty space to remove it), `reverse()` swaps a link's ends. **Hierarchy** has one: `edit.hierarchy.nest()` drops a node into a container or out of one, writing the `nesting` table.
   - **Geo-scoped** edits, namespaced as `edit.geo.*`, are the universal edits with the geographic channels named for them, so they add no write path of their own: `move` is `move` on `lon`/`lat`, `create` is `create` on them, `draw` is `line.draw` along `lon` by `lat` (a row per vertex, a series per stroke), `moveSeries` is `line.moveSeries` on them, and `brush` is `brushRect` on `west`/`east`/`south`/`north`. Only `createRect` has its own `apply` (a click mints a box of a stated size in degrees), and it inverts through its channels too. A universal edit given the same channels writes the same rows (`test/geo-family.test.js` holds each pair equal). `brush` runs on the `brushRect` driver — edge/corner/body, with the grabbed zone latched at **dragstart** and held for the gesture (re-deciding it per tick turns a move into a resize mid-drag), a body move translating by the pointer's geographic travel since the grab, and a dragend pass that un-inverts a crossed pair. They require chart `projection` and a `geo*` mark.
   - **Scope goes in the name.** A namespaced edit (`edit.line.*`, `edit.stack.*`, `edit.waffle.*`, `edit.geo.*`, `edit.axis.*`, `edit.scale.*`, `edit.legend.*`, `edit.trend.*`, `edit.network.*`, `edit.hierarchy.*`) needs the matching mark family, and each declares a `scope` naming the mark capability it requires. Attach one to a mark that lacks the capability and the engine dev-warns rather than leaving you with a gesture that silently does nothing.
   - `pick` selects the target: `direct` (the mark hit), `nearest` (closest within a threshold), `plane` (no target — create), or a driver lifecycle (`sweep` / `draw` / `brush` / `probe`). Multi-event lifecycles live in **self-describing drivers** (`src/edit/drivers/`) — adding an interaction mode is a new driver file, not an engine change. A driver usually serves plane-pick edits, but it may also claim a **direct**-pick edit by capability (a relative `slide` needs a dragstart anchor, not a target search): then `ctx.index` already names the datum and the plane stays down, so a lifecycle edit can sit on a glyph part beside other direct edits.
   - `pick: 'probe'` is the **probe / settle** flow: the pointer probes a value and the proposal follows the cursor as an inert **ghost** (the committed mark stays put — so nothing flickers, even on a matrix), and a **commit** settles it. Two gestures commit, so both natural expectations work — **move-then-click**, and **grab-and-drag** (press on the mark, drag, release). Any edit works this way. Preview and commit run the same `apply` + the same invariants through one code path, so the ghost cannot drift from what a commit writes — and a preview never reaches `onChange` or `getData`. The ghost is drawn by the engine's ghost pass (only the rows a proposal would change, styled by `theme.ghost`).
   - `when` arbitrates when several edits share a gesture (`edit.when.alt`, `noAlt`, `shift`, `near`, `far`, …): e.g. plain click recolours, Alt-click deletes.
   - `stage` gates an edit to one step of a multi-stage elicitation ("first X, then Y"). It is a uniform filter applied to every edit — not a new mode. A `probe` click on a staged edit commits that stage's field and advances automatically (freezing it); you can also drive stages yourself with `setStage` / `nextStage` (which stops at "done", one past the last declared stage). See `trend` and `widgets.lineCone`.

5. **Constraints (`elicit.constraints.*`)** — **data-layer invariants**: pure rules over the dataset, run on every edit commit (never see pixels). They both *gate* a proposal (return `false` to reject) and *repair* it (return the corrected rows) — and since the rows are shared, a repair propagates to every mark on the next render. Declared once on the dataset spec (`constraints: [...]`, which `Elicit(spec)` also takes) — the only place, because the rule is about the data and holds for **every** edit from **every** mark, so writing it inside one mark would claim a scope it does not have. Per-edit sugar is `edit.constrain`. Built-ins fall into three kinds — **bounds**: `clamp({ min, max, field })`, `snap({ field, step, origin })`; **cardinality**: `count({ max, strategy })`, `unique({ field, max })`, `maintainSum({ total, field })`; and **shape**: `ordering({ field: [...] })` keeps fields of a row in order (`lo <= mean <= hi`, so an interval glyph can't be dragged inside-out), `monotonic({ field, along, direction })` stops a curve reversing along an axis (a CDF that dips means negative probability mass), `spacing({ field, min })` keeps adjacent values a minimum distance apart; and **linkage**: `follow({ field, lead })` moves the `field` columns by the same delta when `lead` moves, `symmetric` sets the other of a pair to its mirror about a centre column when one moves. The shape rules **repair by pushing the neighbours aside**, holding the field you actually dragged — they know which one that is by diffing against the previous rows — so a crossed handle reads as the interval moving rather than as the handle sticking (`ordering`'s `strategy: 'reject'` refuses instead). A constraint is a DESCRIPTOR — `{ type, field?, options, table?, apply }`, the parallel of an edit's — and its `field` defaults to the column the dispatching edit writes, so `clamp({ min: 0 })` on a one-column instrument names nothing twice. Every constraint takes `table` (a name or a role; default the primary table, `contain`'s the `nesting` role). Author your own with `constraints.custom(apply, meta?)` — write just the rule against a clean data context (`{ data, oldData, activeIndex, active, field, value, domain, table, tables }`) and return a number (set the field), object (merge), array (replace dataset), or `false` (reject).

6. **Guides (`elicit.guides.*`)** — non-interactive annotations, rebuilt every render so they track live data. `guides.rule` (reference line), `guides.region` (shaded band), `guides.remaining` (what is left to allocate), `guides.tip` / `guides.crosshair` (pointer readouts), `guides.proximity` (nearest-pick selection), the widget chrome (`prompt`, `options`, `cellGrid`, `sliderTrack`, `quadrants`), and `guides.custom(fn)` (draw arbitrary nodes from the render context). An edit's own constraint bounds + snap ring draw automatically when it declares `guide: true`. Guide nodes never capture the pointer, which is why the survey widgets' affordances live here.

7. **Format (`elicit.format.*`)** — display formatters for text marks (and anywhere a value is shown as a string). A mark's `format` option takes a d3-format string or `(v) => string`; helpers mint common ones (`format.number('.1f')`, `format.percent()`, `format.si()`, `format.time('%b %Y')`, `format.prefix('$')`, `format.suffix(' kg')`). Display-only — the underlying field stays the raw value.

8. **Widgets (`elicit.widgets.*`)** — higher-level named elicitations, each a pure recipe over the core API (no new interaction surface): `likert`, `multipleChoice`, `slider`, `matrix`, `lineCone`, `ranking`, `allocation`, `probabilityTokens`, `interval`, `histogram`, `region`, `thermometer`, `labeledValue`. Each returns an **ElicitSpec** you pass straight to `Elicit(widgets.likert({…}))`. They share one option contract — `question`, `value`/`values`, `onChange`, `width`/`height`, `stage`, and `theme` — and look like survey instruments rather than charts, but each has a plain-chart twin built from the same mark, edit and constraint. How they look is a **design** (`src/widgets/designs.ts`): a set of small drawers, one per part (an option, the answer in it, a slider's track, a ranking card, a bar), named by `theme.widget.design`. Four ship: `ring` (the default), `box` (`theme: 'survey'`), `block` (`'surveyBlocks'`) and `line` (`'surveyLines'`). A widget asks the design for its parts and never branches on a design's name, so `authoring.registerDesign(name, design)` restyles all thirteen at once. The chrome is the guide layer (`prompt`, `options`, `cellGrid`, `sliderTrack`, `quadrants`); the answer is always a mark.

9. **Theme (`elicit.themes`, `setTheme`, `spec.theme`)** — the **style layer**: one data object of default colours, fonts, a `background`, and affordance tokens, deep-merged over the built-in `DEFAULT_THEME`. It supplies the *defaults* marks/chrome/renderers draw with (a per-datum paint channel still wins, and per-mark `theme.marks[name]` overrides sit in between). Resolved once per chart the way `effects` is (`spec.theme → resolveTheme → ctx.theme`, threaded to marks on the scale map), so it never adds a second style path. Built-ins include `survey`, `surveyBlocks` and `surveyLines` (the widget designs), `dark` (a self-contained dark mode — its `background` token paints the chart's own surface), and publication styles such as `nyt`, `economist`, `swiss`, `nature` and `bbc`; `themes` lists them all. `setTheme(partial)` sets an app-wide default. See `/theming`.

10. **Renderers (`elicit.D3Renderer`, `elicit.CanvasRenderer`)** — draw the scene graph and report gestures back as inner-pixel events. `D3Renderer` (the default) draws SVG via D3; `CanvasRenderer` draws the same scene to a 2-D canvas. Name one as `spec.renderer: 'svg' | 'canvas'` (the same in JSON), or pass an instance. Any object meeting the `Renderer` contract works: `render(context)`, plus an optional `supports` (what it does beyond drawing and pointer gestures: `keyboard`, `textEditor`, `filter`, `overflow`) and an optional `destroy()`, which `chart.destroy()` calls. The engine warns when a spec asks for something the renderer does not declare. A renderer that draws to one element binds `renderers/pointer.ts` for its pointer gestures, as the canvas renderer does.

11. **Looks (`elicit.looks`, `spec.looks`, experimental)** — how the finished chart is drawn. A look changes no data, scale or hit geometry. A **geometry** look (`looks.rough`) redraws the scene's shapes in the engine's last pass, so it works in any renderer: each shape stays in the scene, unseen, as what the pointer hits, and its hand-drawn strokes sit beside it as inert paths. A **shader** look (`looks.sketch`, `cartoon`, `halftone`, `custom`) is a GLSL fragment the canvas renderer runs over its painted pixels through one shared WebGL context. `scope` is `'marks'` or `'frame'`. See `/looks`.

12. **Spatial Layouts (`elicit.layout`, `spec.layout`)** — chart-level spatial settling processes. The root ones (`dodge`, `row`, `column`, `grid`, `pack`, `tidy`, `custom`) work on any table; a layout that needs a structure is scoped to it (`layout.network.layered | tree | force | flow | untangled | compact | hub | readable`, `layout.hierarchy.contain`), its type is its dotted path, and it declares the links table it works from (`needs`: any links table, or a tree), so a dataset with none warns and ignores it. Every layout declares the settle step it joins (`pass`: `contain | slot | dodge | tidy | network | custom`), plus `arrange` for a slot layout and `algorithm` for a network one; `engine/nodes.ts` and `core/fit.ts` read those, never the type. `in` has one vocabulary and one matcher (`scopeTakes` in `core/fit.ts`). The settled rows run through the table's constraints (a rejection keeps the layout's rows and warns). The network layouts are pure functions of boxes and links in `core/graph/` (layered = Sugiyama, flow, untangled, compact and hub = simulated annealing over a grid with sketched links, each with its own weights, readable = the best of those four, tree = `d3.tree`, force = stress majorization, a connected part at a time, the parts packed round the middle) and take `place: 'new' | 'all'`. Unlike pure-data `constraints.*` (which run pre-commit in `Dataset.checkRows` and never see pixels), layouts read rendered mark boxes (`nodeBox`, glyph extents) and write settled positions/sizes back into the dataset through the channels' scales on commit/release — with live in-memory drag previews and smooth `motion` easing. `dodge` is explicitly opt-in. For hierarchy container eligibility, `constraints.contain({ parent, child, maxDepth, maxChildren })` is the canonical dataset invariant, with `mark.contains` (`true | fn | { where?, padding?, fit? }`) available as a mark-level option sugar modeled on `mark.tip`.

13. **JSON specs (`compile`, `registerFunction`, `recorder`, `src/json/`)** — a JSON spec is the same grammar written as data. `compile(json)` walks the live namespaces and turns `{ "type": "barY", … }` into `plot.barY({ … })`; a scoped edit takes its dotted path (`{ "type": "line.draw" }`). An option that takes a function takes `{ "expr": "…" }`, one expression over the option's variables, or `{ "fn": "name" }`, supplied through `compile(json, { functions })` or `registerFunction(name, fn)`. `recorder()` goes the other way: it returns the namespaces in recording form, so a spec written with the factories becomes JSON. Because `compile` reads the namespaces, a new factory is a JSON keyword the moment it is exported.

---

**Plane arbitration and the direct fallback.** With the plane raised, every press is a plane gesture. The engine asks each plane edit's `when` before its driver sees the gesture (arbitrated once per stroke), and when no plane edit accepts it, hit-tests the pointer and re-routes the event as a direct one — so a `move({ when: when.shift })` beside a Shift-gated sweep, or a vertex's `edit.geo.move` beside an `edit.geo.draw`, is reachable. Element edits (`edit.axis.scale`) are direct edits claimed by their driver by capability, so an editable axis never raises the plane; the renderer lowers the plane when the mode flips back.

**Pointer state.** A tooltip (`guides.tip`, or a mark's `tip:` shorthand) and a crosshair (`guides.crosshair`) are guides that read `ui.pointer` / `ui.hit` (the engine's transient interaction state, `ctx.ui` to a guide; unrelated to the `ui` namespace below), which the engine records from the renderers' root `pointermove` (one report per frame, only when a guide asks). Nothing is dispatched and no node becomes pointer-active, so a tip can never block a gesture.

**Chart titles.** `spec.title` / `subtitle` / `caption` reserve bands of layout space outside the legend bands (`core/titles.ts`), the way legends do, so the chart keeps its declared size.

---

## Chart API surface

**Dataset and chart.** `Elicit.dataset(spec)` returns a `Dataset`; `ds.chart(spec)` returns a `Chart`, a plain object whose node is `chart.dom()`. `Elicit(spec)` returns a `Chart` over a dataset of its own. A chart carries every dataset method (delegating to `chart.dataset`) plus its own: `dom()`, `dataset`, `control`, `emit`, `on('stage')`, the stage methods and `destroy()` (detach from the dataset, stop observers). A dataset key passed to `ds.chart()` warns and names `Elicit.dataset`.

**Reading data out.** `getData()` (a deep copy of the committed belief dataset), `getSchema()` (a deep copy of the dataset's schema, including any domain an editable axis reshaped — the caller's `spec.schema` is never mutated), `setData(data)` (seed/reset + re-render every chart; also clears the undo history, since a reseed is a new starting point rather than an edit), and `on("change" | "select" | "hover", cb)` (subscribe; returns an unsubscribe; a chart adds `"stage"`). `change` and the spec's `onChange` fire once per commit, from the dataset, whichever chart made it.

**Selection.** Transient pipeline state, not belief data, kept on the dataset (so every chart shows it), with its own API: `getSelection()` / `getSelectionAll()`, `select(row | row[] | null)`, `toggleSelection(row)`, `selectAll()`, `selectWhere(field, value, { all })` / `selectWhere(predicate, { all })`, `clearSelection()`; every route goes through one commit, and the `'select'` event reports it. A row is a primary-table index or `{ table, index }` for another table; the primary selection is the lowest index.

**Linked hover.** The `hovered` state can be the dataset's too: one row, set by the chart the pointer is in (`effects.hovered.link`), shown by every linked chart, reported by `getHover()` / `on('hover')` and settable with `hover(row | null)`. Same standing as the selection, and the same row reference: a primary-table row by its index, another table's as `{ table, index }`. No `change`, no undo. Highlighting is not a separate state or an edit — it is how a state is painted (see Effects below).

**External control.** `ds.set(field, value, { index, table })` writes a cell from outside any chart. `chart.emit(event)` injects a renderer-shaped gesture; `chart.control(name, target)` returns a handle bound to the edit named `name` (`move({ name })`) with `.set(value)`, `.begin(at?)`/`.end()`/`.cancel()`, `.fire(gesture?)`, `.emit(event)` and `.accepts()` — a new input SOURCE, not a second interaction system, since it feeds the one dispatch. `target` is a row index, or `{ index, channel, side }` for one of a row's handles (a port's side, a link's end). A control names its edit (`event.editName`), so dispatch runs that edit alone and does not ask its `when`: `when` arbitrates between pointer gestures. An edit only a control should fire declares a gesture no pointer makes (`gesture: 'commit'`). `ds.transaction(run)` closes in a finally block after a synchronous callback. Completed writes survive a throw. The manual form `ds.transaction()` holds one undo entry open across several writes, and the charts' redraws wait for it to close (`later` in `core/dataset.ts`); the chart API draws a waiting frame before a read or a control, so neither sees stale nodes.

**Reading the chart.** UI outside the chart reads it through `chart.scene(query)` (the drawn pieces: mark, row, box, centre, state), `chart.hit(point, { reach })`, `chart.scale(channel, { mark })`, `chart.edits(query)`, `chart.metrics()` and `chart.toInner` / `chart.toClient`, and hears each frame with `on('render')` (`core/engine/view.ts`). Everything handed out is a copy; nothing here writes.

**The UI layer.** `ui.attach(chart, parts)` (`src/ui/`) lays HTML over a chart after it is made: `contextMenu`, `actions` (icons beside a mark), `handles` (resize grips), the `network` preset, and `custom`. It is not grammar: nothing in `ui.*` appears in a spec or has a JSON form. A part is built only on the read surface above and on external control, so anyone can write the same. It writes two ways: a named edit for anything that adds or removes a row, connects or drags; `chart.set` for a value in an existing cell, unless the spec declares a value edit on that channel.

**Taking it back.** `undo()` / `redo()` step through the dataset's history — one stack for every chart on it — with `canUndo()` / `canRedo()` for a button's disabled state. The unit is a **gesture**, not a commit: a drag writes on every pointermove, so undo reverses the whole drag rather than replaying it backwards a pixel at a time. History is snapshot-based (an edit's `apply` is already pure, so the state before it *is* the undo — no edit describes its own inverse) and covers the schema too, so undoing a category-add puts the domain, the rows and the chart size back together (the size of the chart that grew; each chart keeps its own size in the snapshot). Both fire the ordinary `change` notification.

**Keyboard.** A pointer isn't the only way to say what you believe. A mark with a click or keyboard drag edit takes focus, and the arrow keys drive that same edit (Shift for a coarser step) — the renderer reports "one step this way" and the engine resolves it against the channel's scale into the pixel a pointer would have been at, so a step means *the next category* on a band axis and a fraction of the range on a continuous one. No separate keyboard edit exists, and each press is its own undo entry. Pair it with `snap` and the keyboard lands on exact stops. The renderer traces the focused mark with the resolved hover outline. On canvas each focusable mark has a hidden element inside the `<canvas>` (`canvas/focus.ts`), which gives it its Tab stop, role and name. Keyboard focus stays local to the chart and never publishes hover. The browser supplies the indicator in forced colours or when the mark has no visible outline. Hosts with a replacement can set `focusOutline: false`.

**Sizing.** `width`/`height` are pixels by default (`responsive: "fixed"`). Set `responsive: "scale"` to wrap the SVG in a `viewBox` so the browser scales it to fill the parent (one draw, aspect ratio preserved), or `responsive: "reflow"` (alias `true`) to measure the parent and redraw at native pixels on resize (crisp text; width tracks the container, height stays the given value). A reflow chart wires a `ResizeObserver` — call `chart.destroy()` when unmounting it. See the Responsive sizing docs page (`/sizing` in elicitjs-docs).

---

## Project structure

```text
elicitjs/
├── src/
│   ├── core/
│   │   ├── elicit.ts       # Engine entry: builds the dataset and the chart state, wires engine/*
│   │   ├── dataset.ts      # The data side: schema, rows, context, lock, constraints, undo, selection, change/select listeners
│   │   ├── engine/
│   │   │   ├── state.ts     # The shared mutable `chart` state (what a commit or resize reassigns); tables/contextRows forward to the dataset
│   │   │   ├── features.ts  # Where features are flattened: assembly, tables, ports/contains/tip desugaring
│   │   │   ├── tables.ts    # The belief store's accessors: tables, context rows, reported rows, lock, constraints
│   │   │   ├── nodes.ts     # The node table's box/ports/contains rules; spatial layout settling (`spec.layout`)
│   │   │   ├── stages.ts    # Stage cursor and activeEdits, the one edit gate
│   │   │   ├── selection.ts # Table-qualified selection and the select* API (on the dataset)
│   │   │   ├── history.ts   # Undo: per-gesture snapshots and transactions, one stack per dataset
│   │   │   ├── compute.ts   # An edit from gesture to commit: context, invariants, commit, preview, trial commits
│   │   │   ├── dispatch.ts  # Event routing: direct / plane / driver dispatch
│   │   │   ├── api.ts       # The public Chart object: dom(), control, emit, stages, destroy, the dataset's methods
│   │   │   ├── semantics.ts # Groups drawn rows and describes fields, relationships and actions
│   │   │   ├── view.ts      # The chart's read surface for outside UI: scene, hit, scale, edits, metrics, toInner/toClient
│   │   │   ├── hover.ts     # Linked hover across the charts on one dataset
│   │   │   ├── carry.ts     # Eases a mark's nodes after build() (`motion: true`)
│   │   │   ├── render.ts    # Container, sizing, and update(), which runs the passes in order over one context object
│   │   │   └── render/      # The passes: layout.ts (bands, scales), plane.ts, build.ts, live.ts (rows in motion), ghost.ts, guides.ts, state.ts
│   │   ├── util.ts         # Small helpers every layer shares (numOf, clamp, degToRad, drawsRows, rowKey); imports nothing
│   │   ├── schema.ts       # Schema normalisation: structures, tables, roles, field types and domains
│   │   ├── hierarchy.ts    # The tree table (a links table declared `tree`/`nesting`)
│   │   ├── fit.ts          # Settles spatial layout boxes: place, carry, space (dodge / slots), fit, custom
│   │   ├── arrange.ts      # Layouts for `layout.{row,column,grid,pack}`: slot placement and packing (boxes or circles)
│   │   ├── lock.ts         # Read-only rows (spec.lock): the invariant + the pointer policy
│   │   ├── guards.ts       # Closed spec keys: unknown keys warn
│   │   ├── dev.ts          # warn(key, message) and setWarnings
│   │   ├── legends.ts      # Implicit legends and their layout bands
│   │   ├── titles.ts       # title / subtitle / caption bands
│   │   ├── axes.ts         # Resolve the global `axes` convenience into axis/grid marks
│   │   ├── resolve.ts      # Global per-channel scale resolution
│   │   ├── scales.ts       # Scale wrappers (encode / invertValue) over d3-scale
│   │   ├── encoding.ts     # Channel inference + invert primitives
│   │   ├── projection.ts   # Chart geographic projection (apply / invert / path)
│   │   ├── tiles.ts        # Slippy-map tile cover for geoTile (Web Mercator check + {z}/{x}/{y} placement)
│   │   ├── samples.ts      # Domain sampling for line authoring
│   │   ├── effects.ts      # Interaction-feedback layer (grab / select)
│   │   ├── motion.ts       # Eased drawing: tracks of keyed pixel values, stepped once per frame (spec.motion); easeRows, easeNodes, morphNodes
│   │   ├── morph.ts        # A link easing between two route forms: blend by fraction of length, ends carried by node moves
│   │   ├── theme.ts        # Style layer: DEFAULT_THEME, resolveTheme, setTheme, per-mark defaults
│   │   ├── themes.ts       # Built-in themes (survey, dark, nyt, economist, …)
│   │   └── scene.ts        # Abstract scene graph
│   ├── plot/               # Data marks (mark.ts = shared channel/style foundation)
│   │   ├── point.ts · ellipse.ts · curve.ts · face.ts · bar.ts · rect.ts · tick.ts · text.ts · line.ts · area.ts · rule.ts · shape.ts
│   │   ├── composite.ts             # glyphs: a group of marks, optionally a local box
│   │   ├── geo.ts · needle.ts · arc.ts · polar.ts · stack.ts
│   │   ├── dotStack.ts · waffle.ts · trend.ts · trendBand.ts · trendGeometry.ts
│   │   ├── node.ts · nodeBox.ts · link.ts · linkGeometry.ts · linkRouter.ts · linkEnds.ts · linkDock.ts · linkRoutes.ts · linkLabels.ts · linkMarkers.ts · port.ts · sticker.ts  # networks
│   │   └── axis.ts · legend.ts · axisRadial.ts  # implementations (prefer elements.*)
│   ├── elements/           # Chart-element public barrel (axis / grid / legend / axisRadial)
│   ├── edit/               # The edit model
│   │   ├── basic.ts        # Universal edits (move/moveSpan/brushSpan/brushRect/resize/rotate/slide/cycle/create/toggle/remove/rank/select/set/editText/custom)
│   │   ├── line.ts         # Line-scoped edits (anchor/newSeries/draw/sweep/removeSeries/moveSeries)
│   │   ├── axis.ts · view.ts · scale.ts  # edit.axis.scale, edit.view.* (zoom/pan) and edit.scale.categories — write the schema DOMAIN
│   │   ├── stack.ts · waffle.ts · trend.ts · legend.ts  # edit.stack.* · edit.waffle.fill · edit.trend.* · edit.legend.*
│   │   ├── network.ts · hierarchy.ts  # edit.network.* (connect/rewire/reverse) · edit.hierarchy.nest
│   │   ├── geo.ts          # Geo-scoped edits: presets over the universal edits (move/create/draw/brush) + createRect
│   │   ├── when.ts         # Arbitration predicates
│   │   ├── pick.ts         # Target selection (nearest / proximity)
│   │   ├── route.ts        # collectEdits / resolveChannels
│   │   ├── cursor.ts       # Default cursor read from a mark's edits
│   │   ├── guide.ts        # An edit's self-drawn guide (bounds + snap ring)
│   │   ├── shared.ts       # makeEdit + datum/series helpers
│   │   └── drivers/        # Self-describing interaction modes (plane/move/nearest/sweep/draw/brush/brushRect/moveSeries/probe/axisDrag/pan/slide/connect/nest)
│   ├── constraints/        # Data-layer invariants (clamp/snap/count/unique/maintainSum/ordering/monotonic/spacing/follow/symmetric; define.ts = custom)
│   ├── widgets/            # Named survey instruments (likert/choice/slider/matrix/lineCone/ranking/allocation/…) + designs.ts (the design registry) + parts.ts (answer, card, bar) + shared.ts (look, layout) + theme.ts (guides)
│   ├── guides/             # rule / region / remaining / tip / crosshair / proximity / custom
│   ├── looks/              # rough (geometry) / sketch / cartoon / halftone / custom (shaders); experimental
│   ├── json/               # The JSON spec layer: compile, expressions, registerFunction, recorder
│   ├── ui/                 # The UI layer (not grammar): attach, the part context, contextMenu / actions / handles, the network preset
│   ├── authoring/          # Building blocks for new vocabulary (also `elicitjs/authoring`)
│   ├── format.ts           # Display formatters (number/percent/si/time/prefix/suffix); core/format.ts holds resolveFormat
│   ├── renderers/
│   │   ├── d3-renderer/    # The default SVG renderer: index.ts (the draw), gestures.ts, defs.ts, dom.ts
│   │   ├── canvas/         # The canvas-2D renderer (same Renderer contract): index.ts, draw.ts, focus.ts (keyboard), spill.ts (`overflow: 'visible'`), overlay.ts, filter.ts, gl.ts
│   │   ├── editor.ts       # The inline text editor both renderers open
│   │   ├── pointer.ts      # Pointer gestures for a single-element renderer (geometric hit test)
│   │   └── shared.ts       # Paint layers, style fields, gesture thresholds
│   ├── vocabulary.ts       # Every factory's option list and the JSON grammar tables
│   ├── types.ts            # Type contracts for the whole API
│   ├── api.ts              # The public API, declared
│   ├── api.check.ts        # Compile-time proof that index.ts matches api.ts
│   └── index.ts            # Public API aggregator
├── browser/                # Regression gate: Playwright Test over apps/docs
│   ├── *.spec.mjs          # The tests, one file for each area
│   ├── kit.mjs             # test, open, check and the gesture helpers
│   └── playwright.config.mjs
├── scripts/
│   ├── verify-browser.mjs  # Starts the browser gate (--only, --base, --json)
│   ├── check-warnings.mjs  # Regression gate: zero [elicit] warnings on docs routes
│   ├── check-exports.mjs   # Gate: exports ↔ api.ts ↔ vocabulary.ts ↔ JSON grammar
│   ├── declarations.mjs    # Reads src/api.ts for check-exports and gen-spec-schema
│   ├── check-bundle.mjs    # Gate: the bundle keeps its diagnostics and ships in the tarball
│   ├── build-lib.mjs       # Compiles src/ to lib/, the JavaScript npm serves
│   └── pack-manifest.mjs   # Points a tarball's package.json at lib/
├── vite.lib.config.js      # Library build → dist/elicit.js
└── package.json
```

Docs live in `apps/docs` at the repo root (aliases `@elicit` → this package's `src/`).

Public packaging:
- `elicitjs` — ES modules compiled from `src/`, one file each (`lib/index.js`), with types from `lib/api.d.ts`. In the repo it resolves to `src/index.ts`.
- `elicitjs/authoring` — the authoring kit.
- `elicitjs/dist` — a prebuilt single-file bundle (`dist/elicit.js`).
- `d3` v7 is a peer dependency.

---

## Affordances, guides, and effects

Three visual statements, three homes (do not collapse them):

| Kind | Meaning | Home |
|------|---------|------|
| **Style** | what the data is | channels |
| **Guide** | what the RULE is | an edit's `guide` — `bounds` / `catchment` / `track` |
| **Effect** | what is HAPPENING | `spec.effects` — `hovered` / `selected` / `grabbed` |

An effect has two layers. The **state** is what is happening to a row (`hovered`, `selected`, `target`, `grabbed`). The **treatment** is how rows look because of it: a state's own style is the *highlight* (rows in the state), its `others` is the *mute* (rows in no state while it has one), and `neighbours` extends the highlight to linked rows on network and hierarchy data. Add a treatment, not a state, when the question is how something looks.

**Motion** (`spec.motion`, `core/motion.ts`) is a fourth, separate thing: how a drawn value gets to where it belongs. The engine decides it before the scene reaches a renderer, so both renderers, hit-testing and effects see the same eased geometry. There are two clients on one clock. The hierarchy's layout eases rows before `build()`, so links follow. A mark with `motion: true` eases its nodes after `build()` (`core/engine/carry.ts`), which is the only way to ease a position on a discrete scale: a `rank` has no value between two slots. A client opens a track and steps keyed pixel values toward goals; `update()` re-renders each frame until every track arrives. The data is never eased. A grabbed row is never eased either: along an edited channel whose scale has slots it is drawn at the pointer, and it eases into its slot on release. A `motion` link is morphed by the same node client: when its route changes form (an end takes another side, a node starts blocking it), it eases from the route it last drew to the new one in about 140 ms, with its markers, end handles and label riding the line. The link says which nodes ride where (`rides`, `routeForm`, `routeEnds`), so the engine never reads its `type`. The row in the hand, and the frame after its release, draw at once.

**Paint order.** Within the mark layer, scene order is z-order (`paintOrder`: glyph parts by row, then `raise`d nodes). The effects (a hovered node's outline, a mute) paint above the marks. A node stamped `atop` paints above the effects, in its own top layer in both renderers: port dots, a link's end handles and a marker at a port, so what sits on a node's edge is never covered by that node's outline.

**Handle contract** (`handles` on every mark that draws a grip, one rule in `handleRule`): unset draws a handle where an edit reaches the row, `true` drawn+grabbable (as ink when nothing edits the mark), `false` neither, `'hit'` invisible but grabbable. Axis/legend end-grips go through `resolveHandles` too.

**Spans** (`x1`/`x2`, `y1`/`y2` on bar, rect, tick, area, curve, rule): one end is enough; the missing end is the baseline (`spanEnds` in `plot/mark.ts`).

**A glyph whose shape IS the control** (a face's eyes / brows / mouth) needs no `handles` option at all: each feature is its own mark, so the mark you can see is the thing you grab. `node.dm` remains the contract for a handle whose travel range isn't a scale, and a `composite` box stamps it for a positional local channel — so `guide: { track: true }` draws a range that is genuinely the mapping the edit inverts through.

**Proximity signifiers:** drivers with `selects: true` (nearest, sweep, brush*) auto-enable `catchment` when `guide` is omitted; set `guide: false` to silence, `guide: true` for bounds+catchment, or `guide: { … }` for the full grammar. Theme tokens: `theme.guide.bounds|catchment|track` and `theme.constraint.color`.

**Parametric glyphs** (`trend`, `trendBand`) and **map chrome** (`geoBasemap`, `geoTile`) are not create targets — document create-fitness per mark (see `MARK_CONTRACTS.md`).

---

## Docs (`apps/docs`)

A Next App Router site in `apps/docs`, with **live-editable** examples (`react-live` editor + Reset to default). It is the project's only documentation — the older harness-based `docs/` tree was retired in favour of it.

**Everything for a page lives in its route folder.** `apps/docs/app/marks/bar/` holds `page.mdx` (the prose, as markdown), `api.tsx` (the reference table, as JSX), and `_examples/*.example.txt` (the chart bodies — a bare `mount(Elicit({…}))` script each). The page imports its examples directly:

```mdx
import verticalBar from './_examples/a-vertical-bar-chart.example.txt';

<Section id="basics" title="Band × value">

The band axis slots the bars; the linear axis sets their length from a baseline.

<Example code={verticalBar} title="A vertical bar chart" blurb="x band, y value." />

</Section>
```

`_examples/` is a Next private folder, so it never becomes a route. The `.txt` extension is deliberate: it stops the bundler parsing a chart body as a module, which would inject dev HMR / `import.meta` into the string the editor evals. `elicitjs-docs/lib/nav.ts` is the sidebar; a page's in-page anchors are read from its `<Section>` ids. `@elicit` aliases `../elicitjs/src/index.ts`, so every example on the site runs against the library source.

Two rules worth knowing before editing the docs UI:

- **Section ids are load-bearing.** `verify:browser` roots assertions at them with descendant selectors (`#band .chart > div`), so the id must stay on an element that *contains* the examples. That's why `<Section>` exists and why the MDX pipeline runs with **no remark/rehype plugins** — `rehype-slug` would move ids onto the `<h2>` and silently break ~20 checks.
- **Prose is JSX, not HTML strings.** `dangerouslySetInnerHTML` appears exactly once (the `getData()` panel, which formats its own HTML). Don't reintroduce it: rendering markup from a string is what made a whole class of "tags printed on screen" bugs invisible.

The docs are also the **test suite**: `npm run verify:browser` boots this site, evaluates every example, and drives real gestures against them. `npm run check:warnings` visits every route twice, once with each example built from its JSON spec (`?spec=json`), and fails on any `[elicit]` warning.

Chart surfaces are client components (`'use client'`); a Next page that embeds one must be a client boundary too.

---

## Roadmap

- Faceted layouts (one spec drawing small multiples). Several charts over one dataset already work (`Elicit.dataset`); a chart over derived data (a histogram of another chart's points) and independent zoom per chart do not.
- More adopters of `motion: true` (bars under `maintainSum`, a Likert answer) and feedback for a write a constraint refused / alternate renderers (WebGL).
- Needle uncertainty fuzz.
