# CLAUDE.md

This is the library package of the monorepo; run commands from the repo root (see the root `AGENTS.md`).

Run `npm run check:release` from the root before publishing the library or a React adapter. The command tests the packed Agent SDK and the co-authoring guides outside the workspace.

The AG-UI and Vercel AI SDK example uses `apps/docs/public/useElicitAgent.js`. The live demo imports the same hook that readers download. Test both clients with `npm run verify:browser -- --only=/agents/co-authoring/ag-ui`.

Keep A2UI in `packages/a2ui` and OpenUI in `packages/openui`. Run `npm test -w elicitjs-openui` for OpenUI state and submission tests. Test the live adapters with `npm run verify:browser -- --only=/agents`.

Keep the React and json-render integration in the separate `packages/json-render` workspace. Test it from the root with `npm test -w elicitjs-json-render`.

ElicitJS is a declarative viz library for interactive belief elicitation. `Elicit(spec)`
renders an SVG (or canvas) chart whose gestures write back to data. The core idea: **an
edit is the inverse of encoding** — `encode` maps data → visual through a channel's
scale, and an edit's `apply()` maps a gesture → data through the same scale.

Read `ARCHITECTURE.md` (layers, project structure) and `MARK_CONTRACTS.md` (per-mark
contracts) before a structural change. `CONTRIBUTING.md` (repo root) covers publishing. The
documentation is the docs app, `apps/docs`. Any docs text you write, including
example comments and `api.tsx` descriptions, follows `apps/docs/STYLE.md`: read it first.

Detailed design rules live in `.claude/rules/`, scoped by path so they load only when you
touch that area: data/schema, scales/encoding, marks, network, edits/drivers,
constraints, guides/effects/rendering, elements/legends, public API, the UI layer.

## Entry points

- `src/index.ts` — public API. `src/api.ts` / `src/types.ts` — its declarations, the source of truth for shapes. `src/api.check.ts` has the compiler hold each export to its declaration.
- `src/core/dataset.ts` — the dataset: rows, schema, lock, context, constraints, history, selection, `set`.
- `src/core/elicit.ts` — engine entry: `Elicit`, `Elicit.dataset`, the chart; wires `src/core/engine/` (`tables`, `features`, `nodes`, `stages`, `selection`, `history`, `compute`, `dispatch`, `render`, `api`).
- `src/plot/mark.ts` — shared mark foundation. `src/plot/composite.ts` — glyphs.
- `src/edit/index.ts` — edits; `src/edit/drivers/` — multi-event lifecycles.
- `src/elements/index.ts` — axis / grid / legend / axisRadial.
- `src/looks/index.ts` — looks (experimental): `rough` redraws the scene by hand, the rest are shaders the canvas renderer runs. `src/core/looks.ts` holds the contract.
- `src/layout/index.ts` — spatial layout processes (`spec.layout`): `dodge`, `row`, `column`, `grid`, `pack`, `tidy`, `custom` at the root; `network.layered | tree | force | flow | untangled | compact | hub | readable` and `hierarchy.contain` scoped to their structure. Settled by `src/core/fit.ts` + `src/core/arrange.ts`; the graph algorithms are pure, in `src/core/graph/`.
- `src/core/engine/semantics.ts` groups drawn rows for `chart.semantics()`. Test SVG and Canvas parity with `npm test -- semantics`.
- `src/ui/index.ts` — the UI layer: `ui.attach(chart, parts)`, HTML laid over a chart after it is made. Not grammar. `src/core/engine/view.ts` is the chart's read surface it is built on.
- `src/core/engine/types.ts` — the shapes the engine's modules share (`Feature`, `Interaction`). Internal.
- `src/vocabulary.ts` — every factory's option list, and the JSON grammar tables (`SPEC_*`). Imports only types.
- `src/optionTypes.ts` — what each option takes, generated from `types.ts` by `gen:source`. `src/core/optionValues.ts` warns `invalid-value` from it, next to each factory's unknown-option check, and `validateSpec` reads the same table.
- `src/json/index.ts` — the JSON spec layer: `compile`, `registerFunction`, `recorder`.
- `src/agent/index.ts` — the `elicitjs/agent` subpath export: `validateSpec`, `repairSpec`, `auditSpec`, `patchSpec`, `createCatalog`, `exchange`, `readback` (and `changes`/`unchanged`/`answerText`/`keyFields`). Zero Node-only dependencies, kept outside the core grammar and `dist/elicit.js`.

## Commands

Run all of these before committing a structural change:

```bash
npm run typecheck && npm run check:exports && npm test && \
npm run build:lib && npm run check:bundle && \
npm run check:warnings && npm run verify:browser
```

`npm run check:changed -- --full` from the root runs the same chain, with the browser gates on a
production build of the docs (about 4x faster than `next dev`; no React StrictMode double mount).
Running `check:warnings` or `verify:browser` directly still starts `next dev`.

