# Agent UI Generation Roadmap

Living roadmap for making ElicitJS a robust, embeddable interactive input generation system across MCP hosts and general generative UI ecosystems (`json-render`, A2UI, OpenUI, AG-UI, custom apps).

## Phase 1 — Agent-Proof Validation, Batched Diagnostics & Lossless Repair

- [x] **1.1 Fuzzy keyword suggestions in `compile()`** — replace full keyword dumps in `packages/elicitjs/src/json/compile.js` with top-N closest matches ("Did you mean…").
- [x] **1.2 Collect-all `validateSpec(json, options?)`** — non-throwing static validator walking slots, keywords, options, channels, `expr` syntax/variables, schema/data consistency, and catalog restrictions in one pass with `{ code, path, message, hint, suggestions }`.
- [x] **1.3 Deterministic lossless `repairSpec(json, options?)`** — opt-in agent-boundary normalizer returning `{ spec, repairs, unfixed }` (hoist misplaced `constraints` / `domain`, wrap bare objects in array slots, normalize singular root keys, string edit/widget shorthands, case-only keyword slips, standard Vega/D3 `color`/`r` aliases; optional `lossy: true` for seed clamping / `maintainSum` scaling / `maxWidth`).
- [x] **1.4 Pre-flight elicitation audit (`auditSpec`)** — promote and expand `packages/mcp/src/design.js` into `elicitjs/agent`: check seed values against `schema` domains, `clamp`, `ordering`, `monotonic`, `snap`, and `maintainSum`; detect missing choice lists, missing `title`/`caption`, card width limits, dead marks, colliding drag edits, and overlapping initial point handles.
- [x] **1.5 Wire Phase 1 into `packages/mcp`** — use `validateSpec`, `repairSpec`, and `auditSpec` in `ask_with_visual`, `check_spec`, and `update_chart` (`ask_with_visual` auto-applies lossless repairs with a note; `check_spec` reports batched diagnostics and repair suggestions).

## Phase 2 — Library-Level Agent SDK (`elicitjs/agent`) & Scoped Catalogs

- [x] **2.1 `elicitjs/agent` subpath export** — zero Node-only dependencies (works in browsers, Edge runtimes, and Node), full `.d.ts` typings, strict `NodeNext` / `Bundler` verification in `check:bundle`.
- [x] **2.2 `createCatalog(options?)` with scoped prompt & schema compilers** — curate subsets by preset (`questions`, `boards`, `quantitative`, `spatial`, `diagrams`, `glyphs`, `full`) or explicit allowlists; `catalog.prompt()` compiles token-budgeted instructions from live vocabulary and schema metadata; `catalog.schema({ target: 'json-schema' | 'structured' })` prunes `spec.schema.json` to reachable `$defs` and lowers for LLM structured outputs.
- [x] **2.3 Promote `patchSpec` & semantic `readback` into `elicitjs/agent`** — single source of truth shared by `packages/mcp` (`specs.js`, `ui/src/readback.js`) and non-MCP apps.
- [x] **2.4 Tests, docs & verification** — unit tests for `elicitjs/agent`, `check:exports`, `check:bundle`, `typecheck`, `npm test`, `test:mcp`, and docs/AGENTS updates.

## Phase 3 — Core Co-Authoring & Exchange Protocol (`exchange(chart)`)

- [x] **3.1 Actor-attributed changes & history** — pass `{ actor, ops, step }` to dataset `change` listeners and history steps (`'person' | 'agent' | 'seed'`).
- [x] **3.2 Actor-aware lock predicates** — expose `actor` in `lock` `{ "expr": "datum.by != actor" }`.
- [x] **3.3 True dirty/touched cell tracking** — track explicitly edited cells/rows instead of inferring solely from value equality with seeds.
- [x] **3.4 `exchange(chart)` & delta/op-based writes** — `snapshot()`, `apply(ops, { actor, baseRev })` supporting `{ control, index, set }` and row-level `{ op: 'add' | 'set' | 'remove', table, key, ... }` while preserving undo and constraints; upgrade `update_chart` to accept delta ops.
- [x] **3.5 Declarative completion/readiness predicates** — card/spec submission readiness checks (`requireTouched`, `minRows`, `{ expr }`).

