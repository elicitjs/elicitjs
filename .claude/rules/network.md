---
paths:
  - "packages/elicitjs/src/plot/link.ts"
  - "packages/elicitjs/src/plot/linkGeometry.ts"
  - "packages/elicitjs/src/plot/linkRouter.ts"
  - "packages/elicitjs/src/plot/linkRoutes.ts"
  - "packages/elicitjs/src/plot/linkLabels.ts"
  - "packages/elicitjs/src/plot/linkMarkers.ts"
  - "packages/elicitjs/src/plot/linkDock.ts"
  - "packages/elicitjs/src/plot/linkEnds.ts"
  - "packages/elicitjs/src/plot/port.ts"
  - "packages/elicitjs/src/plot/nodeBox.ts"
  - "packages/elicitjs/src/plot/node.ts"
  - "packages/elicitjs/src/plot/sticker.ts"
  - "packages/elicitjs/src/plot/hitpath.ts"
  - "packages/elicitjs/src/edit/network.ts"
  - "packages/elicitjs/src/edit/drivers/connect.ts"
  - "packages/elicitjs/test/link*.test.js"
  - "packages/elicitjs/test/ports.test.js"
  - "packages/elicitjs/test/multigraph.test.js"
---

# Networks: links, routing, ports

See also the data rule for `directed`, `multi`, `selfLoops` and referential integrity.

## Connector shapes

