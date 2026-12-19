# Deferred Library Work & Exploratory Ideas

Consolidated open backlog for `packages/elicitjs`, cleaned of items already shipped (replaces the old `packages/elicitjs/TODO.md` and `packages/elicitjs/IDEA.md`).

Each proposal records the **reasoning** and **open design questions** so picking it up later doesn’t require re-deriving context.

---

## 1. Stacked bars of counts — an edit that changes the total

*Proposed, not yet decided.*

**Gap:** Rendering count stacks already works (`stack` stacks in data units through the value scale). However, every existing `edit.stack.*` edit (`cut`, `edge`, `merge` in [`src/edit/stack.js`](../packages/elicitjs/src/edit/stack.js)) preserves the group’s total by construction (a budget/partition model). For counts ("how many of each?"), the total itself is part of the belief:
- `edge` cannot grow or shrink a column.
- `bar` emits *n − 1* interior boundary handles; the outer top end is not grabbable.
- Check whether plain `move({ channels: ['y'] })` on a stacked segment inverts to cumulative `baseline + value` instead of warning or inverting through `node.stack`.

**Proposed shape:** A fourth stack edit (candidate name: `edit.stack.extent()`). Dragging the top boundary of segment *k* sets that segment to `pointer − baseline`, shifts every segment above rigidly, and changes the total by the delta. `bar` emits the outer-end handle when wired. Linear stack geometry only (declines `angular` pie stamps).

**Open questions:**
- Clamp growing stacks at the schema domain ceiling, or allow growing the axis (like `edit.axis.scale({ mode: 'grow' })`)?
- Clamp each segment at `≥ 0`.

---

## 2. Interaction shaders — a look tied to an effect state

*Proposed, not yet decided.*

**Goal:** Static looks (`spec.looks`, `looks.*`) restyle the whole chart at rest. Interaction shaders would apply a canvas-only shader look to nodes in a specific effect state (`hovered`, `selected`, `target`, `grabbed`) — e.g. a glow on the mark being dragged or a ripple on release.

**What it needs:**
- **Mask pass:** `statePass` (`src/core/engine/render/state.js`) stamps node states; the canvas renderer paints matching nodes into `u_mask`.
- **Uniforms:** `u_pointer` (chart px) and `u_time` (seconds since state began) in `src/core/looks.js` (`shaderSource`).
- **Clock:** Drive `u_time` through a bounded motion client (`src/core/motion.js`) — nothing animates at rest, and reduced motion turns it off.

**Open decision:** For a time-only frame where data didn’t change, accept a full scene rebuild or add a narrow "same scene, new time" canvas pass? Keep displacements within `HIT_TOLERANCE` and share one WebGL context (`renderers/canvas/gl.js`).

---

## 3. `rotate`’s default `pick`

*Open API consistency decision.*

`rotate` ([`src/edit/basic.js`](../packages/elicitjs/src/edit/basic.js)) is the only value edit whose default `pick` is `'plane'`. Pressing one needle turns every row, and `pivot: 'mark'` falls back to the plot centre because a plane press names no node.

**Decision:** Keep `pick: 'plane'` as the default, or switch the default to `'direct'` (matching every other value edit) and require `pick: 'plane'` to turn all rows. Changing the default is a breaking spec change and needs a `CHANGELOG.md` entry plus test/docs updates.

---

## 4. Ease programmatic & agent writes (`motion: true`)

*Proposed, not yet decided.*

**Gap:** `motion: true` (`src/core/motion.js`, `src/core/engine/carry.js`) eases mark nodes during local transitions, but `carry.apply(snapAll)` currently snaps immediately whenever data arrives from outside (`ds.set`, `control().set()`, MCP `update_chart`). Seeing a value smoothly travel from old to new is most valuable when an agent or external control edits the chart while no hand is on it.

**Open questions:**
- Ease external/agent writes by default when `motion: true`, or gate behind an option?
- Ease in data space (so multi-row `line` and `area` paths ease smoothly too) or stay at node level?
- Ensure a stream of agent writes bends motion via the existing damper instead of restarting it.

---

## 5. Dedicated click-to-set edit

*Proposed, not yet decided.*

**Goal:** A press/click that sets a channel directly to the pointer’s inverted value (e.g. clicking on an empty portion of a `track` route jumps the bar end there). Keeping it separate from `move` preserves `move`’s one-to-one relative hand feel on tracks without surprise jumps on dragstart.

**Open questions:**
- Universal keyword (covering `track`, `bar`, `slider`, rings) vs. `gesture: 'click'` form of an existing edit?
- Coexisting cleanly with `move` on the same channel so starting a drag never triggers a stray jump.
- Pick modes: `'direct'` only, or also `'nearest'`? (Reuse `invertAlongTrack` on tracks and `invertChannel` elsewhere.)

---

## 6. Smaller verified follow-ups

- **`node.dm` coverage:** Currently stamped only by `composite` ([`src/plot/composite.js:380`](../packages/elicitjs/src/plot/composite.js#L380)), so `guide: { track: true }` skips `axis`, `legend`, `needle`, and absolute `slide` silently. Either stamp `dm` in `resolveHandles` where travel range is known, or warn when `track: true` has no `dm`.
- **Closed regions (`polygon` / `geoPolygon`):**
  - `moveSeries` clamps each vertex to the domain independently, so dragging a region past an edge squashes it against the boundary.
  - Clicking inside a closed region has no "remove this region" edit (`line.removeSeries` requires a vertex press).
- **Geo marks & edits:**
  - `edit.geo.createRect` has no cartesian counterpart (click to mint a centred box).
  - Relative `move` on paired `lon`/`lat` channels currently warns and no-ops.
  - Axes or a graticule over `lon`/`lat`.
- **Specs & docs tooling:**
  - Loading `data` from a URL.
  - Generating `MARK_CONTRACTS.md` from `src/vocabulary.js`.

---

## 7. Exploratory ideas

- **Composable keyboard interactions beyond elicitation:** Generalize keyboard navigation/action bindings for exploratory and interactive experiences (e.g. spatial search / "find Waldo"-style keyboard interaction).
- **Uncertainty inside `face` glyphs:** Explore visual encodings for uncertainty directly within `face` composite glyphs.
- **Multi-face whiteboards & custom animated sprites:** Combine `whiteboard` / `composite` glyphs for manipulable, resizable face boards and richer SVG sprite compositions.
