# TODO — deferred work

Deferred out of the pre-alpha API pass (see `git log` for the "one name per thing"
era). Each item records the DECISION and the reasoning, not just the task, so
picking one up later doesn't mean re-deriving why.

Not shipped in the package (`files` covers `src`, `dist`, README, ARCHITECTURE,
MARK_CONTRACTS, LICENSE).

---

## 1. `polygon` — a closed path (done 2026-11-28)

`path` takes `closed: true`, and `polygon` is the preset over it, the way `donut`
is over `arc`: one data model (a row per vertex, in array order), one more piece
of geometry. On a map the same form is `geoLine({ closed: true })`, and a
`geoPolygon` with `lon`/`lat` channels is that. The connector node still carries
`points`, now with `closed` and `polygon`, so `edit/pick.js` measures the outline
and tests the inside.

**Decided on the way.**
- The inside is not a second handle on a row. `edit.line.moveSeries` (and its
  preset `edit.geo.moveSeries`) is a plane edit: its driver finds the series under
  the pointer and moves every row of it. A vertex press still goes to `move`.
- A closed path with no `fill` takes a tint of its stroke.
- Only `linear`, `catmullRom`, `basis` and `cardinal` close as curves. Another
  curve warns and closes with straight sides.

**Still open:**
- `moveSeries` clamps each vertex to the domain on its own, so a region released
  past the edge is squashed there.
- A closed path has no single row, so `cycle`, `select` and `remove` act on a
  vertex. There is no "remove this region" on the inside (`line.removeSeries`
  takes a vertex press).

---

## 2. Geo: a coordinate family (done 2026-11-28)

**Decision: `lon`/`lat` are a paired axis, and `edit.geo.*` stays as presets.** The
geo marks and the geo scope keep their names. What went is the second write path.

**Why the earlier "separate family" decision was revised.** It said to revisit only
for a concrete capability. One arrived: driving a map edit from outside the chart
(`control(name, i).set({ lon, lat })`, and an agent after it). With `channels: null`
on every geo edit there was nothing for `control` to encode, `chart.edits()`
reported no columns, and the column guard never ran.

**What it is now.**
- A projection still maps (lon, lat) → (x, y) as one step, so the two are not
  independent 1-D scales. They are a pair: `createPairedScale` (`core/scales.js`)
  gives each the usual flags plus `paired`, `encode` takes the partner's value and
  a gesture inverts off the whole pointer (`invertChannel`). Polar already works
  this way about a centre.
- `edit.geo.move`, `create`, `draw` and `brush` are `move`, `create`, `line.draw` and
  `brushRect` with the geographic channels named. The precedent is `edit.line.sweep`,
  a `move` with `pick: 'sweep'`. The scope stays because a universal edit names
  cartesian channels by default.
- An editable map line is a row per vertex, as every cartesian line is.
  `geo.dragVertex` and `geo.removeVertex` are gone: they were `geo.move` and `remove`
  on that row. The `coordinates` cell form draws a line you already have.
- Both old gaps are closed: an undeclared `lon`/`lat` warns (the fallback stays),
  and every geo edit resolves its channels.

**Still open:**
- `geo.createRect` has no cartesian counterpart (a click that mints a centred box).
- Relative `move` on `lon`/`lat` warns and does nothing.
- Axes or a graticule over `lon`/`lat`.

---

## 3. Registries (done 2026-11-16, as the JSON spec layer)

`src/json/keywords.js` resolves a keyword to its factory by walking the live
namespaces, and the `SPEC_*` tables in `src/vocabulary.js` say which options take a
function, hold a factory or hold data. `compile()` and `recorder()` read both.

**Still open:** `data` from a URL, and generating `MARK_CONTRACTS.md` and the docs
API tables from the same tables. (`spec.schema.json` and multi-chart `Elicit.charts(compile(json))`
documents are done.)

---

## 4. Smaller, known

- **`node.dm` is stamped only by `composite`.** `guide: { track: true }` therefore
  does nothing on `axis`, `legend`, `needle` and every absolute `slide`, all of
  which draw a handle on a pixel track. Either stamp `dm` in `resolveHandles` where
  the travel range is known, or make `track: true` warn when the node carries none
  (`trackGuide` in `edit/guide.js` still skips such a node silently).
