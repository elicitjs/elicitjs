# Elicit.js public API audit and implementation handoff

Updated 11 December 2026. Baseline `d347c3e` on `main`, package `elicitjs@0.7.0-alpha.0`.
Phases 1–3.5 share `fix/phase-1-api-audit`. Run commands from the repository root.

## Start here

Phases 1 through 5 are committed. Phase 3.5 is `adad35c`, Phase 4 is `50e6508` and Phase 5 is `3529f4b`. The Phase 6 review is on `feat/phase-4-typescript`.
Phase 1 is commit `fa58daf`. Phase 2 is commit `cdc7af2`. Phase 3 is commit `1617511`. Keep the full forms valid alongside the new shorthand.

| Phase | Status | Next action |
| --- | --- | --- |
| 1. Stabilise the public API | Committed as `fa58daf`. | Preserve the dataset and control contracts. |
| 2. Simplify authoring | Committed as `cdc7af2`. | Keep the comparison below as a baseline for future syntax changes. |
| 3. Unify application APIs | Committed as `1617511`. | Review the typed consumer examples and the decision to defer a separate commit event. |
| 3.5. Review and consolidate | Implemented | Review the live examples, editor changes and verification notes below. |
| 4. TypeScript and shared definitions | Pilot implemented on `feat/phase-4-typescript` | Review the results below before extending generation. |
| 5. Dataset performance | Profiled and optimised | Keep change notifications per commit. See the measurements below. |
| 6. Surface review and release readiness | Reviewed | Include the authoring migration notes in the next alpha. |

Before picking up work, read the root and library `AGENTS.md`, the applicable `.claude/rules/` files, and `apps/docs/STYLE.md` for docs.
For structural work read `packages/elicitjs/ARCHITECTURE.md` and `MARK_CONTRACTS.md`.
Check `git status -sb` and `git diff HEAD` first. A new major feature needs a branch discussion per the library instructions.
Do not reset a dirty working tree or publish packages as part of an audit.

This replaces the earlier root report. Its historical findings, decisions, and prior performance work remain available through
`git show d347c3e:AUDIT.md`. That report used an older tree. Check each historical issue against current code before acting on it.

## What the library promises

A schema owns data types and domains. A mark encodes columns through scales. A gesture follows the inverse path through an edit.
Dataset constraints and locks apply to committed edits. An external application can use three different write paths.

| Operation | Meaning | Behaviour |
| --- | --- | --- |
| `ds.set(field, value, options)` | Write an existing cell | Coerce, check domain, apply dataset constraints and locks. Return whether a write committed. |
| `chart.control(name, target).set(value)` | Drive an edit in data units | Use that edit's scale, stage, constraints and gesture semantics. The method returns void. |
| `ds.setData(data)` | Replace trusted seed data | Keep context rows, reset history, selection and hover, redraw. No answer `change` event. |

Chart methods that delegate to the dataset still work after chart destruction. Chart-specific gestures and rendering stop.
This distinction is deliberate and covered in `test/chart-destroy.test.js`.
Selection and hover have separate events and never enter answer history.
Row indices exposed to applications exclude context and refer to the order in `getData()`.

## Phase 1 implementation ledger

Paths in this section are relative to `packages/elicitjs/`. No factory names were added or removed.
The original export check covered 298 namespace members, 174 option signatures and 189 JSON factories.
It checked vocabulary parity but did not simulate an installed TypeScript consumer.

### P1.1 — Strict consumer imports

- Reproduced `TS7016` in both NodeNext and Bundler with just a root import.
  `Edit.scope` reached into `core/guards.js` and the generated authoring declarations referred to `json/keywords.js`.
  Repository `allowJs` concealed both problems. Isolation also uncovered a missing declaration dependency for D3.
- `src/types.d.ts` now declares the edit scope union. `src/core/guards.js` types its capability table against the union.
  The generated JSON Schema now enumerates valid scope names. Check custom edit specs for unknown strings.
- The namespace typedef lives beside `NAMESPACES` in `src/json/index.js` so the authoring generator includes it.
  Regeneration also picked up existing optional widget check properties `keys` and `nested`.
- The library imports scale types from `d3-scale` and declares `@types/d3-scale` as a dependency. D3 v7 remains the runtime peer.
- `scripts/check-bundle.mjs` packs the built library, extracts it to a temporary consumer, links declared dependencies from the lockfile installation and checks `elicitjs`, `elicitjs/dist` and `elicitjs/authoring`.
  It uses strict NodeNext and Bundler resolution with `allowJs` and `skipLibCheck` disabled. It requires npm and tar. It does not publish or install from the registry.
- Repeat with `npm run build:lib && npm run check:bundle`. The existing CI library job runs both.

### P1.2 — Protect answers from observational predicates

- Reproduction on the baseline: `ds.selectWhere(row => { row.x = 88; return true })` changed locked data and left `canUndo()` false.
- `src/core/engine/selection.js` and `src/core/lock.js` now pass independent row copies to user-supplied selection, lock and context predicates.
  A shallow spread would still expose nested values and mutable dates. Field equality selection and built-in seed locks avoid this copying.
