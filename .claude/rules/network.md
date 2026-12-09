---
paths:
  - "packages/elicitjs/src/plot/link.js"
  - "packages/elicitjs/src/plot/linkGeometry.js"
  - "packages/elicitjs/src/plot/linkRouter.js"
  - "packages/elicitjs/src/plot/linkDock.js"
  - "packages/elicitjs/src/plot/linkEnds.js"
  - "packages/elicitjs/src/plot/port.js"
  - "packages/elicitjs/src/plot/nodeBox.js"
  - "packages/elicitjs/src/plot/node.js"
  - "packages/elicitjs/src/plot/sticker.js"
  - "packages/elicitjs/src/plot/hitpath.js"
  - "packages/elicitjs/src/edit/network.js"
  - "packages/elicitjs/src/edit/drivers/connect.js"
  - "packages/elicitjs/test/link*.test.js"
  - "packages/elicitjs/test/ports.test.js"
  - "packages/elicitjs/test/multigraph.test.js"
---

# Networks: links, routing, ports

See also the data rule for `directed`, `multi`, `selfLoops` and referential integrity.

## Connector shapes

- A shape is a row in `LINK_SHAPES` (`plot/linkGeometry.js`), never a branch in `link.build()`. Each entry is `{ anchors, dock?, build }`; `build` returns `{ d? | points?+curve?, hit?, start, end, mid, tangentIn, tangentOut }`.
- `anchors: 'chord'` = the segment between the docked ends; `'box'` = the boxes plus the docked anchors (`sourceAnchor`/`targetAnchor`), and the route backs off by its gap along the side normal. `dock: 'side'` makes `dock: 'auto'` dock that shape on sides (orthogonal).
- Arrowheads and endpoint handles go at the shape's own `start`/`end`; labels at `mid`; arrows point down the tangents.
- Prefer `points` over `d`: only polylines are pickable (`edit/pick.js`) and canvas-drawable. A `d` shape must return a sampled `hit` polyline via `plot/hitpath.js` (rounded corners go through `sampleQuadratic`). `link` emits the hit path first, beneath the paint.
- Curvature is signed and dimensionless (apex fraction of the chord), so `separationBows` fans pairs apart arithmetically.

## Node boxes

- The node mark declares `Mark.nodeBox(row, …)` — a pure function of the row. The engine hands that rule to `link` (`context.nodeBox`), ports, and network edits (`ctx.nodeBox`). Boxes come from `plot/nodeBox.js` only.
- A link never reads another feature's built nodes (a frame behind, absent in a ghost build) and never restates the box (no `nodeWidth`/`nodeHeight`).
- Where a box is chosen, a mark without `labelBox` wins over `text`, so links meet a node's dot, not its name.
- A box carries the outline it draws, and every end lands on it. Precedence: `outline` (a polygon of offsets from the centre, upright frame), then `round` (ellipse), then `cornerRadius`, then the box. `shape` hands over its shape (`unitOutline`), `rect`/`sticker` their corners, a composite the part drawing its body (`localNodeBox`). A custom mark may give its own `outline`.
- A mark that draws with `angle` puts it on its box (`NodeBox.angle`). A side names the node's own edge: single-box geometry (`dock`, `boxAt`, loops) works on the upright box and turns the result (`fromBox` / `toBox` in `linkRouter.js`). Layout and obstacles use `boxBounds`, the upright box around it; orthogonal routes use `screenBox`, which keeps the turned outline as a polygon.

## Ends (`plot/linkEnds.js`, `plot/linkDock.js`)