- **`Elicit(spec)` is one big closure** — `src/core/elicit.js` is ~2860 lines as of
  2026-11-10 (it was ~1500 when this was written, so it is growing, not shrinking).
  The next structural target after the surface work; no behaviour change, purely
  extracting the passes (`update`, the state pass, dispatch, the external-control
  API). Unblocked since the 0.1.0-alpha.0 release.
**Done, removed from this list:** "`grep` cannot search `dist/elicit.js`" — folded
into `npm run check:bundle` (`scripts/check-bundle.mjs`).

---

## 5. Stacked bars of COUNTS — an edit that changes the total

*Found 2026-11-10 while looking at the gallery's stacked-bar examples. Proposed, not
yet decided.*

**Rendering is already fine; the gap is interaction.** A bar with a `stack` channel stacks
in DATA units through the value scale — nothing normalizes it. The docs examples
only look full-height because they seed percentages summing to 100 against a
`[0, 100]` domain. Seed counts with a domain covering the largest total and you get
an ordinary count stack.

But every `edit.stack.*` edit PRESERVES the group's total by construction
(`src/edit/stack.js` header): `cut` splits, `edge` is a zero-sum swap between
neighbours, `merge` fuses. That is a budget/partition model. For counts ("how many
of each?") the total is itself part of the belief, and today:

- `edge` can never grow or shrink a column.
- The bar emits n−1 boundary handles; the stack's OUTER end is not grabbable, so
  there is nothing to drag that changes the total.
- **Unverified, possibly a silent-corruption bug:** a plain `move({ channels: ['y'] })`
  on a stacked segment inverts the pointer to an AXIS value — `baseline + value` —
  and would write that cumulative height into the field. Check this first; at
  minimum it should warn (`scope`/capability check), at best invert through
  `node.stack`.

**Proposed shape: a fourth stack edit** (name open — `edit.stack.extent()`?).
Dragging the boundary at the top of segment k sets that segment to
`pointer − its baseline`; every segment above shifts rigidly; the total changes by
the delta. The bar emits the top-end handle when this edit is wired.

Why a separate edit and not an option on `edge`:
- "Is the total fixed?" is a different behaviour → a different name (one name per
  behaviour).
- Both would claim the same handle with the same gesture, so a chart picks one
  anyway.
- It only makes sense on a `linear` stack geometry — a pie's total is a full turn —
  so it should decline `angular` stamps (a row in a capability table, not a branch).

**Open questions:**
- Ceiling: a growing stack can run past the schema domain. Clamping at the domain
  ceiling is simplest and matches "the schema owns the domain"; the alternative is
  growing the axis (cf. `edit.axis.scale`'s `grow` mode).
- Clamp each segment at ≥ 0.
- `cut` keeps its total-preserving meaning — still sensible on a count stack (split a
  count into two that sum to it).

**Work:** `src/edit/stack.js` (new edit + `INVERTERS` reuse), top-end handle in
`src/plot/bar.js`, `EDIT_OPTIONS` in `src/vocabulary.js`, options interface in
`types.d.ts` / `index.d.ts`, a counts example on `/marks/bar` in `apps/docs`,
and a `verify:browser` check (drag top segment → total grows, segments above ride).

---

## 6. Interaction shaders — a look tied to an effect state

*Deferred 2026-11-18, when the static looks shipped (`spec.looks`, `looks.*`,
experimental). Proposed, not yet decided.*

**The ask.** Looks restyle the whole chart at rest. The original idea was shaders on
the interaction itself: a glow on the mark being dragged, a ripple from the pointer
on release, ink spreading as a bar grows.

**Proposed shape: a shader look on an effect state.** `effects.<state>` already holds
what a state looks like (`hovered`, `selected`, `target`, `grabbed`), so a state would
take a look beside its `filter` and `outline`, and the look would run only over the
nodes in that state. The option's name is open (`look`?). It is canvas-only, like
every shader look: `supports.shaders`, and a warning anywhere else.

**What it needs that a static look does not:**

- **A mask.** The fragment must know which pixels belong to the state. The state pass
  (`statePass` in `core/engine/render/state.js`) already knows the nodes, but only stamps
  the merged `effectStyle`. It would stamp the states a node is in, and the canvas
  renderer would paint those nodes into a second texture (`u_mask`).
- **The pointer and the time.** `u_pointer` in chart px, and `u_time` since the state
  began. Both join the fragment contract in `core/looks.js` (`shaderSource`), where
  every name is one authors will depend on.
- **A clock.** The engine draws only on an event or while motion is moving. An
  animated look needs frames with no event. The rule is "add a client, not a second
  clock" (`core/motion.js`), so time is a motion client: it runs for a bounded time
  after a state begins or ends, nothing animates at rest, and reduced motion turns it
  off.

**Decide first: who redraws a frame where only time changed?** Each engine frame
rebuilds the whole scene. For a time-only frame the canvas renderer could re-run the
shader pass over the frame it already painted, which is far cheaper, but that is a
renderer animating on its own, against "renderers never transition". Either accept
the full rebuild, or give the renderer a narrow "same scene, new time" call.

**Keep:** a built-in moves no pixel further than `HIT_TOLERANCE`, so drawn and
hittable still agree, and one shared WebGL context (`renderers/canvas/gl.js`).

**Work:** state stamps in `statePass`; the mask pass and the new uniforms in
`renderers/canvas/index.js` and `gl.js`; the motion client; the option in
`core/effects.js`, `types.d.ts` and `SPEC_SLOTS` (an effect option that holds a look);
one or two built-in interaction looks; an example on `/looks` and `/effects`; a
`verify:browser` check (press a bar: the pixels round it change, and settle after
release).

---

## 7. Agent interfaces — proposal saved, not started

*Written 2026-11-28.* How an agent in a chat host shows an ElicitJS chart, reads the
answer and edits the live chart: the MCP Apps findings, the use cases, what the library
needs (actor on changes, `ds.apply`, an actor-aware lock) and a roadmap. It lives in
`packages/mcp/PROPOSAL.md`.

---

## 8. `rotate`'s default pick

*Written 2026-12-03, from the edit consistency pass.* `rotate` is the only value
edit whose default pick is `plane`. A press on one needle turns every row, and
`pivot: 'mark'` falls back to the plot centre, because a plane press names no node.

**Decide:** keep `plane` as the default, or default to `direct` (the row pressed)
and make an author write `pick: 'plane'` to turn every row. The second matches
every other value edit, but it changes what an existing spec does, so it needs a
CHANGELOG line.

**Work if it changes:** the default in `rotate` (`src/edit/basic.js`), the docs
examples that rely on turning every row, and the tests that call `rotate()`
(`grep -l "rotate(" test/`).

---

## 9. Ease a value from A to B, on any mark

**Idea (2026-12-05).** When a value changes, any mark could draw it travelling
from the old value to the new one, instead of jumping. It matters most when no
hand is on the chart: an agent or a widget sets a value (`ds.set`,
`control().set()`, an MCP `update_chart`), and the reader should see what moved.

**What exists.** `motion: true` eases a mark's NODES (`core/motion.js`,
`engine/carry.js`): rects, circles, lines, text, placed shapes, and a track's bar
by how far along its route it reaches (`node.reach`). But:
- Data from outside is drawn at once (`snapAll` in `carry.apply`), which is the
  case this idea is about.
- A path drawn from many rows (a line, an area) and an unplaced path cannot ease.
- On a track, easing during a drag felt jerky next to a relative `move`, which is
  the track's default now. Easing pays off for a change made without a drag.

**Open.**
- Ease outside changes by default when `motion` is on, or behind an option?
- Ease in data space (`easeRows`, as the hierarchy does) so lines and areas follow,
  or keep it to nodes?
- One undoable change should ease once, and a stream of agent writes should bend
  the motion, not restart it (the damper already keeps its velocity).

---

## 10. A click that sets a value at the pointer

**Idea (2026-12-05).** A press that puts the value where you click: on a track,
press on the empty route and the end of the bar goes there. The user wants it as
its own edit, not part of `move`: `move` on a track is relative now (one-to-one
with the hand), and mixing a jump on press into it made it feel random.

**Why it needs care.**
- Name and placement: a new keyword or a `gesture: 'click'` form of an existing
  edit? It should work beyond tracks (a bar's length, a slider, a ring), so it is
  probably universal.
- Living with `move` on the same channel: a press must decide between "set here"
  (click) and "start a drag" without a stray write when a drag starts.
- Picks: direct only, or also `nearest` (click near a mark)?
- On a track, the absolute inversion already exists (`invertAlongTrack`), which a
  click edit could reuse; elsewhere `invertChannel` does the same.
