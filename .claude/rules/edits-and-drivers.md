---
paths:
  - "packages/elicitjs/src/edit/**"
  - "packages/elicitjs/src/core/engine/dispatch.js"
  - "packages/elicitjs/src/core/engine/compute.js"
  - "packages/elicitjs/src/core/engine/stages.js"
  - "packages/elicitjs/src/core/engine/selection.js"
  - "packages/elicitjs/src/core/guards.js"
  - "packages/elicitjs/test/drivers.test.js"
  - "packages/elicitjs/test/edit-*.test.js"
  - "packages/elicitjs/test/plane-fallback.test.js"
  - "packages/elicitjs/test/control-plane.test.js"
---

# Edits and drivers

## The edit descriptor

- An edit is `{ type, gesture, channels, when, pick, scope, threshold, into, constrain, guide, apply }` built by `makeEdit` (`src/edit/shared.js`). `apply(ctx)` is pure: returns a datum (direct edit), a full array (whole-dataset edit) or `undefined` (no-op). Never mutate `ctx.data`.
- Declare capabilities: `cardinality` (`'append' | 'appendMany' | 'toggle' | 'delete'`) for creators, `inverts: true` if it runs the pointer through a scale (the dead-drag guard checks it). Never a list of type names.
- An edit that acts on some of a mark's nodes (a stack's boundary, an area's y2 handle, a legend swatch) declares `grabs(node)`, and its `apply` returns `undefined` on any other node. `grabs` decides which nodes it fires on everywhere: direct dispatch, `grabbableAt`, the proximity drivers, the keyboard step, `chart.control`, the cursor. Never gate on the node in `when`: `when` is the author's, and a plane press has no node when it is asked. Structural pointer preconditions on a plane edit (`line.moveSeries`, `geo.createRect`) live on `accepts(ctx)`, keeping `when` purely the author's.
- Every factory vets its `pick` with `acceptPick(options, type, accepted, why, bound)` and a click edit its `gesture` with `acceptGesture(…, STEP_GESTURES)` (`edit/shared.js`): a pick it can't use warns and is dropped, so the edit keeps its default. `PICKS.row` (writes the row a gesture names), `PICKS.paint` (also sweeps), `PICKS.place` (names no row). `bound: true` for an edit that needs one driver's lifecycle (brush, draw, moveSeries, connect, rewire, nest, axis, relative move/slide) or is an element edit: it drops an author's driver name too. Otherwise an unknown name passes for a custom driver. `BUILTIN_PICKS` is held equal to the driver registry by `test/edit-picks.test.js`.
- An option that takes one of a fixed set of values (`mode`, `axis`, `into`, `pivot`, `resize`), or a number in a range, warns `invalid-value` on anything else and keeps its fallback: `checkOneOf` and `warnInvalid` in `edit/shared.js`. An unstated value never warns.
- `computeEdit` returns one discriminated `EditResult` (`kind: 'rows' | 'domain' | 'selection'`), no sentinel keys.
- `resolveChannels` (`edit/route.js`) drops channels the mark doesn't encode as a field; otherwise a drag on a `{ value }` channel can write a column literally named `"undefined"` into the elicited data.

## Adding an edit

