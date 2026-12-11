# Writing a spec

Use this to write or change a card. A JSON spec writes each factory call as an object whose `type` is the keyword:

```json
{
  "width": 420, "height": 250,
  "data": [{ "party": "Red", "share": 38 }, { "party": "Blue", "share": 34 }, { "party": "Green", "share": 28 }],
  "schema": { "party": "categorical", "share": [0, 100] },
  "constraints": [{ "type": "clamp", "min": 0, "max": 60 }],
  "marks": [{ "type": "barY", "channels": { "x": "party", "y": { "field": "share", "edit": { "type": "move" } } } }]
}
```

## The model

- **One dataset.** `data` holds the rows; every mark is a view over them.
- **A mark can take some rows.** `"where": { "expr": "datum.kind == 'guess'" }` on any mark draws, hits and edits only those rows; two marks with different `where` draw one table two ways. A `line` or `area` ignores it with a warning: use `series`.
- **The schema owns type and domain.** A type name alone sets the type. A numeric pair gives a quantitative domain and a non-empty list of strings gives a categorical domain, even for date strings. Use full objects for temporal domains, numeric categories and extra options. The full form takes a `type` (`quantitative`, `categorical`, `ordinal`, `boolean`, `temporal`; a boolean's domain is always `[false, true]`) and, where it matters, a `domain`. No `domain` on a channel. Dates are ISO strings, in `data` and in a temporal `domain`. A quantitative or temporal domain is `[min, max]`; `null` at an end means no limit on that side (`[0, null]`). Written high to low (`[10, 0]`), it reverses the axis; fields sharing an axis should be written the same way round. A categorical domain with `open: true` also takes the values found in the rows.
- **Channels.** Inside `channels`, `"x": "party"` names the field. Use an object to attach an edit or scale. `{ "field": "share" }` maps a column through its scale, `{ "value": 4 }` is a visual constant, `{ "datum": 50 }` a data constant, `{ "expr": "…" }` a derived value that can't carry an edit. `"fill": "teal"` and `"size": 6` on the mark are shorthands.
- **Nothing is interactive until an edit names a column.** `"edit": { "type": "move" }` on the channel it writes; a mark's `edits` for several channels: `{ "type": "move", "channels": ["x", "y"] }`.
- **The key says the kind:** `marks`, `guides`, `constraints`, `layout`, `looks`. A scoped keyword takes its dotted path: `line.draw`, `network.connect`.
- **Names.** `barY`/`barX` and `lineY`/`lineX` fix the value axis. `size` is a radius in px. `fill` and `stroke` are the colours. `series` groups rows.
- **Constraints** go on the spec, never on a mark, and repair or reject every edit: `clamp`, `maintainSum`, `ordering`, `snap`.
- **Words on the card:** `title` holds the question, `caption` says the gestures.
- A function option takes `{ "expr": "…" }` ([expressions.md](expressions.md)).

## A diagram

Nodes, links, nested nodes, typing and data-model diagrams: [diagrams.md](diagrams.md).

## A map

A `mercator` projection fitted to the area, `geoTile` first for an OpenStreetMap basemap, then `geoPoint`, `geoLine` or `geoPolygon` with `lon` and `lat` channels.

## Verify

1. No errors and no `[elicit]` warnings ([warnings.md](warnings.md)).
2. Each answer field changes through its own gesture ([steps.md](steps.md)).
3. Every field is in `schema`, with a domain that holds every plausible answer.

## Sources

- https://elicitjs.github.io/json.md: the JSON form and every keyword.
- `elicitjs/spec.schema.json` in the installed package validates a spec.
