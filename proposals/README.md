# Proposals, Roadmaps & Future Ideas

Unified index for Elicit.js design proposals, explorations, roadmaps, and open backlog items across the monorepo.

Use this folder to store new proposals, explorations, and architectural RFCs before committing to a branch or changing the public API. Living package/repo roadmaps stay at their canonical paths and are indexed here.

---

## Proposals & backlog (`proposals/`)

| Document | Scope | Status | Summary |
| --- | --- | --- | --- |
| [typescript.md](./typescript.md) | Core library (`packages/elicitjs`) | In progress | The library is TypeScript as of 0.8.0-alpha.0. Option values are checked at run time from the same types. Next: remove `any`. |
| [widget-contracts.md](./widget-contracts.md) | Widgets, SDK and MCP | Proposed first step | Help authors choose a widget, share option checks and answer descriptions, and give contributors a checklist for adding techniques. |
| [elicitation-layer.md](./elicitation-layer.md) | Optional authoring layer | Proposed experiment | After the widget pilot, test whether an answer definition and a choice of technique can simplify existing ElicitJS instruments. |
| [intelligent-inputs-and-agents-demo.md](./intelligent-inputs-and-agents-demo.md) | Docs (`/agents`), positioning, demos | Exploring | Positioning Elicit.js as **Intelligent Inputs** alongside OpenAI’s Intelligent UI; 4-step *Minimal core → Visual polish → Host card → Agent loop* walkthroughs using short, pure Elicit.js JSON specs. |
| [transforms.md](./transforms.md) | Core library (`packages/elicitjs`) | Exploring | Treating **transformations** as a primary idea: (A) origin-preserving geometric transforms / pivots on `track` and `shape`, and (B) data/coupling transforms so one elicited value can drive and stay synced across multiple rows or derived fields. |
| [view-pan-interactions.md](./view-pan-interactions.md) | Core library (`packages/elicitjs`) | Exploring | Safety and interaction-model analysis for panning over marks (`edit.view.pan` press priority, Space+drag / middle-button drag) and trackpad two-finger wheel pan (`edit.view.pan({ gesture: 'wheel' })`). |
| [readable-network-layouts.md](./readable-network-layouts.md) | Core library (`packages/elicitjs`) | Proposed | `layout.network.readable`: search for the drawing with the fewest crossings and turns, fit one new node without moving the rest, and tidy the one node you drop. Method, constants, efficiencies, measurements, references and a file-by-file map. |
| [library-backlog.md](./library-backlog.md) | Core library (`packages/elicitjs`) | Open backlog | Cleaned, verified open items consolidated from the retired `packages/elicitjs/TODO.md` and `packages/elicitjs/IDEA.md` (count stacks, interaction shaders, `rotate` default pick, easing agent writes, click-to-set, geo/polygon/tool follow-ups, exploratory ideas). |

---

## Living roadmaps

| Document | Scope | Status | What remains open |
| --- | --- | --- | --- |
| [ACCESSIBILITY_ROADMAP.md](../ACCESSIBILITY_ROADMAP.md) | Core library + UI | Phases 1–3 implemented | Native HTML dual-view controls (Phase 4), complex interaction parity (Phase 5), generated interface integration (Phase 6), single Tab stop per chart, and live assistive-technology testing. |
| [packages/mcp/ROADMAP.md](../packages/mcp/ROADMAP.md) | Agent SDK + MCP + adapters | Phases 1–5 done | Phase 4.3 hybrid elicitation inputs (deferred to accessibility HTML view), Phase 4.4 compact authoring shorthand, Phase 6 multi-model eval benchmark, and future transports/packaging (app-provided tools, WebSocket/HTTP transports, `.mcpb`, d3-inlined bundle, image `href` CSP). |

---

## Open work at a glance

### Positioning & demos
- [ ] Decide the `/agents` showcase structure and visual design ([intelligent-inputs-and-agents-demo.md](./intelligent-inputs-and-agents-demo.md)).
- [ ] Decide whether **Star trails** waits for geometric/data transforms or uses a compact curated spec first.

### Core library (`packages/elicitjs`)
- [ ] Pilot [widget contracts](./widget-contracts.md), then evaluate the [optional authoring layer](./elicitation-layer.md) against the improved widgets.
- [ ] Evaluate geometric transforms (origin-preserving placement/rotation around a pivot) and data/coupling transforms ([transforms.md](./transforms.md)).
- [ ] Evaluate safety constraints for panning over marks and trackpad two-finger wheel pan ([view-pan-interactions.md](./view-pan-interactions.md)).
- [ ] Measure the search layouts with `routeLinks`, then fit single nodes and tidy drops ([readable-network-layouts.md](./readable-network-layouts.md)).
- [ ] Dual-view accessible HTML controls & single Tab stop ([ACCESSIBILITY_ROADMAP.md](../ACCESSIBILITY_ROADMAP.md)).
- [ ] Stacked bars of counts (`edit.stack.extent`?) ([library-backlog.md](./library-backlog.md#1-stacked-bars-of-counts--an-edit-that-changes-the-total)).
- [ ] Interaction shaders on effect states ([library-backlog.md](./library-backlog.md#2-interaction-shaders--a-look-tied-to-an-effect-state)).
- [ ] Decide `rotate` default pick (`plane` vs `direct`) ([library-backlog.md](./library-backlog.md#3-rotates-default-pick)).
- [ ] Ease programmatic / agent-driven writes under `motion: true` ([library-backlog.md](./library-backlog.md#4-ease-programmatic--agent-writes-motion-true)).
- [ ] Dedicated click-to-set edit ([library-backlog.md](./library-backlog.md#5-dedicated-click-to-set-edit)).

### Agent SDK, MCP & evaluation
- [ ] Phase 6 automated multi-model agent elicitation benchmark ([packages/mcp/ROADMAP.md](../packages/mcp/ROADMAP.md)).
- [ ] Hybrid elicitation inputs pairing visual marks with structured fields ([packages/mcp/ROADMAP.md](../packages/mcp/ROADMAP.md)).
- [ ] Future transports & packaging (app-provided tools, WebSocket/HTTP, `.mcpb`, standalone bundle, image `href` CSP) ([packages/mcp/ROADMAP.md](../packages/mcp/ROADMAP.md)).

---

## Adding a new proposal

1. Create a kebab-case Markdown file in `proposals/` (e.g. `proposals/click-to-set-edit.md`).
2. Start with **Status**, **Date**, **Problem / Motivation**, **Proposed design**, **Trade-offs**, and **Open questions**.
3. Add a row to the table in this `README.md`.
4. Before implementing any structural library change from a proposal, create a dedicated feature branch and check `packages/elicitjs/AGENTS.md` and `.claude/rules/`.
