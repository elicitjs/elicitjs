---
paths:
  - "packages/elicitjs/src/constraints/**"
  - "packages/elicitjs/test/constraint*.test.js"
  - "packages/elicitjs/test/coupled-constraints.test.js"
---

# Constraints

- A constraint is a descriptor `{ type, field?, options, apply(ctx) }`, built by `makeConstraint` / `defineConstraint` (`constraints.custom`). A bare function is still accepted; `applyConstraint` (`constraints/define.ts`) runs either.
- It is a pure data invariant. `ctx` = `{ data, oldData, activeIndex, active, field, value, domain, schema, locked }` — never pixels or a scale used as geometry. Return `false` to gate, or corrected rows to repair. It holds for every edit from every mark over those rows.
- Declared only in the dataset spec's `constraints` (`Elicit.dataset({ constraints })`, or `Elicit(spec)`, which takes the dataset keys too). They hold for every chart over the dataset and for `ds.set`. A `constraints` key on `ds.chart()` warns and is ignored. A mark option `constraints` is rejected via `MISTAKEN_OPTIONS` (`plot/mark.ts`). Never scope one to a feature. If its guide only makes sense for some marks, guard the guide, not the constraint.
- `field` omitted = the column the dispatching edit writes (threaded into the context). Never default to a literal column name. `field` is a name or ordered list (`ordering({ field: ['lo','hi'] })`); a sum is `total`.
- Validate options like every other factory (`CONSTRAINT_OPTIONS` in `src/vocabulary.ts`). An option that takes one of a fixed set, or a number in a range, warns on anything else and keeps its fallback: `checkStrategy` and `warnInvalid` in `constraints/shared.ts`.
- Repair every changed cell: iterate `changedCells(ctx)` (every `(row, field)` of `ctx.fields` that differs from committed rows), not just `ctx.value`. Respect the field's measure (`snap` must not turn a Date into a number).
- A push must not carry a neighbour past a wall the lock or domain will enforce — `monotonic` and `spacing` cap the dragged value instead.
- Coupled columns are declared: `follow({ field, lead })` moves columns by the lead's delta; `symmetric({ field, about })` mirrors about a centre. Order: `follow, symmetric, ordering, clamp`. Use `movedFields` (`constraints/shared.ts`) rather than diffing by hand.
- Constraint guides go through `constraintGuide`'s switch in `src/edit/guide.ts` (or no guide, fine for `count`/`unique`). No separate guide module.
- Referential integrity is the engine's (`enforceRefs`), not a constraint. A constraint returns rows only for the table it was given.
- `strategy` names what a constraint does on violation (`count`/`unique`, `maintainSum`'s `cap|normalize|redistribute`, `ordering`'s `push|reject`). A refusal is `'reject'` everywhere.
- Every constraint takes `table` (`CONSTRAINT_UNIVERSAL_OPTIONS`): a name or a role, resolved once in `core/engine/tables.ts` (`tableNamed`, shared with an edit's `table`). Each factory passes it to `defineConstraint`; `contain` defaults it to `'tree'`, the only tree table.
- `count` and `maintainSum` leave context rows out (`ctx.isContext`): the limit and the total are over answer rows. `maintainSum`'s guide does too (`gctx.isContext`), and so must `guides.remaining`.
- A rule that can judge the seed declares `audit(ctx) → row indices` (`contain` does). `auditRows` runs it over the seed and after `setData`: the rows are kept and one warning names them. Such a rule then judges only the breaks an edit adds, or the seed would block every later edit. Name a break without its size and give the size as `by` (`worse` in `constraints/shared.ts`): a break an edit makes smaller stands, so a minimum of two is reached one step at a time. A rule that reads another table compares with `ctx.tablesBefore`, not `ctx.tables`: a commit may remove the very rows (a dissolved set) that made the old state right.
- A nesting rule that limits which nodes may hold others declares `holds(row, i, rows) → boolean` (`contain` does, from `parent`). The engine reads that capability (`containsRule` in `core/engine/nodes.ts`), never the constraint's `type`.