- `npm test` — vitest unit tests in `test/`, about 7 s.
  - The files of a worker share one jsdom page and one copy of the library (`isolate: false`). `test/setup.js` empties the page and destroys mounted charts after every test.
  - Use `mount(spec)`, `attach(chart)`, `tick()` and `captureWarnings(fn)` from `test/helpers.js`. Never `document.body.appendChild(chart.dom())`: that chart is not destroyed.
  - A file that registers a driver takes it out again in `afterAll` (`test/drivers.test.js`). A design, icon or JSON function cannot be taken out: give it a name no other test uses.
  - A test goes in the file named for the feature it tests (`bar.test.js`, `edit-move.test.js`, `constraint-maintainSum.test.js`, `legend.test.js`); make one if there is none. Never a file named for a review round, a bug list or a decision.
- `npm run test:coverage` — the unit tests with line and branch coverage, written to `coverage/` (`index.html`). Run it before deleting a test or moving one, and compare.
- `npm run check:exports` — runtime exports ↔ `src/api.ts`, both directions; option interfaces ↔ `vocabulary.ts`; scoped edit `type` = dotted path; every factory ↔ the JSON grammar tables.
- `npm run check:bundle` — after the build, unpack the tarball and check strict consumer imports of the root, `/dist` and `/authoring` with NodeNext and Bundler resolution.
- `npm run gen:source` — regenerate the marked block in `src/vocabulary.ts`, and `src/optionTypes.ts`, from `src/types.ts`. Commit it. Typecheck and the build check it.
- `npm run build:lib` — compile `src/` to `lib/` (JavaScript and declarations, what npm serves), then bundle `dist/elicit.js`. In the repo the package resolves to `src/*.ts`; `scripts/pack-manifest.mjs` points a tarball at `lib/`.
- `npm run gen:schema` — regenerates `spec.schema.json` (the JSON spec's JSON Schema) from the vocabulary, the `SPEC_*` tables, the drivers and the declared types. `npm run gen:warnings` regenerates `skills/elicit/references/warnings.md` from `WARNINGS` in `src/core/dev.ts`. `npm test` fails when either is stale; never hand-edit them.
- `npm run check:warnings` — visits every docs route under Next/webpack and fails on any `[elicit]` warning. A warning is either a broken docs example or a false positive in a guard. It provokes one warning itself (`chart.emit({})`) and fails if that does not print, so a silenced build cannot pass. It visits each route again with `?spec=json`, where every example is built from its JSON spec; an example with no JSON form must be listed in `apps/docs/lib/json-exceptions.json`.
- `npm run verify:browser` — boots `apps/docs`, drives real Chromium pointer events. A gesture's effect on the data goes in a unit test (`chart.emit` or DOM events in jsdom). A browser check is for what jsdom cannot see: layout and measured positions, CSS, scrolling, real pointer and touch order, motion over real frames, and one real-page check for each kind of gesture. A red test on a dev server is often noise; run it again with `--last-failed` first.
  - It is Playwright Test. The tests are `browser/*.spec.mjs`, one file for each area (`marks`, `glyphs`, `stacks`, `edits`, `guides`, `legends`, `network`, `hierarchy`, `diagrams`, `widgets`, `ui`, `renderers`, `site`, `touch` (a phone-sized page driven by a finger), and `routes`: one test for each docs route). They run in parallel, in any order: a test opens its own route on its own page and shares nothing with another.
  - `browser/kit.mjs` has `test`, `open`, `check` and the gesture helpers. A helper more than one test uses goes there. A failed `check` fails the test and the test runs on. A section merged into a test is marked with a `// -- Title` comment.
  - Write a test's title as a plain string on the `test(` line: `--only` and `check:changed` read it from the file's text (`scripts/browser-tests.mjs`).
  - `--only=/route,word,file` runs the tests that open that route (or one under it), have the word in their title, or are in the spec file of that name; `--list` prints them. `scripts/verify-browser.mjs` passes any other argument to Playwright (`--last-failed`, `--trace=on`, `--headed`, `--workers=N`). For everyday changes use `npm run check:changed` from the root.
  - The run ends with the number of checks and tests. A change to the gate that lowers the number of checks has dropped some.
  - `open()` waits for every example card's `data-ready` (ExampleLive), and a gesture helper ends with `settled()` (two frames), not a fixed pause. Keep a `waitForTimeout` only where the wait is real timing: the wheel's 350 ms transaction, the UI's linger, a debounce, motion.
- `npm run bench:dataset` — compare dataset writes, undo, callbacks and selection across table sizes in Node. It checks data, selection and history grouping without timing thresholds.
- `npm run bench` — `scripts/bench.mjs` times one drag event on the five charts in `scripts/bench-scenarios.mjs`, in Chromium (`--jsdom` for node). `--save=name` and `--against=name` compare two runs; `--profile` lists the functions that took most; `--layout` adds the browser's style and layout. A scenario whose drag changes no data fails the run. `--diagrams` runs `scripts/bench-diagrams.mjs` instead: hover, press, drag, release, fold and easing on five large diagrams and hierarchies, with `--renderer=canvas` and `--size=N` (N times the elements). Measure before and after any change meant to make a frame cheaper.
- `npm run dev` — docs dev server, for driving a gesture by hand.
- After touching `src/core/dev.ts`, confirm warnings survive the build with node (grep on the one-line bundle reports nothing):
  `node -e "const s=require('fs').readFileSync('dist/elicit.js','utf8'); console.log(s.split('[elicit]').length-1)"` — expect ~18, never 0.
- If the public surface changed, update `apps/docs` too; a feature with no docs page effectively doesn't exist.

## Three kinds of feature

Everything the engine builds is a feature, and each declares what it `views`:

| `views`   | Namespace              | Spec key   | One node per        | Writes              |
| --------- | ---------------------- | ---------- | ------------------- | ------------------- |
| `'data'`  | mark — `plot.*`        | `marks`    | a row               | rows                |
| `'scale'` | element — `elements.*` | `elements` | a tick / swatch     | the schema's domain |
| `'state'` | guide — `guides.*`     | `guides`   | a derived statement | nothing             |

`plot.geoBasemap` and `plot.geoTile` are map chrome: marks that declare `views: 'state'`
because they draw their own shapes, not rows. A mark node's `index` is always a row index. An
element's editable node (a category label, its remove glyph, a legend chip's add and remove)
carries `index: 0` so direct dispatch takes it: it names no row, and its edit reads the node's
`category` / `removeCategory` / `addCategory`.

