---
paths:
  - "packages/elicitjs/src/core/schema.ts"
  - "packages/elicitjs/src/core/dataset.ts"
  - "packages/elicitjs/src/core/lock.ts"
  - "packages/elicitjs/src/core/hierarchy.ts"
  - "packages/elicitjs/src/core/engine/tables.ts"
  - "packages/elicitjs/src/core/engine/state.ts"
  - "packages/elicitjs/src/core/engine/history.ts"
  - "packages/elicitjs/src/core/engine/api.ts"
  - "packages/elicitjs/src/core/engine/compute.ts"
  - "packages/elicitjs/src/core/engine/features.ts"
---

# Data, schema and tables

## The schema

- `src/core/schema.ts` owns the schema: declaration, inference, creation defaults (`schemaDefaults`) and validation.
- `validateDataset(schema, data)` runs once per dataset (`Elicit()` or `Elicit.dataset()`) and per `setData()`. It reports: `data` with no schema, an undeclared data column, a `FieldSchema` with a domain but no `type`, a value contradicting its declared type, a value outside its declared domain. Add new checks there, not in a mark.
- It deliberately does not type-check discrete fields — any value can be a category key (a geo mark declares a GeoJSON geometry `categorical`). The domain is the constraint there.
- A temporal column holds Dates: `coerceTables` runs every temporal value of the seed and of `setData` through `coerceToType` before anything else reads the rows, so `getData()` returns Dates.
- One rule for a write outside a field's domain, on every write path (`fitToDomain` in `schema.ts`, used by `ds.set` and the `set()` / `editText()` edits): a closed categorical / ordinal domain refuses and warns, a declared continuous domain clamps, an `open` domain takes the value. On a quantitative or temporal field the limit is `valueDomain` (`schema.ts`): the hull of the declared (seed) domain and the current one, so a zoom never narrows it and a grown domain widens it. `resolveScales` stamps it on a scale as `limit` once a domain has moved; every clamp of a value reads `scale.limit || scale.domain()` (`invertOnScale`, the clamp constraint's `domainOfField`, a paired scale's `invertPointer`), and every drawing reader keeps the domain. `ds.setDomain` checks the domain's shape against the field type (`domainProblem`) and refuses a mismatch with a warning.
- `resolveScales` takes a positional axis domain as the union of the schema domains of every field on that axis (`unionDomains`) — that is why an error bar's `mean`/`lo`/`hi` share one y axis. A domain written high to low reverses the axis, shared or not; fields that disagree take the first direction and warn. An edit that writes the domain keeps its direction (`orientedDomain` in `edit/axis.ts`). Don't add a per-channel domain "just for this chart"; declare the field.
- `normalizeSchema` is the only place an author's schema spelling is read. It applies three sugars (bare field map = single-table schema; bare table entry takes its role from its name; bare-array `data` = primary table) and returns the canonical `SchemaSpec`. Nothing else re-sniffs the shape. `getSchema()`/`getData()` denormalize on the way out so a single-table chart still returns the bare map and array — the canonical form never leaks.

## Domains: closed or open

