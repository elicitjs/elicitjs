# Changelog

All notable changes. ElicitJS is alpha: minor versions may change the API.

## 0.9.0-alpha.0

Networks can link rows of several tables, and four new layouts search for a drawing with few crossings. A links table is now undirected unless it says `directed: true`, so add that to a table whose links have a direction.

**Added**
- Four network layouts that search for their drawing, for networks whose links cross in ranks. `layout.network.flow()` runs every link in `direction` except one in each cycle, `untangled()` crosses the fewest links, `compact()` takes the least room and `hub()` puts the node with the most links in the middle. The page waits for the search: about 0.5 s for 30 nodes and 1 s for 60 or more. Adding a node with `place: 'new'` takes a few ms. `layered` stays the fast choice, and no widget changes its layout.
- `layout.network.readable()` draws a network with those four and keeps the drawing that is easiest to read: one that fits the plot, then the one with the fewest crossings, links against `direction` (in a `directed` table) and turns. It takes as long as the four together.
- `edit.sets.difference()` extracts the members of one set that another does not hold into a new set, as `intersect()` does for the shared ones. `ui.sets()` shows it as Subtract, and `edits: { difference }` names it.
- `edit.sets.group()` puts nodes in a new set in one step. `ui.sets()` shows it as New set in the batch bar, and `edits: { group }` names it.
- `chart.control(name, i).accepts()` on an edit that takes a set (`sets.toggle`, `union`, `intersect`, `difference`) gives every set in `domain`, and in `values` those the rules accept now. It gave nulls.
- A constraint reads the tables as they were before the commit in `ctx.tablesBefore`.
- `validateSpec` also reports unresolved `ref` targets, mark and layout table bindings, `ports` placement, and seeded key, reference, link, tree and sets violations.
- `acyclic: true` on a links table declares a directed acyclic graph (DAG). It implies `directed: true` and `selfLoops: false`, warns on cycles in seed data, and rejects writes that close a cycle.
- `onDelete: 'cascade' | 'restrict' | 'setNull'` on `ref` and link end columns (defaults to `'cascade'`) controls what happens when a referenced parent row is deleted. Deleting a row is refused when a `'restrict'` reference still points to it, or when a cascaded change would touch a locked row or violate a constraint on the referencing table.
- `to: 'table'` shorthand on `ref` and link end columns targets that table's key column without naming the column.
- Bipartite and multi-entity networks: `structure: 'network'` no longer requires a `role: 'nodes'` table when every link end declares `to`, and `plot.link`, `ports`, `edit.network.*` (`connect`, `rewire`) and `layout.network.*` place and link rows across separate source and target tables.
- Key integrity and automatic key-rename cascading: key columns enforce uniqueness and non-null values on writes, and renaming a row's key updates referencing `ref` and link end columns atomically in the same commit.
- `dataset.getStructure()` (and `chart.getStructure()`) returns a read-only summary of the dataset's tables, keys, references and links tables.
- `selectAll({ table })` and `selectWhere(..., { table })` target any table in a multi-table dataset.

**Changed**
- `directed` on a links table is now a plain boolean that defaults to `false` (undirected). A links table without `directed: true` treats A→B and B→A as the same edge and rejects reciprocal pairs unless `multi: true`.
- Seed rows in `data` and `setData()` are now accepted as given instead of silently dropped when they violate tree, sets, key or reference rules. Violations log a `seed-rows` warning once, while later writes (`edit`, `ds.set`, `ds.apply`) enforce every rule and reject new violations.
- `ds.apply([...])` validates multi-table batches atomically at the end of the batch, so adding a link and its target node in one batch succeeds regardless of operation order, and an invalid reference rejects the batch instead of deleting the row.
- Multi-table positional axes (`edit.axis.scale`, `edit.view.zoom`, `edit.view.pan`) now update and read every field bound to the shared axis across tables.
- `answerText` in `elicitjs/agent` summarizes every table in multi-table network answers.
- With one set inside another, dropping, joining or creating a node there records it in the inner set only; it is in the outer one through that. It recorded both, so the node took two places under `maxSets` and stayed in the outer set when the inner one moved out. Rows already in the data stay until a plain drop replaces them. `edit.sets.leave()` on the outer set also leaves the sets inside it, `intersect()` and `difference()` compare what the sets hold through nested ones, and `constraints.sets({ disjoint, subset })` count a member that is in a set through another. `maxSets`, `minSets`, `maxMembers` and `minMembers` still count direct memberships.
- The batch menus of `ui.sets()` say how many of the selected items are in each set, as in `Alpha (2 of 3)`.
- `layout.sets.arrange()` moves an item only when that clears an overlap or makes the sets clearly smaller, so its own output stands and an edit no longer moves the whole chart. It also separates sets that share no member, counts an empty set and rows its `where` leaves out as obstacles, and reads members through nested sets.
- Hovering an item lights the sets it is in (`effects` over neighbours), as hovering a set lights its members.
- `ui.sets()` disables a set the rules would refuse, leaves out a Dissolve they would refuse, updates its chips after a click, and lists an empty set when `constraints.sets({ set })` allows it. Its batch bar shows only while two or more items are selected, and a set under the pointer shows its own buttons without a nearby item's chips.
- Dissolving a set is refused when it would leave a member below `constraints.sets({ minSets })`.
- `layout.network.layered` and `layout.network.tree` with `place: 'new'` put each new node at the free place where the links cross least, in line with the nodes already drawn and after what leads to it. A new node used to keep its offset from the nearest placed node, which ran links through each other and, in a crowded drawing, left nodes overlapping. The other nodes stay as they are. `layout.network.force` places new nodes as before.
- `elicitjs-mcp` and the json-render, A2UI and OpenUI adapters need this version.

**Fixed**
- `constraints.sets()` with `minSets` or `minMembers` above 1 refused every step towards the minimum. `maxDepth`, there and in `constraints.contain()`, refused moving a node that was too deep to a shallower place that was still too deep.
- `edit.sets.union()` deleted the links that named the merged set. They now name the set that stays.
- Deleting a row whose cascade removes a tree node left the links and nesting rows of the nodes inside it. They go in the same step.
- Deleting a row that other rows of its own table reference was refused as a dangling reference. `onDelete` now decides, at any depth.
- Renaming a node's key was refused, with no warning, when the seed already held a duplicate link, a second parent or a repeated membership at that node.
- Links between two tables that share key values: folding a node hid links to the other table's row of the same key, and on an undirected table 1→2 and 2→1 counted as one link.
- `layout.network.*` over links between two tables ignored `where`, placed a container beside its own contents, and skipped a row with no position that its mark could not size.

## 0.8.0-alpha.0

The library is now written in TypeScript. The import paths and the API are the same, and the package still holds plain JavaScript that runs on Node 20.11 or later. An option given a value of the wrong type now warns.

**Added**
- Every option checks its value. `point({ opacity: 'half' })`, `axisX({ ticks: 'lots' })` and `Elicit({ width: 'wide' })` each print one `invalid-value` warning that names the option, what it takes and what it got. The chart still draws with the value as given. The checks come from the same types an editor shows, so an option typed `any`, such as `fill`, takes anything.
- `validateSpec` reports the same mistakes in a JSON spec, each with its path.

**Changed**
- The package holds compiled files in `lib/` where it held `src/`. Code that imported a file by path from `elicitjs/src` must use a public entry point: `elicitjs`, `elicitjs/authoring`, `elicitjs/agent` or `elicitjs/dist`.
- The compiler now checks every export against its declared type, so the declarations match what the library does.
- `elicitjs-mcp` and the json-render, A2UI and OpenUI adapters need this version.
- In TypeScript, a custom edit's `ctx.node` is `FeatureNode | null` and `ctx.event` is the DOM event, or undefined for a gesture made by `chart.control`. Both were `any`.

**Fixed**
- `waffle({ unit: 0 })` hung the page. A `unit` that is not a positive number warns and counts as 1.
- A single edit where a mark takes a list (`edits: move()`) stopped some marks from drawing. It now works on every mark, with a warning to write a list, and so does one channel name in an edit's `channels`.
- The declared types cover what these options already took: a Date for `clamp`'s `min` and `max` and `snap`'s `origin`, a d3 time interval for an axis's, grid's or legend's `ticks`, `'count'` for an axis's `channel`, and a format string for `widgets.slider`'s `format`.

## 0.7.0-alpha.4

**Added**
- The canvas renderer takes the keyboard. Each mark that has a Tab stop in SVG has one on canvas, with the same role and name for a screen reader, the same keys and the same focus outline.
- `edit.editText()` types on canvas, in the same text field as SVG.
- `overflow: 'visible'` draws past the chart's edge on canvas, and a mark out there can be dragged.
- An effect's `filter` draws on canvas in Safari.

**Changed**
- `edit.select()` defaults `multi` to `true`, matching `edit.brushSelect()`, so Shift+click and Meta+click add or remove rows without extra options. Pass `multi: false` to restrict selection to one row.
- `edit.line.sweep()` matches `edit.move({ pick: 'sweep' })` and no longer forces `guide: true` by default (its catchment ring still draws automatically).
- Driver sessions are isolated per driver name (`ui.session[featureId][driverName]`), so sibling drivers on the same mark cannot overwrite each other's session keys.
- Any edit may return a composable multi-table write `{ rows, tables }`, validated atomically across every table. Structural pointer preconditions on `edit.line.moveSeries()` and `edit.geo.createRect()` now live on `accepts`, leaving `when` purely author-owned.
- `chart.edits()` exposes typed `parameters` (with live set key domains) for `edit.sets.toggle()`, `edit.sets.union()`, and `edit.sets.intersect()`.
- A thin line or path in SVG answers the pointer 4px either side, as on canvas.
- Through a drag in SVG, the held mark's cursor shows over the whole chart, as on canvas.
- Large diagrams respond faster. Hovering, dragging and folding recompute only the link routes and labels that something moved near, and a redraw touches only the elements that changed. A chart draws at most once a frame while it eases.
- On a large canvas chart, a press or a drag no longer filters the whole canvas to darken one mark.

