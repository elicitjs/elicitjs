# Proposal: Positioning Elicit.js as "Intelligent Inputs" & Redesigning `/agents`

- **Status:** Exploring (prototype tested; `/agents` kept on original page until design is finalized)
- **Date:** 2026-12-18
- **Trigger:** OpenAI’s [How we built Intelligent UI in ChatGPT](https://openai.com/index/how-we-built-intelligent-ui/)
- **Related:** [transforms.md](./transforms.md), [packages/mcp/ROADMAP.md](../packages/mcp/ROADMAP.md)

---

## 1. Strategic context: Intelligent UI vs. Intelligent Inputs

OpenAI’s Intelligent UI compiles model-generated Markdown + JSX + JavaScript into a sandboxed native component tree inside a conversation. That validates the core premise behind Elicit.js — models need composable, high-leverage visual primitives rather than raw HTML — while also sharpening what Elicit.js must emphasize:

- **OpenAI’s Intelligent UI** focuses primarily on **AI → Person**: generating interactive visuals (often driven by sliders, steppers, and buttons) to help a person explore an explanation.
- **Elicit.js** focuses on **Person ↔ AI ("Intelligent Inputs")**: generating a concise declarative JSON spec where **direct manipulation on the visual itself** writes back to structured rows, enforces constraints, tracks revisions/actors, and feeds directly into the agent’s next turn.

If our pitch is only *"an AI can generate an interactive widget"*, general generative-UI runtimes cover that. Our sharper pitch is:

> **An agent can answer with a visual. With Elicit.js, you can answer the agent by directly editing that visual — using a compact declarative JSON grammar instead of hand-written JS.**

---

## 2. Lessons learned from the first `/agents` prototype

An initial prototype rebuilt OpenAI’s six opening examples on `/agents` with direct manipulation (no sliders), hover previews, pick-closest, and a `"How it works"` inspector. Testing it revealed three critical flaws:

1. **Too much hidden imperative glue undermined the pitch.**
   - *Star trails* generated 265 marks (2,000+ lines of JSON), injected 132 custom JS `when` functions, ran custom `closestTrail()` trigonometry in React, and drew 103 procedural SVG pine trees.
   - *Time zones* emitted 64 manual marks (48 `sin`/`cos` dots + 8 labels + 6 circles + 2 needles) plus `Math.atan2` hover math in React.
   - *5K runs* and *3-against-2 rhythm* hardcoded pixel coordinates instead of using tables, scales, `lineY`, `point`, and axes.
   - **Takeaway:** If building an interactive card looks that complicated under the hood, an agent might as well generate plain JS. Every showcased spec must be genuinely **agent-sized (~15–40 lines of pure, readable JSON)** with **zero hardcoded pixel math**.

2. **Showing only an `"Example mark"` hid how the chart is built and generated.**
   - The first inspector’s 4 tabs (`Data`, `Visual`, `Interaction`, `Input`) showed only one isolated mark fragment and didn’t visually assemble the example step by step.
   - **Takeaway:** Readers need to see **the idea**, **how the agent generates the spec**, **the minimal working interactive core first**, and **how visual polish layers on top without changing the interaction logic**.

3. **Starting stylized hid Elicit.js’s leverage.**
   - Showing the finished stylized card first makes it hard to tell what came from 12 lines of Elicit.js JSON vs. what came from host CSS/artwork.
   - **Takeaway:** Walk through each example from **bare interactive core → declarative Elicit.js styling → stylized host card → live agent exchange**, while still keeping the finished stylized cards front and center as the aesthetic end goal.

---

## 3. Proposed design for `/agents`

### A. Visual layout
- **Two-column gallery of polished, directly manipulable cards** (using regular HTML/CSS for card chrome, typography, and derived readouts, and Elicit.js for the interactive visuals).
- Each card footer shows:
  - `Agent input` (`field: value` + `rev`),
  - a live local sample follow-up demonstrating how the person’s input changes the agent’s next reply, and
  - a `How it’s built` toggle that opens a full-width **Step-by-Step Build Walkthrough** directly beneath that card’s row (with the first example optionally open by default so visitors see the build story immediately).

### B. The 4-step walkthrough arc (per example)

Every step pairs a **live, interactive Elicit.js preview** on the left with the **exact JSON / host code** on the right, plus `Back`, `Next`, and `Replay build`:

1. **Step 1 — Minimal core *(already interactive!)***
   - Shows the prompt, how it replaces OpenAI’s slider/buttons with direct manipulation, and the **bare ~12-line Elicit.js JSON spec**.
   - The chart in the stage is **already live and draggable/clickable** (bare dots, bare line + cursor rule, bare needle) — proving how little an agent must write to get working input, snapping, and structured readback.
2. **Step 2 — Visual polish *(declarative in Elicit.js)***
   - Adds styling purely through Elicit.js channels, marks, and elements (`image` channel, `emptyFill`, `areaY` with `gradient: true`, `axisRadial`, `gridY`, `ruleX`, `tickFormat`) — **exact same data model and edit, zero new JS interaction code**.
3. **Step 3 — Host card *(derived UI via `exchange`)***
   - Wraps the same mounted Elicit.js chart in a stylized host card (warm bakery tray + derived Flour/Water/Salt weights; Strava-style pace KPI header; Sun/Moon city headers; mirrored hand icons + Web Audio playback; `<del>`/`<ins>` diff passage) driven solely by `exchange(chart).on("change")`.
4. **Step 4 — Agent loop *(generation, validation & next reply)***
   - Complete stylized end result + live `Agent input` + `rev` + live follow-up.
   - Code panel toggles between **Live exchange** (`validateSpec` → `compile` → `Elicit.charts` → `exchange` + live `{ rev, data }` JSON) and **Full JSON spec** (compact, copyable, ~20–40 lines).

---

## 4. Pure-Elicit.js spec designs for the six OpenAI examples

| Example | OpenAI UI | Elicit.js Intelligent Input | Pure Elicit.js spec shape | Verified? |
| --- | --- | --- | --- | --- |
| **Bagel recipe** (*"How do I scale from 3 bagels to 7?"*) | Servings stepper | Drag or click directly across the tray of bagels; scales flour, water, salt & dough portioning | **1 mark** (`waffleY` + `image` channel + `waffle.fill` drag/click + `pick: "nearest"` + `snap`) | Verified (`validateSpec` + live HTML prototype, 0 warnings) |
| **5K runs** (*"Chart my last eight 5K times."*) | 8 numbered buttons | Drag or tap anywhere on the pace curve to pin a run and get a target min/km pace | **2 tables** (`runs`, `pick`) + `areaY` (`y1: { datum: 1710 }`, `gradient: true`) + `lineY` + `point` + editable `ruleX` (`move`, `pick: "nearest"`) + `axisX`/`axisY`/`gridY` — **0 pixel math** | Verified (`validateSpec` + live HTML prototype, 0 warnings) |
| **Time zones** (*"When are we both awake?"*) | Shared time slider | Turn or click either San Francisco or London dial directly; one `hour` field turns both clocks | **2 views** in `Elicit.charts` sharing `[{ hour: 10 }]` (`domain: [0, 24]`), each with `axisRadial` + waking-hours `track` + `needle` (`rotate`, `pick: "plane"`, London range shifted `-120°`) — **6 primitives total** (down from 64) | Verified (`validateSpec` + live HTML prototype, 0 warnings) |
| **3-against-2 rhythm** (*"How do I clap three against two?"*) | Next-beat button | Tap or scrub any beat column directly; Play button drives the same `pulse` field via `ex.apply` | **2 tables** (`beats`, `playhead`) + **2 marks** (`point` grid encoding `pulse × hand` with `clap` size/fill expressions + editable `ruleX` with `move`, `pick: "nearest"`) + mirrored hand icons & Web Audio in host | Designed; needs prototype check |
| **Draft comparison** (*"What changed in this draft?"*) | Read-only view toggle | Choose which draft version (`Changes`, `Original`, `Revised`) the agent should act on next | **1 mark** (`text` encoding ordinal `view` with `edit: { type: "cycle" }`) synced with host passage & version buttons via `ex.apply` | Already tiny (~15 lines) |
| **Star trails** (*"Why do star trails curve?"*) | Exposure slider | Drag a star trail clockwise around the pole to choose an exposure for a night-sky shoot | **Blocked on design choice (see [transforms.md](./transforms.md)):** either wait for origin-preserving geometric transforms + row-syncing so 1 `track` mark handles all concentric arcs cleanly, or ship a compact ~12-arc pure-JSON spec | Needs decision |

### Multi-turn co-authoring showcase (broader idea from thread)
Beyond recreating OpenAI’s single-turn examples, we also explored a flagship **multi-turn visually collaborative conversation** (e.g. bakery demand forecast + uncertainty envelope → staffing plan; collaborative causal diagram; constrained research budget) where the person’s visual edit **materially changes the agent’s reasoning and subsequent turns**, with switchable tabs for **Conversation / Specification / Answer / Edits**. This could complement or eventually headline `/agents` alongside the OpenAI comparisons.

---

## 5. Open decisions before implementing

1. **Page focus & hierarchy:** Should `/agents` lead with the 6 OpenAI "Intelligent Inputs" cards + 4-step walkthroughs, or with 1–3 flagship multi-turn elicitation conversations (forecast/uncertainty, causal map, constrained budget), or put the OpenAI comparison on a dedicated subpage (e.g. `/agents/intelligent-inputs`)?
2. **Star trails & transforms:** Wait to design and implement geometric/data transforms in `packages/elicitjs` first ([transforms.md](./transforms.md)), or ship a compact pure-JSON Star trails spec now?
3. **Default walkthrough state:** Start with the first example’s 4-step walkthrough open on load, or keep all walkthroughs collapsed until clicked?
4. **Hover vs. committed preview:** Decide how much hover-preview state should stay in Elicit.js (`guides.crosshair`, `guides.tip`, `effects.hovered`) vs. lightweight host overlays so cards remain crisp without reintroducing custom pointer math.
5. **Bake sale example:** Keep the standalone bake-sale `<Example>` (button `chart.apply` + `waffle.fill` sharing `sold`) on `/agents`, or fold it into `/agents/co-authoring/actions`?
