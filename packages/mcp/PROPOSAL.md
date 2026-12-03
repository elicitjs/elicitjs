# Proposal: ElicitJS as the interface layer for agents

Written 2026-11-28; revised 2026-11-30 against library 0.4.0-alpha.0 and MCP 2026-07-28.
A proposal, not a plan in progress. Phase 1a (token cost) is the part under way, on branch
`feat/mcp-lean`.

## Goal

An agent in a chat host (Claude Desktop first) decides it needs an interface, builds it
with ElicitJS, shows it in the conversation, reads what the person did, and edits the
same live interface itself (a shared diagram; a map where the person drops a point and
the agent draws a region).

## Where things stand

- `elicitjs-mcp` is `packages/mcp` in the monorepo. Before Phase 1a: stdio server on SDK v1,
  9 tools. `show {spec}` draws `Elicit(compile(spec))` in an MCP App card and sends a diff
  readback to the model with `updateModelContext`. One-way, stateless, no CSP declared (map
  tiles are blocked).
- The library has most raw parts: `compile()`, `chart.control(name, target)`, `ds.set`,
  `transaction`, predicate locks, and the read surface `scene/hit/scale/edits/metrics`.
- Since the first draft (0.4.0-alpha.0):
  - Longitude and latitude are a paired axis. `chart.control(name, i).set({ lon, lat })`
    drives a map edit, and `chart.edits()` reports the columns it writes.
  - Closed regions: `path({ closed: true })`, `plot.polygon`, `edit.line.moveSeries` and
    `edit.geo.moveSeries`. Most of Phase 4 is done.
  - Every widget seeds with `value` and ranges over `domain`. The options each widget reads
    are exported as `authoring.WIDGET_OPTIONS`.
  - The "one name per thing" pass and the ui-layer rule: adding or removing a row,
    connecting and rewiring need a NAMED edit; a value in an existing cell does not.
- Benchmark (`ejs_evaluation/.../mcp-v2-vs-baseline-run1` and `-run2`, 40 runs): medians of
  28.5 turns against 7, context 17k → 66k tokens against 12k → 26k, and 1.27M input
  tokens against 159k. The task was authoring a whole web page, not asking in chat.

## What the protocols give us

**MCP 2026-07-28** is the current base revision. For this server it means:
- No `initialize` handshake and no protocol sessions. Each request carries its protocol
  version in `_meta`. State across calls is a server-minted handle passed back as a tool
  argument, which is the shape of the `specId` and session ids below.
- Server-to-client requests (elicitation) go through multi-round-trip results
  (`resultType: "input_required"`). Sampling, roots and logging are deprecated.
- List results carry `ttlMs` and `cacheScope`, and `tools/list` SHOULD be in a fixed order
  so prompt caches hit.
- TypeScript SDK v2 (`@modelcontextprotocol/server` 2.4): `serveStdio(factory)` serves both
  2025-era and 2026 clients. ext-apps 2.x declares SDK v2 as its peer.

**MCP Skills** (SEP-2640, extension `io.modelcontextprotocol/skills`, Beta, on
2026-07-28). A server serves Agent Skills: `skills/list` gives each skill's frontmatter and a
file manifest (digest and size); `skills/get`, and each file is a `skill://` resource. The
host puts only `name` and `description` in context and reads `SKILL.md` and its reference
files when the model loads the skill. SDK v2 ships it as
`@modelcontextprotocol/server/ext/skills` (`loadSkills(dir)`, `catalog.attach(server)`).
Host support as of 2026-11: beta in Claude Code and claude.ai, beta in VS Code, partial in
MCP Inspector, absent in Claude Desktop and Cursor. A server that ships a skill needs a
fallback for the rest.

**MCP Apps** (SEP-1865, stable 2026-01-26; `@modelcontextprotocol/ext-apps`) is the vehicle
for the card. Claude and Claude Desktop are listed hosts. It does both directions, with one
catch: the stable spec has **no push from the model or server into an already-open card**.
A card only receives the input and result of the tool call that opened it. Everything else
is the card pulling, or a draft feature.