- Regression files: `test/selection.test.js` and `test/lock.test.js`. Include a mutation of a Date and direct writes to a locked row.
- Scope limit: mark builders, channel functions, guide callbacks, custom constraints and other extension callbacks have separate contracts.
  Do not assume all callback arguments are isolated. Profile predicate-heavy charts before making broader cloning changes.

### P1.3 — Selection, reseeds and context indices

- `src/core/dataset.js` resets history before clearing selection on a reseed.
  A listener receives `(null, [])` once when a non-empty selection clears and can read the new data. A second reseed while empty stays quiet.
- `src/core/engine/selection.js` builds a replacement set once and checks membership. Reordering or repeating indices returns false without emitting or rendering.
  Unchanged positions in a full-table copy with no surviving row identities can skip neighbour searches. Key changes and unequal spans retain the original matching logic.
- `src/core/engine/tables.js` maps internal and reported indices for context tables using a WeakMap keyed by the row array.
  Replacing rows on commit, reseed and history restore provides a new cache key. Any future in-place table reorder must invalidate these maps.
- Regression files: `test/selection.test.js`, `test/context-rows.test.js`. Preserve existing multi-table, removal, undo, redo and mixed-validity selection cases.
- Remaining performance question: large insertions, deletions and reordered keys on undo still use the more expensive matching path.
  Measure those cases separately before changing duplicate-row or row identity semantics.

### P1.4 — Control routing and scale metadata

- On a point with two named value edits, `control("x", 0).emit({ type: "commit", editName: "y", node: other, value: 3 })` used to write another edit or row.
  The control now supplies both routing fields. Use `chart.emit()` for unrestricted event routing.
- Mutating `control("move").accepts().domain` after zoom previously changed the next read. The control copies the domain, values and range, including dates.
- Source: `src/core/engine/api.js`. Regression file: `test/control.test.js`. Also run the plane, network, target and domain-limit tests.
  Keep named plane edits usable without a node and preserve a stroke's latched target.

### P1.5 — Domain writes and invalid input

- `src/core/dataset.js` checks declared tables and fields by own property. Names inherited from the object prototype cannot authorise writes.
- A valid domain equal to the current one returns false with no warning, change, redraw or history entry.
  Equality follows temporal conversion and open-end normalisation. Reversing a categorical list remains a change.
- `null` restores the declared domain, including removing a window when no domain was declared.
  An omitted or undefined domain warns and returns false. It used to act as a reset.
- Regression file: `test/domain.test.js`. Check undo followed by a no-op and redo. Invalid shape warnings remain covered.
- This work covers the audited calls. It does not standardise every return value or invalid argument across the grammar.

## Measurements and reproduction

Local Node 22.22.2, milliseconds, median of five fresh datasets per size. No renderer, listeners or context rows.
Each trial times `selectAll()`, a one-cell `set()`, then `undo()` with all rows selected, in that order.
Numbers are diagnostic, not CI thresholds.

| Rows | Select before | Select after | Set before | Set after | Undo before | Undo after |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 250 | 4.19 | 0.19 | 0.19 | 0.17 | 0.56 | 0.22 |
| 1,000 | 30.05 | 0.60 | 0.57 | 0.62 | 8.13 | 0.73 |
| 2,000 | 116.22 | 0.76 | 0.91 | 0.95 | 42.80 | 1.26 |
| 4,000 | 460.85 | 1.45 | 1.69 | 1.74 | 227.57 | 2.43 |

```sh
node --input-type=module <<'JS'
import { Elicit } from 'elicitjs';
for (const n of [250,1000,2000,4000]) {
  const times = { select: [], set: [], undo: [] };
  for (let j=0; j<5; j++) {
    const ds=Elicit.dataset({schema:{x:{type:'quantitative',domain:[0,10000]}},data:Array.from({length:n},(_,x)=>({x}))});
    let t = performance.now();
    ds.selectAll(); times.select.push(performance.now()-t);
    t=performance.now(); ds.set('x',5); times.set.push(performance.now()-t);
    t=performance.now(); ds.undo(); times.undo.push(performance.now()-t);
    if(ds.getSelectionAll().length!==n) throw Error('lost selection');
  }
  console.log(n,...Object.values(times).map(a=>a.sort((x,y)=>x-y)[2].toFixed(2)));
}
JS
```

Chromium benchmark from `npm run bench -w elicitjs`, five strokes of 100 events each.
Mean milliseconds per drag event. These small differences from single runs are inconclusive.

| Scenario | Before | After | Renders per event |
| --- | ---: | ---: | ---: |
| Line, 200 points | 0.89 | 0.88 | 1 |
| Scatter, 500 points | 1.70 | 1.69 | 1 |
| Force network, 100 nodes | 2.18 | 2.27 | 1 |
| Map, 10k vertices and 20 pins | 0.28 | 0.29 | 1 |
| Three linked charts, 100 rows | 1.33 | 1.39 | 3 |

## Public surface inventory

