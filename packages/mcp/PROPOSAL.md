# Proposal: ElicitJS as the interface layer for agents

Written 2026-11-28. A proposal, not a plan in progress: nothing here is approved or built.
The geo work it leans on (lon/lat as a coordinate family) is on branch `feat/geo-family`
in `elicitjs`.

## Goal

An agent in a chat host (Claude Desktop first) decides it needs an interface, builds it
with ElicitJS, shows it in the conversation, reads what the person did, and edits the
same live interface itself (a shared diagram; a map where the person drops a point and
the agent draws a region).

## Where things stand

- `elicitjs-mcp` (then branch `feat/mcp-show` of its own repo; now `packages/mcp` in the monorepo): stdio server, 9 tools. `show {spec}` draws
  `Elicit(compile(spec))` in an MCP App card and streams a diff readback to the model
  with `updateModelContext`. One-way, stateless, no CSP declared (map tiles are blocked),
  built assets stale.
- The library has most raw parts: `compile()`, `chart.control(name, target)`, `ds.set`,
  `transaction`, predicate locks, `scene/hit/scale/edits`.
- Benchmark (`ejs_evaluation/.../mcp-v2-vs-baseline-run1`): 37 turns and 16 MCP calls
  per task against 13 turns; 1.49M tokens against 210k; $1.23 against $0.45.

## What the protocols give us

MCP Apps (SEP-1865, stable 2026-01-26; `@modelcontextprotocol/ext-apps`, already a
dependency) is the vehicle. Claude and Claude Desktop are listed hosts. It does both
directions, with one catch: the stable spec has **no push from the model or server into
an already-open card**. A card only receives the input and result of the tool call that
opened it. Everything else is the card pulling, or a draft feature.

### Person → agent

| Way | How | Triggers a model turn | Notes |
|---|---|---|---|
| Model context | `ui/update-model-context` (used today) | No, seen on the next turn | Overwrites the last update. Some hosts lack it. |
| Submit message | `ui/message` from a button in the card | Yes | Host may ask consent. |
| Model pulls | card saves state through an app-only tool; model calls `get_state` | No | Works on every host; the authoritative copy. |
| Blocking call | the tool returns only when the person submits | n/a, same turn | Best for agent loops. Host timeouts unverified. |
| MCP elicitation, form | `elicitation/create` with a schema | n/a | Host-drawn primitive fields only. No charts. |
| MCP elicitation, URL | opens a localhost page running the full chart | n/a | Works in hosts with no Apps support. Changed in the 2026-07-28 spec. |
| Sampling from the card | `sampling/createMessage` | Card talks to the model directly | Draft spec only. |

### Agent → live interface

| Way | How | Server state | Available |
|---|---|---|---|
| Re-show | call `show` again; a new card | none | Today. Old card goes stale. |
| Session + pull | model calls `update(session, ops)`; card polls an app-only `sync` tool (`_meta.ui.visibility: ['app']`) and applies | per session | Stable spec, any Apps host. |
| App-provided tools | card registers tools (`app.registerTool`), model calls them in the live iframe | none | Draft spec. Maps one-to-one onto `chart.control`. Host support unverified. |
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
4. **Map: point and region.** Person drops a pin; agent adds a candidate region; person drags its vertices. Needs the geo coordinate family and the closed region after it.
5. **Steering an agent's work.** Trade-off sliders or a priority order changed mid-task.
6. **Guess, then reveal.** Person draws the trend, agent overlays the real series as locked rows.
7. **Staged interview.** Several questions in one card using stages.
8. **Plan board.** Agent lays out tasks on a timeline; person drags durations and order.

## What the library needs

Names are proposals; `session` is taken (`Session` is the driver session).

