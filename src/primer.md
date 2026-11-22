# Writing ElicitJS specs

ElicitJS renders a chart whose gestures write back to data. `Elicit(spec)` returns a DOM element; reading `el.getData()` gives the elicited rows.

## Code dialect

Every tool that runs code takes the docs-example dialect, so docs examples run unchanged:

```js
mount(Elicit({
  width: 420, height: 260,
  schema: {
    cat: { type: "categorical", domain: ["A", "B", "C"] },
    n:   { type: "quantitative", domain: [0, 100] },
  },
  data: [{ cat: "A", n: 30 }, { cat: "B", n: 50 }, { cat: "C", n: 20 }],
  marks: [
    barY({ channels: { x: { field: "cat" }, y: { field: "n", edit: move() } } }),
  ],
}))
```

- Bare names, with no imports. Marks (`barY`, `lineY`, `point`, …), elements (`axisX`, `gridY`, `legendColor`), constraints (`clamp`, `maintainSum`, …) and universal edits (`move`, `slide`, `create`, `remove`, `cycle`, `set`, …) are bare.
- Scoped edit families stay namespaced: `edit.line.draw()`, `edit.stack.cut()`, `edit.network.connect()`, `edit.axis.zoom()`, `edit.legend.category()`, `edit.trend.slope()`.
- `guides.*`, `widgets.*`, `format.*`, `when.*`, `d3` and `themes` are in scope too.
- `mount(node)` places a chart, or any DOM node, on the page. Instead of `mount`, you can end with an `Elicit(...)` call, a spec object, or a `widgets.x({...})` call.

## The model

- **One dataset.** `data` holds the rows; every mark is a view over them. Two marks over the same rows stay in sync.
- **The schema owns type and domain.** Declare every field in `schema` with `type` (`quantitative` | `categorical` | `ordinal` | `temporal`) and a `domain`. Put no `domain` or `range` on a channel. `ordinal` means ordered: it draws as a ramp.
- **Channels.** `{ field }` maps through a scale. `{ value }` is a visual constant (on `y`, a pixel). `{ datum }` is a data constant that maps through the scale. `{ fn: d => … }` derives a value per row and can't carry an edit. Top-level constants such as `fill: "red"` and `size: 6` are shorthands.
- **A mark is inert until an edit names a column.** Put `edit: move()` on the channel that edit writes, or list mark-level edits in `edits: [...]`, which can write several fields at once (`move({ channels: ["x", "y"] })`).
- **Constraints go on the spec**, never on a mark: `constraints: [clamp({ min: 0, max: 50 }), maintainSum({ total: 100 })]`. Each one rejects or repairs every edit. `field` defaults to the column the edit writes.
- **Guides** (`spec.guides`) draw reference lines and state, such as `guides.rule`, `guides.remaining` and `guides.tip`. They write nothing.
- **Orientation.** `barY`/`barX`, `lineY`/`lineX`, and so on, fix the value axis. The bare `bar` takes `orientation: "vertical" | "horizontal"`.
- **Series** grouping is a channel: `series: { field: "kind" }`. The same goes for `order`.
- **Names.** `size` is a radius in px. `fill` and `stroke` are the colour channels; there is no `color` channel. `strokeDash` sets the dash pattern.
- **Widgets** (`widgets.likert`, `widgets.slider`, `widgets.allocation`, …) each return a whole spec: `mount(Elicit(widgets.slider({ ... })))`.
- **Stages.** An edit with `stage: n` is live only at that stage. `el.nextStage()` advances.

## Workflow with this server

1. `elicit_search_docs`: find a page or an example close to what you need, then `elicit_read_doc` it.
2. `elicit_describe`: check a keyword's exact options, signature and options interface before you use it.
3. `elicit_validate`: run the spec headlessly. Fix every error and `[elicit]` warning. A warning means the spec is wrong: an option is ignored, a field is undeclared, or an edit can never fire.
4. `elicit_render`: look at it (PNG from real Chromium, or SVG).
5. `elicit_simulate`: answer the chart the way a person would, then check the rows and constraints come out as intended. Set an edit on a row by data value (`{ control: "m0.y.move", index: 1, set: 30 }`); this works for direct edits and for `nearest` and `sweep` picks. Unnamed edits get names such as `m0.y.move`, and validate lists them under `controls`. Drive a gesture that needs a pointer path or position (`edit.line.draw`, a brush, click-to-create) with pointer steps in data units: `{ stroke: [[x0, y0], [x1, y1]] }`, `{ click: [x, y] }`.
6. `elicit_export_html`: write a standalone page a person can open and answer. It embeds the working copy of the library. Don't load elicitjs from a CDN: the published build is older than the working copy these tools run.