| Group | Members counted by the export checker | Guidance |
| --- | ---: | --- |
| Marks and elements | 54 and 11 | Keep `plot` for rows, `elements` for views of scales. Hide pinned options in variant types in future. |
| Edits and constraints | 28 and 12 | Preserve scoped edit names, `constrain` on an edit and `constraints` on the dataset. |
| Guides, layout, format | 13, 9, 6 | Keep keyword compatibility across JavaScript and JSON. |
| Widgets and UI | 21 and 6 | Widgets produce whole specs. Attach UI after chart creation. UI has no JSON form. |
| Looks | 5 | Keep experimental pending broader GPU and browser coverage. |
| Authoring | 77 | See `AUTHORING-EXPORTS.md` and the package changelog for removals. |

The main entry also exposes `Elicit`, two renderer classes, themes, warning controls and JSON tools.
Keep `elicitjs/authoring`, `elicitjs/dist`, `elicitjs/spec.schema.json` and `elicitjs/package.json` resolvable.
The inventory describes current groupings. It does not promise semver stability for an alpha.

## Phase 2 — Simpler authoring

### What authors can write

```js
// Before
const schema = {
  year: { type: "quantitative", domain: [2000, 2030] },
  estimate: { type: "quantitative" }
}
const point = plot.point({
  channels: { x: { field: "year" }, y: { field: "estimate" } },
  fill: "steelblue",
  edits: [edit.move({ channel: "y" })]
})

// After, with the same data and gesture
const shortSchema = { year: [2000, 2030], estimate: "quantitative" }
const shortPoint = plot.point({
  channels: { x: "year", y: "estimate" },
  fill: "steelblue",
  edits: [edit.move("y")]
})
```

The position of a string determines its meaning. Changing the rows cannot turn a colour into a field reference.

| Input | Interpretation |
| --- | --- |
| `channels: { fill: "group" }` | Bind the field named group to the fill scale. |
| `fill: "group"` | Keep existing top-level literal semantics even if a field is named group. |
| `channels: { fill: { value: "red" } }` | Visual constant, no scale. |
| `channels: { y: { datum: 25 } }` | Data constant, apply the scale. |
| `channels: { y: { field: "estimate", edit: ... } }` | Full binding with its edit. |
| `channels: { x: { fn: d => d.px } }` | Derived visual value. JSON expressions still go through compile. |
| `edit.move({ channels: ["x", "y"] })` | List of channel names. Do not rewrite these strings. |

### Where the changes live

- `src/plot/mark.js` expands strings in a copy of the channel map before applying style and pixel defaults. An explicit channel still wins over a style option. `src/plot/axisRadial.js` shares this step for its per-row placement channels. The rest of the engine receives ordinary descriptors.
- `src/core/schema.js` expands fields before coercion, reference resolution and domain handling. Both bare and named tables work. A measurement name supplies the type. Two numbers or null endpoints set a quantitative domain, including descending ranges. A non-empty list of strings sets a categorical domain, even for ISO dates. Empty, mixed and wrongly sized numeric arrays raise an error naming the field.
- Use an explicit field object for numeric categories, ordinal and temporal domains, keys, defaults and open categories. In a named table, `fields` remains reserved for the wrapper. A wrapped column called `type` can look like a field descriptor. Give that column a full object or specify the table role. `getSchema()` returns expanded field objects.
- `src/vocabulary.js` shares the conversion between `src/edit/basic.js` and `src/json/record.js`. A string becomes `{ channel }`, an array becomes `{ channels }`. The no-argument and options forms retain their behaviour. Recording preserves compact field names and schema inputs. JSON edit descriptors keep the existing named keys. `compile` already passes field strings to the factories.
- `src/types.d.ts` separates input types (`FieldInput`, `FieldMapInput`, `ChannelInputs`) from resolved types (`Schema`, `Channels`). `src/index.d.ts` adds the move overload. The schema generator preserves the minimum length of a string tuple with a rest element without imposing a maximum.
- The playground inserts short channel bindings, reads either spelling for field suggestions and expands a binding when attaching an edit. The quick start, concepts, schema, editing, point and JSON pages show these forms. The shipped skill, examples index and MCP assets track them.

### Examples for the syntax comparison

The control is `fa58daf:apps/docs/app/<route>/_examples/<name>.example.txt`. In each inline `channels` object, count a literal `{ field: "…" }` as shortenable. Count fields with options or a computed name as kept. Exclude constants, computed channel maps and edit channel lists.

**41 of 62 field bindings** shortened across **18 of 22 examples**. Removing just the field wrappers saved 451 source characters. The other 21 bindings retained their options or expressions. The arc, external controls and two widget examples had no eligible bindings. The result measures those examples only.

For a behavioural cross-check, parse each original with the TypeScript AST, replace only the eligible object expressions with their field literals and evaluate both versions with the same factories. Capture the spec at the first `Elicit` call and compare data, schema and flattened mark channel descriptors. All 22 pairs matched. This comparison stops before rendering. The unit and browser suites cover rendering and edits.

