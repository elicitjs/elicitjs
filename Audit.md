# Elicit.js public API audit and implementation handoff

Updated 11 December 2026. Baseline `d347c3e` on `main`, package `elicitjs@0.7.0-alpha.0`.
Phase 1 work is on `fix/phase-1-api-audit`. Run commands from the repository root.

## Start here

The owner approved the direction of phases 1–3 and asked to start with 1. Simpler syntax is a priority.
The examples under Phase 2 are design proposals. The library still requires explicit field bindings.

| Phase | Status | Next action |
| --- | --- | --- |
| 1. Stabilise the public API | Implemented on this branch. See verification below. | Review the behaviour changes, tests and package diff before merging. |
| 2. Simplify authoring | Planned | Compare existing examples, then implement string field references inside mark channels first. |
| 3. Unify application APIs | Planned | Start with the predicate overload for `selectWhere`, then synchronous transaction callbacks. |
| 4–6. TypeScript migration, deeper performance work, release | Future work | Keep the current checked JavaScript build usable during any migration. No rewrite or release is scheduled. |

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
| Looks | 5 | Already experimental. Exercise canvas and SVG support before making stability claims. |
| Authoring | 118 | Extension surface. Review each helper's external use and document guarantees before freezing. No removals proposed here. |

The main entry also exposes `Elicit`, two renderer classes, themes, warning controls and JSON tools.
Keep `elicitjs/authoring`, `elicitjs/dist`, `elicitjs/spec.schema.json` and `elicitjs/package.json` resolvable.
The inventory describes current groupings. It does not promise semver stability for an alpha.

## Phase 2 — Simpler authoring

### Next task for the agent

Prepare a before/after comparison using the examples below. Record what becomes shorter, what becomes ambiguous and which inputs keep their full form.
Prototype field shorthand in isolation before combining it with changes to schema, edits or constraints.
Keep existing explicit specifications valid. Never infer a field by checking whether a row happens to contain a matching key.

```js
// Existing
plot.point({
  channels: { x: { field: "year" }, y: { field: "estimate" } },
  fill: "steelblue",
  edits: [edit.move({ channels: ["y"] })]
})

// Proposed first increment
plot.point({
  channels: { x: "year", y: "estimate" },
  fill: "steelblue",
  edits: [edit.move({ channels: ["y"] })]
})
```

| Input | Proposed interpretation |
| --- | --- |
| `channels: { fill: "group" }` | Bind the field named group to the fill scale. |
| `fill: "group"` | Keep existing top-level literal semantics even if a field is named group. |
| `channels: { fill: { value: "red" } }` | Visual constant, no scale. |
| `channels: { y: { datum: 25 } }` | Data constant, apply the scale. |
| `channels: { y: { field: "estimate", edit: ... } }` | Full binding with its edit. |
| `channels: { x: { fn: d => d.px } }` | Derived visual value. JSON expressions still go through compile. |
| `edit.move({ channels: ["x", "y"] })` | List of channel names. Do not rewrite these strings. |

Implementation sequence:

1. Add failing equivalence tests for explicit and compact bindings, including JSON and an empty dataset with a declared schema.
2. Normalise string fields once in `src/plot/mark.js` at `normalizeMarkOptions` before pixel-size defaults. Inspect factories that read raw channels before the shared normaliser, particularly composites and wrappers.
3. Keep separate input and resolved types. Accept strings at mark factory boundaries only. Engine code, channels passed to edit logic, and custom mark authors who consume normalised channels should see the existing descriptor shape.
4. Review `src/json/compile.js` (`channelMap`), `src/json/record.js` and `scripts/gen-spec-schema.mjs` (the generated channel map). The compiler already passes primitive channel entries through to factories.
   Agree on a recorder spelling and test semantic round trips. Preserve `{ fn }` and `{ expr }` handling.
5. Add examples to the docs, update the library's shipped skill and confirm completion and validation in the playground. Regenerate the schema and MCP assets.
6. Compare rendered positions, scale kinds, field references, edit results, undo and warning codes for compact and explicit forms. Verify compound channels, raw fields, offsets, local frames and named tables.

### Examples for the syntax comparison

Each entry is under `apps/docs/app/<route>/_examples/<name>.example.txt`. Use the working example as the control.
Some wrappers may show little benefit. Record that finding too.