- `link.build` runs in passes: read the rows, resolve every end (`resolveLinkEnds`), build the shapes, paint. Ends need the whole table: spreading sees every end on a side.
- Every end goes through one function, `dock(box, { side, offset }, toward)`. No side slides: it leaves the outline on the ray from the centre toward `toward`. A side travels inward from the side line along its normal until it meets the outline, so it lands on circles and shapes too. Offsets are clockwise fractions of the side, clamped to the outline's reach (`MAX_OFFSET` 0.5).
- An unpinned end is `side` or `slide` by `dock` (read raw per row; `'auto'` asks the shape's `LINK_SHAPES` entry). A port end is always a side.
- The side rule (`sidesFacing`): if the boxes are apart on x only, the x sides face; on y only, the y sides. Apart on both, the chart's flow axis decides (`flowAxis`: the majority of x-only vs y-only links; not on turned boxes), else the larger gap. Overlapping, the larger gap. It is a function of separation, not angle, so an end holds its side while its node orbits; flips happen only where the boxes stop overlapping on an axis. Ports and pinned sides choose from that preference order (`chooseSide`).
- Side ends with no offset are grouped by node and side, sorted by where their other end lies (`atan2`, ties by row), and spread `gap` px apart, compressed to fit the side's reach. An explicit offset pins the end and takes no slot.
- Two facing side ends on box kinds close a small jog (`alignFacing`, up to `MIN_STUB`).
- Slide ends resolve last, toward the other end's anchor when it has one, else its centre.
- `gap`/`inset` and arrowheads back off along the link's own direction at that end (chord kinds build twice to read their tangents); an end at a port takes no inset.

## Routing (`plot/linkRouter.js`)

- `routeOrthogonal` takes the docked anchors and backs each off by its gap along its side's normal. The grid search (`routingGrid` + `searchGrid`) is a repair, run only when the plain Z/C/L route crosses a box, falling back to the plain route if no path exists. `link.build` builds boxes and grid once per build.
- The public curves are `LinkCurve` (`LINK_CURVES`). `loop` is an internal kind for a self-loop only; an author's `curve: 'loop'` warns.
- A `bezier` leaving a side takes its normal as the tangent (arm capped when facing away).
- Loops dock on their node's outline (`loopSides`, through `dock`). A loop never lands on the port the drag started from, and on the starting body only once the pointer moved (`session.fromPoint`).

## Ports

- `ports: { value | fn | field, edit: edit.network.connect() }` is a channel on the node mark (point/rect/sticker/node/composite). Values: `true`, sides, or `{ out, in }` on a directed table (`portRolesOf`, `plot/port.js`).
- The engine desugars it once into a sibling port feature placed on the host's `nodeBox`, painted after the host, so a port drag reaches `connect` and never the host's `move`. No standalone port mark.
- On a node with ports, an unpinned end takes the usable side first in the side rule's order (`portSidesFor` + `chooseSide`) — a deliberate choice, like a board tool's magnets. Port dots sit on the outline (`portAnchor`, through `dock`).
- Visibility is state, decided by the engine's state pass: at rest, the ports a link can leave by (only if it could land somewhere); while dragging, exactly the drop targets. "Could land" is a trial commit: an edit declares `Edit.targets`, `reachableKeys` runs each through `computeEdit` without committing, the connect driver parks them as `session.targets`, and the state pass lights those `portKey`s across features. Hidden = opacity 0 and no pointer events.
- Link end handles are `onHover` + `raise`. Dragging one re-points that end; dropping it on nothing removes the link (a link can't dangle). Body drops write `null`, never a chosen side.

### If ports move to the UI layer

`plot/port.js` is the seam. Two parts, kept apart:

- The allowed-sides rule stays in the grammar: `portRolesOf`, `roleAllows`, `portSidesFor`, `portRule`. Links and `connect` read only these.
- The dot feature would move: `portFeature`, `portAnchor`, `portKey`, the engine's desugaring of `ports` into a sibling feature (`engine/nodes.js`) and the state pass's lighting. A `ui` part would draw the dots from `chart.scene` and start `connect` through `control`. Nothing in `link.js` or `linkEnds.js` would change.

## Sides as data

- `sourceSide`/`targetSide` are read raw like `curve`/`arrow`: a mark option or `{ fn }`, and a column only when the link's channel names a `field`. That channel is what `connect` and `rewire` write (`ctx.targetChannels`). Never invent columns from a schema key, and never name a column in an edit option.

## Edits

- `connect` goes on a node mark's `ports` channel (or node mark `edits`) with no `scope`. `rewire`/`reverse` go on `link` with `scope: 'network'`.
- `connect` beside a plain `move` on the same node fights (`warnConnectConflict`); fix with `when.shift` / `when.noShift`, or better, put `connect` on `ports`.

## Layouts that place nodes

- `layout.network.*` (`src/layout/index.js`) runs in the GRAPH pass of `settleLayout` (`core/fit.js`), before SPACE. The algorithms in `core/graph/` are pure: boxes and index pairs in, centres out. Keep them free of rows, scales and marks.
- A layout declares its step (`pass`) and, for a network one, its `algorithm`; the engine reads those, never `type`. A new network layout is a factory with a new `algorithm` and its case in `placeNetwork`. `in`, `where` and size options (`pixels`) are validated once, in `src/layout/define.js`; `in` is matched once (`scopeTakes`).
- The rows a layout settles run through the table's constraints (`keepConstraints` in `engine/nodes.js`). A rejection keeps the layout's rows and warns once.
- `layout.hierarchy.contain()` makes the chart draw the tree as containers; `{ where }` picks the containers that take its padding and fit, and the others keep the default walls. Who may hold others (`containsRule`) is `constraints.contain` or a mark's `contains`, never a layout.
- A scoped layout declares the links table it looks up (`needs: 'links' | 'tree'`) and, when a named table may be looser, what it `accepts` (`network.tree` needs a tree but accepts any links table by name). `linksFor` (`engine/nodes.js`) resolves it once and stamps `links` on the layout.
- Edges come from `linkEdges` (`engine/nodes.js`): the ends of the layout's links table, from its `LinksSpec`, as `[source, target, linkRow]`. In a chart that draws containers, each end is lifted through the tree to the nearest row the layout takes, and a link whose two ends lift into one row is dropped. The lifting lives there, never in `core/graph/`.
- With no `where`, a layout in a chart that draws containers takes the top-level rows. Before it places a container, GRAPH fits the containers (`placeNested`, then `containers()`), so a block is placed at its fitted size. Places are applied outermost first.
- `layered` leaves room for link labels: `linkLabel` (`engine/nodes.js`) measures the text of the first link mark that takes the row, and the pure layout gets `labels` by edge. Any label doubles the ranks; a labelled edge's middle dummy carries the label's size. Automatic, no option: a label is always drawn at the link's middle, so a shorter gap always overlaps.
- They run on a commit or a release, never mid-stroke or in a preview, and a write to the links table re-settles the nodes (`layoutTableFor`).
- A dataset with a tree and a plain links table has two links tables, so `layered` and `force` there must name `table`. `where` (universal to every layout) picks the nodes; rows it doesn't pick and links to them are left out. In a hierarchy, the rows that arrived with no position are noted before PLACE fills them in (`arrivedUnplaced`), and a drawing keeps the middle of the rows it moves, so a group stays in its container.
- `stretch` on `row`/`column` is settled in `slot()` (`core/fit.js`): the room across is the container's limit, or its widest item when it fits, so a fitted container fits its widest item and the rest stretch in one pass. It writes through `resize` (the `width`/`height` column, else the far end of a span) and warns `ignored-option` on a mark with neither.
- A row no mark can size (an empty size column) warns and is left out. A schema `default` fills a column only for rows made later.
- `place: 'new'` moves only rows with a missing `x` or `y` value (a null reads as 0 through an identity scale, so test the column, not the box). Locked rows never move. Seed every choice from the current drawing, so a layout of its own output moves nothing.
- A layout never chooses a link's side. Ranks give links clean ends through the side rule's flow axis.