I also checked the 339 JSON examples in `fa58daf:apps/docs/lib/playground/docs-examples.generated.json`. Recursively replacing every field-only object inside a channel map changed 683 bindings across 288 examples. Compiling both versions gave equal serialised channel descriptors on marks and elements for all 288. The remaining 51 contained no such bindings. This was an in-memory check, so existing examples can still exercise the explicit spelling.

| Route | Name | Shorten | Keep | Check |
| --- | --- | ---: | ---: | --- |
| marks/point | 2d-move-scatter | 2 | 0 | Two positional channels and drag inversion |
| marks/bar | a-gradient-fill | 1 | 1 | Colour constants and gradients |
| marks/line | a-2d-path-you-can-reshape | 3 | 0 | Row order and editable vertices |
| marks/rect | editable-bin-heights | 2 | 1 | Span endpoints |
| marks/text | a-labelled-scatter | 5 | 0 | Raw labels and text constants |
| marks/arc | a-rose-you-can-reshape | 0 | 1 | Angular and radial bindings |
| marks/shape | named-shapes | 2 | 1 | Symbol names versus fields |
| marks/trend | a-band-around-the-line | 2 | 2 | Multiple parameter fields |
| marks/legend | angle-and-width | 1 | 2 | Non-positional scales |
| marks/composite | a-face-with-a-unibrow | 1 | 2 | Local frames and child bindings |
| marks/face | a-mood-per-person | 1 | 2 | High-level mark API |
| marks/sticker | flowchart | 5 | 1 | Pixel-size fields |
| marks/network | argument-map | 1 | 2 | Node and link table references |
| marks/hierarchy | groups | 5 | 2 | Nested rows and layout |
| marks/geo | centre-and-switch-locations | 2 | 0 | Paired geographic scales |
| editing/axis | clip-pad-and-labels | 4 | 1 | Scale domains and axis elements |
| editing/existence | actuals-forecast | 1 | 2 | Context rows and indices |
| editing/external-controls | face-sliders | 0 | 0 | Named control targets |
| editing/selection | select-a-bar | 1 | 1 | Programmatic and pointer selection |
| editing/sweep | arc-slice-boundaries | 2 | 0 | Edit channel lists |
| widgets | allocation | 0 | 0 | Whole-spec factory |
| widgets/diagrams | card-sort | 0 | 0 | Attached UI |

### Decisions and remaining questions

- Keep `channels` as the boundary. Moving `x` and `y` to the mark would introduce a second place to bind a position, with an unresolved conflict if both are present. Existing diagnostics continue to point authors to `channels`.
- Keep named constraint options. `clamp({ min: 0 })` already targets the edited field. A positional `clamp("value", [0, 100])` would require a convention for omitted bounds and obscure when the field can be inferred. Options also cover multiple fields and table targets.
- Keep `edit.move()` on a single channel. At mark level, `edit.move(["x", "y"])` shortens the common case. Use options for names, picking, thresholds and other overrides.
- Defer rejecting multiple channel sources and tightening pinned variants such as `barX` until existing uses have been inventoried. Those changes can invalidate existing specs. Preserve legitimate scale, offset and frame combinations.

## Phase 3 — Application API contracts

### What applications can write

```js
chart.selectWhere((row, i) => i > 0 && row.score >= 80, { all: true })

chart.transaction(() => {
  chart.set("width", 120)
  chart.set("centre", 60)
})

const off = chart.on("select", (first, all) => showSelection(first, all))
```

### Runtime decisions

- **Selection.** `src/core/engine/selection.js` treats the second argument as options for a predicate. An explicit third options object still wins. Field equality continues to use the second argument as the value. Only reported rows reach a predicate. Each is a deep copy, with an index into the primary answer table. The first match wins by default. All matches pass through one selection update. No matches clear it. An unchanged selection emits nothing.
- **History.** `src/core/dataset.js` keeps the no-argument closer and adds a synchronous callback that returns void. The callback and manual form use the same history hold. A nested callback joins the outer group. A scene read or a control may flush a pending frame. Each committed write still fires change. Successful undo, redo and setData end the group. A throw closes the group in `finally` and propagates. Writes already made remain undoable.
- **Async boundary.** Await before entering the group. Native async functions are rejected before invocation. A regular function returning a promise or thenable can only be detected after it runs. The library throws a synchronous TypeError, closes the group and handles a rejected result. It cannot cancel later work or reverse earlier writes. A callback typed as returning void can hide a promise from TypeScript, so the runtime guard matters.
- **Lifecycle.** Destroying a chart stops that view and removes its listeners, including dataset listeners registered through that chart. Future subscriptions through the destroyed chart are inert. Its dataset delegates still read and write the shared dataset. Keep a dataset reference for longer-lived controls. Direct dataset subscriptions need their own unsubscribe.

### TypeScript decisions