- `FieldSchema.open`: a declared domain is closed by default (the whole vocabulary); `open: true` makes it a starting set.
- Closed: `edit.stack.cut` hands out values that the group doesn't use yet and refuses when they run out; `validateDataset` reports out-of-domain seed values. Open: the cut appends and the out-of-domain check is skipped.
- Naming is separate from creating (`edit.scale.categories()`'s `rename`, `edit.cycle()`), so a creator mints a placeholder and never blocks. Never mint a `null` category — a row that can only be completed by typing is not elicitation.
- A domain edit's coupled `data` (a rename relabelling rows, a cut splicing one in) runs the dataset invariants like any other proposal, even though the schema half skips them.

## Structures, tables and roles

- The dataset (`core/dataset.ts`) owns the rows, schema, lock, context, constraints, history and selection; a chart draws exactly one dataset and never owns data. Several charts may share one. Its `structure` (`STRUCTURES` in `schema.ts`) defines named roles: `table` → `data`; `network` → `nodes` (optional when every links table's ends explicitly declare `to`, e.g. bipartite networks) and any number of `links` tables, plus entity tables with no role. There is no `hierarchy` structure: a hierarchy is a network with a links table declared a tree. The dataset holds them; `chart.tables` (`core/engine/state.ts`) forwards to it. `ds.getStructure()` exposes a read-only summary (`structureOf` in `core/relations.ts`).
- A mark is a view over exactly one table (`feature.table`). `table:` names it; with none, a mark with `tableRole: 'links'` (`link`) takes the only links table, else the mark takes the primary table. With several links tables and none named, `link` warns and draws nothing. The engine resolves this once when flattening features (`bindFeatureTables`) and warns on an undeclared name. Elements have no `table`. A `composite` stamps its table on its box and every part.
- Name ≠ role. Defaults resolve by role so an argument map can call its tables `claims`/`supports` and write no `table:`. Never hard-code `'nodes'`/`'links'`/`'data'` as a lookup key: go through `byRole` for `data` and `nodes`, and through the links readers below for a links table.
- Marks, edits and constraints each still see one array: the engine hands `tableOf(feature)`. Never pass a table map into a mark or edit. The one exception is `build`'s optional 5th argument, for `link` alone.
- A selection key is qualified by table (node 3 ≠ link 3). The public API names a primary-table row by its bare index and another table's row as `{ table, index }` (`RowRef`). `selectAll({ table })` and `selectWhere(..., { table })` target any table.
- The dataset also holds the linked hover: one `{ table, index }` row with an owning chart (`engine/hover.ts`). Only the owner clears it by leaving; another chart's commit, `set`, `setData` and undo clear it. It fires `hover`, never `change`.
- A tree's node rows, in a chart that draws them as containers, are settled in one chart's pixels. Only the layout owner (`layout.owner` in `core/dataset.ts`: the chart that committed, or the first to render after outside data) re-settles them at render time; other charts draw the stored boxes.
- `ds.set(field, value, { index, table })` and `ds.apply(ops, { actor })` write through `checkCommit` (atomic referential/key integrity, constraints, then locks): one history step, every chart redrawn. No edit runs, so no edit-scoped `constrain`.

## Context rows

- `spec.context` (`true` | `(d, i, table) => boolean`) marks reference rows of the elicited table (history behind a forecast). They share the table's columns, every mark draws them, and they are locked (`isLockedIn` ORs them in).
- Everything the chart reports leaves them out: `getData()`/`onChange` (`reportedRows`) and the index-addressed API (`select*`, `getSelection*`, the `select` event, `control(name, i)`), so `getData()[i]` and `select(i)` name the same row.
- Membership is decided once, over the seed, and held as row identity (`contextRows`, a `WeakSet` per table). Never re-ask the predicate of live rows — an answer dragged into the region would vanish from `getData()`. This relies on `lockConstraint` returning a locked row as the same object on every path.
- Undo carries membership as indices (one history per dataset, shared by its charts); `setData(rows)` replaces answers and keeps context rows ahead of them. Constraints see context rows, with `locked` and `isContext` to tell them apart; `count` does not count them and `maintainSum` does not sum them.
- There is no context table; `normalizeSchema` throws on `{ context: true, fields }`. Reference data with other columns goes in the same table; unrelated data is a guide.

## References and network facts

- `type: 'ref'` says a column names a row of another table by its key (`key: true`). `to: 'table'` names that table's key column; `to: 'table.column'` names an explicit column; bare `'column'` names a column of the nodes table. Its domain is derived from that key column — never declare one (a `domain` on a `ref` warns `ignored-option`). The end types `source`, `target`, `parent`, `child`, `set` and `member` are references too (`isRefType`). `onDelete: 'cascade' | 'restrict' | 'setNull'` (default `'cascade'`) controls what happens when a referenced parent row is deleted.
- A links table is resolved once, by `normalizeSchema`, into a `LinksSpec` (`spec.links`): `{ table, source, target, sourceEnd, targetEnd, nodes, key, tree, sets, directed, multi, selfLoops, acyclic }`. For bipartite links (`sourceEnd.table !== targetEnd.table`), `nodes` and `key` are `null`. Its ends are the columns typed `source`/`target`, `parent`/`child` on a tree, or `set`/`member` on a sets table. Never by column order or name, and never worked out anywhere else: read `linksOf(spec)`, `linksIn(spec, table)`.
- A table is a links table by `role: 'links'`, by its name, by a fact, or by an end column. A fact on any other table throws.
- Facts are root keys of the table entry (`LINK_FACTS`): `directed`, `multi`, `selfLoops`, `acyclic`, `tree`, `nesting` (a second name for `tree`), and `sets`. `nesting` is deliberate, the one exception to one-name-per-thing. A fact brings what it implies (`FACT_IMPLIES`: `acyclic` implies `directed: true, selfLoops: false`; `tree` and `sets` imply `directed: true, multi: false, selfLoops: false, acyclic: true`) and stating the opposite throws. One tree table and one sets table per dataset for now; a second throws.
- A feature that needs a links table finds it by what it needs, never by a role name: `soleLinks(spec, 'links' | 'tree' | 'sets')` gives the only table that fits. When several fit, the feature must name one with `table`, or it warns (`linksProblem`) and does nothing. No "first declared". `tableNamed` also takes the words `links`, `tree`, `nesting` and `sets` for the only table of that kind (an edit's or constraint's default `table`).
- Containment is a chart's declaration, not the dataset's: `layout.hierarchy.contain()` or a mark's `contains` (`contained` in `engine/nodes.ts`). Without one, `settleLayout` treats the node table as flat. `fold`, `nest` and `neighbours` read the tree itself and need no containment.
- `key: true` makes `mintDatum` give every minted row an identity (`nextCategory`), so plain `create()` works on any table; there is no `addNode`.
- Seed rows in `data` and `setData()` are accepted as given (never silently dropped). `validateDataset` logs `seed-rows` warnings once for invalid keys, dangling refs, or broken link/tree/sets facts.
- Every write path (`edit`, `ds.set`, `ds.apply`) runs through `checkCommit` (`engine/tables.ts`) backed by `planIntegrity` (`core/relations.ts`): enforces key uniqueness and non-null keys (delta-checked against pre-existing seed problems), cascades key renames automatically to referencing tables, validates newly written ref values, plans `onDelete` (`'cascade' | 'restrict' | 'setNull'`) to fixpoint without touching pre-existing dangling seed rows, refuses cascades that touch locked/context rows, and checks constraints + structural link/tree/sets invariants (`hasNewProblem`) across every touched table atomically. Don't reimplement referential integrity as a constraint.
- Removing a node of a tree removes everything inside it. `checkRows` (`engine/tables.ts`) widens a proposal that drops a tree node to its descendants (`removedInside` in `core/hierarchy.ts`), so the lock and the constraints judge the whole removal, and `planIntegrity` then applies `onDelete` to their nesting rows and links. A locked row inside refuses it (`write-refused`). It reads the tree, not containment, so it holds for a tree drawn as links too. A plain links table never removes nodes.
- `edit.remove({ children: 'keep' })` keeps them instead. The edit still writes one table: `computeEdit` passes `children` to `checkRows` (which then does not widen) and asks `keptChildren` (`core/hierarchy.ts`) for the tree table with each kept child moved up to the nearest ancestor that stays, in the removed node's place, or dropped to a root. Both tables then commit atomically through `checkCommit` (and the contain gate); a refusal refuses the whole removal. `runEdit` writes both tables in one history step (`EditResult.tables`).
- `directed` sits on the links table and is a boolean defaulting to `false` (undirected). Read it only through `isDirected(spec, table)`. `true`: arrowheads by default, reciprocal pairs bow apart, `reverse` is meaningful. `false` (default): A→B and B→A are one edge, no arrowheads by default, `reverse` warns and leaves the row unchanged.
- `multi`, `selfLoops`, and `acyclic` sit beside it (`LINK_FACTS`, read via `linkRulesOf(spec, table)`). `multi` and `selfLoops` default to `false` for gestures; `acyclic` defaults to `false`. Existing seed rows always draw; `validateTables` warns on seeded violations (`acyclic: true` warns on cycles; explicit `multi: false` / `selfLoops: false` warns on parallel pairs / loops). Never decide these with an edit option.