- A shape is a row in `LINK_SHAPES` (`plot/linkGeometry.ts`), never a branch in `link.build()`. Each entry is `{ anchors, dock?, routed?, build }`; `build` returns `{ d? | points?+curve?, hit?, labelPath?, start, end, mid, tangentIn, tangentOut }`.
- `anchors: 'chord'` = the segment between the docked ends; `'box'` = the docked anchors on the boxes. `dock: 'side'` makes `dock: 'auto'` dock that shape on sides. `routed: true` (orthogonal) gets `opts.route` from the table's routing pass and draws nothing without one.
- A marker is a row in `LINK_MARKERS` (`plot/linkMarkers.ts`): `build(size, strokeWidth)` → `{ parts, inset, reach }` in a frame where the tip is the origin. `sourceArrow`/`targetArrow` name it (raw per row, default `'triangle'`; an unknown name warns `invalid-value` and draws the triangle); `arrow` says which ends carry one; `arrowSize` (raw per row, default 8) is the one unit every marker is drawn on. The marker's `inset` is the end's gap, so the line stops where a solid marker begins.
- Markers and endpoint handles go at the shape's own `start`/`end`, along its tangents (tip = end + direction × inset). Labels are placed by `placeLabels` (`plot/linkLabels.ts`) on `labelPath || points || hit`, measured by `core/measure.ts`; the plate and `editBox` follow the placed centre. A label keeps clear of node boxes, marker boxes (grown `MARKER_ROOM` along the marker's own line), other labels and, when it can, other links' lines; with no room it sits at `mid`. Labels are placed in row order. `orthogonal` hands its square route as `labelPath`, so a run reaches into its rounded corners.
- A plate (`labelBackground: true`) and a hollow marker are filled with `backdropOf(theme)`: the backdrop, else `handleStroke`, else white.
- Each link node carries `linkRoute` (the drawn polyline) and `linkLabel` (the label's centre); `chart.scene()` reads them as `route` and `labelPoint`.
- Prefer `points` over `d`: a polyline is picked and drawn from its points, where a `d` string is measured by the browser first (`sampledPath` in `edit/pick.ts`). A `d` shape must return a sampled `hit` polyline via `plot/hitpath.ts` (rounded corners go through `sampleQuadratic`). `link` emits the hit path first, beneath the paint.
- Curvature is signed and dimensionless (apex fraction of the chord), so `separationBows` fans pairs apart arithmetically.

## Node boxes

- The node mark declares `Mark.nodeBox(row, …)` — a pure function of the row. The engine builds per-table registries and hands them to `link`, ports, and network edits (`context.nodeBoxFor(table)` / `context.nodePortsFor(table)`, with `context.nodeBox` / `context.nodePorts` forwarding to the primary `nodes` table). Boxes come from `plot/nodeBox.ts` only.
- A link never reads another feature's built nodes (a frame behind, absent in a ghost build) and never restates the box (no `nodeWidth`/`nodeHeight`).
- For bipartite links (`sourceEnd.table !== targetEnd.table`), `link.build`, `edit.network.connect` and `edit.network.rewire` resolve boxes, ports and candidate rows per end via `sourceEnd.table` and `targetEnd.table`. `edit.network.reverse` warns and refuses on bipartite links. `layout.network.*` settles both tables together (`settleBipartite` in `engine/nodes.ts`), after each table's own layouts and with the GRAPH pass's rules for `where`, containers and rows with no position. Keys are unique in one table only: code that compares the two ends of a link (a fold, a duplicate, a pair's bow) asks first whether they name one table.
- Where a box is chosen, a mark without `labelBox` wins over `text`, so links meet a node's dot, not its name.
- A row whose box no mark declares (every node mark's `where` leaves it out) gets a guessed box, as with no rule: a chord end meets its centre and a loop draws free. Only a pinned side or a `box`-anchored shape docks on the guess (`sized` in `link.ts`, `declared` in `edit/network.ts`).
- A box carries the outline it draws, and every end lands on it. Precedence: `outline` (a polygon of offsets from the centre, upright frame), then `round` (ellipse), then `cornerRadius`, then the box. `shape` hands over its shape (`unitOutline`), `rect`/`sticker` their corners, a composite the part drawing its body (`localNodeBox`). A custom mark may give its own `outline`.
- A mark that draws with `angle` puts it on its box (`NodeBox.angle`). A side names the node's own edge: single-box geometry (`dock`, `boxAt`, loops) works on the upright box and turns the result (`fromBox` / `toBox` in `linkRouter.ts`). Layout and obstacles use `boxBounds`, the upright box around it; orthogonal routes use `screenBox`, which keeps the turned outline as a polygon.

## Ends (`plot/linkEnds.ts`, `plot/linkDock.ts`)

- `link.build` runs in passes: read the rows, resolve every end (`resolveLinkEnds`), build the shapes, paint. Ends need the whole table: spreading sees every end on a side.
- Two end boxes with the same centre have no facing side: the row draws nothing and warns `degraded-drawing` (`link:concentric`). With no box rule and no node position (no mark draws the nodes table), every end falls at the plot's middle: the link warns `missing-option` once per mark (`link:nodes:<n>`) instead.
- Every end goes through one function, `dock(box, { side, offset }, toward)`. No side slides: it leaves the outline on the ray from the centre toward `toward`. A side travels inward from the side line along its normal until it meets the outline, so it lands on circles and shapes too. Offsets are clockwise fractions of the side, clamped to the outline's reach (`MAX_OFFSET` 0.5).
- An unpinned end is `side` or `slide` by `dock` (read raw per row; `'auto'` asks the shape's `LINK_SHAPES` entry). A port end is always a side.
- The side rule (`sidesFacing`): if the boxes are apart on x only, the x sides face; on y only, the y sides. Apart on both, the link's local flow axis decides (`flowAxes`: a vote of the other links at its two nodes, an x-only or y-only link counting 2 and a diagonal 1 for its wider gap; not on turned boxes), else the larger gap. Local, so dragging one node never changes the sides of a link between two others (`test/link-continuity.test.js`). Overlapping, the larger gap. It is a function of separation, not angle, so an end holds its side while its node orbits; flips happen only where the boxes stop overlapping on an axis. Ports and pinned sides choose from that preference order (`chooseSide`).
- Side ends with no offset are grouped by node and side, sorted by where each link heads (`atan2`, ties by row), and spread `gap` px apart, compressed to fit the side's reach. A link heads for its other end's centre, or for a bowed chord kind, its control point (`LinkInput.bow`), so parallel curves take the slots they fan toward. An explicit offset pins the end and takes no slot.
- A route says how much room its two ends need between the boxes (`LinkInput.room`: its insets and marker insets; null on a chord kind). Two boxes closer than that on the axis they are apart on, or overlapping a little, have no room for it there: both ends take the shared side on the other axis and the link goes round the pair. Not where one box holds the other's centre (a container and what it holds), which keeps the rule above. A free end (the pointer) has no room rule.
- On an axis where the two boxes overlap, the cross side is shared (`sharedSide`): both ends take the side where their edges line up closer, so a link forced onto that axis (ports, a pinned side) loops round the pair instead of crossing between them.
- A diagonal pair follows the flow axis only when the gap along it is at least `FLOW_ROOM` (32 px, two stubs); else the larger gap decides.
- On a routed shape, a lone side end (no offset, no port) on a flat side gets `slack`: how far it may slide along its side within the outline's flat part, so the router can pull two facing ends into line instead of drawing a small jog.
- Slide ends resolve last, toward the other end's anchor when it has one, else its centre.
- `gap`/`inset` and arrowheads back off along the link's own direction at that end (chord kinds build twice to read their tangents); an end at a port takes no inset.

## Routing (`plot/linkRoutes.ts`)

- `link.build` routes every routed row of the table in one `routeLinks(requests, boxes, { gap, stub, bounds })` pass, after the ends. `linkRouter.ts` keeps only box geometry (sides, normals, `fromBox`/`toBox`, `boxBounds`, `loopSides`).
- Each request's anchors are the docked ends backed off by their gap (inset plus marker inset) along the side normal. `stub` is at least 16 px and longer than any crow's foot the line runs under.
- Boxes: every row, a container marked `holds`. A container is a row that holds others, or an empty one that may: the build context's `contains` is the chart's rule (`constraints.contain`, a mark's `contains`) in a chart that draws containers, as `fit.ts` reads it. `through`: the link's two end nodes and all their ancestors (`treeOf`), so a link may cross its own containers' walls (`WALL` each). Another container costs `CROSS` per wall: the route goes round it unless that costs more, and then crosses it, keeping off what it holds; once crossed, it counts as the link's own for the settling steps. Every other box is an obstacle. A step outside the plot (`bounds`) costs `OUTSIDE`, more than crossing a container, so a lane that spans the plot is crossed, not gone round outside it. Concentric end boxes have no route.
- At a port, the link's hit path stops where its round cap meets the outline (`trimPolyline`), and an end handle hides while the port's node is lit (`onPort`, state pass): from the node, the pointer reaches the port's dot and a press there starts a new link; along the link, it reaches the handle.
- Per link: straighten two facing ends within their slack; A* on a small grid of the link's own lines (end boxes ± stub, obstacle boxes ± margin), taking in only boxes a path hit (at most `ROUNDS`, then `capped`, which warns `degraded-drawing`); take out jogs under `JOG`; settle inner legs (a Z's middle to its channel's middle, a U's far leg a stub off the boxes it wraps); take out jogs again. Then legs of different links on one line spread `gap` apart, ordered to part without crossing; where two must cross, at the end with the longer free leg.
- Equal costs tie exactly (grid lines snap to 1/1024 px); a state keeps the first path that reached it at its cost (chosen with `npm run bench` plus the orbit test, `test/link-continuity.test.js`). A route depends only on its anchors and the boxes near it.
- `routeLinks` and `placeLabels` take a memo, and `link.build` keeps one for the drawn build and one for the ghost, with each link's last shape. A memo is a shortcut and never an input: with it or without it the result is the same (`test/linkRoutes.test.js`, `test/linkLabels.test.js`). A search records what it looked at (`BoxIndex.log`, a label's cells), and is run again only when something there changed. Code that reads a new box, line or label during a search must record it too.
- The public curves are `LinkCurve` (`LINK_CURVES`). `loop` is an internal kind for a self-loop only; an author's `curve: 'loop'` warns.
- A `bezier` leaving a side takes its normal as the tangent (arm capped when facing away). Its `bow` moves both control points off the chord by ⅔ × bow × chord, so its middle sits where an arc's apex does and a → b, b → a part; the arms stay half the span, so bowed copies never cross between their ends.
- Loops dock on their node's outline (`loopSides`, through `dock`). An unpinned loop takes the side of its node that other links' ends use least (`sidesUsed`, ties top, right, bottom, left). A loop never lands on the port the drag started from, and on the starting body only once the pointer moved (`session.fromPoint`).

## Ports

- `ports: { value | fn | field, edit: edit.network.connect() }` is a channel on the node mark (point/rect/sticker/node/composite). Values: `true`, sides, or `{ out, in }` on a directed table (`portRolesOf`, `plot/port.ts`).
- The engine desugars it once into a sibling port feature placed on the host's `nodeBox`, painted after the host, so a port drag reaches `connect` and never the host's `move`. No standalone port mark.
- On a node with ports, an unpinned end takes the usable side first in the side rule's order (`portSidesFor` + `chooseSide`) — a deliberate choice, like a board tool's magnets. Port dots sit on the outline (`portAnchor`, through `dock`).
- Visibility is state, decided by the engine's state pass: at rest, the ports a link can leave by (only if it could land somewhere); while dragging, exactly the drop targets. "Could land" is a trial commit: an edit declares `Edit.targets`, `reachableKeys` runs each through `computeEdit` without committing, the connect driver parks them as `session.targets`, and the state pass lights those `portKey`s across features. Hidden = opacity 0 and no pointer events.
- Ports, link end handles and markers at a port are `atop`: they paint in the top layer, above the effects (a hovered node's outline), in both renderers. End handles are `onHover`. Dragging one re-points or re-places that end; dropping it on nothing removes the link (a link can't dangle). Body drops write `null`, never a chosen side.

### If ports move to the UI layer

`plot/port.ts` is the seam. Two parts, kept apart:

- The allowed-sides rule stays in the grammar: `portRolesOf`, `roleAllows`, `portSidesFor`, `portRule`. Links and `connect` read only these.
- The dot feature would move: `portFeature`, `portAnchor`, `portKey`, the engine's desugaring of `ports` into a sibling feature (`engine/nodes.ts`) and the state pass's lighting. A `ui` part would draw the dots from `chart.scene` and start `connect` through `control`. Nothing in `link.ts` or `linkEnds.ts` would change.

## Sides as data

- `sourceSide`/`targetSide` are read raw like `curve`/`arrow`: a mark option or `{ fn }`, and a column only when the link's channel names a `field`. That channel is what `connect` and `rewire` write (`ctx.targetChannels`). Never invent columns from a schema key, and never name a column in an edit option.
- `sourceOffset`/`targetOffset` work the same way. An edit writes an offset only where that channel names a field, and writes the side with it.
- Where a drop lands (`landingOf` in `edit/network.ts`), in order: a port dot (its side, offset `null`); the edge, within `EDGE_REACH` 8px outside a declared outline or `min(8, 0.3 × the short half side)` inside it (the nearest side and place, through `undock`); the body (both `null`, so the end docks itself). The edge counts only where the link has an offset column, and only on sides the ports allow.
- `undock(box, point, sides)` in `linkDock.ts` is `dock`'s inverse: the nearest point on the outline as `{ side, offset, x, y, distance }`. `dock(box, undock(box, p))` returns the same point on every shape, turned too (`test/linkDock.test.js`). On a polygon outline it searches each side's reach, since a concave outline (a star) hides nearer places from the plain projection; a point in a notch no side reaches gets the nearest place one does.
- An edge drop snaps the offset to the middle or a quarter (`SNAPS`) within `min(6px, a tenth of the side)`; otherwise it keeps three decimals (`snapOffset`). The preview draws what a release writes.

## Edits

- `connect` goes on a node mark's `ports` channel (or node mark `edits`) with no `scope`. `rewire`/`reverse` go on `link` with `scope: 'network'`.
- `connect` beside a plain `move` on the same node fights (`warnConnectConflict`); fix with `when.shift` / `when.noShift`, or better, put `connect` on `ports`.
- `rewire` dropped on the end's own node places it again (another side, place or `null`); it changes nothing within `PRESS_SLOP` 3px of the press. `reverse` swaps the offset columns with the sides.
- The centre `threshold` is only for nodes with no declared box; a node that draws a shape lands by its outline.

## Layouts that place nodes

- `layout.network.*` (`src/layout/index.ts`) runs in the GRAPH pass of `settleLayout` (`core/fit.ts`), before SPACE. The algorithms in `core/graph/` are pure: boxes and index pairs in, centres out. Keep them free of rows, scales and marks.
- A layout declares its step (`pass`) and, for a network one, its `algorithm`; the engine reads those, never `type`. A new network layout is a factory with a new `algorithm` and its case in `placeNetwork`. `in`, `where` and size options (`pixels`) are validated once, in `src/layout/define.ts`; `in` is matched once (`scopeTakes`).
- `layout.sets.arrange` is `core/setsArrange.ts`, pure as those are: item and set boxes in, centres or null out. The drawing it is given is a candidate and stays unless another has fewer clashes or is clearly smaller; keep that, since it is what makes a layout of its own output move nothing. Its set boxes must match what `fitSets` (`core/fit.ts`) draws, rings round subsets included, or it clears overlaps that are not there.
- A member is recorded in the innermost sets only (`innermost` in `core/sets.ts`): a drop, a join, a create, a toggle and a union never write a row for a set the member is in through another. So whatever asks "is it in this set" reads `ancestorsOf` / `itemsOf`, and `setsOf` / `membersOf` only where the rows themselves matter (`maxSets`, a chip's own toggle). The sets a draw or a fit compares are compared by `itemsOf`, as `arrangeSets` does.
- The rows a layout settles run through the table's constraints (`keepConstraints` in `engine/nodes.ts`). A rejection keeps the layout's rows and warns once.
- A node row an `append` edit makes at a point inside a container joins it in the same commit (`joinedNesting` in `engine/compute.ts`), only in a chart that draws containers. The landing is `containerAt` (`edit/hierarchy.ts`), the one `nest` uses, and the nesting row passes the nesting table's rules; a refused one leaves the new row at the top level. A row a commit made takes its slot from where it was made (`insertSlot` in `core/arrange.ts`); a row that moved takes the nearest slot.
- `layout.hierarchy.contain()` makes the chart draw the tree as containers; `{ where }` picks the containers that take its padding and fit, and the others keep the default walls. Who may hold others (`containsRule`) is `constraints.contain` or a mark's `contains`, never a layout.
- A scoped layout declares the links table it looks up (`needs: 'links' | 'tree'`) and, when a named table may be looser, what it `accepts` (`network.tree` needs a tree but accepts any links table by name). `linksFor` (`engine/nodes.ts`) resolves it once and stamps `links` on the layout.
- Edges come from `linkEdges` (`engine/nodes.ts`): the ends of the layout's links table, from its `LinksSpec`, as `[source, target, linkRow]`. In a chart that draws containers, each end is lifted through the tree to the nearest row the layout takes, and a link whose two ends lift into one row is dropped. The lifting lives there, never in `core/graph/`.
- With no `where`, a layout in a chart that draws containers takes the top-level rows. Before it places a container, GRAPH fits the containers (`placeNested`, then `containers()`), so a block is placed at its fitted size. Places are applied outermost first.
- `layered` and `force` leave room for link labels: `linkLabel` (`engine/nodes.ts`) measures the text of the first link mark that takes the row, and the pure layout gets `labels` by edge. In `layered` any label doubles the ranks; a labelled edge's middle dummy carries the label's size. In `force` a labelled link wants `length`, or the two boxes' widths plus the label's and an arm each side if that is more (`linkLengths`, `core/graph/force.ts`), and a path is as long as its links. Automatic, no option: a label is always drawn at the link's middle, so a shorter gap always overlaps.
- `force` draws each connected part on its own (`core/graph/force.ts`). A part with a fixed node stays; a part already drawn stays when it is clear of those kept; the rest are packed round the plot's middle, biggest first, `gap` apart, by `freeSpot` (`core/graph/shared.ts`, which the whiteboard's clusters use too). With nothing kept, the packed parts are centred together. It warns `degraded-drawing` when a moved node is against a wall and the shortest quarter of the moving links get under 80% of their length.
- `place: 'new'` in `layered`, `readable` and `tree` with rows that keep their place is `fitNodes` (`core/graph/fitNode.ts`): each new node takes the cheapest free place, priced with the links among the `AROUND` nodes nearest to it sketched, on lines the others stand on. The rows that stay are never in the result. The work is bounded by counts (`AROUND`, `LOOKS`), never by the clock. It runs before any drawing of the whole network is made, so one new node costs `readable` no search. `readable` is judged by its `prefer`, and a radial tree by the `web` taste. `force` keeps its own placing: it holds links to `length`, which `fitNodes` does not know. `tidyDrop`, beside it, tidies one dropped node; no gesture calls it yet.
- Where `fitNodes` finds no clear place, and for `place: 'all'` round locked rows (`anchored` in `core/graph/index.ts`): each other node keeps its drawn offset from its nearest anchor by hops (links both ways; ties to the nearest in the drawing), then overlaps are pushed out inside the plot. A part with no anchor is packed with `freeSpot` near the middle of the rest. With no anchor, the drawing keeps the middle of the rows it moves, or goes mid-plot.
- `removeOverlaps` with walls: what one box of a pair can't take of a push the other takes, and what neither can goes along the other axis.
- `layered` coordinates are Brandes and Köpf (`alignAndCompact`): four sweeps line each item up with a median neighbour where no line between two bends is crossed, and each item takes the middle two of the four. In each rank a line already drawn straight (within 1 px) claims first, then a node before a bend; of two medians, one drawn straight goes first. So a spine drawn straight stays one line, and a drawing with no places yet (seeds from PLACE) keeps the plain alternation, a diamond centred. `placeInOrder` then keeps the gaps.
- They run on a commit or a release, never mid-stroke or in a preview, and a write to the links table re-settles the nodes (`layoutTableFor`). The inline editor's draft settles the node table with `draft: true`, which skips the GRAPH pass.
- A dataset with a tree and a plain links table has two links tables, so `layered` and `force` there must name `table`. `where` (universal to every layout) picks the nodes; rows it doesn't pick and links to them are left out. In a hierarchy, the rows that arrived with no position are noted before PLACE fills them in (`arrivedUnplaced`), and a drawing keeps the middle of the rows it moves, so a group stays in its container.
- A `row`, `column` or `grid` container lays its items out from its top-left, so its fit keeps that corner and changes only its size, and it is fitted only in a pass that lays the items out (`spacing`): a commit mid-stroke or a render-time settle leaves it as it is. Else a drop's commit, which runs before the release lays the items out, fits it round the card where the pointer left it and the release makes the shift permanent (`test/container-drop.test.js`).
- `stretch` on `row`/`column` is settled in `slot()` (`core/fit.ts`): the room across is the container's limit, or its widest item when it fits, so a fitted container fits its widest item and the rest stretch in one pass. It writes through `resize` (the `width`/`height` column, else the far end of a span) and warns `ignored-option` on a mark with neither.
- A row no mark can size (an empty size column) warns and is left out. A schema `default` fills a column only for rows made later.
- `place: 'new'` moves only rows with a missing `x` or `y` value (a null reads as 0 through an identity scale, so test the column, not the box). Locked rows never move; a locked row that arrives with no position is placed like any other (`pinned` in `core/fit.ts`). Seed every choice from the current drawing, so a layout of its own output moves nothing.
- A layout never chooses a link's side. Ranks give links clean ends through the side rule's local flow axis.
- A layout that prices many drawings sketches the links (`core/graph/sketch.ts`) instead of routing them. The sketch predicts sides and never sets them: it takes the side rule as a function (`linkSides` in `plot/linkEnds.ts`), so `core/graph/` does not import `plot/`. Its stub, turn cost and tie-breaks copy the router's; change the two together, `test/graph-sketch.test.js` holds them to each other.
- `readable` (`core/graph/readable.ts`) is that search. Its budget is in moves and its dice are seeded, so every machine draws the same. `search` never sees where the nodes are: keep it so, since what it finds is remembered by sizes, links, labels and options (`found`), and a commit that changes none of them costs no search. `readable` then compares the drawing on screen with the best found and leaves it in place unless the best is cheaper by `MARGIN`; that, and not the memo, is what makes a layout of its own output move nothing after a reload. Boxes, gaps and labels are read in 1/1024 px steps, so noise in a stored position changes no price.
- In `flow` a link that closes no cycle always runs on: a move that breaks this pushes the target on (`settled`), and a drawing on screen that breaks it does not stay. The weight `back` alone does not hold it.
- When `readable` lays out again after a drop, the held row keeps its place and the rest goes round it, but not past the plot's edge if the drawing fits. Several held rows keep their middle.
- `core/graph/grid.ts` and `price.ts` work in the frame that runs right (`turnOf`, `turnRule`). The page a drawing is priced against is fixed (`PAGE`), never the plot's size, so resizing a chart moves nothing. `priceLinks` may stop early: a cost above `most` is a floor, not the price.

## Motion

- `motion: true` on `link` eases a change of route form (`core/morph.ts`, run by `morphNodes` in `engine/carry.ts`). The link stamps its nodes: `rides` (`route`, `source`, `target`, `label`), and on the line `routeForm` ([source end, legs or kind, target end]) and `routeEnds` (the two end centres). The engine reads only these stamps, never `type`.
- A form change starts a run from the last drawn route, carried by how far each end moved, to the new goal. Each frame draws `goal + (1 - k)(from - base)`, matched by fraction of length, `k` easing out over about 140 ms. Markers and handles ride their end (turned with the last leg); the label rides the route.
- A held row (the node in the hand, the end being dragged) and the frame after its release draw at once. Same form, the route follows the nodes with no lag.