### Person → agent

| Way | How | Triggers a model turn | Notes |
|---|---|---|---|
| Model context | `ui/update-model-context` (used today) | No, seen on the next turn | Overwrites the last update. Some hosts lack it. |
| Submit message | `ui/message` from a button in the card | Yes | Host may ask consent. |
| Model pulls | card saves state through an app-only tool; model calls `get_state` | No | Works on every host; the authoritative copy. |
| Blocking call | the tool returns only when the person submits | n/a, same turn | Best for agent loops. Host timeouts unverified. |
| MCP elicitation, form | `input_required` with a form request | n/a | Host-drawn primitive fields only. No charts. |
| MCP elicitation, URL | opens a localhost page running the full chart | n/a | Works in hosts with no Apps support. |
| Sampling from the card | `sampling/createMessage` | Card talks to the model directly | Draft in Apps; core Sampling is deprecated. Drop it. |

### Agent → live interface

| Way | How | Server state | Available |
|---|---|---|---|
| Re-show | call `show` again; a new card | none | Today. Old card goes stale. |
| Session + pull | model calls `update(session, ops)`; card polls an app-only `sync` tool (`_meta.ui.visibility: ['app']`) and applies | per session | Stable spec, any Apps host. |
| App-provided tools | card registers tools, model calls them in the live iframe | none | Draft spec. Maps one-to-one onto `chart.control`. Host support unverified. |
| Continuation card | `update` also carries the `resourceUri`; a new card restores from the session | per session | Stable. Fallback when the old card was torn down. |
| Streamed creation | `tool-input-partial`: the card draws while the agent writes the spec | none | Stable. Creation only. |
| Localhost page | browser page with a WebSocket to the stdio server | in process | Any host, terminal agents included. True push. |
| In your own app | no MCP: Claude API tool use calls the library directly | none | Needs the library protocol below. |
| Artifact | Claude writes an HTML artifact loading ElicitJS from a CDN | none | Needs a d3-inlined bundle on npm. Weak return path. |

**Recommendation:** one protocol in the library, several thin transports. Build
*session + pull* first; keep the applier identical so *app-provided tools* becomes a
second adapter when hosts ship it.

```
agent ⇄ transport ⇄ exchange(chart) ⇄ dataset
        MCP Apps pull | app tools (draft) | localhost page | in-process
```

## Use cases

1. **Ask once.** A split, ranking, range, rating. Typed rows and a readback come back.
2. **Propose and correct.** Agent seeds its estimate; the answer says which values the person touched.
3. **Shared diagram.** Agent drafts a causal or architecture diagram; person rewires and adds; agent adds nodes marked as its own.
4. **Map: point and region.** Person drops a pin; agent adds a candidate region; person drags its vertices. The geo axis and closed regions are in 0.4.0.
5. **Steering an agent's work.** Trade-off sliders or a priority order changed mid-task.
6. **Guess, then reveal.** Person draws the trend, agent overlays the real series as locked rows.
7. **Staged interview.** Several questions in one card using stages.
8. **Plan board.** Agent lays out tasks on a timeline; person drags durations and order.

## What the library needs

None of it is needed for Phase 1a. Every item is additive: no existing call changes.
Names are proposals; `session` is taken (`Session` is the driver session).