**Fixed**
- An edit that names a channel the mark does not have warns `edit-never-fires`, and `edit.move()`, `edit.line.sweep()` and `edit.geo.move()` warn `ignored-option` on a second argument. Both were dropped silently.
- On canvas, the pointer finds the mark directly under it before one it only comes near, a port or a link's end handle before the node it sits on, and each handle of a row by itself.
- On canvas, hover follows a drag, and a mark that appears, moves or eases away under a still pointer updates the hover and the cursor. After a release the cursor is the one of the mark under the pointer.
- On canvas, a custom mark whose path gives only `d` can be pressed.
- An annotation beside the plot keeps room for its text in the font the page draws it in, where a wide page font ran past the chart's edge.

## 0.7.0-alpha.3

**Added**
- `chart.view` zooms and pans a chart from code: `zoomBy(factor, about | options)`, `panBy(dx, dy, options)`, `reset(options)` and `get()`. Each call writes every moved axis's domain in one undoable step. The limits come from a declared `edit.view.*`; `limit`, `minSpan`, `min` and `max` override them. `get()` returns the zoom `level`, the `levels` and `domains` per axis, and `zoomed`.
- `chart.semantics()` describes the chart as text and actions: its label and description, the stage, each table's items with their formatted values and the edits that act on them, per-field summaries and diagnostics. The chart takes `accessibility: { label, description, tables }`, and an edit takes `label`, `unit` and `valuePoint`.
- `chart.control()` takes an `EditInfo` from `chart.edits()` as well as a name, so every edit placement can be controlled, named or not. An `EditInfo` carries `id`, `operation` and `parameters`.
- `EditControl.perform(value)` runs a value or trigger edit and returns a `ControlResult`, with a `status` of `accepted`, `adjusted`, `unchanged` or `rejected`.

**Changed**
- `focusOutline` is on by default. A mark with keyboard focus on an SVG chart shows its hover outline, and the browser's indicator stays as the fallback for forced colours. A pointer press no longer outlines the mark. Set `focusOutline: false` only when the page draws its own focus indicator.
- A built-in theme on a page of the opposite mode (a light preset on a dark surface, or a dark one on a light surface) takes text, paper and UI colours that match the page. Explicit theme overrides still win. Dark surfaces are detected from any CSS colour, where only 6-digit hex was read before.
- A waffle's hover and selection outline traces the filled cells, stepping around a part-filled top row, where it boxed the whole grid. Circle and glyph cells get rounded corners.

**Fixed**
- `setData()` checks values against the declared domains, so a zoomed view no longer warns about rows outside the window.
- UI overlays and the context menu keep their screen offset and size inside a page scaled with a CSS `transform` or `zoom`. On a chart drawn smaller than its size, a right-click finds a mark within the same screen distance.
- A drag no longer copies every table on each move, and rows that did not change are skipped when a dataset commits. Text wrapping and node geometry are cached between frames.

## 0.7.0-alpha.2

**Added**
- The `elicitjs/agent` entry point exports scoped catalogs, validation, repair, patching, audit, answer readback and `exchange` for live chart edits and host actions.
- `Elicit.charts` mounts linked charts on one dataset. Dataset changes track the actor and touched cells.
- Three optional React adapters ship separately as `elicitjs-json-render`, `elicitjs-a2ui` and `elicitjs-openui`.
- Six diagram widgets, each with a UI preset:
  - `widgets.stateMachine({ states, transitions, initial, direction })`: states, composite states that hold others, a start dot, final states and choices, with transitions labelled by event.
  - `widgets.architecture({ nodes, relationships, direction })`: a structured software architecture diagram. People, systems, containers, components, databases and queues as cards with optional groups and labelled relationships.
  - `widgets.swimlanes({ lanes, steps, links, direction })`: steps in the lanes of who does them. Drag a step across a line to hand it to that lane; add, rename and remove lanes on their axis.
  - `widgets.classDiagram({ classes, relations, direction })`: UML classes in three compartments you type in, stereotypes, and the six relation kinds with their multiplicities.
  - `widgets.sequence({ participants, messages, autonumber, showActivations })`: participants with lifelines, and messages in order. Drag a message to reorder it, drag either end to another lifeline, and rename a participant on its axis or remove it from the menu. Activation bars are optional.
  - `widgets.phases({ phases, tasks, links })`: a plan of action across discrete phases, without continuous dates. Drag a task between phases or up and down to reorder, edit phases on the top axis, and optionally link tasks.
- `hollowTriangle` and `hollowDiamond` link markers: UML's generalization and aggregation ends.
- `text` takes an `x1`/`x2` (or `y1`/`y2`) pair and sits at the middle of the span.
- A context menu row takes `swatch` (a colour beside its label) and `checked` (a tick).
- `guides.annotate(text, { at, side, line, show, yield, width, fill, stroke, fontSize })`: an annotation about the chart beside the plot (it keeps a band of the margin) or inside it, with a line to a mark's piece or a point in data values. `show: 'until-used'` removes it once the data has changed; it fades while the pointer is on something to act on. An edit takes one as `guide: { annotate }`, where `annotate: true` writes the gesture. Theme tokens at `theme.guide.annotate`.
- `widgets.allocation` takes `strategy`, `step` and `labels`. With `strategy: 'cap'` the bars start at 0, the sum stays at or below `total`, a drag stops at what is left, and the chart says how much is left. `step` snaps each share to a multiple. `labels: true` writes each bar's value above the bar.
- The `flowchart`, `conceptMap` and `causalMap` UI presets draw Add buttons under the board. A click or a tap adds a node in a free spot and opens its name for typing.

**Changed**
- An axis draws each category control only when one of its edits takes it: no ＋ without an add edit, no × without a remove edit, and plain labels without a rename edit.
- A `shape`'s node box follows its outline's width and height, not a square of its size, so links meet a wide shape on the side that faces them.
- A link with `arrow` read per row no longer warns that `sourceArrow` or `targetArrow` is unused.
- On a vertical axis, a category's × sits past the end of its label.
- An edit that adds a row by picking a band or point slot (a Likert scale, a grid of cells) shows `pointer` on the plot, not `crosshair`. `crosshair` stays for adding a row at a position on a continuous scale.

**Fixed**
- `layout.network.tree` keeps sibling order when two extents differ by under a pixel.
- `edit.toggle()` with no `channels` reads the mark's category positions on either axis: a click on a grouped `barX` writes the category and the group, where it wrote `null`. A toggle placed on a channel reads that channel. An explicit `channels` still wins.
- `edit.create()` on a chart element mints no row; it warns `edit-never-fires`, as it did before, and the click now does nothing.
- `edit.create()` on `trend` or `trendBand` mints a row only when `defaults` or a schema default sets the intercept and slope fields; otherwise it warns `edit-never-fires` and mints nothing.
- `edit.create()` on a mark that encodes none of its channels with a field, such as a rect drawn only from spans, warns `edit-never-fires` and names the span channels to use. The extent warning (`schema-incomplete`) counts the span channels a `create` names as seeded.
- A set that loses its last member returns its fitted size columns to their schema `default`, or shrinks to its padding and warns `schema-incomplete` when none is declared. Before, it kept its last fitted size.
- `edit.sets.union` and `edit.sets.intersect` read `table` like the other sets edits: a name, a role, or `"sets"` for the only sets table (the default). An unknown table warns `unknown-table`.
- A link to a node that no node mark draws (because of `where`) meets the node's centre, where it stopped on a guessed 24 px box. A self-loop there draws as on a node with no box.
- A `link` mark with no mark drawing its nodes table warns `missing-option` once, with a hint to add a node mark, in place of a `degraded-drawing` warning for every link.
- The reversed-ring warning on maps says to rewind exterior rings clockwise, as d3-geo reads them.
- A hover outlines a row only in the marks that draw it. A mark whose `where` leaves the row out outlined its first node instead, so hovering a card sort's pile also outlined a category.
- A label lit by a row-wide hover (linked charts, `others`, `neighbours`) shows the cursor of the mark beneath it that a press there drags, where it showed the default arrow. Both renderers.
- A locked row that arrives with no position is placed by the chart's layout, like any other row. Before, the row had no place and no box was drawn for it. A locked row with a position still never moves.
- A title, subtitle or caption wraps at the width of the font it is drawn in: its own, else the theme's `font.family`, else the font the chart inherits from the page. Before, the text was measured in the default font, so a title could run past the chart's edge.

## 0.7.0-alpha.1

**Breaking changes to the authoring kit**

The following helpers are now internal. Remove their named imports from
`elicitjs/authoring` and replace calls through `authoring` in `elicitjs` or
`elicitjs/dist`. Built-in marks, edits, JSON keywords and saved row formats
are unchanged by this cleanup.