- `src/types.d.ts` maps each event to its actual argument tuple. Change receives the answer shape. Select receives a nullable primary reference and every selected reference. Hover takes a nullable reference. Stage takes a numeric index and a nullable label. Render and destroy have zero arguments. Dataset listeners cannot subscribe to the last three.
- `DataFor` follows `isBareForm` in `src/core/schema.js`. A bare field map and a table structure with the sole table named data report an array. Networks and renamed tables report an object of arrays. Inference flows through dataset.chart, chart.dataset, getData and change listeners. A dynamic schema keeps the union. This infers the container only. Row values, arbitrary table names, the onChange spec option and accepted setData seeds remain broad.
- `src/index.d.ts` distinguishes a compiled view, dataset, combined spec and widget. Dynamic JSON yields chart options with optional dataset keys. Check for a schema before building a standalone chart. The playground keeps the engine's empty-schema fallback for incomplete drafts. Compilation still leaves validation to the existing runtime. No JSON keywords changed.
- `scripts/check-bundle.mjs` checks positive and negative examples against the packed declarations. In particular, the consumer cannot assume a view has a schema, a stage has a label, a hover is a number or a render callback receives a frame. Existing code relying on permissive listener types or passing arbitrary JSON directly to Elicit may need to narrow its input.

### Decision on a separate commit event

Defer adding a public event. A survey saving the final answer can read getData on submission. A linked display already gets one change snapshot per commit across charts. A research log of individual actions needs origin, affected rows and domains. Comparing successive snapshots misses domain-only edits and cannot distinguish an undo from a new edit that restores the same value.

The current `notifyChange` in `src/core/dataset.js` skips the data clone when neither onChange nor change listeners exist. A metadata-only subscription should preserve that fast path. Before shipping one, prototype these semantics and measure them on a linked network and a large table with context rows.

| Case | Proposed contract to test |
| --- | --- |
| Origin and grouping | Emit once from the dataset per successful commit. Include a dataset-local sequence and undo-group ID so drags and callbacks can be reconstructed. Identify gesture, control, set and domain updates without retaining a chart object. |
| Constraints and row changes | Report affected tables and fields after constraints and reference repairs. Distinguish inserts, deletes and moves. Use before and after reported indices, exclude context, and indicate a table-wide invalidation when identity cannot be established. |
| Domains | Include the table, field and old and new domain even if no row changed. Exclude previews, rejected edits and no-ops. |
| History and resets | Label undo and redo with the affected group. Treat setData as a new baseline, outside the answer stream. Keep selection, hover and render separate. |
| Linked views and cost | One notification regardless of chart count. Require opt-in bookkeeping, no full snapshot diff on every drag, and tests for unsubscribe, teardown and nested writes. |

Next decision for maintainers is whether a lightweight invalidation signal or a replayable research log is required. A log needs stable row identity and an explicit policy for storing participant values. Neither is assumed here.

## Phase 3.5 — Docs and application review

Reviewed the public surface at `1617511` against the package README, starter guide, API tables, live examples and JSON playground. This pass changes author guidance and the editor. It adds no library runtime methods, types or JSON keywords.

### What changed

- **Getting started and datasets.** The reference now distinguishes schema inputs from expanded schema outputs, arrays from named tables, and the empty selection or hover from a row reference. Network examples explain which table receives an array seed. The introduction links to history and event payloads.
- **Examples.** Fifteen JavaScript examples across bars, linked charts, selection, controls, history and network schemas now use short forms. The diff removes 31 field-only wrappers and shortens 34 domain declarations. Other examples keep the full forms, including channel edits, custom scales, legend settings and keys. Keep these in regression coverage.
- **History.** On `/editing/history#undo`, drag a bar, press **Set all to 50**, then **Undo**. One click restores all four previous values. The reference covers both transaction forms and explains why a reset needs its own button refresh.
- **Selection.** On `/editing/selection#multi`, **Select values above 10** selects A and C. Shift-click and legend editing still work on the same selection. The API reference describes predicate arguments, first versus all, and when clearing emits an event.
- **Playground.** A click on a key now focuses that property's value for the inspector. The type helper follows the actual field path, including named tables and their optional `fields` wrappers. Editing a numeric pair retains its domain. The flat declaration helper stays out of structured schemas so it cannot add a column beside `tables`.
- **Network diagnostics.** Twelve valid gallery examples used to report unknown columns on links. Completion, hover, lint, field pickers and suggestions now share `fieldsForMark` in `apps/docs/lib/playground/spec.ts`. The default primary table comes from its name or role, independent of declaration order. A link with no explicit table uses the sole links candidate. Multiple candidates require an explicit choice for reliable suggestions. A flat column named `tables` still works.

### Compatibility and remaining design questions

1. Keep the two placements of colour explicit in examples. A string inside `channels.fill` names a column. A string on the mark sets a constant. Moving more channel keys to the mark would make this harder to teach.
2. Prefer `move()` on one bound channel. State channels explicitly when the edit belongs to the mark. Keep options for named controls and pick behaviour. The link-weight example now relies on its bound y channel. Its recorded edit omits the redundant channels list.
3. The editor still infers structure from partially written JSON. It cannot safely apply every runtime default to an incomplete draft. A future shared schema model should expose field paths and table roles to the editor without requiring complete valid data. Start with a fixture for a network whose links precede renamed nodes.
4. The history demonstration reads a small snapshot to enumerate four rows and sends a change event for each write. For large tables, measure snapshot and listener costs before adding a bulk-write method. Preserve the documented one-step history behaviour.