| # | Change | Why | Where | Breaking |
|---|---|---|---|---|
| 1 | `change` listeners get `(data, { actor, ops, step })`; history steps record an actor | Today a change is a bare snapshot: the agent's own edits echo back as the person's, and a touched value can't be told from a default | `src/core/dataset.js`, `src/core/engine/history.js` | No: a second argument |
| 2 | A write path for the agent. Scope depends on the open decision "author or respondent" below | `chart.control` now reaches map edits and network create/connect, so it covers every write the spec declares. What remains is a write no edit declares: a locked row, a context row, a link with no `connect` | `src/core/dataset.js` | No, but a name to settle against `set`, `setData`, `transaction`, `control` |
| 3 | Lock predicate receives the actor: `"lock": { "expr": "datum.by != actor" }` | The lock applies to every writer, `ds.set` included, so the agent can't edit rows it protects from the person | `src/core/lock.js`, `src/core/engine/tables.js`, `SPEC_FUNCTIONS` | No: a fourth argument and a new `expr` variable |
| 4 | `onWarning(cb)` with `{ key, message }` | The MCP patches `console.warn`, which works only in Node; the card can't report warnings, and a production build turns them off | `src/core/dev.js` | No: a new export |
| 5 | `exchange(chart)`: `snapshot()`, `apply()`, `on('ops')`, `readback()`, `describe()`, `warnings()`. Not grammar, like `ui` | One protocol for every host. Can live in the MCP first | new `src/exchange/` | No |
| 6 | Scene nodes expose image `href` | A host must declare tile domains for the card's sandbox (`_meta.ui.csp.resourceDomains`) | `src/core/engine/view.js` | No |
| 7 | A d3-inlined standalone bundle | Pages with no bundler, and the page-authoring benchmark task | `vite.lib.config.js` | No: a new file in `dist` |

Optional, for token cost: compile's "unknown keyword" error lists every keyword (45 edits,
about 200 tokens). A "did you mean" with the closest few helps every user. The MCP trims
it meanwhile. Not breaking; tests that match the text change.

Op vocabulary, two forms:

```
{ "control": "m0.y.move", "index": 1, "set": 30 }        // a named edit; covers maps and network create/connect
{ "op": "add" | "set" | "remove", "table", "key", ... }   // only for writes no edit declares (item 2)
```

**Stays out of the library:** the Submit button, question text and card chrome, sessions,
polling and every transport. The MCP card draws those in its own HTML around the chart.

Limits found: undo is whole-state snapshots, so the person and agent share one stack;
a `table` structure holds one table; a batch is not atomic.

## Token cost

Measured 2026-11-30 (characters / 3.6):

| Item | Tokens | When paid |
|---|---|---|
| 9 tool definitions | 4.0k (`elicit_simulate` alone 1.3k) | every turn |
| Server instructions | 0.2k | every turn |
| `elicit_skill` | 2.0k | once, then carried |
| `elicit_keywords` listing / one keyword | 4.2k / 0.9–1.9k | per call, carried |
| `elicit_validate` with rows | 0.55k | per call, carried |

Total input is roughly turns × average context. The benchmark's 16 MCP calls per run came
from the skill's workflow: search → read → keywords → validate → render → simulate, with
the whole spec resent each call.

- **Fewer, smaller tools.** `ask_with_visual`, `check_spec` (validate, optional `steps` and `render`),
  `elicitjs_docs` (guide, keyword, doc or search behind one string), `export_html` (local). A chat
  profile serves only `ask_with_visual` and `elicitjs_docs`.
- **No mandatory guide read.** A short core and the widget recipes go in the server
  instructions, so a recipe ask is one `ask_with_visual` call.
- **Names a chat model reaches for.** `ask_with_visual` (was `show`), `elicitjs_docs` (was `lookup`), `check_spec` (was `check`), with descriptions in the words a person uses. A host's own visual tool (Claude Desktop's HTML widget) still wins on "draw a diagram"; "ask me…", "using elicitjs" and the + menu prompts are the reliable triggers there.
- **A skill for the rest.** `skills/elicit` with a short `SKILL.md` and reference files,
  served through the Skills extension. Hosts without it read the same files through `elicitjs_docs`.
  Since 2026-12-02 the folder ships in the library's npm package (`elicitjs/skills/elicit`), so a
  coding agent without the server reads the copy that matches the installed version.
- **Errors that teach.** Trim keyword lists to the closest few; fold repeated warnings.
- **Smaller results.** No rows unless asked; simulate reports changed cells; PNG at scale 1.
- **Sessions.** `ask_with_visual` and `check_spec` return a `specId`; later calls send a patch, never the
  whole spec. The same handle becomes the Phase 2 session.
