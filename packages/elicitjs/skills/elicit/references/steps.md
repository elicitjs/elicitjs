# check_spec steps

`check_spec` with `steps` answers the chart as a person would and reports what each step changed, then the final rows. Each step goes through the same dispatch as a pointer, so constraints, stages, locks and undo behave as they do for a person. Steps act on the first chart.

| Step | Effect |
|---|---|
| `{ "control": "m0.y.move", "index": 1, "set": 30 }` | Drives an edit on row `index` (default 0) by a **data value**. A 2-D edit takes `{ "x": …, "y": … }`; a map edit `{ "lon": …, "lat": … }`. Works for direct edits and for `nearest` and `sweep` picks. |
| `{ "control": …, "index": …, "fire": true }` | Fires a trigger edit such as `cycle`, `remove` or `toggle`. A string names the gesture. |
| `{ "control": …, "accepts": true }` | Reports the values the edit's channel accepts. |
| `{ "stroke": [[2024, 5], [2030, 9]] }` | Drags the pointer through points in **data units** (`[x, y]` or `{ "x", "y" }`). Use it for `line.draw`, brushes and other gestures that need a path. `null` on an axis means the plot centre. `"samples"` sets points per segment (default 12). |
| `{ "click": [x, y] }`, `{ "dblclick": [x, y] }` | Presses at a point in data units. Add `"shift": true` or `"alt": true` to hold a key. |
| `{ "undo": true }`, `{ "redo": true }` | History. |
| `{ "select": 2 }` | Selects a row (`null` clears). |
| `{ "setStage": 1 }`, `{ "nextStage": true }` | Stage. |
| `{ "setData": [ … ] }` | Reseeds the rows, bypassing constraints. |
| `{ "setDomain": { "field": "n", "domain": [0, 50] } }` | Sets a field's domain. |
| `{ "emit": { "type": "pointerdown", "x": 10, "y": 20 } }` | Sends a raw gesture event in inner pixels. |

An edit without a `name` is named by its position: `m0.y.move` is the `move` on mark 0's `y` channel. `check_spec` lists the names. A step that changes nothing says why: a constraint rejected the value, the edit is not live at this stage, the row is locked, or the edit finds its row from the pointer, so it needs a `stroke` or `click` instead of an index.

## Verify

A test is done when every answer field has changed through its own step, and a step outside the rules (past a domain, over a total) was refused or repaired.
