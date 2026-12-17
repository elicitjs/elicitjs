# check_spec steps

`check_spec` with `steps` answers the chart as a person would and reports what each step changed, then the final rows. Constraints, stages, locks and undo behave as they do for a person. Steps act on the first chart.

| Step | Effect |
|---|---|
| `{ "stroke": [[2024, 5], [2030, 9]] }` | Drags the pointer through points in **data units** (`[x, y]` or `{ "x", "y" }`), from where the person grabs to where the person lets go. Use it for every drag: `move`, `line.draw`, brushes and boundaries. `null` on an axis means the plot centre. On a map a point is `[lon, lat]`. `"samples"` sets points per segment (default 12). |
| `{ "click": [x, y] }`, `{ "dblclick": [x, y] }` | Presses at a point in data units. Add `"shift": true` or `"alt": true` to hold a key. |
| `{ "control": "addFactor", "at": [x, y] }` | Runs an edit that has no pointer gesture and takes its place from the pointer, such as a menu's "add", at a point in data units. |
| `{ "control": "link", "index": "a", "to": "b" }` | Drags from one row onto another: a link between two boxes, a card into a column. A row is its index or its key (a node's `id`). |
| `{ "control": "m0.y.move", "index": 1, "set": 30 }` | Drives an edit on row `index` (default 0) by a **data value**. A 2-D edit takes `{ "x": …, "y": … }`; a map edit `{ "lon": …, "lat": … }`. Works for direct edits and for `nearest` and `sweep` picks. |
| `{ "control": …, "index": …, "fire": true }` | Fires a trigger edit such as `cycle`, `remove` or `toggle`. A string names the gesture. |
| `{ "control": …, "accepts": true }` | Reports the values the edit's channel accepts. |
| `{ "undo": true }`, `{ "redo": true }` | History. |
| `{ "select": 2 }` | Selects a row (`null` clears). |
| `{ "setStage": 1 }`, `{ "nextStage": true }` | Stage. |
| `{ "setData": [ … ] }` | Reseeds the rows, bypassing constraints. |
| `{ "setDomain": { "field": "n", "domain": [0, 50] } }` | Sets a field's domain. |
| `{ "emit": { "type": "dragstart", "x": 10, "y": 20 } }` | Sends one raw gesture event in inner pixels: `dragstart`, `drag`, `dragend`, `click`, `dblclick`, `commit` or `wheel`. A `stroke` sends the three drag events for you. |

An edit without a `name` is named by its position: `m0.y.move` is the `move` on mark 0's `y` channel. `check_spec` lists the names. A step that changes nothing says why: a constraint rejected the value, the edit is not live at this stage, the row is locked, or the edit finds its row from the pointer, so it needs a `stroke` or `click` instead of an index.

## Test the gesture, not only the value

A `control` step writes the value directly and skips picking: the step passes while a real drag on the card misses its target. So every gesture the caption teaches gets one `stroke` or `click` step, starting on the mark the person would grab. A `control` step suits a value outside the rules, to see the value refused or repaired. A `move` edit answers a drag: a click alone changes nothing, so the caption says "drag" and never "drag or click".

After the steps, `check_spec` names the edits that no step tested:

- `No step answered: m1.move.` A gesture on the card was never tried. Add a step for the gesture, or remove the edit if the question does not need it.
- `Only a control step answered m0.y.move.` Add a `stroke` or `click` step for the gesture.

A board widget's gestures are the library's, and the library tests them. Run steps on a board widget to see the rows an answer makes, not to test each gesture.

## Verify

A test is done when every answer field has changed through a pointer step for its own gesture, and a step outside the rules (past a domain, over a total) was refused or repaired.
