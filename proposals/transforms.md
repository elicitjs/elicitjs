# Proposal: Transformations as a Primary Idea in Elicit.js

- **Status:** Exploring (design discussion; no library code changed yet)
- **Date:** 2026-12-18
- **Motivation:** Building expressive, agent-authored interactive visuals (star trails, linked clocks, recipe scalers, orbital/radial controls, small multiples) with concise declarative JSON specs and working direct manipulation.
- **Related:** [intelligent-inputs-and-agents-demo.md](./intelligent-inputs-and-agents-demo.md), [library-backlog.md](./library-backlog.md), [packages/elicitjs/ARCHITECTURE.md](../packages/elicitjs/ARCHITECTURE.md)

---

## 1. Problem statement

While building interactive examples inspired by OpenAI’s Intelligent UI, we repeatedly hit a gap where **the visual idea is simple, yet expressing it declaratively in Elicit.js currently requires verbose repetition or imperative JS glue**:

1. **Star trails:** *N* concentric circular arcs orbit one celestial pole `(cx, cy)` at different radii `r` and starting angles `a`, all growing together with one exposure value `minutes`.
   - Today, `plot.track` already supports `x`, `y`, `size`, and `angle` channels via `placeShape()` ([`packages/elicitjs/src/plot/track.js:59-66`](../packages/elicitjs/src/plot/track.js#L59-L66)), and `edit.move` on `length` already works along the transformed route.
   - **Wall #1 (Geometric pivot):** [`unitShape()`](../packages/elicitjs/src/plot/shapes.js#L241-L259) forcibly shifts every path’s **bounding-box center** to `(0, 0)` and rescales that box to `[-1, 1]`. An arc written around `(0, 0)` loses its origin — rotating by `angle` spins the arc around its own midpoint instead of orbiting around `(x, y)`, and `size` scales its chord instead of its orbital radius.
   - **Wall #2 (Shared value across rows):** If one `track` mark draws 16 star rows (`[{ r, a, minutes }, …]`), dragging one trail updates `minutes` only on **that row**, not on the other 15 stars. Working around this forced duplicating 132 separate `track` marks over a 1-row table plus 132 custom JS `when` functions.

2. **Derived & coupled values across examples:**
   - **Bagel recipe:** 1 elicited field (`bagels`) derives `flour = bagels * 75`, `water = bagels * 45`, `salt = bagels * 2`.
   - **Time zones:** 1 elicited field (`hour`) drives two dials offset by `+8h` (`-120°`).
   - **5K runs:** 1 elicited `pick.run` value looks up the corresponding `sec` from the `runs` table to place a highlight marker on the curve (currently blocked from pure data-space placement because `{ fn }` on a channel returns pixels, not data values).
   - **Bake sale:** 1 elicited `sold` value derives `"$" + sold * 2 + " raised"`.

These point to two distinct, complementary capabilities worth treating as primary concepts in Elicit.js:
- **Part A: Geometric transformations** (placing, scaling, and rotating marks/paths around an explicit origin/pivot, with exact inversion for edits and hit-testing).
- **Part B: Data / coupling transformations** (syncing a shared field across rows, or deriving/looking up values from a small elicited dataset while keeping edits cleanly invertible).

---

## 2. Part A — Geometric transformations (pivot-preserving placement)

### What exists today
- `point`, `ellipse`, `rect`, `tick`, `text` rotate in place around their center via `angle`, and `edit/pick.js` already inverts pointer hit-testing via `unrotate(mark, px, py)`.
- `shape` and `track` bake `x`, `y`, `size`, and `angle` into the path via `placeShape(unit, cx, cy, hw, angle)` in `plot/shapes.js`.
- `composite` box-mode (`frame`) defines a local `[-1, 1]` coordinate box per row with real invertible `createFrameScale` instances so universal edits work inside a glyph.

### What is missing
- **Origin-preserving path placement:** A way for `track` (and `shape`) to treat the path’s own `(0, 0)` as the transform pivot rather than re-centering on the path’s bounding box.
  - With origin-preserving placement, a single 60° unit arc `M1,0 A1,1 0 0 1 0.5,0.866` placed at `(x: 226, y: 77)` with `size: { field: "r" }` and `angle: { field: "a" }` draws **every concentric star trail in one mark**.
  - Because `track` computes `routeOf(pathD)` and `node.track` *after* placement, `edit.move` along `length` (including relative walk and `pick: "nearest"`) works automatically on every rotated, scaled, positioned arc with zero new edit math.
- **Generalized mark/group transforms (broader exploration):**
  - Should geometric transforms stop at a path-anchoring option (e.g. `origin: "center" | "zero"` or `anchor` on `track`/`shape`), **or** grow into a general **coordinate transform / local frame** primitive (e.g. translating, rotating, scaling, or polar-mapping a `composite` or group of marks, with one shared affine/polar inverse used by rendering, hit-testing, and edits)?
  - Note: Elicit.js’s core rule (*an edit is the inverse of encoding*) is already honored by `createFrameScale` in `composite` box-mode — extending local frames to support rotation (`angle`) or polar coordinates (`r`, `theta`) would compose cleanly with `composite` without inventing a second interaction system.

### Candidate API shapes for Part A

| Option | Sketch | Pros | Cons |
| --- | --- | --- | --- |
| **A1. `origin` on `track` / `shape`** | `track({ path: "M1,0 A1,1 0 0 1 0.5,0.866", origin: "zero", channels: { x, y, size, angle, length } })` | Tiny surface area; zero renderer changes; `move` on `length` works immediately | Only solves `track` & `shape`, not arbitrary groups of marks |
| **A2. Rotatable / polar `composite` frames** | `composite({ channels: { x, y, size, angle }, parts: […] })` where local frame scales inherit rotation | Generalizes to gauges, levers, clocks, faces, custom glyphs; stays inside existing `frame` scale architecture | Requires rotating frame scale encode/invert (`frameScale` + `unrotate`) |
| **A3. Explicit `transform` channel/option** | `transform: { translate, rotate, scale, pivot }` on marks or views | Familiar from SVG/CSS | Risks overlapping with existing `x`/`y`/`size`/`angle` channels (violating "one name per thing") |

---

## 3. Part B — Data & coupling transformations

### Core constraint in Elicit.js
In Vega-Lite and Observable Plot, data transforms (`calculate`, `filter`, `aggregate`, `lookup`, `fold`) are **one-way** (`data → derived → marks`). In Elicit.js, **the dataset owns the data, and marks can write back to it**. Any data transform must preserve:
1. Unambiguous write-back (`gesture → scale invert → column write → constraints → commit`),
2. Undo/redo and `getTouched()` attribution, and
3. Clean, minimal JSON for agents (`elicitjs/agent`, `validateSpec`, `compile`).

### Three concrete patterns to evaluate

#### B1. Cross-row coupling constraint (`constraints.equal` / `constraints.sync`)
Sibling to [`constraints.follow`](../packages/elicitjs/src/constraints/follow.js) (which couples columns within one row):
```json
{
  "constraints": [
    { "type": "equal", "field": "minutes" }
  ]
}
```
- When an edit changes `minutes` on row *i* (e.g. dragging star trail #7), the constraint writes the same `minutes` value to every other unlocked row in the table (or matching a `group` / `series`).
- **Pros:** Zero new architecture; works with every existing mark, edit (`move`, `rotate`, `slide`), undo step, and `exchange`. Immediately solves Star trails in **one `track` mark**.
- **Cons:** Stores a repeated `minutes` column on every star row (slightly noisy in `getData()` unless paired with `readback` or a second table).

#### B2. Cross-table parameter read/write (or `lookup` / `derive` transform)
Allows a dataset to keep elicited state minimal (`exposure: [{ minutes: 120 }]` or `pick: [{ run: 8 }]`) while marks draw richer geometry tables (`stars`, `runs`) or derived rows (`ingredients`):
- **Read-only derivation (`transform: [{ type: "calculate", … }]` or `lookup`):**
  - Lets an agent declare derived data-space fields (e.g. `sec` looked up from `runs` by `pick.run`, or `grams = bagels * weight`) **in data space** so marks encode them through real scales — avoiding `{ fn }` pixel-space hacks!
- **Shared-parameter write-back (`table` + `from` / `target`):**
  - A mark draws rows from `stars` (`r`, `a`), while its `length` channel reads and writes `exposure[0].minutes`.
  - **Pros:** `getData()` stays crystal-clean (`exposure: [{ minutes: 120 }]`), and agents never duplicate state across rows.
  - **Cons:** Introduces cross-table channel resolution (today a mark reads one table: `.claude/rules/data-and-schema.md`). Must be designed carefully so `resolveChannels`, `getTouched()`, and `lock` stay unambiguous.

#### B3. Scale-encoded derived channels (`{ expr }` in data space vs. visual space)
Today `{ fn }` / `{ expr }` on a channel returns **visual space** (pixels, colors, strings — see [`mark.js:68`](../packages/elicitjs/src/plot/mark.js#L68)). That works great for `fill`, `size`, or `text`, but for positional channels (`x`, `y`) it forces authors/agents to compute pixels manually instead of returning a data value through the axis scale.
- Supporting a data-space derived channel (e.g. `{ datumExpr }` or a dataset-level `derive` transform) would let `5K runs` place its highlighted cursor dot on the exact curve using `sec` in data units with zero pixel math.

---

## 4. How Part A + Part B collapse complex examples

With **A1 (`origin: "zero"` on `track`) + B1 (`constraints.equal`)**, the 265-mark, 2,000-line Star trails spec collapses to **2 marks and ~25 lines of pure JSON** — with zero custom JS `when` functions and working direct drag along every curved trail:

```json
{
  "data": [
    { "r": 38, "a": 15,  "minutes": 120 },
    { "r": 64, "a": 82,  "minutes": 120 },
    { "r": 95, "a": 160, "minutes": 120 }
  ],
  "schema": {
    "r": [0, 200],
    "a": [0, 360],
    "minutes": [0, 240]
  },
  "marks": [
    {
      "type": "track",
      "path": "M1,0 A1,1 0 0 1 0.5,0.866",
      "origin": "zero",
      "channels": {
        "x": { "value": 226 },
        "y": { "value": 77 },
        "size": { "field": "r", "scale": { "range": [0, 200] } },
        "angle": { "field": "a", "scale": { "range": [0, 360] } },
        "length": { "field": "minutes", "edit": { "type": "move", "pick": "nearest" } }
      }
    }
  ],
  "constraints": [
    { "type": "equal", "field": "minutes" },
    { "type": "snap", "field": "minutes", "step": 1 }
  ]
}
```

---

## 5. Open design questions

1. **Scope:** Start small with **A1 (`origin` on `track`/`shape`) + B1 (`constraints.equal`)**, or design a broader **Transform** layer (rotatable `composite` frames + dataset-level `derive` / `lookup` transforms)?
2. **Naming:** Following Elicit.js’s "one name per thing" rule:
   - For pivot preservation on `track`/`shape`: `origin: "center" | "zero"` vs. `pivot` vs. `place: "unit" | "origin"`?
   - For row syncing: `constraints.equal` vs. `constraints.sync` vs. extending `constraints.follow`?
3. **Interaction polish on `track`:** When multiple overlapping arcs sit on one `track` mark with `pick: "nearest"`, verify whether `moveDriver` + `nearestMark` already latches cleanly to the closest visible bar (`barPoints`) vs. the full hit path (`whole`), and whether `effects.hovered` highlights only the closest arc as desired.
4. **Invariants to preserve:** Any chosen design must compile cleanly from JSON (`src/vocabulary.js`, `spec.schema.json`, `elicitjs/agent`), preserve SVG/Canvas parity, and emit warnings rather than silently degrading.
