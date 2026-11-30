---
paths:
  - "packages/elicitjs/src/core/schema.js"
  - "packages/elicitjs/src/core/dataset.js"
  - "packages/elicitjs/src/core/lock.js"
  - "packages/elicitjs/src/core/hierarchy.js"
  - "packages/elicitjs/src/core/engine/tables.js"
  - "packages/elicitjs/src/core/engine/state.js"
  - "packages/elicitjs/src/core/engine/history.js"
  - "packages/elicitjs/src/core/engine/api.js"
  - "packages/elicitjs/src/core/engine/compute.js"
  - "packages/elicitjs/src/core/engine/features.js"
---

# Data, schema and tables

## The schema

- `src/core/schema.js` owns the schema: declaration, inference, creation defaults (`schemaDefaults`) and validation.
- `validateDataset(schema, data)` runs once per dataset (`Elicit()` or `Elicit.dataset()`) and per `setData()`. It reports: `data` with no schema, an undeclared data column, a `FieldSchema` with a domain but no `type`, a value contradicting its declared type, a value outside its declared domain. Add new checks there, not in a mark.
- It deliberately does not type-check discrete fields — any value can be a category key (a geo mark declares a GeoJSON geometry `categorical`). The domain is the constraint there.
- A temporal column holds Dates: `coerceTables` runs every temporal value of the seed and of `setData` through `coerceToType` before anything else reads the rows, so `getData()` returns Dates.
- One rule for a write outside a field's domain, on every write path (`fitToDomain` in `schema.js`, used by `ds.set` and the `set()` / `editText()` edits): a closed categorical / ordinal domain refuses and warns, a declared continuous domain clamps, an `open` domain takes the value. `ds.setDomain` checks the domain's shape against the field type (`domainProblem`) and refuses a mismatch with a warning.
- `resolveScales` takes a positional axis domain as the union of the schema domains of every field on that axis (`unionDomains`) — that is why an error bar's `mean`/`lo`/`hi` share one y axis. Don't add a per-channel domain "just for this chart"; declare the field.
- `normalizeSchema` is the only place an author's schema spelling is read. It applies three sugars (bare field map = single-table schema; bare table entry takes its role from its name; bare-array `data` = primary table) and returns the canonical `SchemaSpec`. Nothing else re-sniffs the shape. `getSchema()`/`getData()` denormalize on the way out so a single-table chart still returns the bare map and array — the canonical form never leaks.

## Domains: closed or open

- `FieldSchema.open`: a declared domain is closed by default (the whole vocabulary); `open: true` makes it a starting set.
- Closed: `edit.stack.cut` hands out values that the group doesn't use yet and refuses when they run out; `validateDataset` reports out-of-domain seed values. Open: the cut appends and the out-of-domain check is skipped.
- Naming is separate from creating (`edit.scale.categories()`'s `rename`, `edit.cycle()`), so a creator mints a placeholder and never blocks. Never mint a `null` category — a row that can only be completed by typing is not elicitation.
- A domain edit's coupled `data` (a rename relabelling rows, a cut splicing one in) runs the dataset invariants like any other proposal, even though the schema half skips them.

## Structures, tables and roles

- The dataset (`core/dataset.js`) owns the rows, schema, lock, context, constraints, history and selection; a chart draws exactly one dataset and never owns data. Several charts may share one. Its `structure` (`STRUCTURES` in `schema.js`) defines named roles: `table` → `data`; `network` → `nodes`, `links`; `hierarchy` → `nodes`, `nesting`, optional `links`. The dataset holds them; `chart.tables` (`core/engine/state.js`) forwards to it.
- A mark is a view over exactly one table (`feature.table`). `table:` names it; with none, the mark takes the table filling its `tableRole` (`link` declares `'links'`), else the primary table. The engine resolves this once when flattening features and warns on an undeclared name. Elements have no `table`. A `composite` stamps its table on its box and every part.
- Name ≠ role. Defaults resolve by role so an argument map can call its tables `claims`/`supports` and write no `table:`. Never hard-code `'nodes'`/`'links'`/`'data'` as a lookup key — go through `byRole`.
- Marks, edits and constraints each still see one array: the engine hands `tableOf(feature)`. Never pass a table map into a mark or edit. The one exception is `build`'s optional 5th argument, for `link` alone.
- A selection key is qualified by table (node 3 ≠ link 3). The public API names a primary-table row by its bare index and another table's row as `{ table, index }` (`RowRef`).
- The dataset also holds the linked hover: one `{ table, index }` row with an owning chart (`engine/hover.js`). Only the owner clears it by leaving; another chart's commit, `set`, `setData` and undo clear it. It fires `hover`, never `change`.
- A hierarchy's node rows are settled in one chart's pixels. Only the layout owner (`layout.owner` in `core/dataset.js`: the chart that committed, or the first to render after outside data) re-settles them at render time; other charts draw the stored boxes.
- `ds.set(field, value, { index, table })` writes an existing cell through `checkRows` (constraints, then the lock): one history step, every chart redrawn. No edit runs, so no edit-scoped `constrain`.

## Context rows

- `spec.context` (`true` | `(d, i, table) => boolean`) marks reference rows of the elicited table (history behind a forecast). They share the table's columns, every mark draws them, and they are locked (`isLockedIn` ORs them in).
- Everything the chart reports leaves them out: `getData()`/`onChange` (`reportedRows`) and the index-addressed API (`select*`, `getSelection*`, the `select` event, `control(name, i)`), so `getData()[i]` and `select(i)` name the same row.
- Membership is decided once, over the seed, and held as row identity (`contextRows`, a `WeakSet` per table). Never re-ask the predicate of live rows — an answer dragged into the region would vanish from `getData()`. This relies on `lockConstraint` returning a locked row as the same object on every path.
- Undo carries membership as indices (one history per dataset, shared by its charts); `setData(rows)` replaces answers and keeps context rows ahead of them. Constraints see context rows, with `locked` and `isContext` to tell them apart; `count` does not count them.
- There is no context table; `normalizeSchema` throws on `{ context: true, fields }`. Reference data with other columns goes in the same table; unrelated data is a guide.

## References and network facts

- `type: 'ref'` says a column names a row of another table by its key (`key: true`). Its domain is derived from that key column — never declare one.
- `key: true` makes `mintDatum` give every minted row an identity (`nextCategory`), so plain `create()` works on any table; there is no `addNode`.
- The engine enforces referential integrity: `enforceRefs` drops rows whose reference no longer resolves after every commit (deleting a node removes its links). Don't reimplement it as a constraint.
- `directed` sits on the links table and is tri-state. Read it only through `isDirected(spec)`. `true`: arrowheads by default, reciprocal pairs bow apart, `reverse` is meaningful. `false`: A→B and B→A are one edge. `undefined` (default) must behave exactly as before the flag existed — don't collapse it to a boolean.
- `multi` and `selfLoops` sit beside it (`LINK_FACTS`, read via `linkRulesOf(spec)`). Both default to "no" for gestures; existing rows still draw. Only an explicit `false` makes `validateTables` report a seeded parallel pair or loop. Never decide these with an edit option.
