# Code

On the local server, `check_spec` and `export_html` also take `code`: JavaScript in the dialect of the docs examples, so a docs example runs unchanged.

```js
const chart = Elicit({
  width: 420, height: 250,
  data: [{ party: "Red", share: 38 }, { party: "Blue", share: 34 }],
  schema: { party: "categorical", share: [0, 100] },
  marks: [barY({ channels: { x: "party", y: { field: "share", edit: move() } } })],
});
mount(chart.dom());
```

Inside `channels`, strings name fields. On the mark, `fill: "red"` sets a constant. A mark-level `edits: [move("y")]` writes one channel and `edits: [move(["x", "y"])]` writes two. Use the options object to name or configure the edit.

- There are no imports. Marks, elements, constraints and the universal edits are bare names (`barY`, `axisX`, `clamp`, `move`). Scoped edits stay under `edit.*`: `edit.line.draw()`.
- `guides.*`, `layout.*`, `looks.*`, `widgets.*`, `format.*`, `compile`, `registerFunction`, `d3`, `themes` and `vancouver` (the docs' GeoJSON sample) are in scope.
- `Elicit()` returns a chart. Mount its node with `mount(chart.dom())`, or end the code with the chart or a spec object.
- `check_spec` returns the JSON form of the code when it has one. `ask_with_visual` takes only JSON.
- `code` runs on your machine with your privileges. A 5-second timeout stops an infinite loop; it isn't a sandbox.