| # | Change | Why | Where |
|---|---|---|---|
| 1 | `change` listeners get `(data, { actor, ops, step })`; history steps record an actor | Today a change is a bare snapshot: the agent's own edits echo back as the person's, and a touched value can't be told from a default | new `src/core/diff.js`, `src/core/dataset.js`, `src/core/engine/history.js` |
| 2 | `ds.apply(ops, { actor })`: add, remove, set rows as one undo step, through constraints, lock and refs; reports committed / adjusted / rejected | `ds.set` only writes an existing cell; `setData` wipes undo; `control` can't reach locked rows or add a link | `src/core/dataset.js` |
| 3 | Lock predicate receives the actor: `"lock": { "expr": "datum.by != actor" }` | The lock applies to every writer, so the agent can't edit rows it protects from the person | `src/core/lock.js`, `src/core/engine/tables.js`, `SPEC_FUNCTIONS` |
| 4 | `onWarning(cb)` | The MCP patches `console.warn`; a production build turns warnings off | `src/core/dev.js` |
| 5 | `exchange(chart)`: `snapshot()`, `apply()`, `on('ops')`, `readback()`, `describe()`, `warnings()`. Not grammar, like `ui` | One protocol for every host. Optional: can live in the MCP first | new `src/exchange/` |
| 6 | Scene nodes expose image `href` | A host must declare tile domains for the card's sandbox | `src/core/engine/view.js` |
| 7 | A d3-inlined standalone bundle | Only for pages with no bundler | `vite.lib.config.js` |

Op vocabulary, two forms:

```
{ "control": "m0.y.move", "index": 1, "set": 30 }        // a named edit, as elicit_simulate takes today
{ "op": "add" | "set" | "remove", "table", "key", ... }   // a row op, for what control cannot reach
```

**Stays out of the library:** the Submit button, question text and card chrome, sessions,
polling and every transport. The MCP card draws those in its own HTML around the chart.

Limits found: undo is whole-state snapshots, so the person and agent share one stack;
a `table` structure holds one table; a batch is not atomic.

## Token cost

The 7x comes from turns, not from the grammar: the skill's workflow sends the model
through search → read doc → keywords → validate → render → simulate, with the whole spec
resent each call. The benchmark measured authoring a page, not asking in chat.

- One call per question. `show` already validates; keep validate/render/simulate for debugging.
- Recipes are the existing `widgets.*`, plus two new ones for the diagram and the map.
- Sessions: `update` sends ops, never the spec again.
- A real Agent Skill with progressive disclosure: a short `SKILL.md` and reference files loaded on demand, shipped in a plugin and `.mcpb`.
- Smaller results: readback sends ops and touched cells, not all rows.
- Add a token budget to `ejs_evaluation` with a chat-ask task. Target: recipe ask in 1 tool call, raw spec in 3 or fewer.

## Roadmap

- **Phase 0 — spike in Claude Desktop.** Does `ui/message` start a turn; are app-only tools hidden and pollable; does a second call reuse the iframe; are draft app tools offered; do OSM tiles load with `_meta.ui.csp.resourceDomains`; does a blocking call survive a slow answer.
- **Phase 1 — one-way, done properly (MCP only).** Rebuild assets; a Submit button in the card's own HTML, shown only when the tool call asks for one; `get_state`; session id per card; CSP for tiles; the slim skill and one-call path; eval task.
- **Phase 2 — agent edits the live card, with what exists.** In-process session store; `update(session, steps)` in `elicit_simulate`'s step form; card polls `sync` and applies through `chart.control`; continuation card as fallback.
- **Phase 3 — the library protocol.** Items 1–5, each shippable alone. Docs page "Agents".
- **Phase 4 — the map.** The geo coordinate family, then the closed region, item 6 and a map recipe.
- **Phase 5 — more transports.** App-provided-tools adapter; localhost page; streamable HTTP with a pluggable store; `.mcpb`; standalone bundle; an in-app example on the Claude API.

## Open decisions

- Names: `exchange`, `apply`, `actor`, `rev`; whether `set` beside `apply` breaks "one name per thing".
- Undo: shared stack (feasible now) or an op-log history rewrite.
- An agent overwrite of a value the person touched: flagged or refused.
- Whether a `table` structure may hold several tables.

## Sources

- https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp
- https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx (and `specification/draft/apps.mdx`)
- https://modelcontextprotocol.io/extensions/apps/overview
- https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/
- https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation
- https://github.com/excalidraw/excalidraw-mcp (prior art: streamed drawing, edit tracking)
