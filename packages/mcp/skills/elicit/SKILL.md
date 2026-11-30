---
name: elicit
description: Write ElicitJS specs as JSON. An ElicitJS chart is drawn from data, and a person's gestures on it write back to that data.
---

# Writing ElicitJS specs

ElicitJS draws a chart whose gestures write back to data. A person drags a bar, draws a line or clicks a point, and the rows change. Reading the rows afterwards gives you their answer.

## A JSON spec

Write a chart as a JSON spec. Each factory call is an object whose `type` is the keyword:

```json
{
  "width": 420, "height": 250,
  "data": [
    { "party": "Red", "share": 38 },
    { "party": "Blue", "share": 34 },
    { "party": "Green", "share": 28 }
  ],
  "schema": {
    "party": { "type": "categorical" },
    "share": { "type": "quantitative", "domain": [0, 100] }
  },
  "constraints": [{ "type": "clamp", "min": 0, "max": 60 }],
  "marks": [
    {
      "type": "barY",
      "channels": {
        "x": { "field": "party" },
        "y": { "field": "share", "edit": { "type": "move" } }
      }
    }
  ]
}
```

- The key a descriptor sits under says what kind it is. `marks` holds marks and chart elements, `elements` chart elements, `guides` guides, `constraints` constraints, `layout` layouts, and a mark's `edits` or a channel's `edit` holds edits.
- A scoped edit takes its dotted path: `{ "type": "line.draw" }`, `{ "type": "stack.cut" }`.
- `elicit_keywords` gives every keyword, its options and where it goes. Call it with `name` before you use a keyword you are unsure of.

## The model

- **One dataset.** `data` holds the rows. Every mark is a view over them, so two marks over the same rows stay in step.
- **The schema owns type and domain.** Declare every field in `schema` with a `type` (`quantitative`, `categorical`, `ordinal` or `temporal`) and, where it matters, a `domain`. Put no `domain` or `range` on a channel. `ordinal` means ordered and draws as a ramp.
- **Channels.** `{ "field": "share" }` maps a column through its scale. `{ "value": 4 }` is a visual constant; on `y` it is a pixel. `{ "datum": 50 }` is a data constant that maps through the scale. `{ "expr": "datum.share > 25 ? 'red' : 'grey'" }` derives a value per row and can't carry an edit. Top-level constants such as `"fill": "teal"` and `"size": 6` are shorthands.
- **A mark draws nothing interactive until an edit names a column.** Put `"edit": { "type": "move" }` on the channel the edit writes. A mark's `edits` list holds edits that write several fields at once: `{ "type": "move", "channels": ["x", "y"] }`.
- **Orientation.** `barY` and `barX`, `lineY` and `lineX`, and so on, fix the value axis.
- **Series.** Grouping is a channel: `"series": { "field": "kind" }`. So is `order`.
- **Names.** `size` is a radius in px. `fill` and `stroke` are the colour channels; there is no `color` channel. `strokeDash` sets the dash pattern.
- **Stages.** An edit with `"stage": 1` is live only at that stage.

## Constraints

Constraints go on the spec, never on a mark: `"constraints": [{ "type": "clamp", "min": 0, "max": 60 }, { "type": "maintainSum", "total": 100 }]`. Each one rejects or repairs every edit, whichever mark fired it. A constraint's `field` defaults to the column the edit writes.

## Guides, elements, layout and looks

- **Guides** (`guides`) draw reference lines and chart state: `rule`, `remaining`, `tip`, and so on. They write nothing.
- **Chart elements** draw a scale: axes, grids and legends (`axisX`, `gridY`, `legendColor`). Their edits change the schema's domain.
- **Layout** (`layout`) settles positions in pixel space and writes them back: `dodge`, `pack`, `grid`, and so on.
- **Looks** (`looks`, experimental) change how the finished chart is drawn: `rough`, `sketch`, `cartoon`, `halftone`. The shader looks need `"renderer": "canvas"`.

## Expressions and functions

