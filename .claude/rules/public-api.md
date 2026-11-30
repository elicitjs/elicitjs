---
paths:
  - "packages/elicitjs/src/index.js"
  - "packages/elicitjs/src/index.d.ts"
  - "packages/elicitjs/src/types.d.ts"
  - "packages/elicitjs/src/vocabulary.js"
  - "packages/elicitjs/src/authoring/**"
  - "packages/elicitjs/src/*/index.js"
  - "scripts/**"
  - "package.json"
  - "vite.lib.config.js"
  - "packages/elicitjs/test/allow-lists.test.js"
---

# Public API surface and packaging

## Namespaces

- A grammar namespace (`plot.*`, `edit.*`, `constraints.*`, `guides.*`, `elements.*`, `looks.*`, `layout.*`, `widgets.*`) contains only spec keywords; authoring primitives are `authoring.*` (`src/authoring/index.js`, also the `elicitjs/authoring` subpath). `check:exports` can't detect a member in the wrong namespace, so check by hand: anything that appears in a spec's `guides: [...]` is a guide; an option-name list or a helper usable only inside a `{ fn }` channel (e.g. `noteBox`, `measureText`) is authoring.
- Grammar namespaces and `ElicitSpec` have closed key sets — no index signatures (an unknown name must be a compile error, and the JSON Schema is generated from the key set).
- One name per concept. Removed aliases must stay removed: `layout.contain` (= `layout.hierarchy.contain`), `plot.group` (= `composite`), `pie` (= `arc`; `donut` stays — it pins `innerRadius`), `connectedScatter` (= `path`), `z` (= `series`), `edit.arc.edge`, `edit.axis.categories`, `widgets.ci`, `constraints.normalize`, `youDrawIt` (= `sweep`), `Edit.guideColor`, `effects.grab`/`effects.select`, top-level `elicit.when`, `rx` and sticker `radius` (= `cornerRadius`), legend `orient` (= `orientation`), axisRadial `labelFill`/`labelOffset`/`radius` (= `fill`/`tickPadding`/`outerRadius`), `pad` (= `padding`), `proximity.target` (= `mark`), `monotonic.dir` (= `direction`), `strategy: 'block'` (= `'reject'`), `shape({ path })` (= `symbol`), `showVertices` (= `handles`), link `curve: 'smooth'` (= `'bezier'`), widget `values` / `xDomain` / `yDomain` (= `value` / `domain`), `authoring.defineConstraint` / `defineLayout` (= `constraints.custom` / `layout.custom`).
- Mark variants (`barX`/`barY`, …) are keywords, declared in `index.d.ts`.
- A layout that needs a structure lives in `layout.<structure>.*` (`layout.network.layered`, `layout.hierarchy.contain`): its type is its dotted path and it declares `structure`. One that works on any table stays at the root. `check:exports` asserts both.
- Every namespace member is a JSON keyword (`{ "type": "barY" }`), so a name is permanent once shipped. See the JSON spec rule.

## Vocabulary and types

- `src/vocabulary.js` imports nothing and holds `MARK_OPTIONS`, `ELEMENT_OPTIONS`, `GUIDE_OPTIONS`, `EDIT_OPTIONS` (keyed by dotted type), `CONSTRAINT_OPTIONS`, `WIDGET_OPTIONS`, `UI_OPTIONS`, plus each kind's universal set. `authoring.*` re-exports these lists and nothing that copies them.
- Every member of `format.*` is a keyword. A helper the factories share, such as `resolveFormat`, lives in `src/core/` and is `authoring.*`.
- `check:exports` compares each options interface in `types.d.ts` with its list in both directions; `test/allow-lists.test.js` compares each list with what the factory body reads.
- `src/types.d.ts` is the source of truth for `Mark`, `Edit`, `Constraint`, `FeatureNode`, `Session`, … — update it with any descriptor change.
- `src/authoring/index.d.ts` is generated: `npm run gen:types`.
- A shipped export that isn't declared in `src/index.d.ts` is a broken API; `check:exports` checks both directions.

## Packaging

- `npm pack --dry-run` should stay ~1.0 MB (mostly `dist/elicit.js.map`). The docs (`apps/docs`, outside this package) and anything generated must stay out of `package.json` `files`.
- Don't recreate a docs site inside the library package; the docs are `apps/docs`.