| Removed names | Migration |
| --- | --- |
| `orientationOf`, `bandSpan`, `rangeExtent`, `slotOf`, `slotWidthOf`, `offsetScaleOf` | Use `resolveValueAxis` for the value axis, `categorySlot` for a grouped band and the scale's `range()` for its endpoints. |
| `HANDLE_DEFAULTS`, `warnUnknownElementOptions` | Use `resolveHandles` for resolved handle sizes and colours. Validate custom options locally and report problems with `warn`. |
| `arcSpan`, `needleTriangle` | Supply your own angles and vertices using `polarToXY`, `arcPath` or `arcSpine`. |
| `readParams`, `anchorsOf`, `valueAt`, `lineSegment`, `envelopePolygon`, `nestedEnvelopes`, `sampleLines` | Use `plot.trend` or `plot.trendBand`. For a custom fit, compute the samples locally and position them with `encodeValue`. |
| `LINK_SHAPES`, `sampleQuadratic`, `sampleCubic` | Use a built-in `plot.link` curve or supply your own path and sampled points in a custom mark. |
| `groupByPosition`, `stackFieldOf`, `stackOrder`, `orderMembers`, `stackLayout`, `stackDescriptor` | Use the `stack` channel on bars or arcs. A custom stack needs its own grouping, bounds and edit geometry. |
| `channelDomain`, `acceptPick`, `acceptGesture`, `PICKS`, `STEP_GESTURES`, `andWhen`, `nudgeTarget` | Read the scale domain or use `discreteDomain`. Set `pick`, `gesture` and a combined `when` on `makeEdit`. The engine handles keyboard nudges. |
| `distanceToMark`, `hitTest`, `edgeInsetOf` | Use `chart.hit(point, { reach })` for a scene view or `nearestMark` for a row index. Define custom distance and inset rules locally. |
| `widgetLook` | Use `theme.widget` and `registerDesign` to style a widget. |
| `projectBounds`, `createProjection`, `tileCover`, `tileUrl` | Use `ctx.projection` in a mark, project corners with `projectPoint` and configure map tiles through `plot.geoTile`. |

The subpath also stops exporting the TypeScript types `LinkShape`, `LinkSegment`,
`LinkBox`, `LinkShapeOptions`, `Tile`, `Shape` and `Check`. Define local types
for custom connector geometry, tile records or widget validators.

**Added**
- Group writes with `chart.transaction(() => { ... })` or `dataset.transaction(run)`. The group closes even when the callback throws. The closer form still works.
- TypeScript infers event arguments and the shape of `getData()` from the schema. A compiled view no longer promises a schema. Check for one when compiling dynamic JSON.
- Bind a column with `channels: { x: "year" }`. Keep the object form to add an edit or scale.
- Define schema fields with a type name, a numeric pair or a list of strings. JavaScript and JSON accept both short and full forms.
- Use `edit.move("y")` or `edit.move(["x", "y"])` for a mark-level drag.
- `edit.brushSelect({ shape, multi, exclusive, clear, live })`: drag a marquee rectangle (`'rect'`), freehand polygon (`'lasso'`), or 1D band (`'x'` / `'y'`) to select every mark inside across any positional scale (including `where`-split node marks and link segments in networks and hierarchies).
- `edit.duplicate({ channels, defaults, mode, when })`: Alt+drag (by default) clones a mark with its row data — or every selected mark in a multi-selection — and drags the copy(ies) in one undo step while leaving the originals untouched. Automatically mints fresh keys when the schema declares `key: true`, and pairs directly with `edit.move()` on the same mark.
- Multi-selection support across edits: acting on any mark inside a multi-row selection applies to every selected unlocked row for `edit.move()`, `edit.duplicate()`, `edit.cycle()`, `edit.remove()`, `edit.slide()`, `edit.resize()`, `edit.rotate()`, and `edit.hierarchy.nest()` (in addition to `edit.legend.category()` and `edit.legend.value()`).

**Changed**
- The cursor shows more of what a press does. Empty space shows `crosshair` where a click adds a row (`create`, `toggle`, `edit.line.anchor()`, `edit.line.newSeries()`, `edit.geo.createRect()`), `grab` where a drag on the plot turns it (`rotate` with `pick: 'plane'`), and nothing where no pointer edit acts. It used to be the default arrow. A mark shows `copy` for `duplicate`, `alias` for `edit.network.connect()` and `rewire`, and a held `grab` handle shows `grabbing`.
- An edit with `when` shows its cursor only while `when` accepts, asked as the pointer comes over a mark or the plot and again when a modifier key changes. Alt over a mark with `move()` and `duplicate()` turns `move` into `copy`. A mark whose only edit is gated shows the default arrow until it accepts. `when` is now also called on hover, with the keys held then.

**Fixed**
- SVG renderer in `planeOnTop` mode now keeps `unclipped` margin chrome (legend swatches and axis handles) interactive while the interaction plane handles plot gestures.
- Hierarchy `CARRY` no longer double-shifts children that were already moved directly in the same commit (such as when moving a brushed container together with its child).
- A selected row keeps its selection when a write changes its values and moves it past other rows with a unique scalar key. Undo and redo reuse the saved snapshot and match large selections faster.
- `selectWhere(predicate, { all: true })` now selects every matching answer. The three-argument form still works.
- Strict TypeScript projects can import the package, the bundle and the authoring kit with JavaScript checking disabled.
- `setDomain` returns false for an unchanged domain and leaves undo and redo alone. Use `null` to reset. An omitted domain now warns and does nothing.
- `selectWhere`, `lock` and `context` predicates receive copies. Reordering the same selection is silent. Replacing the data reports a cleared selection once.
- `control().emit()` keeps its own edit and target. `accepts()` returns copies of the scale metadata.
- Bulk selection and undo avoid repeated scans when restoring rows in place.

## 0.7.0-alpha.0

**Added**
- `edit.remove({ children: 'keep' })`: removing a tree node moves what it holds up to the nearest node that stays (or to the top level), in its place, as one undo step. `'remove'` (default) removes everything inside, as before.
- `ui.network({ links: { items } })`: extra items on a link's icons, after the built-in ones, in the shape of `ui.actions` items. `links: true | false` still turns the icons on or off.
- `widgets.conceptMap`, `widgets.causalMap`, `widgets.decisionTree`, `widgets.cardSort` and `widgets.whiteboard`, each with a UI preset. The whiteboard's preset adds a toolbar: add a sticky, a box or text, pick a colour, remove the selected notes, tidy up.
- `widgets.kanban`, `widgets.flowchart` and `widgets.dataModel`: boards and diagrams built from columns of cards, steps and links, or tables and relationships. Each has a UI preset, `widgets.<name>.ui(chart)`, which returns the `ui` parts for its own edits (+, bins, a right-click menu) to pass to `ui.attach`. The MCP card attaches a widget's preset by itself.
- `editText({ overflow: 'grow' | 'scroll' })`: what typing does when the text outgrows its box. `'grow'` (default) makes the box taller; `'scroll'` keeps a pinned size and scrolls inside it, and a sticker clips its text to the box at rest, ending in an ellipsis.
- Typing is drawn live: each keystroke draws the row as the commit will leave it, so a sticker resizes and docked links and containers follow as you type. Nothing is written until the commit, and Esc puts the drawing back.
- `legend({ tickValues })`: a continuous legend's exact tick values, read as on an axis (Dates or timestamps on a temporal scale).
- `link({ dock: 'auto' | 'side' | 'slide' })`: how an end moves round its node. `'slide'` glides round the outline toward the other end, `'side'` stays on the side facing it, `'auto'` (default) docks orthogonal links on sides and the other curves by sliding. It reads raw, so it can be a column.
- `link({ gap })`: ends that share a side are spread this many px apart, ordered by where their other ends lie and squeezed to fit the side (default 10, `0` stacks them).
- `NodeBox.outline` and `NodeBox.cornerRadius`: a node mark's box can carry the outline it draws. `shape` hands over its shape, `rect` and `sticker` their rounded corners, and a `composite` the part that draws its body, so link ends land on what is drawn. A custom mark's `nodeBox` can give its own `outline`.
- `where: (d, i, rows) => boolean` on every mark: the rows the mark draws, hits and measures. A node's `index` is still the row's index. A composite (and `node`, `face`) hands it to each part that states none. `line` and `area` warn and draw every row. Ports and a node's box are found per row, so two marks over one nodes table can each draw some of the nodes, and `ports` on two of them warns only where both take a row.
- `layout.row({ stretch })` and `layout.column({ stretch })`: every item takes the size of the largest across the line (a column's width, a row's height), written through the `width`/`height` channel or the far end of an `x1`/`x2` (`y1`/`y2`) pair. A stretched line does not wrap. In a fitted container the container fits its widest item first.

- Link ends placed by hand: with `sourceOffset` / `targetOffset` as columns, `connect` and `rewire` dropped on a node's edge (within 8px of its outline) write the side and the place along it, snapped to the middle or a quarter within 6px. A drop on a port writes its side; on the body, `null` for both, so the end docks itself. `rewire` dropped on the end's own node places it again. `authoring` gets no new name; `undock` (the inverse of `dock`) is internal.
- `ui.handles`: where a port holds the middle of a side, the resize grips sit on the corners, 20px clear of every port, and a corner grip moves both sides that meet there.
- `link({ sourceArrow, targetArrow })`: the marker each end draws, where `arrow` puts one. `'triangle'` (default), `'open'`, `'dot'`, `'circle'`, `'diamond'`, `'bar'`, and the crow's foot ends `'one'`, `'onlyOne'`, `'zeroOrOne'`, `'many'`, `'oneOrMany'`, `'zeroOrMany'`. Both read raw, so a categorical column of marker names can drive them. An unknown name warns `invalid-value` and draws the triangle; a name given for an end no row draws warns `ignored-option`.
- `chart.scene()`: a link row's views carry `route` (the drawn polyline, a copy) and `labelPoint` (its label's centre, or `null`). Every other view has `null` for both.