An option that takes a function in JavaScript takes `{ "expr": "…" }` in JSON: one expression over the option's variables. A mark's style options and a channel's `expr` see `datum`, `index` and `data`. `format` and `tickFormat` see `value`. A guide's options and an edit's `when` see the context keys (`data`, `scales`, `width`, `height`, …).

An expression reads properties with `.` and `[]`, and uses `+ - * / %`, comparisons, `== !=` (strict), `&& || ??`, `!` and `? :`. It may call only these functions:
- numbers: `abs`, `min`, `max`, `round`, `floor`, `ceil`, `sqrt`, `pow`, `clamp(v, lo, hi)`;
- text: `format(v, specifier)`, `timeFormat(date, specifier)`, `length`, `slice`, `includes`, `lower`, `upper`, `string`, `number`;
- dates: `year`, `month` (January is `0`), `day`;
- columns: `sum`, `mean`, `median`, `minOf`, `maxOf`, `extent`, each `(rows, field)`; `count(rows)`; `distinct(rows, field)`.

Anything longer is a named function, `{ "fn": "name" }`, which needs JavaScript to supply it. On the local server, write that spec as `code`.

Names the library provides are strings:
- `"when": "shift"` (also `noShift`, `alt`, `noAlt`, `near`, `far`);
- `"format": ".0%"`, a d3 specifier;
- `"renderer": "svg"` or `"canvas"`;
- `"theme": "survey"`.

Write dates as ISO strings in a `temporal` field's rows.

## Widgets

A widget is a whole spec, so it sits under `widget`. Chart keys beside it override the widget's own:

```json
{
  "widget": { "type": "slider", "question": "How likely is rain tomorrow?", "domain": [0, 100], "value": 40, "width": 420 },
  "caption": "0 means it will stay dry. 100 means it will rain."
}
```

The widgets are `likert`, `slider`, `allocation` and others; `elicit_keywords` with `namespace: "widgets"` lists them.

## Code

On the local server every spec tool also takes `code`: JavaScript in the dialect of the docs examples, so a docs example runs unchanged.

```js
const chart = Elicit({
  width: 420, height: 250,
  data: [{ party: "Red", share: 38 }, { party: "Blue", share: 34 }],
  schema: { party: { type: "categorical" }, share: { type: "quantitative", domain: [0, 100] } },
  marks: [barY({ channels: { x: { field: "party" }, y: { field: "share", edit: move() } } })],
});
mount(chart.dom());
```

- There are no imports. Marks, elements, constraints and the universal edits are bare names (`barY`, `axisX`, `clamp`, `move`). Scoped edits stay under `edit.*`: `edit.line.draw()`.
- `guides.*`, `layout.*`, `looks.*`, `widgets.*`, `format.*`, `compile`, `registerFunction`, `d3` and `themes` are in scope.
- `Elicit()` returns a chart. Mount its node with `mount(chart.dom())`, or end the code with the chart or a spec object.
- `elicit_validate` returns the JSON form of the code, when it has one.

## Workflow

1. Find the closest pattern. Use `elicit_search_docs`, then `elicit_read_doc` the best example; an example shows its JSON form.
2. Check keywords with `elicit_keywords` before you rely on an option.
3. Run `elicit_validate`. Fix every item under "Fix". A `[elicit]` warning means the spec is wrong: an option is ignored, a field is undeclared, or an edit can never fire.
4. Look at it with `elicit_render`.
5. Answer it the way a person would with `elicit_simulate`. Check the rows and the constraints come out as intended.
   - Drive an edit on a row by value: `{ "control": "m0.y.move", "index": 1, "set": 30 }`. Unnamed edits get names such as `m0.y.move`; `elicit_validate` lists them.
   - Drive a gesture that needs a pointer path with steps in data units: `{ "stroke": [[x0, y0], [x1, y1]] }`, `{ "click": [x, y] }`.
6. On the local server, `elicit_export_html` writes a page a person can open and answer.

The server keeps nothing between calls: pass the whole spec every time.