- Universal → `src/edit/basic.js`, top-level in `edit/index.js`. Mark-family-specific → its namespace (`edit.line.*` in `src/edit/line.js`) with `scope: 'line'`; `warnScopeMismatch` checks it against `SCOPE_CAPABILITY` in `core/guards.js`.
- Namespace by what the edit is about; set `scope` only when a real mark capability is required (`connect` has none; `rewire`/`reverse` need `supportsNetwork`; `edit.scale.categories` has `scope: 'scale'`, tested by `views`).
- A scoped edit's `type` is its dotted path (`edit.line.draw()` → `'line.draw'`). Bare types collided (`move` vs `geo.move`) and drivers claim by type; `check:exports` asserts this.
- Add options to `EDIT_OPTIONS` in `src/vocabulary.js` under the dotted type and an options interface in `types.d.ts`. `EDIT_UNIVERSAL_OPTIONS` holds only the descriptor fields the engine reads off every edit; an option some edits read (`defaults`, `into`, `inline`, `multiline`, `spans`) is listed on each edit that reads it, so it warns anywhere else. `custom` takes them all.
- A factory that returns several edits gives them one `type` and tells them apart by a descriptor field set after `makeEdit` (`edit.scale.categories` → `action: 'add' | 'rename' | 'remove'`).
- Writing another table than the mark's → set `Edit.table` to the target role (a table name also works, as on a constraint; an unknown one warns). `targetTableOf` is the one resolver; `ctx.data` (rows proposed) and `ctx.index`/`ctx.datum` (the touched row) stay apart.
- A scoped edit that is a universal edit with channels or a pick fixed is a preset: call the universal factory and override `type` and `scope` (`edit.line.sweep` over `move`; `edit.geo.move`, `create`, `draw`, `brush` over `move`, `create`, `line.draw`, `brushRect`). Never give it its own `apply`; `test/geo-family.test.js` and `test/closed-region.test.js` hold each geo preset equal to its universal edit. A vertex of a map line is a row, so there is no vertex edit.
- Reuse `schemaDefaults`, `nextSeriesKey`, `markCenter`; for proximity use `nearestMark`/`nearestSeries`/`nearestMarkOnAxis` from `edit/pick.js`.
- Keep create/remove symmetric, or make the gap deliberate.
- A discrete edit reads its domain via `discreteDomain` (falls back to the schema), not `ch.scale.domain()` alone.
- A custom edit that moves several columns of a glyph at once is wrong — use `follow` / `symmetric` / `ordering` constraints.
- No second name for an existing edit.

## Drivers

- A multi-event lifecycle (`hover`/`dragstart`/`drag`/`dragend`) is a driver in `src/edit/drivers/` (`{ name, wants(edit), onEvent(ctx) }`), registered in `drivers/index.js`. Never add an `if (pick === '…')` branch in `core/engine/dispatch.js`.
- An interrupted gesture is reset in one place: `resetInteraction({ kill, keepRows })` in `core/engine/dispatch.js`. Undo, `setData`, another chart's commit, a cancelled pointer and a stage change all call it. A new latch is cleared there.
- `driverFor` gives each edit exactly one driver: exact `name === pick` beats `wants()`. `wants` is a capability predicate that never re-tests `pick`. `warnUnclaimedPick` reports a pick no driver claims.
- A driver may claim a direct-pick edit by capability (relative `slide`/`move`); `runDrivers` then hands it `ctx.index` and the plane stays down. Don't force an edit onto the plane when it only needs a dragstart snapshot.
- Sessions are isolated per driver per feature (`ui.session[featureId][driver.name]`), so sibling drivers on one mark never collide on shared key names (`px`, `py`, `hoverIndex`, `cursor`, …). `session.clear()` removes only that driver's bag; engine readers use `driverSessionOf`, `editSessionOf`, `featureSessions`, and `allSessions` (`drivers/index.js`).
- `Driver.options` declares the knobs it reads; `warnUnknownEditOptions` subtracts them.
- `targetsRow: true` (`nearest`, `sweep`) means the driver only chooses a row, so `chart.control(name, i)` and a keyboard step run that edit directly on row `i` (`rowTargeted` in `drivers/index.js`). Other plane edits warn on `control().set()`; `control(name).emit({ type, x, y })` runs one at a point. Never emulate the plane with a synthetic gesture at the row's pixel.
- A driver that chooses a target chooses a node, not a row: `nearestTarget` (`edit/pick.js`) searches only the nodes its edits `grab` (under the pointer first, topmost, else nearest with a 2D tie-break), and the driver calls `runEdit(edit, node.index, at, node)` so the edit reads `ctx.node` as on a press. A stroke keeps its node in the session and finds it again each frame with `sameHandle`, since nodes rebuild every render. `nodeForRow` is the one resolver from a row to the node an edit acts on (`resolveMarkNode`, `control`, `sweep`).
- A sweep locks an edge; it doesn't run every edit on a band each tick.

## Dispatch and arbitration

