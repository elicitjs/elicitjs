# Changelog

All notable changes. ElicitJS is alpha: minor versions may change the API.

## Unreleased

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

**Fixed**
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