All three share one `build(rows, scales, width, height, ctx)` signature. Read `views`,
not an `isAxis || isLegend` disjunction, when you mean "is this a chart element".

## Rules that apply everywhere

- **A grammar namespace contains only spec keywords.** `plot.*`, `edit.*`, `constraints.*`, `guides.*`, `elements.*`, `looks.*`, `layout.*`, `widgets.*` hold only what can appear in a spec; building blocks (`encodeChannel`, `makeEdit`, `registerDriver`, …) go in `authoring.*`. `compile()` turns a keyword into its factory, so every namespace member is a JSON keyword.
- **The JSON spec is the same grammar.** `compile(json)` (`src/json/`) turns `{ "type": "bar", … }` into `plot.bar({ … })` by walking the live namespaces, so while the API changes every change must also compile from JSON:
  - A new factory is a keyword the moment it is exported, and a keyword is permanent. Name it by the conventions below.
  - An option that takes a function, holds another factory's result or holds the author's data needs its entry in `SPEC_FUNCTIONS`, `SPEC_SLOTS` or `SPEC_OPAQUE` (`src/vocabulary.ts`). A positional argument needs one in `SPEC_POSITIONAL`.
  - JSON and JS share one spelling for every keyword and option. No JSON-only alias, and no JS-only option without a stated "no JSON form".
  - `check:exports`, `test/json-*.test.js` and the `?spec=json` pass of `check:warnings` hold this. `npm run verify:browser -- --json` runs the gesture checks on charts built from JSON.