- A drag fans to every direct edit on the touched feature. Two edits on one mark must read different components (x-slide + y-slide), or the first to apply wins. `rotate` is for things grabbed at arm's length; a tilt you grab on top of is a `slide`.
- A plane gesture fans to every feature's plane edits, so a whole-dataset edit belongs on one mark per table. `warnDuplicatePlaneEdits` groups by the table each edit writes, and leaves out an edit with `gesture: 'commit'`, which no pointer fires.
- An event that names its edit (`event.editName`, set by `chart.control`) runs that edit alone, direct or plane, is never re-routed to a mark under it, and skips `when` (`addressed` in `engine/compute.js`): `when` chooses between pointer gestures. Drop-target trials for that stroke skip it too.
- The inline editor's `commit` names no edit, so it runs only `inline` edits when the feature has one. Otherwise typed text would reach every commit-gesture edit on the mark (a `set()` on `fill`, a commit-gesture `remove`).
- An edit only external control should fire declares `gesture: 'commit'`: no pointer makes it. That holds for an edit with a driver too (`connect`, `rewire`, a relative `move`): `runDrivers` hands a commit-gesture edit only an event that names it or the inline editor's commit, never a pointer stroke.
- Plane arbitration (`livePlaneEdits`): the engine asks each plane edit's `when` on dragstart/click/hover and latches for the stroke. A stroke's drag and dragend carry `event.latched`, and `computeEdit` does not ask again: a `when` that reads the pointer (`when.far`, `moveSeries`'s own) is true only at the press. If none accepts, `hitTest` the pointer and re-route as a direct gesture (`fallbackHit`, also latched). A press on a mark whose direct edit accepts it grabs that mark first. Drivers never consult `when` themselves.
- Direct strokes latch the same way (`strokeDirect` in `dispatchDirectEdits`): each direct edit's `when` is asked at dragstart, only the edits that accepted get the drag and dragend, and those carry `event.latched`. A keyboard nudge is a whole stroke at once and is not latched.
- A keyboard nudge reaches every drag edit that can run on a named row (`rowTargeted`): direct ones, and those of a `targetsRow` driver, whose nodes the state pass flags `focusable` (focus without taking the press from the plane). An edit that `grabs` steps from its node's own pixel, as `control`'s `dragPointer` does, not from the row's x/y.
- `rotate` writes the row its gesture targeted (`ctx.index != null`), and every row only when there is none (a plane drag).
- `nextStage()` stops at "done": one past the last stage any edit declares (`doneStage` in `engine/stages.js`).
- Selection: the API names a primary-table row by its bare index and another table's row as `{ table, index }`, in getters, the `select` event and the setters (which take either). The primary selection is the lowest selected index, the same in `getSelection()`, `ctx.selection`, `selectionPrimary` and the event's first argument.
- A proposal is about a table: `ui.preview[featureId]` holds `{ table, rows }`, and with exactly one in flight the ghost pass rebuilds every feature over that table (`sole`). Don't narrow it to the owning feature — `connect` fires on a node mark but the link mark draws the rubber band.
- A hierarchy drag previews in place (`liveTables` in `engine/render/live.js`), never as a ghost: a nest proposal is `live` and its settled node rows are drawn instead of the committed ones; with no proposal, the committed rows are drawn settled around the stroke, the container being dragged in keeping its size (`keepSize`). The rows in flight stay committed. The data still changes only on release.
- The row a gesture moved never pushes a container aside (`yields` in `settleHierarchy`): mid-drag it passes over containers, on release it gives way to them. Leaves still make room for it.
- In a slotted layout (`layout.row`, `layout.column`, `layout.grid`) a drop only picks a slot (`nearestSlot` in `core/arrange.js`). Order is read from x/y, so nothing writes an order column. Mid-drag the slot stays open and the row stays under the pointer.
- A `pack` has no order: a child stays put while it touches the group and overlaps nothing, and a dropped one moves in to touch it — to the nearest free spot (`keep: 'distance'`) or along its direction from the middle child (`keep: 'angle'`). Boxes pack as boxes; only an all-round group packs as circles. It must stay a fixed point (packing its own output moves nothing), or every settle reshuffles it. Mid-drag a pack does not move, and one the row is over keeps its size.
- Dispatch records where a grab took hold and where its pointer is (`ui.grab`). What is drawn from that is the motion client's business (`engine/carry.js`); never position a node from a driver or an edit.

## Pointer modes

- `move` defaults to absolute (required for plane/nearest picks); `move({ mode: 'relative' })` for marks with area, anchored per field at dragstart by the `move` driver, forcing `pick: 'direct'`. Never make relative the default, with one exception: an unstated `mode` stays unset on the descriptor, and the `move` driver claims such a move on `length`, where a track's grab walks along the route. `mode: 'absolute'` there opts out.
- `slide` defaults to relative: the driver freezes `{ startPx, startValue }` per `${axis}:${field}` (`slideAnchorKey`). `extent` defaults to the frame's `frameExtent` inside a composite box.

## Cursors

- The cursor comes from the edits, never the node's shape (`edit/cursor.js`): a drag along x → `ew-resize`, along y → `ns-resize`, both or unknown → `move`; click → `pointer`; typed → `text`. The axis is the edit's travel `axis` (slide), else its resolved channels.
- A driver declares the cursor of what its edits do (`Driver.cursor`): duplicate → `copy`, connect → `alias`, draw and brushSelect → `crosshair`, pan → `grab`. It counts on the node for a direct pick and on the plane for any other.
- Order on a node: an edit that `claimsStroke` leaves out the other drags; then the author's `cursor` option, the driver's, the node's own `cursor` (a handle the mark knows better: a needle's `grab`), then the heuristic. A held `grab` handle shows `grabbing`.
- An edit's `grabs(node)` keeps its cursor off the other nodes, as it keeps the edit off them.
- A node that only answers hover (a label lit by a row-wide hover) takes no press: dispatch passes the press through to the editable node beneath it, else the plane. Its cursor follows the same rule: `cursorBeneath` (`renderers/shared.js`) gives both renderers the cursor of what a press there reaches.
- The plane has a cursor raised or lowered (`render/plane.js`): an edit's `cursor`, its driver's, the travel axis of row-targeting drags, `crosshair` for an edit that places a row (`cardinality` append/appendMany/toggle on a click) at a position on a continuous scale, `pointer` when every position it writes is a band or point slot (a choice, not an aim), `grab` for a plane drag, `pointer` for any other pointer edit, else none. A session `cursor` overrides it per hover while raised.
- `when` decides the cursor too. At rest only edits with no `when` count. A node with a gated edit is stamped `gated`: the renderer reports its hover, and again on a modifier key, and dispatch keeps the edits a press would run on `ui.hover.edits`. A plane with a gated edit (`planeGated`) reports hover while lowered too, and `ui.planeHover` keeps the plane edits that accepted it. Never set a cursor from a modifier in a renderer.

