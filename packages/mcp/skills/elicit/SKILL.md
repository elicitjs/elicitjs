---
name: elicit
description: Build an interactive ElicitJS card the person answers or edits in the chat (a face they shape, a gauge, a pie they split, a line they draw, bars they drag, a diagram or mind map they add to and prune, sticky notes, a map they drop pins on) or a new technique or glyph of your own design, as a JSON spec for the elicitjs MCP server's ask_with_visual and check_spec tools. Use it for anything beyond a ready-made widget.
---

# Writing ElicitJS specs

A card is drawn from rows, and the person's gestures write back to them. Read the rows afterwards for their answer.

## A JSON spec

Each factory call is an object whose `type` is the keyword:

```json
{
  "width": 420, "height": 250,
  "data": [{ "party": "Red", "share": 38 }, { "party": "Blue", "share": 34 }, { "party": "Green", "share": 28 }],
  "schema": {
    "party": { "type": "categorical" },
    "share": { "type": "quantitative", "domain": [0, 100] }
  },
  "constraints": [{ "type": "clamp", "min": 0, "max": 60 }],
  "marks": [
    { "type": "barY", "channels": { "x": { "field": "party" }, "y": { "field": "share", "edit": { "type": "move" } } } }
  ]
}
```

- The key a descriptor sits under says what kind it is: `marks` (marks and chart elements), `guides`, `constraints`, `layout`, `looks`, and a channel's `edit` or a mark's `edits`.
- A scoped keyword takes its dotted path: `{ "type": "line.draw" }`, `{ "type": "network.connect" }`.
- `"caption"` puts a line of text under the card: say there what the person can do.

## The model

- **One dataset.** `data` holds the rows. Every mark is a view over them.
- **The schema owns type and domain.** Declare every field in `schema` with a `type` (`quantitative`, `categorical`, `ordinal`, `temporal`) and, where it matters, a `domain`. Put no `domain` on a channel. Write dates as ISO strings.
- **Channels.** `{ "field": "share" }` maps a column through its scale. `{ "value": 4 }` is a visual constant. `{ "datum": 50 }` is a data constant. `{ "expr": "…" }` derives a value per row and can't carry an edit. `"fill": "teal"` and `"size": 6` on the mark are shorthands.
- **Nothing is interactive until an edit names a column.** Put `"edit": { "type": "move" }` on the channel it writes. A mark's `edits` holds edits over several channels: `{ "type": "move", "channels": ["x", "y"] }`.
- **Names.** `barY`/`barX` and `lineY`/`lineX` fix the value axis. `size` is a radius in px. `fill` and `stroke` are the colours. `series` groups rows.
- **Constraints** go on the spec, never on a mark: `{ "type": "clamp", "min": 0 }`, `{ "type": "maintainSum", "total": 100 }`. Each one rejects or repairs every edit.
- **Guides** (`rule`, `remaining`, `tip`) draw reference lines and state. **Layout** (`dodge`, `pack`, `network.force`) settles positions.
- An option that takes a function in JavaScript takes `{ "expr": "…" }`. `elicitjs_docs("expressions")` has the grammar.

## What it can draw

Most requests have a mark or an example already. Start from the closest one: `elicitjs_docs` its id, keep its JSON, and change the data, labels and domains. If nothing below fits, `elicitjs_docs` the request in a few words ("a face showing a feeling"). To invent a new technique or glyph, read `elicitjs_docs("design")` first.

- A face showing a feeling, the mouth and eyes dragged: `face`, `example:marks/face/valence-arousal`; a face per person: `example:marks/face/a-mood-per-person`.
- A gauge or dial to point: `needle`, `example:marks/needle/likelihood-gauge`.
- Split a pie or donut by dragging its boundaries: `arc` with `stack.edge`, `example:marks/arc/drag-any-boundary`.
- A count or share of dots or icons: `waffle`, `example:marks/waffle/a-waffle-per-group`; icons: `example:marks/image/a-pictogram-waffle`.
- A trend line and a band of uncertainty: `trend`, `example:marks/trend/a-band-around-the-line`; a band around a series: `example:marks/area/an-editable-confidence-band`.
- A 2-D estimate with spread on each axis: `ellipse`, `example:marks/ellipse/two-uncertainties`.
- A range on a bar, by its edges or its body: `example:marks/bar/brush-edges-body-together`.
- How a week is going, as a plant that grows: `example:case-studies/glyphs/wellbeing-plant`.
- Things placed on a picture or floor plan: `guides.image`, `example:guides/a-floor-plan-to-place-things-on`.
- Sticky notes to write and arrange: `sticker`, `example:marks/sticker/sticky-notes`; a flowchart: `example:marks/sticker/flowchart`.
- Cards sorted into buckets: a hierarchy, `example:marks/hierarchy/buckets`.
- Bars or points dragged to an estimate: the spec above, with `maintainSum` when they must add up.
- A line they draw, such as a forecast: `line.draw`, `example:marks/line/draw-then-reshape`.
- A diagram, mind map or concept map they add to and prune: `"schema": { "structure": "network", "tables": { "nodes": {…}, "links": {…} } }`, a `link` mark first and a `node` or `sticker` mark over the nodes. On the node mark, `create` adds a node on click, `remove` with `"when": "alt"` removes one, `network.connect` with `"when": "shift"` links two, and `editText` on its `text` channel renames one. Say those gestures in the caption. `example:marks/network/from-empty`.
- A map with pins or a region: a `mercator` projection fitted to the area, `geoTile` first for an OpenStreetMap basemap, and `geoPoint`, `geoLine` or `geoPolygon` with `lon`/`lat` channels. `example:marks/geo/pins-on-openstreetmap`.

## Workflow

1. Find the closest example above, or `elicitjs_docs` the request. Follow `elicitjs_docs("asking")` for the question itself. Write the spec from it. `elicitjs_docs` a keyword before you rely on an option you are unsure of: `elicitjs_docs("maintainSum")`.
2. Where `check_spec` is available, run it. Fix every item under "Fix": an `[elicit]` warning means the spec is wrong. With `steps` it answers the card: `{ "control": "m0.y.move", "index": 1, "set": 30 }`, or `{ "stroke": [[x0, y0], [x1, y1]] }` in data units (`elicitjs_docs("steps")`).
3. `ask_with_visual` it. It runs the same check, so a clean `check_spec` is optional.

Each result names a `specId`. To fix or change that spec, send `specId` and a JSON Patch instead of the whole spec.

## References

Load these with `elicitjs_docs`: `asking` (asking well: the technique for each answer's shape, seeds, the words on a card, a checklist), `build` (writing ElicitJS into an app: install, mount, read the answer, what JavaScript adds), `design` (how to invent a new technique or glyph), `expressions` (the `{ "expr" }` grammar), `steps` (every `check_spec` step), `code` (the JavaScript dialect, local server only). `elicitjs_docs("index")` lists the docs pages; `elicitjs_docs("<words>")` searches them and the examples.