- **`ui.*` is not grammar.** It is attached to a chart, never written in a spec, and has no JSON form: keep it out of `src/json` and out of `ElicitSpec`. A part reads the chart through `scene` / `hit` / `scale` / `edits` and writes through `control`, `emit` and `set` only.
- **One name per thing.** No aliases, no deprecated wrappers (the library is unreleased; there is nobody to deprecate for). "Author your own X" is `custom` in every namespace.
- **Stored specs and answers can be migrated.** Answers are saved with the version that drew them (the MCP card sends `elicitjs@<version>` with the rows). So every renamed or removed keyword, option or channel goes in `CHANGELOG.md` as `old` → `new` in the version that changes it. Never change what a row field means without a line there.
- **The agent skill ships with the package** (`skills/elicit/`). A change to the public surface updates the skill where it names the old surface, in the same commit as the docs page.
- **The schema owns a field's data type and domain** (`spec.schema`, `src/core/schema.ts`). A channel never carries `domain` or `range`; a channel's `type` is a data type, its `scale` is the scale.
- **Never branch on `scale.type`.** Read the capability flags `kind`, `temporal`, `invertible`. A new scale type is a case in `core/scales.ts` only.
- **The dataset owns the data; charts and marks never do.** No `data`/`onChange` option on a mark or a chart spec, no per-feature data store. Several charts may share one dataset. Marks, edits and constraints each see one array (`tableOf(feature)`).
- **One interaction model: `edit` + drivers.** No second interaction system, and no engine branch on a specific `pick` or edit `type` — that is what drivers are for.
- **An edit writes a column.** Silently corrupting the elicited data is the worst failure available; never add a write site that skips `resolveChannels`.
- **Constraints are declared only on the dataset spec** (`Elicit.dataset({ constraints })`; `Elicit(spec)` takes it too). Never on a mark, element or chart, never scoped to a feature.
- **An option never names a data column.** `channels` is the only place a mark names a field.
- **Capabilities are declared, never allowlisted by type** (`cardinality`, `inverts`, `requires`, `inline`, `viewport`, …).
- **No silent degradation.** If a mark or edit can't do what the spec asked, warn — a chart that still draws hides the bug.
- **Diagnostics go through `warn(code, key, message, { path | at, hint })` in `core/dev.ts`**: printed as `[elicit] <code>: <message>`, dedup by key, on by default, off via `setWarnings(false)` or `process.env.NODE_ENV` (keep that literal spelling — bundlers replace it). Never gate on `import.meta.env.DEV` or call `console.warn` directly.
  - `code` is one of `WARNINGS` (`core/dev.ts`), mirrored by `WarningCode` in `api.ts`, the docs' `/warnings` table and the skill's `warnings.md`; `test/warnings.test.js` holds all four together. Reuse a code; a new one is a public name.
  - `path` is a spec path from the root (`joinPath(feature.specPath, 'table')`; the engine stamps `specPath` on marks). `at` is relative to the current `warnScope`, which `compile` sets around each factory call and the render pass around each mark's and guide's `build`, so a factory passes `{ at: key }`.
  - `onWarning(listener)` hands hosts the record `{ code, message, path, hint, key }`.
- **Every feature kind carries `type`** — the keyword that built it (`'bar'`, `'line.draw'`, `'clamp'`, `'rule'`).
- **New option** — For `point`, `move` and `count`, edit the interface and factory, then run `gen:source`. For other factories update the list in `src/vocabulary.ts`, the interface in `types.ts`, and the factory body. `check:exports` and `test/allow-lists.test.js` hold them together. Run `gen:source` either way: the option's type becomes its runtime check, so the type must cover every value the factory takes. A factory that warns about a value itself, to say what it does instead, lists the option in `REPORTED_BY_FACTORY` (`core/optionValues.ts`; a widget's `SHAPES` needs no entry). `test/option-values.test.js` gives every option each kind of wrong value and wants one warning.

## Naming conventions

- `channels` is a mark's channel map. `EditContext.markChannels` is that map; `Edit.channels` / `EditContext.channels` are a list of channel names.
- `type` is a data type (`MeasureType`) on a field/channel, and the identity keyword on a feature. A scale type is `scale` / `ScaleSpec.type`. The dataset's shape is `structure` (`table`, `network` — data nouns; `network` not `graph`). A hierarchy is a network with a links table declared `nesting: true` (or `tree: true`: the one deliberate alias, see `.claude/rules/data-and-schema.md`).
- `table` is a name (the data key); `role` is what the structure means by it (`data`, `nodes`, `links`). `table:` takes a name; `Mark.tableRole` takes a role; `Edit.table` and `Constraint.table` take a name, a role, or `links` / `tree` for the only links table of that kind.
- The ends of a link are column types: `source`/`target`, or `parent`/`child` on a tree. Facts about a links table (`directed`, `multi`, `selfLoops`, `tree`) are root keys of its table entry.
- One word per structure: `structure: 'network'`, `edit.network.*`, `scope: 'network'`, `supportsNetwork`.
- `size` is a radius in px everywhere (not `r`, not `handleRadius`); a sub-element's radius is `handleSize`.
- `fill` / `stroke` are the colour channels; there is no `color` channel.
- `series` is the public channel; `seriesKey` the internal feature field.
- `pick` values are target strategies or driver keys (`direct`, `nearest`, `plane`, `sweep`, `draw`, …).
- `constrain` (edit-scoped) vs `constraints` (the dataset's invariants on `spec`).
- `mode` means only how an edit reads the pointer (`absolute|relative`), plus what else a domain edit changes: `edit.axis.scale`'s `rescale|grow` and `edit.view.zoom`'s `domain|magnify`. A constraint's violation behaviour is `strategy`; `Mark.requires` arity is `match`; `widgets.labeledValue` uses `input`.
- `guide: true` on an `Edit` means "self-draw"; `Constraint.guide` is a drawer function. Deliberately different.
- `marks` / "mark" in the public surface and dev-facing messages; `feature` / `FeatureNode` / `featureId` inside the engine (one mark may flatten into several features).
- `strokeDash` is the author's word; `strokeDasharray` is the paint field.

### Coding and workflow

- refrain from writing too complicated comments. Keep it direct and simple.
- If something changes, make sure to update relevant parts.
- For major changes and new features, ask to create a new branch before starting work.