## Axis edits, zoom, pan

- `edit.axis.scale` is `pick: 'direct'`, claimed by the `axisDrag` driver by type; the plane stays down.
- Zoom and pan are the view's (`edit/view.js`, `scope: 'view'`), declared under `spec.view`. `viewFeature` (`engine/features.js`) turns that into a feature that draws nothing and `views: 'scale'`, so its edits resolve their fields from the x and y scales. Never put zoom or pan back on an axis or a mark.
- `channels` names the axes a view edit moves (default both). With both, a zoom applies one factor, so x and y stay in step.
- `edit.view.zoom` is `pick: 'plane'` on `gesture: 'wheel'`; never raises the plane. Renderers report wheel (and prevent scroll) only when `RenderContext.hasWheel`. Ticks coalesce into one undo entry.
- `edit.view.pan` has its own `pan` driver; each tick shifts by pointer travel since the last tick through the live scale (so a mid-drag zoom composes). Zoom and pan share `fitWithin`/`ceilingOf`.
- `mode: 'magnify'` sets `Edit.magnifies`. A chart with such an edit builds every row-drawing mark at the declared domain (`chart.baseScales`) and maps the nodes and node boxes to the view (`core/magnify.js`); `chart.scales` carries the view's positions and length scales with their ranges grown. Layout settles at `baseScales`, so a zoom never moves a row. Everything else (edits, picking, guides, `ui`) reads view pixels. A new geometry field on a node needs a line in `magnifyNode`.
- Both write the domain via `commitDomainEdit` — never a view transform. `ds.setDomain(field, domain | null)` is the external twin (`null` restores `seedSchema`); the domain is the dataset's, so every chart over it zooms. Both declare `viewport: true`, which turns on clipping.