## Phase 4. TypeScript and shared definitions

Compared with `adad35c` on Node 22.22.2. The root and authoring barrels keep their
JavaScript imports. The docs alias and MCP workspace use those same files. The
checked-in emit of `core/format.ts` lets a checkout run without a build or TS loader.
The package excludes the implementation TypeScript. The packed consumer gate now
executes `resolveFormat` through the root, authoring and bundled entries and checks
valid and invalid TypeScript calls.

`PointOptions`, `MoveOptions` and `CountOptions` supply their own option keys and
the choices for shape, mode and strategy. The existing schema generator reads the
same declarations for editor metadata. The factories retain defaults, fallback
behaviour and diagnostic wording. The vocabulary still imports nothing.

- Packed root and shared declarations were byte-identical. The authoring declaration
  changed only in the formatter comment and the redundant ambient `declare` modifier.
- JSON Schema and regenerated playground hints were byte-identical. The hints still
  come from the docs API tables.
- The ESM bundle grew from 1,088,307 to 1,088,393 bytes (+86), or 320,227 to
  320,297 (+70) with Node's default gzip. Both builds contained 35 warning prefixes.
- Compiling a spec with invalid shape, mode and strategy and misspelled point and
  count keys produced five identical warning records, including paths and hints.

Verification passed with 2,909 library tests, 106 MCP tests and 495 browser checks
in 146 tests. The warning gate covered 82 routes and 435 JSON examples. In a
scratch copy, the generator rejected a missing formatter and a stale choice list,
then regenerated both and passed its freshness check.

Keep this limited to the pilot. The extractor assumes a direct literal union and
only universal inherited options. Before extending it, test a factory that inherits
shared options such as handles and one with a callback or nested factory slot.
Those carry JSON metadata that a list of keys alone cannot express.

## Phase 5. Dataset performance

Run `npm run bench:dataset -w elicitjs` on a quiet machine. The baseline used the
same script with the library at `50e6508`. Node 22.22.2, median milliseconds of
five fresh datasets after one warmup. The script checks data and selection after
each operation and keeps those reads outside the timing.

### Undo and selection

Each structural edit starts with 4,000 rows and every other row selected. A
custom constraint inserts or removes the first 1,000 rows or reverses a copy.
The network has 4,000 nodes and 3,999 links. The context case has 3,000 reference
rows and 1,000 answers. Only that case has a change listener in this table.

| Undo after | Before (ms) | After (ms) |
| --- | ---: | ---: |
| One write | 2.45 | 1.12 |
| Network node write | 5.47 | 2.66 |
| Write with context | 3.23 | 1.99 |
| Keyed insertion | 269.30 | 3.82 |
| Keyed deletion | 132.48 | 2.15 |
| Keyed reversal | 211.63 | 2.62 |
| Unkeyed insertion | 649.66 | 6.01 |
| Unkeyed deletion | 359.03 | 3.90 |

Undo and redo still snapshot the state they leave. The snapshot popped off the
other stack is private, so its rows and schema fields can become live directly.
Gestures and transactions keep their existing history boundaries.

Selection used to rescan neighbours and recount duplicates for each selected
copy. It now indexes unique scalar keys and tracks duplicate occurrences for
resized copies of flat records. A pure deletion keeps surviving identities.
In a separate reversal with retained row objects, the previous code lost the
rewritten row even though its unique key survived. It now follows that key.
Duplicate or structured keys and unkeyed records with dates, nested values or
other values that JSON cannot distinguish can still require repeated scans.

### Notifications and callbacks

At 4,000 rows a transaction with 32 writes took 2.29 ms without a listener,
39.44 ms with one and 38.79 ms with four. Counting full-table structured clones
separately showed one history snapshot in each case and 0, 32 and 32 notification
copies respectively. Listeners share a payload per commit. A bulk operation
would need an explicit decision about intermediate events. Keep the existing
contract until a caller needs a different one.

A no-match field scan took 0.09 ms and an isolated predicate scan 3.62 ms.
A write with a predicate lock took 4.04 ms against 1.36 ms without it.
These measurements include callback work. The benchmark mutates the predicate
argument to check that no mutation reaches the dataset. Keep isolation in place.

### Linked charts and networks

Chromium, five strokes of 100 events, `npm run bench -w elicitjs`. The force
network moved from 2.17 to 2.14 ms per event and three linked charts from
1.32 to 1.37 ms. Each chart drew once per event. These small differences are
inconclusive. Profiles with `-- --profile --only=shared` and `-- --profile --only=network`
showed SVG style writes among the largest costs in both workloads.

Verification passed with 2,914 library tests, 106 MCP tests and 495 browser checks
in 146 tests. The warning gate covered 82 routes and 435 JSON examples. The
retained-object reversal kept all 4,000 selected rows across write, undo and redo.

## Phase 6. Surface review and release readiness

### Authoring