- **Two jobs, one server.** `ELICITJS_MCP_MODE=chat` (`elicitjs`: ask the person, JSON only) or `build` (`elicitjs-build`: an agent writes ElicitJS into an app, with `references/build.md` and JavaScript allowed), or `all` for development. Each has its own tools, instructions and token budget; the catalogue, docs, runtime and skill are shared.
- **A page an agent can edit.** `export_html` with `library: "file"` writes `elicitjs.js` (a classic script, so it loads from `file://`) beside a small page. In the v3 benchmark, agents cut the library out of an 800 KB exported page with `awk` and `sed`.
- **Design mode.** `references/design.md` and the prompt `design_elicitation`: from the answer's fields to one gesture per field to a `composite` glyph, in JSON only, reviewed with `check_spec` before it is shown.
- **Budget.** A test fails when tool definitions or instructions pass a set size, and
  `ejs_evaluation` gains a chat-ask task. Target: recipe ask in 1 tool call, raw spec in 3
  or fewer.

## Roadmap

- **Phase 1a — tokens (MCP only, under way).** SDK v2 and `serveStdio`; the four tools and
  the chat profile; the Skills extension with a `elicitjs_docs` fallback; widget recipes in the
  instructions; the size test. Then errors, results, `specId` and the eval task.
- **Phase 0 — spike in Claude Desktop.** Does `ui/message` start a turn; are app-only tools
  hidden and pollable; does a second call reuse the iframe; are draft app tools offered; do
  OSM tiles load with `_meta.ui.csp.resourceDomains`; does a blocking call survive a slow
  answer. Independent of 1a.
- **Phase 1b — one-way, done properly.** A Submit button in the card's own HTML, shown only
  when the tool call asks for one; `get_state`; session id per card; CSP for tiles.
- **Phase 2 — agent edits the live card, with what exists.** Built as a chart store
  (`src/charts.js`) keyed by `chartId`: the card sends the person's rows and polls the
  app-only `card_sync`; the model calls `read_chart` and `update_chart` (whole rows, with the
  `rev` it read; a stale write is refused). Writes go through `setData`, not `chart.control`:
  a co-author adds, renames and connects, which a gesture can't. The card keeps its own undo
  step for a model write, because `setData` clears the history. `ask_with_visual` with a
  `chartId` is the continuation card; `display` asks for fullscreen or pip. The store is
  files (`~/.elicitjs-mcp/charts/`): Claude Desktop runs two server processes and sends the
  card's app-only calls to the other one, so a store in memory never saw the card.
- **Phase 3 — the library protocol.** Items 1–5, each shippable alone. Docs page "Agents".
- **Phase 4 — the map.** Item 6 and a map recipe. The geo axis and closed regions are done.
- **Phase 5 — more transports.** App-provided-tools adapter; localhost page; streamable HTTP
  with a pluggable store; `.mcpb`; standalone bundle; an in-app example on the Claude API.

## Open decisions

- **Is the agent an author or a second respondent?** An author is not bound by the edits
  the spec declares (like `setData`) but keeps constraints and undo. A respondent is bound
  by named edits, as a person is. This decides items 2 and 3.
- Names: `exchange`, `apply`, `actor`, `rev`; whether a write path beside `set` breaks
  "one name per thing".
- Undo: shared stack (feasible now) or an op-log history rewrite.
- An agent overwrite of a value the person touched: flagged or refused.
- Whether a `table` structure may hold several tables.

## Sources

- https://modelcontextprotocol.io/specification/2026-07-28/changelog
- https://modelcontextprotocol.io/seps/2640-skills-extension and https://github.com/modelcontextprotocol/ext-skills
- https://modelcontextprotocol.io/extensions/client-matrix
- https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2
- https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp
- https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx (and `specification/draft/apps.mdx`)
- https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation
- https://github.com/excalidraw/excalidraw-mcp (prior art: streamed drawing, edit tracking)