## Phase 4 — Composable & Diverse Input Surfaces

- [x] **4.1 Declarative layout-free multi-chart specs (`Elicit.charts`)** — `Elicit.charts(spec)` returns `{ dataset, charts, destroy }` uniformly for single-chart or multi-chart (`charts: ChartSpec[]`) specs in JS & JSON, with per-chart `id` (`data-elicit-chart`), pure `Dataset`, `exchange(group)` support, MCP card rendering, and unified `Elicit.charts(compile(json))` docs/index recording — keeping layout strictly in the host's own DOM/CSS.
- [x] **4.2 Host-rendered action affordances for custom mark specs** — expose `commit` / `create` / `remove` / `stage` actions via `exchange(chart).describe()` so MCP cards and custom hosts auto-render toolbar buttons for agent-invented diagrams and glyphs.
- [ ] **4.3 Hybrid elicitation inputs** *(deferred to [ACCESSIBILITY_ROADMAP.md](../../ACCESSIBILITY_ROADMAP.md))* — seamlessly pair spatial/visual marks with lightweight structured fields (short rationale, toggles, dates) on one shared dataset once the dual-view native HTML control architecture is settled.
- [ ] **4.4 Evaluate compact authoring shorthand** *(deferred to accessibility + Phase 6)* — gated on the accessibility HTML-view work and Phase 6 benchmark error rates for complex multi-mark/glyph specs.

## Phase 5 — Ecosystem Adapters & Progressive Streaming

- [x] **5.1 [`json-render` adapter](../json-render/README.md)** — React workspace with a `defineCatalog` component and renderer binding ElicitJS rows to `$bindState` / `StateStore`.
- [x] **5.2 [A2UI adapter](../a2ui/README.md)** — React catalog component for A2UI 1.0 with `@path` bindings and change and submit events. The [live demos](../../apps/docs/app/agents/co-authoring/Live.jsx) compare the host toolbar, json-render and A2UI.
- [x] **5.3a [OpenUI adapter](../openui/README.md)** — register named chart specs with `defineComponent`, bind rows to a reactive variable and submit through `onAction`. [Live guide](../../apps/docs/app/agents/co-authoring/openui/page.mdx).
- [x] **5.3b AG-UI / React** — the [downloadable React hook](../../apps/docs/public/useElicitAgent.js) streams exchange operations through AG-UI and the Vercel AI SDK. The [budget demo](../../apps/docs/app/agents/co-authoring/ag-ui/page.mdx) tests both clients and shows how revision checks preserve drags.
- [x] **5.4 Progressive streaming in MCP card** — [the card](ui/src/main.js) previews partial arguments as text and placeholders until the server returns the checked chart. Cancellation discards the preview.

## Phase 6 — Multi-Model Agent Elicitation Benchmark

- [ ] **6.1 Automated multi-model eval harness** — evaluate frontier + fast/small models across widgets, custom marks+constraints, novel glyphs, multi-view inputs, and co-editing; track 1st-shot validity (raw vs. repaired), gesture-coverage pass rate, tokens/turns to clean card, and co-edit preservation.

## Future transports & packaging

Carried forward from the retired `packages/mcp/PROPOSAL.md` (Phases 0–4 of that proposal are shipped):

- [ ] **App-provided tools adapter** — bind `exchange(chart)` directly to MCP Apps app-provided tools once the draft spec stabilizes across hosts.
- [ ] **Additional transports** — localhost WebSocket page for terminal agents (true push) and streamable HTTP with a pluggable session store.
- [ ] **Distribution & CSP** — `.mcpb` packaging, a d3-inlined standalone browser bundle for zero-bundler pages, and exposing scene-node image `href`s via `view.js` so hosts can auto-populate `_meta.ui.csp.resourceDomains` for map tiles.