The kit retains the 44 established exports and the 33 helpers documented in the
authoring guide. All 41 helpers marked for removal in `AUTHORING-EXPORTS.md`
are internal. The generated subpath declarations also lost seven related types.
The package changelog covers each migration. Built-in marks and edits continue
to use the same implementation modules.

The packed gate checks the root and authoring subpath for identical values and
the bundled kit for matching names and runtime kinds. The three type surfaces
compile together under strict NodeNext and Bundler resolution. This checks
availability and compatibility, not the precision of every type. The generated
kit includes 11 type declarations and 56 function declarations, 11 with an
explicit `any` return. Review the numeric scale helpers and `claimEdge` first
when narrowing those types. Arbitrary channel values need separate treatment.

### Experimental looks

Keep all five experimental. `rough` is the first candidate for stabilisation.
It draws on both renderers and keeps the original hit geometry. The shader
looks require Canvas with WebGL. SVG reports `renderer-unsupported` for each
shader. Canvas without a WebGL context reports `load-failed` and draws editable
unshaded marks. An invalid GLSL body produced an `authoring` warning and the
chart still accepted a write and undo.

The browser gate checks the actual grain, dots, quantised colour and displaced
edge in the four shader examples, plus pointer edits under rough, sketch and
the no-WebGL fallback. The latter disables WebGL in an isolated page. Browser
coverage here is Chromium only. Before stabilising shaders, test GPU context
loss and restoration, texture limits and cross-origin imagery on other devices.

A local headless Chromium probe used a 380 by 260 chart with ten points, axes
and motion disabled. It changed the first y value 24 times, discarded four
warmups and took the middle time of the remaining 20 writes. Each Canvas
sample included a one-pixel readback and each SVG sample read layout. Compare
within a renderer only. The custom fragment swapped red and blue.

| Look | SVG ms | Canvas ms |
| --- | ---: | ---: |
| Plain | 0.30 | 0.10 |
| Rough | 0.30 | 0.40 |
| Sketch | skipped | 1.50 |
| Cartoon | skipped | 1.90 |
| Halftone | skipped | 1.00 |
| Custom | skipped | 0.80 |

These figures include synchronisation and do not predict frame rates on a
user's GPU. Every probe restored the previous value with one undo.

### Compatibility

Compared with `v0.7.0-alpha.0`, root export names and the ten namespaces outside
`authoring` matched. The authoring kit went from 118 to 77 exports. All 339 JSON gallery specs from that tag compiled
under both versions with identical serialised initial data and schemas. This
does not establish compatibility for every external saved answer. The public
version remains unchanged. No release or API freeze was performed.

### Export cleanup verification

The 41 removed runtime names exactly match the original removal list. All 77
remaining value declarations and 11 retained type declarations match the
previous commit. The full gate passed with 2,917 library tests, 106 MCP tests,
503 browser checks in 147 tests and no Elicit warnings across 82 routes.
The packed checks verify the three authoring surfaces and reject sample
internal names. The MCP card and docs index were rebuilt.

### Phase 6 verification before the export cleanup

Typechecking, exports, packing, 2,917 library tests and 106 MCP tests passed.
The warning check covered 82 routes and 435 JSON examples. Chromium crashed
once on `/marks/text` during the first browser run. The route passed alone,
then both complete runs passed with four workers on the production gate build.
JavaScript and JSON each ran 503 checks across 147 tests. The static build
produced 89 pages. All 33 helper names were present in the exported authoring
HTML, Markdown and rebuilt MCP index.

## Verification and maintenance

Use focused checks while working. These commands run from the monorepo root.

```sh
npm test -- transaction.test.js dataset.test.js chart-destroy.test.js
npm test -- selection.test.js context-rows.test.js control.test.js domain.test.js lock.test.js
npm test -- channel-shorthand.test.js schema-shorthand.test.js edit-move.test.js spec-schema.test.js
npm run typecheck
npm run check:exports
npm run build:lib && npm run check:bundle
npm run bench -w elicitjs
```

After changing relevant inputs, refresh generated files in dependency order. Do not hand-edit them.
Finish rebuilding the MCP before starting its tests or the full gate, which may include the MCP job.

```sh
npm run gen:types -w elicitjs
npm run gen:schema -w elicitjs
npm run gen:api -w elicitjs-docs
npm run build:mcp
npm run test:mcp
npm run check:changed -- --full
git diff --check HEAD
```

Regenerate warnings with `npm run gen:warnings -w elicitjs` if the registry changes. For grammar changes also run
`npm run verify:browser -- --json` to exercise pointer interactions on JSON-built examples.
Check generated diffs for timestamp-only churn. The MCP docs index already differed from the base solely by its build timestamp when Phase 1 began. Regeneration updates that timestamp along with the new content.

### Phase 1 verification record