| Route | Name | Check |
| --- | --- | --- |
| marks/point | 2d-move-scatter | Two positional channels and drag inversion |
| marks/bar | a-gradient-fill | Colour constants and gradients |
| marks/line | a-2d-path-you-can-reshape | Row order and editable vertices |
| marks/rect | editable-bin-heights | Span endpoints |
| marks/text | a-labelled-scatter | Raw labels and text constants |
| marks/arc | a-rose-you-can-reshape | Angular and radial bindings |
| marks/shape | named-shapes | Symbol names versus fields |
| marks/trend | a-band-around-the-line | Multiple parameter fields |
| marks/legend | angle-and-width | Non-positional scales |
| marks/composite | a-face-with-a-unibrow | Local frames and child bindings |
| marks/face | a-mood-per-person | High-level mark API |
| marks/sticker | flowchart | Pixel-size fields |
| marks/network | argument-map | Node and link table references |
| marks/hierarchy | groups | Nested rows and layout |
| marks/geo | centre-and-switch-locations | Paired geographic scales |
| editing/axis | clip-pad-and-labels | Scale domains and axis elements |
| editing/existence | actuals-forecast | Context rows and indices |
| editing/external-controls | face-sliders | Named control targets |
| editing/selection | select-a-bar | Programmatic and pointer selection |
| editing/sweep | arc-slice-boundaries | Edit channel lists |
| widgets | allocation | Whole-spec factory |
| widgets/diagrams | card-sort | Attached UI |

### Design questions to settle separately

- **Schema shorthand.** Test a bare measure name and domain arrays independently. A pair of numbers might denote two categories. ISO strings may be categories or dates. Define behaviour for empty arrays, null ends and reversed ranges before choosing any shorthand.
- **Edit shorthand.** Compare `edit.move("y")` and `edit.move(["x", "y"])` with named options. Inspect current defaults and `SPEC_POSITIONAL`. Do not introduce a second JSON vocabulary or silently change existing movement defaults.
- **Constraint shorthand.** Compare `constraints.clamp("value", [0, 100])` with named min/max options, especially when one end is open. Keep named options if the shorter form obscures intent.
- **Direct positional keys.** Prototype `plot.point({ x: "year", y: "estimate" })` only after auditing collisions and duplicate bindings. Document precedence or reject ambiguous inputs with a useful diagnostic.
- **Channel source exclusivity.** Identify existing mixed descriptors before enforcing one source among field, datum, value, fn and JSON expr. Preserve legitimate frame, scale and offset combinations.
- **Factory typings.** Identify pinned variants such as `barX` that silently overwrite `orientation`. Decide whether to reject incompatible options in the type system and warn at runtime.

## Phase 3 — Application API contracts

| Task | Current issue | Acceptance criteria |
| --- | --- | --- |
| Predicate overload | `selectWhere(fn, { all: true })` silently uses the first match. The options slot is currently third. | Support predicate plus options and field plus value plus options. Preserve the existing three-argument predicate form, context indexing, no-match clearing, one event and one redraw. |
| Transaction callback | A thrown exception before calling the closer can keep history open. | Retain the closer form. Add a synchronous callback overload with try/finally. Test nesting, exceptions, reads, undo, redo and reseed. Document that grouping writes gives no rollback. Decide how to reject async callbacks. |
| Typed events | `on` accepts arbitrary argument types. | Type change, select, hover, stage, render and destroy independently. Include negative consumer tests for invalid payload assumptions. |
| Event metadata | Applications clone all answers to learn what moved. | Evaluate a separate commit event against research and application use cases. Specify domain edits, history, constraints and shared charts before adding it. |
| Chart lifecycle | Dataset delegates outlive the drawing. | Document which calls still work after destroy and preserve listener cleanup. |
| Spec typing | `compile` claims every result contains a schema. `getData` always returns a union. | Distinguish chart-only, dataset-only and complete specs. Explore data-shape inference for single and multi-table results without weakening dynamic use. |

## Longer-term work

- Keep checked JavaScript operational. Before migrating a module to TypeScript, establish emitted JavaScript entry points for npm, the docs source alias, the MCP workspace import and the authoring subpath.
- Prototype shared type, validation and metadata definitions on one mark, one edit and one constraint before replacing the vocabulary system. Compare bundle size and diagnostics.
- Profile history snapshots, per-commit listener copying, callback isolation and variable-length selected tables. Keep history grouped by gesture. Include network, context-heavy and linked chart cases.
- Review authoring exports and experimental looks separately before any API freeze. Preserve existing JSON and saved-answer compatibility. Record any rename or data-meaning change in the package changelog.

## Verification and maintenance

Use focused checks while working. These commands run from the monorepo root.

```sh
npm test -- selection.test.js context-rows.test.js control.test.js domain.test.js lock.test.js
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