**Changed**
- `needle` draws one shape per row: a round hub at the pivot that tapers to the tip, in the needle's own `fill` and `stroke`. It used to draw the body and a separate hub circle in handle paint. `handleSize` is the hub's radius (default 5, `0` for none).
- `needle({ handles })` and `needle({ handleColor })` are removed: the hub is part of the needle, so colour it with `fill` / `stroke`. `handles: false` or `'hit'` → drop the option; `handleColor: c` → `fill: c`.
- Removing a node of a tree (a links table with `tree` or `nesting`) removes every node inside it, at every depth, with their nesting rows and links, as one undo step. It used to leave them at the top level. The lock and the constraints judge the whole removal: a locked node inside refuses it and warns `write-refused`. A plain links table still removes only the node's links.
- In a chart that draws containers, a node made at a point inside a container joins it in the same undo step: `create`, or any edit that appends one node row. It lands as a drop by `edit.hierarchy.nest` would (the innermost container that `constraints.contain` or `contains` lets hold it), and takes the slot at that point in an arranged container. A node no container there may hold is made at the top level, as before.
- A node made in a `row`, `column` or `grid` layout goes between the others where it was made. It used to take the nearest slot, which could put a node made at the foot of a list above its last item.
- An edit with `gesture: 'commit'` and a driver (`connect`, `rewire`, a relative `move`) no longer runs on a pointer stroke: only a control, the UI or the inline editor's commit fires it.
- `chart.edits({ index })` reports a click or commit step that would change nothing on that row as not `available` (a `reverse` onto a link whose opposite is there). `ui.actions` and `ui.network` leave such an item out and `ui.contextMenu` greys it out. `reverse` warns `write-refused` when fired anyway.
- `layout.network.force` gives a labelled link room for its label, lays out each group of linked nodes on its own and packs the groups round the middle (they used to be pushed to the walls), and warns `degraded-drawing` when the plot is too small for the links' length.
- `layout.network.layered` and `tree` place a new node beside the pinned node it links to, and a group with no pinned node in free space. They used to shift the whole drawing by the pinned nodes' average offset.
- A board widget warns `unknown-option` for a key its items do not read (a whiteboard note's `text` or `colour`, a decision tree node's `name`), naming the keys they do read. Such an item used to draw blank.
- `transaction()` draws once, when it closes, so an action made of several writes lays out and eases once. A scene read or a control inside it draws first, so it never sees the rows from before the last write; a transaction left open draws at the end of the task.
- Pushing overlapping nodes apart against the plot's edge now pushes along the other axis instead of stalling.
- Edits with `gesture: 'commit'` no longer count as competing creators: several marks over one table may each carry a `create` that only a control or the UI fires, with no `edit-conflict` warning.
- Dragging a fitted container by a title or another part that binds no size no longer warns that `fit` found no size channel.
- `connect` and `rewire`: `threshold` (a drop near a node's centre) applies only to nodes that draw no shape. A node with a shape takes a drop on it or within 8px of its outline.
- `reverse` swaps the offset columns with the side columns.
- `move` on a channel with `scale: null` writes the drawn value (x and y in pixels); it used to write nothing. On another channel it warns `edit-never-fires`.
- A fold button's click no longer warns about `fit: 'axis'` channels of the node mark that hosts it.
- `ui.network`: a port's icons go out in line from the node's centre through the port, so they clear round and slanted nodes. With `motion`, the click that ends a detach drag no longer removes the link.
- In a chart that draws containers, `layout.network.*` places whole containers: a link from a row inside one counts as a link from the nearest row the layout places, and a link between two rows of one placed row is left out. With no `where` it places the top-level rows (it used to place every row, contents too). A fitted container is placed at its fitted size.
- `layout.network.layered` widens the gap between two ranks to fit the largest link label it crosses, and keeps labels side by side apart. Drawings whose links have no label are unchanged.
- Link ends land on the drawn outline of every node mark: a circle on its circle, a shape on its shape (it used to be the circle round the shape), a rounded rect on its corners. A side end on a shape travels in from the side until it meets the outline, and an arrow's tip touches it.
- `curve: 'orthogonal'` links now choose the sides that face each other (a port the same way), so an end stays on one side as its node moves. They used to slide round the box. Set `dock: 'slide'` for the old behaviour.
- `sourceSide` / `targetSide` default to `'auto'`, which docks as `dock` says. `null` reads as `'auto'`.
- `curve: 'orthogonal'` links are routed together, one pass over the table: each one round the nodes in its way, legs of different links on one line `gap` px apart and ordered so they part without crossing. A link may cross only the walls of its own nodes' containers. Two facing ends a few px out of line slide along their sides to join straight. A route changes only when its own ends or the nodes near it move.
- Where two boxes overlap on an axis, a link that must leave both by sides on that axis (ports, a pinned side) takes the same side at both ends and loops round them. It used to take the side toward the other centre at each end and cross between them.
- `arrowSize` defaults to `8` (was `6`) and reads per row. Every marker is drawn on it.
- `labelBackground` defaults to `true`: a link label has the theme's backdrop behind it. `labelBackground: false` draws the text alone, as before.
- Link labels are placed, not pinned to the middle: on the longest straight stretch (a level one first), clear of nodes, markers, other labels and, where there is room, other links' lines. The inline editor opens on the placed label.
- `sourceOffset` / `targetOffset` run from -0.5 to 0.5 of the side (they were clamped at ±0.4) and are unset by default, which spreads the ends sharing a side. An offset given pins the end there.
- `authoring.LINK_SHAPES`: a shape's `build` gets `dock(side, along)` for a self-loop, in place of `sourceSide`, `targetSide`, `sourcePort` and `targetPort`. An entry may declare `dock: 'side'`, as `orthogonal` does, and `routed: true` to get `route`, its polyline from the table's routing pass. A shape may return `labelPath`, where its label may sit.
- The inline editor: a press outside it commits and does nothing else, so clicking or double-clicking empty space to finish typing makes no node, and no `ui` part reacts. A blur while the window is away no longer commits.
- The inline editor looks like the text it replaces: same font, colour, alignment and line breaks. Text in a box or with `wrap` wraps at its own width and grows down, and a long word breaks; a single-line editor in a box no longer widens past the box. A sticker's single-line editor is a textarea where Enter commits.
- A sticker with a pinned `height` grows to fit its text, so text no longer spills out of it (unless `editText({ overflow: 'scroll' })`).
- `chart.destroy()` with an editor open no longer throws, and commits nothing.
- A double-click on a label lit by a row-wide hover, or under a raised plane (a pan or wheel zoom), opens the editor on its box. It used to reach the chart as a plain double-click.
- `guides.quadrants`: the axis titles are `xTitle` and `yTitle`, as on `widgets.lineCone`. `x` → `xTitle`, `y` → `yTitle`. An old name warns with the new one and is not read.
- Under a zoom, `edit.slide` sweeps the field's declared domain and a moved span stops at its ends. Both used the zoomed window, so a slide could not take a value past it.
- `samples` given as a count or a time interval (`edit.line.newSeries`, `edit.line.draw`) is laid on the field's declared domain, so a zoom does not move the anchors. It used to be laid on the zoomed window. The default still follows the ticks drawn.
- A mark's `contains: { padding }` warns as `layout.hierarchy.contain({ padding })` does: `invalid-value` on a side that is not a number of 0 or more, `unknown-option` on a side it does not have. The fallback is unchanged.
- `constraints.clamp`: a `min` or `max` that is `null` is read as omitted, so that bound is the field's declared domain. One that is not a number or a Date warns `invalid-value` and is read the same way. `null` used to bound the value at 0, and a non-number wrote `NaN` into the row.
- `constraints.maintainSum({ total })` that is `NaN` or infinite warns `invalid-value` and the constraint accepts every edit. It used to write `NaN` into the rows.
- An option given a value it does not take now warns `invalid-value` and keeps the fallback it had. These used to fall back without a word:
  - `mode` on `edit.slide`, `edit.move` (and `edit.line.sweep`, `edit.geo.move`), `edit.axis.scale` and `edit.scale.categories`;
  - `axis`, `increase` and `extent` on `edit.slide` (a relative slide on an unknown axis wrote nothing);
  - `edit.rotate({ pivot })`, `resize` on `edit.brushRect` and `edit.geo.brush`, and `into` on `edit.line.anchor`, `edit.line.draw` and `edit.geo.draw`;
  - `limit` on `edit.view.zoom` and `edit.view.pan`, and `factor`, `min`, `max` and `minSpan` on `edit.view.zoom`;
  - `strategy` on `count`, `unique` and `maintainSum` (`unique` fell back to `"replace"`, not its default `"reject"`);
  - `unique({ max })` that is not a number, `snap({ step })` at or below 0, `spacing({ min })` below 0, and `contain` limits or tests of the wrong type;
  - `layout.grid({ columns })` that is not a whole number above 0, a negative or non-number side of `layout.hierarchy.contain({ padding })` (an unknown side warns `unknown-option`), and `layout.network.force({ length: 0 })`;
  - `widgets.lineCone({ render })` and `guides.options({ control })`.
- A widget option of a fixed shape warns `invalid-value` when given a value it cannot use, and the widget uses its default. This covers `domain` (`[lo, hi]` with lo below hi; on `region`, `{ x, y }`), `step`, `input`, `samples`, `seed`, `maxChoices`, `maxTokens`, `total`, the `options` / `bins` / `questions` lists and the shape of `value`. A bad value used to be read as given: a reversed or one-ended domain broke the clamp, a domain that was not an array made `interval` throw, `maxChoices: 0` allowed no answer and `samples: 0` drew no lines.
- A widget design whose `extends` names no registered design warns `unknown-name` and takes the parts it leaves out from `ring`. It used to fall back without a word.
- Two marks on one scale that state different `scale`s, or different channel `type`s, warn `scale-mismatch` and use the first. The second used to be ignored without a word. A scale set in `spec.scales` still wins without a warning.
- `ds.set` on a locked row warns `write-refused`. It still writes nothing and returns `false`, as before, and used to say nothing.
- `ui.contextMenu` lists a locked row's values without letting one be picked. They used to be offered, and picking one did nothing.
- A key that an object inside a `ui` option does not have warns `unknown-option`: `motion`, the `on` queries, `ui.actions` items, `ui.contextMenu` entries, `ui.network`'s `menu` and `edits`, and the arguments of `ctx.button`, `ctx.menu`, `ctx.drag`, `ctx.capture` and `ctx.place`. An unknown `ctx.place` `at` warns `invalid-value` and still centres. Only the top-level keys of a part's options used to be checked.
- `link({ curve: "orthogonal" })` warns `degraded-drawing` once when a route stops taking in the nodes in its way before it is clear of them, so a link may be drawn through a node. Charts of any size are routed; there is no node limit.
- `ticks` on `axis`, `grid`, `axisRadial` and `legend` (and in the spec's `axes` / `legends` config) is a tick count only; the exact values go in `tickValues`. `ticks: [array]` → `tickValues: [array]`. An array on `ticks` warns `invalid-value` and draws the default count; it used to be read as the tick values. A legend given `tickValues` formats its labels for the `ticks` count, as an axis does.
- `widgets.ranking`: the list to put in order is `options`. `items` → `options`.
- `widgets.allocation`: the list the total is split between is `options`. `categories` → `options`.
- `widgets.lineCone`: the axis titles are `xTitle` and `yTitle`. `x` → `xTitle`, `y` → `yTitle`.
- The row columns of those three widgets are unchanged: `ranking` `item` / `rank`, `allocation` `cat` / `share`, `lineCone` `r` / `spread`. An old option name warns with the new one and is not read.
- Every widget's `question` defaults to `''`, which draws no prompt. `allocation`, `interval`, `histogram`, `labeledValue`, `region`, `ranking`, `probabilityTokens` and `thermometer` used to draw a default sentence: 'Allocate the budget', 'Set your interval', 'How often?', 'Set the value', 'Drag the region', 'Rank these items', 'Place tokens to express probability' and 'Set the value'.
- A zoom or pan changes what is drawn, not which values are valid. The limit on a quantitative or temporal value is the field's declared domain, or the current one where it reaches further. It used to be the current domain, so on `[0, 100]` zoomed to `[40, 60]` a drag, `ds.set`, `set()`, `editText()`, a `clamp` constraint and a map pin all stopped at 40 and 60. A field declared with no domain has no limit under a zoom. An arrow key steps a value past the window's edge, and `control().accepts().domain` reports the limit. `getSchema()` still gives the current domain, and `setDomain(field, null)` still restores the declared one.
- `theme.font.labelSize` and `theme.font.titleSize` are read: a guide's label takes `labelSize` and an axis title takes `titleSize` (after the axis's own `titleFontSize` option and the theme's `axis.titleFontSize`). Both are `null` in the default theme, which means one px above the base size, so the default theme draws as before. They used to be 12 and 13 and read by nothing. The `survey` theme sets them: its guide labels are now 13 px (were 12) and its axis titles 15 px (were 12).
- A quantitative or temporal domain written high to low (`[10, 0]`) reverses its axis when several fields share it too. It used to be flipped back to low-to-high. Fields on one axis that disagree take the first field's direction and warn `invalid-value`.
- `edit.view.zoom`, `edit.view.pan` and `edit.axis.scale` keep a reversed axis reversed. They used to write the domain low-to-high, which flipped the axis.
- `constraints.maintainSum` leaves context rows (`spec.context`) out of the total, so the total is the sum of the answers, and it never changes a context row. It used to count them in the total, as locked rows. Its cap guide and `guides.remaining` agree.
- `constraints.monotonic` without `along` orders the rows by their position in the table. It used to order them by a column named `x`.
- `guides.crosshair`, `guides.tip`, `guides.proximity` and `guides.image` read their options each frame, so an option given as a function of the chart context follows the data, and a JSON spec may give it as `{ "fn" }` or `{ "expr" }`. They used to read them once, when the guide was made. Still fixed: `mark`, a crosshair's `x` and `y`, `format`, a tip's `text`.
- Every guide label falls back to `theme.font.labelSize`, else `theme.font.size + 1`. It used to be `font.labelSize` for `rule`, 11 for `region` and `remaining`, and `font.size` for `crosshair`. Under the default theme a rule's label is now 11 px (was 12) and a crosshair's readout 11 px (was 10).
- `cornerRadius` is a channel on `bar`, as on `rect`. The `cornerRadius` option is its constant, or a function of the row. Bar used to ignore `channels: { cornerRadius }` and did not call a function. In a JSON spec the option takes `{ "fn" }` or `{ "expr" }` on both marks.
- A `cornerRadius` field with no `scale` on `rect` or `bar` is read as pixels, like `width` and `height`. It used to be scaled into `[3, 18]` px.
- `node`'s `dy` is a label channel, like `dx`. A field or `{ fn }` sets it per row, and the top-level `dy` is still its constant (default -16). It used to be an option, and `channels.dy` went to the dot, which ignored it.
- Removed from `authoring`, where nothing used them: `invertPoint`, `AXIS_CHROME`, `isWebMercator`, `DEFAULT_PICK_THRESHOLD`, `STANDARD_STYLE_CHANNELS`, `degToRad`, `paramChannels`.
- `layout.custom(fn)` returning an array of rows → `write(i, patch)` and `shift(i, dx, dy)`. A layout places rows and can no longer replace them: the array form could delete rows, drop columns and undo a lock. A function that returns an array gets a `write-refused` warning and the array is ignored.
- A chart whose mark names a field with no schema entry, on a table with no rows, warns `unknown-column` and draws empty. It used to throw when the chart was made, and when the last row was deleted.
- An axis handle (`edit.axis.scale`) stops before its opposite end. It used to flip the axis when dragged past it.
- `authoring.linearInvert(px, pxAt0, pxAt1, loVal, hiVal)` takes the channel's scale as a sixth argument, which decides the type of the value it returns.
- `null` at an end of a quantitative or temporal `domain` means no limit on that side, in JavaScript and JSON: `[0, null]` is `[0, Infinity]`. The recorder writes an infinite end as `null` and `compile` reads it back as open. Before, `[0, null]` was read as `[0, 0]` and every write was clamped to 0.
- An open end no longer turns the other end off, and the axis reaches the furthest row on the open side. `[0, Infinity]` used to stop clamping below 0 as well, and drew an axis with no ticks.
- An `open` categorical or ordinal domain takes the values found in the rows: the declared list, then the others in the order they first appear. A seeded or written category outside the list gets its own band and tick, and leaves with its last row. It used to be drawn at the left edge with no tick.
- A value outside a closed colour domain is painted `theme.muted`. It used to take the next palette colour, and the legend listed it.
- An axis with no title is given room for its longest tick label: a margin smaller than the labels grows, as it already did under a title. Long labels used to be cut off.
- A clipping chart (`clip: true`, or a view with zoom or pan) clips guides drawn at data positions: reference lines, regions and edit guides, with their labels. They used to paint past the axes. Tooltips, crosshair readouts and the guides of an axis or a `clip: false` mark still draw outside.
- The second unnamed `node`, `sticker`, `face` or `composite` in a chart has part ids `sticker#2/body`, and so on. Both used to be `sticker/body`.
- Default colours now come from the theme. On the default theme: `text` `#111` → `#1f2937`, `needle` `#1e293b` → `#1f2937`, `arc` `#4f46e5` → `#2563eb`, `trend` `#333` → `#374151`, `dotStack` ghost ring `#bbb` → `#9ca3af` and count label `#555` → `#6b7280`, `waffle` empty cells `#eee` → `#e2e8f0`, `geoLine` and `geoRect` `#1d4ed8` → `#2563eb`, `geoBasemap` outline `#94a3b8` → `#9ca3af`. They were fixed colours, so text and needles nearly vanished on the `dark` theme.
- A `{ fn }` channel on a part placed in a composite's box is called as `fn(d, i, data)` with the row's index and the whole table, and the part keeps `this` and its context. It used to be called as `(d, 0, [d])`.
- A handle on `area` (`y1` / `y2`) and a grip on `trend` (intercept, slope) is drawn only when an edit can grab it. Set `handles: true` to draw them all.
- `geoRect` edges follow their parallels, so a box is a true rectangle under Mercator. `west` east of `east` by more than half the globe warns `invalid-value`; write a box across the antimeridian with `east` past 180.
- `width` / `height` bound to a field with no `scale` reads the field as pixels, as `scale: null` does. It used to map onto `[0, 1]` px, so each box drew at most 1 px. A stated scale with no `range` still maps onto `[0, 1]` and now warns `degraded-drawing`.
- `ui.handles`, `ui.actions` and `ui.network` show their controls on the selected row as well as the hovered one, and keep them while a grip or button has keyboard focus. They showed on hover only, so a finger or the keyboard could not reach them.
- Enter or Space on a focused mark is a click on it (SVG renderer), so the keyboard runs click edits such as `select()` and `cycle()`. Only the arrow keys did anything before.
- `layout.network.force` keeps a settled drawing exactly where it is, and `layout.dodge` packs any number of rows. Rows or nodes that cannot fit in the plot warn `degraded-drawing`.
- A declared `projection` (a name or an options object) and a `geoBasemap`'s `geojson` are read once for each plot size and map window, not on every frame. Changing either object in place after the chart is made is no longer seen; a live d3 projection is still read every frame.
- `link({ motion: true })` eases a change of route form, such as an end moving to another side or a route turning round a node, in about 140 ms, with its markers, end handles and label carried along. The node you drag and the end you drag follow the pointer at once. Off unless the link sets `motion`, as on every other mark.
- Ports, a link's end handles and a marker at a port paint above the effects, so a hovered node's outline no longer covers them (both renderers).
- Where two boxes are apart on both axes, an end's side follows the links at the link's own two nodes, not the majority of the chart's links. Dragging one node no longer turns the ends of a link between two others.
- Ends sharing a side are ordered by where each link heads: a curve's bend, not only its other end. Parallel curves between two nodes take the slots they fan toward, so they no longer cross by the node.
- A link label keeps 4 px more from a marker along its own line, and on an `orthogonal` link it may sit across a rounded corner's run.
- `labelBackground: true` and a hollow marker (`circle`, the ring of `zeroOrOne` and `zeroOrMany`) on a theme with a transparent backdrop take the theme's `handleStroke` before white, so they match a dark page.
- A sticker's label keeps the theme's text colour while it reads on the sticker's fill. Where it does not (contrast below 3:1, such as a dark theme's light text on a light sticker), it takes `#1f2937` on a light fill and `#f9fafb` on a dark one. Light themes are unchanged.
- While you type a node's name, `layout.network.*` waits for the commit: the node grows in place and the others stay put. It used to re-lay the network on every keystroke.

- `edit.trend.*` no longer takes `probe`. A `grip: 'probe'` handle used to measure at its own column, which capped the slope; every trend drag now passes the line through the pointer, so any slope is reachable. `probe` stays on `trend` and `trendBand`, where it places that grip.

**Fixed**
- `curve: 'orthogonal'`: a link crosses an empty container that holds neither of its ends, as it crosses one that holds rows, where `constraints.contain` or a mark's `contains` says the row may hold others. It used to take an empty one for a plain node and go round it, out of the plot when the container spans it (an empty swimlane).
- `curve: 'orthogonal'`: two nodes with less room between them than the link's ends need (its `inset`s and markers), or overlapping a little, are joined by a link that leaves both by the side they share and goes round. Its ends used to cross, and the route looped round both nodes.
- `connect` on a network drawn in pixels (`scale: null` on x and y) warned that there was no invertible scale. It reads the node mark's channels now.
- A link between two nodes with the same centre draws nothing and warns `degraded-drawing`. It used to draw nothing without a word.
- A drop near a concave outline (a star's notch) lands on the nearest place an end can dock. It could land up to 2 px off.
- A stage change in the middle of a plane gesture ends the gesture. An edit of the old stage (a sweep, for one) used to keep writing on the drags that followed `setStage`.
- `brushRect` passes over a locked box, so a locked box drawn over a free one no longer hides the free one from the brush.
- A `point`, `ellipse`, `shape` or `image` row with no x or y value has no box, as it has no drawing. Layouts, ports and links used to place it at the centre of the plot.
- `count({ max })` beside a `lock` dropped a locked row and duplicated another. A locked row is never dropped now; when locked rows fill the table, a new row is refused with a `write-refused` warning.
- `ordering`, `follow`, `symmetric` and `maintainSum` hold for edits that rewrite the whole table: `line.draw`, `moveSeries`, a plane `rotate`, the trend and geo edits. A draw could push a value past the one it must stay under. Where the rule cannot tell which value to keep, the edit is refused.
- An absolute `slide`, and `edit.legend.value`, wrote a broken string on a time or category scale. They write a date or one of the categories.
- Rows made by `edit.line.newSeries`, `edit.line.draw` and `edit.stack.cut` get the table's key. They had `null`, so refs and selection by key missed them.
- Deleting the last row of a field with no schema entry threw.
- `edit.axis.scale` on a log axis moves in decades and never reaches zero. It used to write a domain that crossed zero, and every position became `NaN`.
- `undo()`, `redo()`, `setData` or `set` during a drag ends the drag: the rest of it writes nothing, and redo is kept. The drag used to go on writing over the restored rows.
- A gesture the browser cancels (a touch taken over by scrolling) no longer commits. A link being rewired was deleted.
- `chart.destroy()` removes the `change`, `select` and `hover` listeners that `chart.on` put on a shared dataset. They kept firing and kept the chart in memory.
- A temporal `domain` written as ISO strings, the only form JSON has, is read as Dates. `ds.set` clamps to it and seed rows outside it are reported; before, it was drawn but never enforced. `setDomain` takes ISO strings too. A string that is not a date warns `invalid-value` and the domain is ignored.
- Encoding no longer adds values to an ordinal scale's domain, so a legend lists exactly the domain and colours do not depend on row order.
- A wheel zoom split into one undo step per tick when the pointer moved between ticks. One wheel burst is one undo step.
- A plain `area` (no series) could not be grabbed by `edit.line.moveSeries`, `anchor` or `draw`. It can, as a `line` can.
- On an undirected network, links `a → b` and `b → a` drew on top of each other. They fan apart like any other links between one pair of nodes.
- A composed `legend()` ignored the `title`, `edit` and other options given on the channel's `legend`, which left its edit inert. It uses them.
- A legend with `edit.scale.categories()` and no categories yet showed nothing, so the first could not be added. It shows the "＋".
- A colour ramp over dates labelled its ticks in milliseconds. It labels them as dates, as a time axis does.
- `layout.dodge` with more than 80 rows left overlaps and moved the rows again on every settle.
- `layout.network.force` moved nodes again each time it settled its own drawing, by hundreds of pixels on a large graph, and took about 1 s at 300 nodes. A 300-node layout takes about 0.3 s.
- A stacked bar whose value channel was `{ datum }` or `{ fn }` drew zero-height segments. `{ datum }` stacks; `{ fn }` or `{ value }` warns `channel-form` and draws the bars unstacked.
- `ruleY` / `ruleX` with a `{ fn }` position drew nothing. They draw the line at the value the function returns.
- A `nearest` pick ignored y on a rect with no band axis and could take a square 300 px away. It measures the rect's box on both axes.
- Two unnamed `node`, `sticker`, `face` or `composite` marks in one chart shared part ids, so picking and hover on one went to the other.
- A waffle value below its domain minimum filled cells as if it were above the minimum. It fills none.
- `trend` drew a straight pixel line on log, pow and other bent scales. It follows `y = intercept + slope·x` through the scales.
- `geoRect`'s grab area was the bounding box of its corners, not the box it draws. A `geoLine` drawn from rows was grabbed along straight segments between its vertices, not the line it draws.
- A chart smaller than its margins drew with reversed scales and no warning. It draws at zero size and warns `degraded-drawing`.
- `geoTile` with a `minZoom` far above the view's zoom asked for tens of thousands of tiles every frame. A view asks for at most 512; past that the tiles are drawn at the deepest zoom that fits, with a `degraded-drawing` warning.
- Canvas: text halos spiked at sharp corners, text set to `dominant-baseline: middle` sat higher than in SVG, and a widget design's rounded line joins were drawn square. Canvas strokes match SVG, and rounded joins draw in both renderers. An outline ellipse in SVG is grabbed anywhere inside, as a circle is.
- Canvas: a pointer move just before `chart.destroy()` threw, a renderer mounted again kept its old canvas and listeners, a move to a screen with another pixel density left the chart blurry, and loaded pictures were never released. Destroy is clean, a new mount replaces the old canvas, a pixel-ratio change repaints, and the 512 most recently drawn pictures are kept.
- `ui.attach`: a part that threw while mounting, or a placement anchor or `ctx.onRender` callback that threw on a frame, stopped the parts after it and broke the render. It is caught, a `function-threw` warning names it, and the other parts still draw.
- `ui.actions`: a press that slid a pixel on an icon button hid the icons, which ended a drag from the button before it began. A press on the group's own buttons keeps it.
- `ui`: overlay controls sat at the wrong spot when the chart was inside a CSS-scaled element. They stay on their anchor.
- An `expr` that read a name its context lacks (`{ "expr": "meen" }`) returned nothing silently. It warns `unknown-name` and lists the names the context has.
- A slide on a date field starts from the row's date, by drag or by arrow key. A relative slide did nothing, and an absolute one stepped from the middle of its track.
- On an axis whose domain has an open end (`[0, null]`), a drag, `control().set()`, an arrow key and `clamp` take a value past the furthest row, and the axis grows to show it. The largest value could not grow. An arrow key on a zoomed axis with an open end no longer writes NaN.
- A drag reads values off the scales it pressed on. Where the axis is drawn from the rows, the dragged row used to run away: dragging the largest bar down kept shrinking the axis under the pointer, and the value with it.
- `ordering` no longer moves a field the edit did not touch. When it cannot tell which field moved, as when a `symmetric` interval's end goes past the mean, it refuses the edit, as it already did with no active row. It used to set the mean to the end.
- Stacked bars and pies put values outside a declared stack domain after it, in first-seen order, so each part sits at the same place in every group.
- Undo and redo no longer leave the hover outline on the wrong row.
- A map box across the antimeridian: a press on its second piece resizes the edge pressed (it moved the whole box), dragging an edge no longer turns the box the long way round, and on a longitude domain of the whole globe the box is moved and made across it (stored as east past 180, e.g. west 170, east 190) instead of being pushed back or trimmed at 180.
- A d3 scale given on a `width` or `height` channel no longer warns `degraded-drawing`. `spec.scales.width` for a `width` field with no scale on its channel is still not read (the field is pixels); its warning now says so and where the scale goes.
- `trend` and `trendBand` keep every handle inside the plot. A handle whose point is outside it sits on the line's (or the band edge's) nearest point inside, so the line can always be set: in the `/marks/trend` left/bottom frame the probe grip left the plot once the line was steep, and the intercept handle once the line ran above the plot at the anchor. A slope drag turns the line about the intercept handle where it is drawn. An end grip that would sit on the intercept handle is left out.
- `edit.trend.interceptSpread` and `slopeSpread` put the band's edge under the pointer. They measured from the anchor while the band is drawn about x = 0, so a spread grip jumped off the pointer when the anchor was not 0 or the other spread was not 0.
- `trendBand` on a log or pow axis: the band and its sampled lines bend with the line. They were straight between their ends.
- `trendBand`'s `render` and `distribution`, and `grip` on both trend marks, warn `invalid-value` on an unknown value and use the default. They fell back without a word.

## 0.6.0-alpha.0

**Added**
- `view: { edits: [...] }` on the spec holds the edits on the view itself: `edit.view.zoom()` and `edit.view.pan()`. They move the `x` and `y` domains together and need no axis, so a chart with `axes: false` zooms. `channels: ["x"]` moves one axis.
- `edit.view.zoom({ mode: "magnify" })` scales sizes, text, strokes and layout gaps with the zoom. A size edit writes the same value at any zoom level.
- `edit.view.zoom({ min, max })`: the zoom levels it stops at, as multiples of the declared view.
- `edit.view.zoom()` and `edit.view.pan()` work on a map. They write the `lon` and `lat` domains and the projection moves to show that window, so a map view is undoable and `setDomain` sets it. A `lon` or `lat` domain written after the chart is made is the window on show; a declared one still only limits where a pin goes. `mode: "magnify"` scales pins, strokes and labels with the map.
- `setDomain(field, null)` on a field declared with no domain takes a written domain away.
- `pick: "nearest"` (and `probe`) works on every edit that acts on part of a mark: `edit.stack.cut`, `edge` and `merge`, `edit.waffle.fill`. A proximity pick hands the edit the same node a press would. On a row with several nodes, it takes the one the edit `grabs`: a stack's boundary handle rather than its segment.
- The arrow keys work for a drag edit with a `nearest` or `sweep` pick, and on a pie's boundaries.
- `authoring.acceptPick`, `acceptGesture`, `PICKS`, `STEP_GESTURES`, `grabsNode` and `nodeForRow`.
- `effects.motion` fades each change of state in and out: the highlight, the outline, the `others` mute, `neighbours`, a hover from a linked chart, and ports showing on hover. It is on by default where a highlight changes other rows (a state with `others` or `neighbours`, or a linked hover); `true` fades every state and `false` none. It takes `motion.duration`.
- `ui.attach(chart, parts, { motion })` fades the layer's icons, handles and menus. `true` takes 150 ms; `{ duration }` sets it.
- `guide: { track: true }` on a `move()` on a track's `length` draws the whole route faintly beneath the bar, in the bar's own ink.
- `motion: true` on `plot.track` fills the bar along its route to a new value. Before, it warned that a path can't be eased.
- `type: "boolean"` on a schema field: its values are `true` and `false` and its domain is always `[false, true]`. It scales as a category, `cycle()` flips it, and a created row gets `false`.
- A `fold` channel on a hierarchy's node mark folds a container: its contents are hidden, it is drawn at its empty size, and links to what it holds are drawn to it, merged with a count. `fold: { field, edit: edit.hierarchy.fold(), room: "push" | "overlap", drop: "open" | "stay" }`. With an edit, each container gets a button. Folding writes only the fold column.
- `edit.hierarchy.fold()` folds and opens the node it is run on. Name it with `gesture: "commit"` to run it from `ui.actions` or `chart.control`.

**Changed**
- `structure: "hierarchy"` → `structure: "network"` with a links table declared a tree: `nesting: { nesting: true, fields: { child, parent } }`. `tree: true` is the same fact under its other name. A tree is directed, takes one link between two nodes and no loop; stating the opposite throws. A dataset holds one tree table.
- `role: "nesting"` is removed. A links table is one with `role: "links"`, a fact (`directed`, `multi`, `selfLoops`, `tree`, `nesting`) or a column typed as an end. A dataset may declare several links tables, and tables with no role.
- The two ends of a link are named by column type, never by column order or name: `source: { type: "ref" }` → `source: { type: "source" }`, `target: { type: "ref" }` → `target: { type: "target" }`. On a tree: `parent: { type: "ref" }` → `parent: { type: "parent" }`, `child: { type: "ref" }` → `child: { type: "child" }` (`source` and `target` work there too; the parent is the source). `type: "ref"` stays for any other reference.
- A chart draws a tree as containers only when it says so, with `layout.hierarchy.contain()` or a mark's `contains`. Before, every chart over a hierarchy kept a node's contents inside it. Without either, each node stays where its columns put it, a parent moves alone and a layout takes every row.
- `plot.link`'s `source` and `target` channels no longer take a `field`: the links table's schema names the ends. `link({ table: "nesting", channels: { source: { field: "parent" }, target: { field: "child" } } })` → `link({ table: "nesting" })`.
- A feature that works from a links table takes the only one that fits, and must name it with `table` when several do: `link()`, `edit.network.connect()`, `rewire()`, `reverse()`, `layout.network.layered()` and `force()`. In a dataset with a tree table and a plain links table, `link()` → `link({ table: "links" })`. With none named, it warns and does nothing.
- `layout.network.tree()` and `layout.hierarchy.contain()` work on a tree table. `layout.network.tree()` over a plain links table → declare that table `tree: true`. All four scoped layouts take `table`.
- `constraints.contain().table` and `edit.hierarchy.nest().table`: `"nesting"` → `"tree"` (the only tree table). A table name still works.
- `getSchema()` returns a links table's facts as declared and no `role` a fact or a column type already implies.
- `edit.axis.zoom()` → `edit.view.zoom({ channels: ["x"] })` and `edit.axis.pan()` → `edit.view.pan({ channels: ["x"] })` (`["y"]` for the y axis), declared under `view: { edits: [...] }` instead of on an axis. Their `field` option is removed: they write every field on the axis.
- An edit warns about a `pick` it can't use and keeps its default. Before, it was silently dead (`move({ pick: "plane" })`), or silently taken from the driver it needs (`edit.network.connect({ pick: "nearest" })`). See the Pick section of the docs' Editing page for which edits take which picks.
- A click edit (`remove`, `cycle`, `select`, `toggle`, `create`, `edit.stack.cut`, `merge`, …) warns about `gesture: "drag"` and keeps its own, since a drag ran it on every tick.
- `Edit.grabs` also decides which nodes an edit fires on, not only where its cursor shows. The stack, `scale.categories`, `network.rewire` and area/trend handle checks moved from `when` into `grabs`, so `when` is only the author's.
- A probe keeps the row its press took until the release.
- `authoring.claimPick` → `authoring.acceptPick(options, type, accepted, why?, bound?)`.
- `move()` on a track's `length` is relative by default: the point you grab walks along the route, and the end of the bar moves as far. A press writes nothing. `move({ mode: "absolute" })` keeps the old behaviour, where the end goes to the pointer.
- `neighbours: true` on a node also lights the nodes at the other ends of its links, not only the links. In a hierarchy, every node it lights brings its contents, so a container lit across a link lights what is nested inside it.
- A mute (`others`), `neighbours` and a linked hover now fade in and out by default. `effects: { motion: false }` switches them at once as before.

**Fixed**
- The inline text editor (`editText()`) opens on the text it replaces, in that text's font, colour and alignment, and hides it while you type. It used to open about half a line above a label, as a white form field with the label showing through. On a sticker it keeps the note's colour and wraps as the note does. On bare text it grows as you type. A legend rename is typed over the category's label instead of on its chip. A raised plane no longer covers the editor, and pressing or scrolling inside it no longer reaches the chart.
- An arrow key on a stacked bar's second or later boundary wrote wrong values (`[30, 20, 10]` → `[30, 0, 30]`).
- `edit.line.draw({ pick: "sweep" })` appended a row with no series value.
- Nearest picks now measure a pie slice's distance.

## 0.5.0-alpha.0

**Added**
- Every warning has a stable code, printed as `[elicit] <code>: <message>`. `onWarning(listener)` hands each one over as `{ code, message, path, hint, key }`, with `path` locating it in the spec (`marks[0].channels.y.edit`). The codes are listed on the docs' Warnings page.
- `spec.schema.json` (`elicitjs/spec.schema.json`): a JSON Schema (draft 2020-12) of the JSON spec, generated from the library. It rejects options a factory would ignore.

**Changed**
- `authoring.warn(key, message)` → `authoring.warn(code, key, message, info?)`.
- `ThemeSpec` takes any theme name, as a design registered with `registerDesign` adds one, and an effect's `outline` takes `false`.

## 0.4.0-alpha.0

**Added**
- `path({ closed: true })` joins a line's last point to its first and fills the inside, and `plot.polygon` is that preset: a region with a row per vertex. On a map, `geoLine({ closed: true })`, or a `geoPolygon` with `lon`/`lat` channels.
- `edit.line.moveSeries` drags a whole line, or a closed one by its inside. `edit.geo.moveSeries` is the same on a map.
- `layout.network.layered`, `layout.network.tree` and `layout.network.force` place a network's nodes from its links: ranks for flowcharts and causal maps, a tidy (or radial) tree, and a stress layout for concept maps. `place: 'new'` (default) positions only rows with no position; `place: 'all'` redraws every row when the nodes or links change.
- `layout.tidy` lines a hand layout up into rows and columns on any table.
- Every layout takes `where: (d, i, rows) => boolean`, the rows it acts on; the others stay where they are. Network layouts also run on a hierarchy that declares a links table, so each group of a diagram can have its own layout.
- `ui.network`: a **+** icon on a link puts a new node on it where the pointer met it, with the link re-pointed to it and a new link on to the old target.
- `ui.handles({ rotate, move })`: a grip above the box that turns it (writes `angle`; Shift snaps to 15°) and one below it that moves it (writes `x` and `y`).

**Changed**
- Longitude and latitude are a paired axis. `edit.geo.move`, `create`, `draw` and `brush` are now `move`, `create`, `line.draw` and `brushRect` with the geographic channels named, so `chart.control(name, i).set({ lon, lat })` drives a map edit, `chart.edits()` reports the columns it writes, and a universal edit given `lon`/`lat` channels works on a map mark.
- An editable map line is one row per vertex: give `geoLine` `lon`/`lat` channels (and a `series` channel for several lines). `edit.geo.draw` adds a row per vertex and a line per stroke, `edit.geo.move` drags a vertex and `remove` deletes one. A `coordinates` line is drawn as given.
- `edit.geo.dragVertex` and `edit.geo.removeVertex` are removed: use `edit.geo.move` and `remove` on the row form.
- A declared `lon`/`lat` domain now limits a map edit, as a domain limits every other edit.
- A constant longitude or latitude is `{ datum: 49 }`. `{ value: 49 }` still places and warns.
- `layout.contain` is now `layout.hierarchy.contain` (`{ "type": "hierarchy.contain" }`). A layout that needs a structure is scoped to it, and warns on a dataset of another structure.

**Changed: one name per thing** (breaking)
- Corner radius is `cornerRadius` everywhere: `bar({ rx })`, `rect({ rx })` and rect's `rx` channel, and `sticker({ radius })`. Theme `marks.bar.rx` / `marks.rect.rx` → `marks.{bar,rect}.cornerRadius`.
- `waffle({ shape: 'rect' })` → `'square'` (the default), as on `point`; `shape: 'symbol'` is gone (bind a `symbol` channel). `shape({ path })` → `shape({ symbol })`.
- `legend({ orient })` → `legend({ orientation })`, also in a channel's `legend` object.
- `axisRadial`: `labelFill` → `fill`, `labelOffset` → `tickPadding`, `radius` → `outerRadius`; `orient`, `arc`, `start` and `end` are removed (they never worked: the span is the theta scale's range). It takes no edits.
- `guides.options({ radius })` → `size`; `guides.cellGrid({ pad })`, `clip: { pad }` and the effects outline's `pad` → `padding`; `guides.proximity({ target })` → `mark`.
- `constraints.monotonic({ dir })` → `direction`; `constraints.ordering({ strategy: 'block' })` → `'reject'`, as on `count` and `unique`.
- `edit.scale.categories()` reports one type, `'scale.categories'`, with `action: 'add' | 'rename' | 'remove'` (also on `chart.edits()`).
- `geoLine`'s `connect` and `curve` and `showVertices` on `geoLine` / `geoPolygon` are removed; map vertices follow `line`'s `handles` rule. `link({ curve: 'smooth' })` → `'bezier'`.
- Widgets: the seed is `value` and the range is `domain` on every widget. `allocation` / `histogram` `values` → `value`; `histogram`'s `max` → `domain`; `interval`, `region` and `lineCone` take one `value` object; `region`'s `xDomain` / `yDomain` → `domain: { x, y }`; `multipleChoice`'s `max` → `maxChoices`. `slider`'s default `domain` is `[0, 100]`, like `thermometer`.
- `authoring`: `widgetTheme`, `THEME`, `ORIENT_SPAN`, the `AXIS_OPTIONS` / `GRID_OPTIONS` / `LEGEND_OPTIONS` / `AXIS_RADIAL_OPTIONS` copies, `defineConstraint` and `defineLayout` are removed (use `resolveTheme`, `DEFAULT_THEME.widget`, `ELEMENT_OPTIONS.*`, `constraints.custom`, `layout.custom`). `format.resolveFormat` → `authoring.resolveFormat`.
- `renderer: 'svg' | 'canvas'` works in a JavaScript spec too, as in JSON.
- `ui.contextMenu` item `on: 'mark'` → `on: { mark: 'mark' }` (a `SceneQuery`, as in every part); `ui.handles({ on })` honours every key of it.

**Changed: one rule per behaviour** (breaking)
- `handles` follows one rule on every mark: by default a handle shows where an edit reaches the row; `true` draws them; `false` hides them; `'hit'` makes them grabbable but invisible. On `bar`, `arc`, `trend` and `trendBand` this replaces each mark's own default. A needle's hub always draws; `handles` only picks its paint.
- A span with one end given (`y2` only, …) runs from the baseline to that end on `bar`, `rect`, `tick`, `area` and `curve`, as on `rule`.
- Writes outside a field's domain follow one rule on every path (`ds.set`, `set()`, `editText()`, pointer edits): a closed categorical or ordinal domain refuses the value and warns, a declared continuous domain clamps it, an `open` domain grows. `ds.setDomain` refuses a domain whose shape doesn't fit the field.
- A temporal column seeded with strings or numbers is stored as Dates, and `getData()` returns Dates.
- Every constraint takes `table` (a name or a role); an edit's `table` takes a name or a role too, and an unknown one warns.
- `constraints.count` counts only the respondent's rows, not context rows. `constraints.contain` names rows of the seed or `setData` that break it, keeps them, and refuses an edit only for a break the edit adds.
- Edit options `defaults`, `into`, `inline`, `multiline` and `spans` are accepted only by the edits that read them; elsewhere they warn.
- The primary selection is the lowest selected index everywhere. On a multi-table dataset a row in the primary table is a bare index and any other row is `{ table, index }`, for selection and hover alike; `select`, `toggleSelection` and `hover` take either.
- A direct edit's `when` is asked once at the press and kept for the stroke, as a plane edit's is.
- `rotate` turns the row it targets, and every row only when it targets none.
- `nextStage()` stops one past the last stage any edit declares.
- `elements.gridX` / `gridY` no longer hide the automatic axis on their channel. `legendColor` takes only `fill` or `stroke`.
- `layout.hierarchy.contain({ where })` picks the containers that get padding and fit, not which rows accept a drop (use `constraints.contain` or a mark's `contains`). Every layout that takes `in` accepts the same words, `'all'` included. The rows a layout settles pass through the dataset's constraints.
- Widgets warn on an unknown option. `probabilityTokens` removes a token on Alt-click, as documented.
- `chart.destroyed` tells whether a chart was destroyed.

**Fixed**
- An audit pass over every area: about 110 bugs, each with a regression test (`test/audit-pass-*.test.js`). Among them: `onChange` was handed the live rows; `Elicit(spec)` changed the author's marks; a constraint with no `field` covered only the first column of a two-column edit; constraints pushed locked rows; partial `margins` gave NaN; a no-op drag left an undo step; the selection did not follow its row; the keyboard nudge broke `slide`, relative `move` and `resize`; two-finger touch left a stroke open; a destroyed SVG chart still took clicks; legends overlapped axis labels; log-scale bars drew NaN; GeoJSON regions could not be picked under canvas; `compile` threw bare TypeErrors; a context menu closed on any scroll on the page.
- A plane edit's `when` is asked once per stroke, at the press. A `when` that reads the pointer (`when.near`, `when.far`) no longer pauses a drag as it moves.
- A geo mark that declares no `lon` or `lat` channel says so, and a map edit writes only channels the mark declares.
- `brushRect` shows the right diagonal cursor on each corner.
- A sticker's label turns with its body.
- A node turned by `angle` turns its box: ports, link ends, self-loops and connect drops follow the turned edges, and layout spaces it by the upright box around it.
- `ui.*` places icons and resize grips on a turned node's own sides, and a grip drags along the node's axis.

## 0.3.0-alpha.0

**Added**
- `ui.*`, a layer of HTML parts laid over a chart after it is made (`ui.attach`). Not grammar; reads the chart through its new read surface.
- `plot.track`, a value drawn as a length along a route.
- `spec.layout` (`contain`, `dodge`, `row`, `column`, `grid`, `pack`, `custom`) and `constraints.contain`; slot layouts for container contents.
- Pictures: `src` on `plot.image`, an `image` channel, `guides.image`.
- `looks.*` (experimental): `rough` and canvas shaders.
- `chart.control()` aims at the node an edit acts on; network edits run as transactions.

**Fixed**
- Touch input on phones.
- No hover outline around a node that paints nothing.
- Canvas renderer parity fixes and renderer teardown.

## 0.2.0-alpha.0

Earlier alpha releases (0.1.0-alpha.0 to 0.2.0-alpha.0) are listed on the [tags page](https://github.com/elicitjs/elicitjs/tags).