- Nine new library regression tests. The first six failed against the baseline before the fixes. The packed import fixture originally reported both private JS declaration errors and the missing D3 dependency.
- Regenerated authoring declarations and JSON Schema. Ran the docs API generator and dropped its timestamp-only change. Rebuilt the MCP card and docs index. The MCP build printed Rollup warnings about Zod annotations and an unknown `codeSplitting` option. It completed successfully.
- The first full run overlapped the MCP rebuild and saw the old index. Reran the seven docs tests after generation, then the full chain in order.
- `npm run check:changed -- --full` passed. Typecheck, export parity, 2,878 library tests in 226 files, Vite build, packed consumer checks, 106 MCP tests in nine files, no Elicit warnings on 82 routes, 435 examples built from JSON, and 488 checks in 145 browser tests.
- Independently installed the npm tarball and D3 v7 into an empty temporary project offline. Strict NodeNext and Bundler compilation passed using root, authoring and dist imports.
- Verified all 22 comparison examples exist at the listed paths.
- Extra JSON gesture run passed all 488 checks in 145 tests on the production gate build using `npm run verify:browser -- --json --base=http://localhost:3145`. The initial standalone development-server run was interrupted in favour of the already-built production site. The temporary server was stopped after the run.
- `git diff --check HEAD` passed. No release, push or merge was performed.

### Phase 2 verification record

- The library added 24 regression cases across `channel-shorthand.test.js`, `schema-shorthand.test.js`, `edit-move.test.js` and `spec-schema.test.js`. The field-only channel tests initially failed. A separate failing regression reproduced a range in the reserved `fields` slot leaking through `getSchema()`. The existing reserved-name error now directs the caller to the wrapper form.
- The comparison above used the Phase 1 commit for both the examples and the JSON collection. Only selected introductory examples changed on disk. Most of the site still exercises the full forms.
- Regenerated authoring declarations, JSON Schema, docs metadata and playground examples. Discarded the timestamp-only change in the API index. Rebuilt the MCP card and docs index. The existing Rollup warnings about Zod annotations and `codeSplitting` remain.
- Typecheck, export parity, 2,902 library tests in 228 files, the library build, strict packed imports under NodeNext and Bundler, and 106 MCP tests in nine files passed. The consumer fixture also verifies the output channel has a `field` property and rejects a bare number as a channel.
- `npm run check:changed -- --full` passed after the reserved-name fix. No Elicit warnings across 82 routes. All 435 JSON examples built. The browser run passed 490 checks in 145 tests, including adding a line with short bindings and attaching an edit without losing its field.
- Repeated `npm run verify:browser -- --json --base=http://localhost:3145` on the same production build. All 490 checks in 145 tests passed. Stopped the temporary server. `git diff --check HEAD` passed.

### Phase 3 verification record

- Six new runtime cases across `context-rows.test.js`, `transaction.test.js` and `dataset.test.js`. All 77 focused tests passed. A separate smoke test against the built library exercised JSON compilation, all-match selection, grouped writes, undo, redo and async rejection.
- Regenerated authoring declarations and JSON Schema with no content changes. Removed the timestamp-only API index diff. Rebuilt the MCP card and docs index. The existing Rollup warnings about Zod annotations and `codeSplitting` remain.
- Both the library and docs typechecks passed. The docs check caught a dynamic spec in the playground before the fallback was made explicit.
- `npm run check:changed -- --full` passed. Export parity, 2,908 library tests in 228 files, the library build, strict packed consumers in NodeNext and Bundler, and 106 MCP tests in nine files passed. No Elicit warnings on 82 routes. All 435 JSON examples built. All 490 browser checks passed in 145 tests.
- `git diff --check HEAD` passed. Phase 3 was committed locally as `1617511`.

### Phase 3.5 verification record

- Regenerated the docs API tables, editor hints and gallery examples with `npm run gen:api -w elicitjs-docs`. Dropped the timestamp-only API index change. Rebuilt the MCP docs index and card. The existing Rollup warnings about Zod and `codeSplitting` remain.
- Compared the generated gallery against `1617511`. All 339 previous JSON specs compiled. The IDs and order stayed the same. Thirteen changed JSON specs produced equal initial data, schemas and scenes in jsdom. The link-weight example has a different edit descriptor. The same drag changed strength from 0.9 to 0.5 in both versions and undo restored the same state. The other two revised examples use shared datasets outside this gallery.
- Ran CodeMirror's `collectProblems` with a fully parsed editor state and no runtime issues for each of the 339 gallery specs. The 12 false positives disappeared. Checked that a misspelt short binding still suggests the correct field on both a bare schema and renamed nodes. These corpus comparisons were one-off checks. Browser coverage lives in `browser/site.spec.mjs` and `browser/edits.spec.mjs` in the library.
- The full check passed library types, exports, 2,908 library tests, bundle and strict packed imports, 106 MCP tests and the warning gate. The first new browser test exposed that clicking a property name targeted its parent. Fixed the inspector path. A later test assumed only one colour channel used strength. Scoped it to the field value in either stroke channel.
- The final docs typecheck passed. The rebuilt production docs passed the warning gate on all 82 routes and built 435 JSON examples. Reran the entire browser suite against that build in JavaScript and JSON modes. Both passed 495 checks in 146 tests. The temporary server was stopped. `git diff --check HEAD` passed.
