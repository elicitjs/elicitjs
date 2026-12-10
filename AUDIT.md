# ElicitJS audit, 7 December 2026

**Scope.** The library (`packages/elicitjs/src`, 208 files, 48,453 lines), its unit tests (83 files,
1,656 tests), the two browser gates, `check-changed` and CI. The MCP package was looked at for
test time only. `apps/docs` source was not reviewed.

**Method.** Eleven reviewers read the code in parallel, each with one area: engine, data model,
layout, edits and constraints, basic marks, network/geo/axis marks, the browser gates (Opus);
renderers, ui/widgets/json, a cross-file sweep, the unit tests (Sonnet). Every file in `src` was
read in full by one of them. I then re-ran or re-read the evidence behind the findings, and
measured the gates myself.

**How to read the "checked" column.**
- **run**: I ran a reproduction and saw the wrong result.
- **read**: I read the lines and agree.
- **reported**: a reviewer found it by reading the code; I did not re-check it.

Line numbers are for commit `ef0817a`.

**Status, end of 7 December.** Steps 1 and 2 of section 8 are done and merged into `main`
(`10af66c` for the gates, `2010a69` for the bugs). T7, C3 and all of section 3.2 (B14 to B40) are
merged too (`cdb6913`, branch `fix/drawing-bugs`). The full chain passes on that tree: 1,871 unit
tests, 103 MCP tests, 859 browser checks, no warnings, in about 3 minutes. `main` is not pushed
yet, so the CI `browser` job has not run on GitHub.

**Step 3 (benchmark and per-frame costs) is merged too** (`3fb70c6`, branch `perf/per-frame`). P0 is written
(`npm run bench -w elicitjs`). It showed where a drag's time went, which was not where section 4
guessed: the SVG renderer took about two thirds of every drag event, and P2, P5 and P8 together
under 3%. Fixed: P1, P12 (SVG), P7 for declared projections and the basemap, and one cost the
audit had missed (every attribute of every node written again each frame). A drag event now takes
55 to 59% less script time on four of the five charts and 97% less on the map; the numbers are in
section 4. The full chain passes on that tree: 1,885 unit tests, 859 browser checks, no warnings.

**Step 6 (consolidation) is merged too** (`0699a46`, branch `chore/consolidate`); the table is at the end of this
block. **Step 7 (decisions) is merged** (`79e7238`, branch `fix/audit-decisions`), all but the rest of D8,
which the owner keeps for later (the list is `AUTHORING-EXPORTS.md`; the table is at the end of
this block). After that: U2 and T8 (step 8). Section 3.3 (silent degradation) is merged
(`37b9b7a`, branch `fix/silent-degradation`); its note is under the heading.
The performance items not taken are listed after the table in section 4.

**Tests, section 2** (branch `chore/fast-gates`, commits `2f1c0fb` and `1cc20fb`).

| Done | What was built | Measured |
|---|---|---|
| T1 | `check:changed -- --full` builds the docs into `apps/docs/.next-gate` and serves them with `next start` (not the static export: no file server needed, same speed). Warnings stay on, and `check:warnings` provokes one to prove it. | full chain 21.5 min → 6.6 min |
| T2 | `onDemandEntries` in `next.config.mjs`. Turbopack for the gates not tried further. | |
| T3 | Cards carry `data-ready`, the shell `data-hydrated`; gesture helpers wait two frames. 315 of 346 pauses gone. Motion left on: outside the motion sections it costs about 1 s, so emulating reduced motion would only lose coverage. Routes are also visited on four pages at once (`--workers`). | `check:warnings` 75 s → 14 s; `verify:browser` 251 s → 100 s; **full chain 3 min**, 850 checks green |
| C1, C2, U1 | `check:changed` on `main` compares with what is pushed, counts deleted files, and runs every unit test for a library change. | |
| U10 | The stale comments in `verify-browser.mjs` and `vitest.config.js`. | |
| U3 | `test/helpers.js` (`mount`, `attach`, `tick`, `captureWarnings`) and `test/setup.js`, which empties the page and destroys mounted charts after every test. 103 test files moved onto them; 260 lines fewer. Merged, `8f86f88`. | |
| U4 | `isolate: false`: the files of a worker share one jsdom page and one copy of the library. Two things leaked between files: the list of warnings already given (the setup file empties it before each file) and the drivers `drivers.test.js` registers (it takes them out again). Run in one worker in 15 shuffled file orders, all green. | unit suite 22 s → 7 s |
| T7 | CI has a `browser` job: `npm run check:changed -- --browser` runs both gates on every route, on the production build. No shards and no retry yet: one job takes about 2.5 minutes locally, and the build has not shown the hydration flake. Add a retry only if CI proves flaky. | commit `1cfd2cb`; not yet seen running on GitHub |
| C3 | `check:changed` runs the full chain and the MCP tests when the root `package.json` or the lockfile changed, and the library chain for the library's config files and `spec.schema.json`. | |
| T5 | `verify:browser` is Playwright Test: `packages/elicitjs/browser/`, 72 tests in 12 spec files by area plus one test for each of the 79 routes, all run in parallel on fresh pages. The 72 sections were cut out by a script, so their bodies are unchanged; `check()` is a soft assertion. The run prints the number of checks, and the names of all 858 were compared with the old script's: the same, less the one run-wide "no page errors" check, which every test now makes for itself. `scripts/verify-browser.mjs` (7,203 lines) is now a 70-line launcher that keeps `--only`, `--list`, `--base` and `--json`. No retry and no trace by default: seven full runs on the production build were green. Merged to `main` (`5272a8a`). | browser gate about 100 s → 43 s on 5 workers |
| T6, C4, C5 | `check:changed` maps a library area to spec files (`AREAS`): widgets, ui, looks, layout, guides, elements and json run their own files; the core, marks, edits, constraints and renderers run everything, because nothing smaller is sound. `check:warnings` visits the routes those files open (every route for `src/json`). A docs shell change runs the whole gate, not only the sweep. A changed spec file runs alone. More than a dozen routes go to the production build. | |

Also done with T7: the MCP test "the docs index matches the docs" compares a hash of the pages and
examples, not file times, and now runs in CI too. A docs change without `npm run build:mcp` fails it.

U5 was measured and left: with the library loaded once per worker, "is current" takes 0.6 s, and
its file (1.5 s) is no longer the longest; the `ui-*` files are, at about 2 s each, from the real
waits in U6. A hash of the generator's inputs would be a weaker test for no gain in wall time.

Open from section 2: T4 (now worth about 6 s, so not worth doing alone), U9. U2 and T8 are done (below).

**Tests you can trust** (branch `chore/test-trust`, 9 December). The full chain passes: 2,520 unit
tests, 105 MCP tests, 1,069 browser checks in 174 tests, no warnings.

| Item | Result |
|---|---|
| U7 | No factory throws on empty options today, so the `catch { return; }` in `json-compile.test.js` and `edit-types.test.js` were dead; they are gone, and a factory that starts to throw now fails its test. `papercuts.test.js` read `spy.mock.calls` after `mockRestore()`, which empties them in vitest 5, so its three "no warning" checks passed on nothing; it uses `captureWarnings` now. Those three and `titles.test.js` assert no warning at all, not the absence of a phrase. No other file reads a spy after restoring it. |
| U8 | "Every docs example's JSON form validates" moved to `packages/mcp/test/docs.test.js`, which owns the index; it reads the schema through `elicitjs/spec.schema.json`. The MCP has `ajv` as a dev dependency. `check:changed` runs the MCP tests when `spec.schema.json` changes. |
| C6 | `scripts/verify-touch.mjs` is `browser/touch.spec.mjs`, five tests on a phone-sized page, so the full gate, CI and `check:changed` run it; `verify:touch` is gone. Its two "does not scroll the page" checks failed on `main`: they added up every scroll box, and the docs' section strip scrolls itself sideways for half a second after the page moves. They now count only the window and the chart's own ancestors. |
| Hydration | The "Colour theme" menu's Radix trigger took an id from `useId` that differed between server and client on `next dev`. `ThemeToggle` draws the plain button until it has mounted. The touch spec failed on it in 2 of 4 dev runs before, 0 of 6 after. |
| MCP flake | Not seen in 8 runs of `test:mcp`. `charts.test.js` got its own chart store in `d2107f8`, after the audit saw it fail; "the latest chart" being another file's was the likely cause. |
| U6 | The four `ui` test files, `zoom.test.js` and two tests in `audit-pass-render.test.js` run on fake timers. `test/helpers.js` has `wait(ms)`: it advances the clock when the test faked `setTimeout`, and sleeps otherwise; `tick`, `frame` and `linger` use it. Cutting `linger` short fails three tests, so the waits still count. One worker: 24.2 s → 19.4 s; in parallel about 9 s → 8.5 s, near the noise. |

**U2, unit tests by feature** (branch `chore/tests-by-feature`, 9 December). The 31 files named by
review round (the twelve grab-bags plus `decision-*`, `silent-*` and `*-bugs`: 7,834 lines, 666
tests) are gone; their tests are in files named by feature, 58 of them new (`bar`, `line`,
`constraint-maintainSum`, `domain-limit`, `ticks`, `legend`, `edit-commit`, `selection`, `chart`,
`guides`, …). Six agents (Opus) each owned the target files of one area and only read the sources;
each wrote a manifest. Checked: every test title appears exactly once outside the old files (eight
taken twice were cut back to one), every test body is unchanged but one (`quiet()` written out as
`setWarnings(false)`), 2,520 tests before and after, three shuffled single-worker runs green.
`@vitest/coverage-v8` is installed (`npm run test:coverage`): line and branch counts of all 228
source files are the same, but one branch in `ui/pointer.js`, which an old test reached only by a
frame that flushed after it ended; a test for it is added (a move waiting for its frame is dropped
when the pointer leaves). Coverage: 93% of lines, 81% of branches. The agents' notes on weak tests:
"a built-in rule reaches a non-primary table, by role or by name" loops over `links` only, which is
both a name and a role; "`grid: true` borrows the ticks" counts `<= 2` lines; two geo vertex checks
use `.every` and pass on no vertices; "a tick or a dot with a null value" has a first `expect` that
cannot fail (the later one can). Not changed.

**T8, a smaller browser gate** (branch `chore/tests-by-feature`, 9 December). Seven agents (Opus),
one per group of spec files, sorted every check: keep (needs a real browser), covered (a unit test
already asserts it; deleted), move (unit test written first and broken once on purpose, then the
check deleted). Each kind of gesture keeps one check on a real page. The gate went from 1,069
checks in 174 tests to **477 checks in 142 tests** (33 s on the production build, was 53 s);
the unit suite from 2,521 to 2,697 tests, and its coverage from 93.0% to 94.4% of lines and
81.4% to 83.0% of branches, lower on no file. Above the audit's 250: the agents kept every check
they were unsure needed no browser. Per-check tables: `report-{marks,edits,network,api}.md` in the
session's scratchpad; glyphs, hierarchy and legends gave theirs in their reports only.
Found on the way: three rewire checks in `network.spec.mjs` never ran (they looked for a fill the
example does not use); "tree place: 'all' swaps siblings" passed under `place: 'new'` too;
"spacing: no two thresholds closer than min" passed with no drag; "diverging: the ramp re-colours
as the value crosses the pivot" never crossed it; "band: ordering held by carrying" passed on a
clamp. Each is now a unit test that can fail.

**Found on the way, fixed** (branch `fix/found-bugs`, 10 December). Each bug has its own commit
and a unit test that failed before the fix; the changelog lists what a user sees.

| Item | Result |
|---|---|
| Slide on a date | The driver's anchor and an absolute slide's `pointerAt` read a Date's time; a drag and an arrow key start from the row's date. |
| Open end | An open end of a declared domain is the scale's `limit`, so a drag, `control().set()`, an arrow key, `clamp` and `accepts()` go past the furthest row. `reachExtent` gives an infinite end no pixel (an arrow key on a zoomed open axis wrote NaN). A field with no domain still stops at its rows: changing that is yours to decide (bars could go below the smallest row). |
| Drag feedback | Found with the open end: scales are rebuilt each drag event, so on an axis drawn from the rows the pointer's value ran away (on `main`, dragging the largest bar down shrank it to nearly nothing at one pixel). A pointer drag on rows now inverts through the scales it pressed on (`ui.strokeScales`); a domain edit (pan) reads the live ones, and a wheel tick mid-drag takes new ones. |
| `ordering` | The active-row path refuses when it cannot tell which field moved, as the other path does (B2). Seen on `symmetric` intervals: an end past the mean set the mean to it; now the drag stops there. |
| `stackOrder` | The declared list, then other values in first-seen order (the B7 rule). |
| Undo hover | `resetInteraction({ kill })` drops the hover (S14's open item). |
| Cut geo box | `classifyAt` takes the piece under the pointer; the side on the cut is no edge; an edge drag stays within half a turn. `translatePaired` and `within` shift a lon box by whole turns on a whole-globe domain instead of clamping (`aroundGlobe` in `edit/shared.js`). |
| Size scales | An author's d3 scale on `width`/`height` gets no default range worked out, so no false `degraded-drawing`. `spec.scales.width` still does not reach a `width` field with no scale (the scales rule: such a field is pixels, decided once in `normalizeMarkOptions`); its `unknown-option` warning now says why and names the channel's `scale`. `cornerRadius` held already. |
| Weak tests | The four from U2 now fail when broken: links reached by role under another name, grid lines at the ticks, geo vertices counted before `.every`, a null value draws no node. Two more of the same kind fixed beside them. |

Left, each a decision: `edit.stack.cut` still ranks values outside a declared domain as tied (using
`stackOrder` would grow the declared domain with them on a cut); a lon box stored as `east: 190`
warns against a declared `east` domain of `[-180, 180]`, and `ds.set` clamps it there (declare
`east` as `[-180, 540]`, or let a whole-globe lon domain accept it); with no declared lon domain a
moved box is not wrapped.

**Bugs, section 3.1** (branch `fix/data-bugs`). Each has
its own commit and a new test file that failed before the fix.

| Done | Commit | What it does now |
|---|---|---|
| B1 | `77fda12` | `count` never drops a locked row; when locked rows fill `max` the new row is refused with a `write-refused` warning. The lock no longer restores by index when an old row moved. |
| B2 | `1db2311` | With no active row the four rules look at every changed row. Where a rule cannot tell which value to keep (several fields moved, a new row), `ordering` and `maintainSum` refuse; `follow` and `symmetric` leave the row alone. |
| B3 | `ace5001` | `layout.custom` changes rows through `write` and `shift` only. A returned array is ignored with a `write-refused` warning. Left for later: `write` takes any column, and the function gets the live row objects. |
| B4 | `ed8e0b5` | `slide` and `edit.legend.value` write a Date or a category. Still linear on the domain, not through the pixel range. |
| B5 | `35a56b4` | `undo`, `redo`, `setData` or `set` during a drag ends the drag; redo is kept. |
| B6 | `47acaaa` | `newSeries`, `draw` and `stack.cut` fill the key (`withKey`, which `mintDatum` now uses too). |
| B7 | `6e2f6bd` | An `open` categorical or ordinal domain is the declared list, then the other values in the rows, in order of first appearance. Read off the rows at each resolve, so a value leaves with its last row. |
| B8 | `82278da` | No scale grows while marks encode. A value outside a closed colour domain is painted `theme.muted`. |
| B9 | `2277ee0` | No throw; the `unknown-column` warning stands and the chart draws empty. This also applies to a spec that is wrong from the start. |
| B10 | `d6a5a9a` | `pointercancel` and `touchcancel` abort the gesture. A move that already wrote on each step keeps what it wrote (no rollback). |
| B11 | `1f6f17e` | The handle works through the scale and cannot cross its anchor, on any axis. |
| B12 | `e7c089c`, `ffd918d`, `158a372` | ISO strings in a temporal domain are read as Dates. `null` at an end of a continuous domain means no limit, in JS and JSON; the other end still clamps, and the axis reaches the furthest row on the open side. |
| B13 | `51acc27`, `c30610a` | `destroy()` removes `chart.on` listeners from the dataset; snapshots forget the chart. `chart.on` after destroy attaches nothing. |

All thirteen are done. The choices in the table were confirmed: no rollback on a cancelled gesture, B9
warning where it used to throw, B2 refusing when it cannot tell, `slide` staying linear on the domain,
a row-only category leaving with its last row, band order following row order, `theme.muted` for a
value outside a closed colour domain.

B5 and B10 were fixed in `dispatch.js` (one `abortGesture`, a dead stroke until the next press).
The wider clean-ups they were paired with, S14 and S5, are still open.

Found on the way, fixed since (`fix/found-bugs`, above) but for the merge of two rules: a slide on a temporal field cannot start from its value in relative
mode or from the keyboard; `papercuts.test.js` reads `spy.mock.calls` after `mockRestore()`, so its
"no warning" checks may pass on nothing; with an active row `ordering` still guesses bottom-up
when it cannot tell which field moved; `stackOrder` (`plot/stack.js`) orders an open stack field by the schema list only, so two
undeclared values can stack in a different order in different groups; `refDomain` (`schema.js`) and
`withRowValues` (`resolve.js`) repeat one rule and could be merged; on an axis with an open end a
drag cannot go past the furthest row, as on a field with no domain.

**Bugs, section 3.2** (branch `fix/drawing-bugs`, merged in `cdb6913`). Nine agents worked in parallel, each on its own
files; each bug has a commit and a test that failed before the fix. I read every report, fixed what
crossed agents' files, and ran the full chain on the result.

| Done | What it does now |
|---|---|
| B14 | One wheel burst is one undo step; a hover between ticks no longer closes it. |
| B15 | A plain area names its one series as a line does, so `moveSeries`, `anchor` and `draw` find it. |
| B16 | On an undirected table `a → b` and `b → a` fan apart. |
| B17 | A composed legend reads `title`, `edit` and the other options from the channel's `legend`. |
| B18 | A legend with no categories yet draws the "＋". |
| B19 | A colour ramp over dates labels its ticks as dates. |
| B20 | `dodge` packs any number of rows (a grid finds neighbours) and is a fixed point. 300 rows: 98 ms → 70 ms. Rows that cannot fit warn. |
| B21 | The force layout runs to a "settled" test and returns a settled drawing unchanged. 300 nodes: 830 ms → 220 to 280 ms; a re-run moves 0 px. Walls are part of each round. |
| B22 | A stacked bar with `{ datum }` stacks; `{ fn }` or `{ value }` warns `channel-form` and draws unstacked. |
| B23 | `ruleY` / `ruleX` with `{ fn }` draw. |
| B24 | An area dot and a trend grip draw only when an edit grabs them (`handles: true` draws all). |
| B25 | A `nearest` pick measures a rect with no band axis on both axes. |
| B26 | Unnamed glyphs are numbered per chart by the engine: the first keeps `sticker/…`, the second is `sticker#2/…`. Covers `face`. |
| B27 | A box-mode part's `{ fn }` gets `(d, i, data)`, `this` and `ctx`. |
| B28 | A field on `width` / `height` with no `scale` is read as pixels. A stated scale with no range warns `degraded-drawing`. |
| B29 | A waffle value below the minimum fills no cells. |
| B30 | `trend` follows the data-space line on bent scales (96 samples); grips sit on it. |
| B31 | A clipping chart clips rules, regions and edit guides with their labels. Tips, crosshair readouts and the guides of an axis or a `clip: false` mark stay outside. |
| B32 | `geoRect` edges follow parallels and its hit rect is the drawn box; a `geoLine` from rows is picked along the drawn line. West east of east by more than 180° warns. |
| B33 | text, needle, arc, trend, dotStack, waffle, geoLine, geoRect and the basemap outline take their default colour from the theme. Near matches on the default theme (below). |
| B34 | Inner size never goes below zero; a chart smaller than its margins warns. |
| B35 | A view asks for at most 512 tiles, then steps out to the deepest zoom that fits and warns. |
| B36 | An untitled axis reserves room for its longest tick label. |
| B37 | Canvas: miter limit 4, `middle` baseline as SVG, `strokeLinejoin` painted by both; an SVG outline ellipse is hit inside. |
| B38 | Canvas: destroy cancels the pending frame, a remount replaces the old canvas, a pixel-ratio change repaints, the image cache keeps 512. |
| B39 | A throwing `ui` part is caught and named; overlays keep their place under a CSS scale; controls show on the selected row and hold under keyboard focus. |
| B40 | An `expr` that reads a name its context lacks warns `unknown-name`. |

Decided on 7 December ("go for the best option"):

1. **B33:** the near-match theme tokens stay; no new tokens. The default look shifts slightly (the
   visible one is `arc`, `#4f46e5` → `#2563eb`); the changelog lists every colour. Left hard-coded:
   the basemap fill, geoPolygon's geometry-form fill and stroke.
2. **B28:** a field on `width` / `height` with no `scale` is read as pixels, as `scale: null` is
   (`normalizeMarkOptions`). A stated scale with no range still warns.
3. **B39(c):** `ui` controls show on the selected row as well as the hovered one, and stay while a
   grip or button has keyboard focus. Enter or Space on a focused mark is a click (SVG renderer), so
   the keyboard can select a row. Nine browser checks on `/ui` hold this. Still open: port icons of
   `ui.network` are hover-only; the canvas renderer has no keyboard; touch is proven in jsdom only.
4. **B36, B32, B21, B22** stay as built: an untitled axis widens a margin smaller than its labels;
   `west: 170, east: -170` warns and the antimeridian box is `east: 190`; a force drawing inside the
   settled tolerance is left alone; `{ fn }` on a stacked bar warns and is not stacked.

Found on the way, not fixed: `trendBand`'s centre line and envelope are still straight on bent
scales (fixed since, branch `fix/trend-band`: the band and its samples bend, every trend handle stays in the plot, spread drags solve about x = 0); `brushRect.classifyAt` reads a row's first rect, so a press on the second piece of a box cut
at the antimeridian is classified against the first; `translatePaired` and `within` clamp a box with
east past 180 to a `[-180, 180]` lon domain; a `cornerRadius` bound to a field was not checked for
the B28 problem; the B28 warning may also fire for an author's own d3 scale instance on `width`
(not re-checked); `spec.scales.width` no longer reaches a `width` field that states no scale; `editReaches`
(`trendGeometry.js`) belongs beside `handleRule` in `mark.js`; the two overlap removers of S9 are
still separate; the MCP test "lists the charts, reads one, and writes rows that meet its rules"
(`packages/mcp/test/charts.test.js`) failed once in eight runs on a busy machine and passed alone
and in the three runs after it, so it has a timing or ordering dependence (not looked into).

**Consolidation, sections 5 and 7** (branch `chore/consolidate`, merged in `0699a46`, 8 December). I did S1, S13 and the
dead code alone, since they touch every area. Seven agents (Opus) then worked in parallel, each on
its own files, and each confirmed a finding before acting on it. Several findings did not hold, and
those items are skipped with the reason. The library is 257 lines shorter (3,120 added, 3,377
removed over 111 files); most of the change is code moved into smaller files. The benchmark is
level or slightly better on all five charts (2 to 8% less time for a drag event). The full chain
passes: 1,901 unit tests, 103 MCP tests, 858 browser checks, no warnings.

| Item | Result |
|---|---|
| S1 | Done. The eight warners call `warnUnknownKeys` (`core/dev.js`). `ui.*` parts now warn in the same words as every other factory. A wrong name that is also an `Object` method (`constructor`) is no longer read as a "did you mean". |
| S2 | Done. The inert layers (background, guides, effects) are one join helper over a table, and the mark joins share one helper: 212 lines gone, against 510 estimated, because the hit-rect, touch-target and background-image joins are a different shape. `d3-renderer/index.js` is 823 lines (was 2,007): gestures, `<defs>`, the text editor and the attribute writers are sibling files. Checked by drawing all 333 docs examples with the old and new renderer and comparing the SVG. |
| S3 | Done. One `LAYER_PAINT` table in `renderers/shared.js`, read by the SVG renderer, the canvas renderer and `looks/rough.js`. Canvas's four paint functions are one `drawNode`, and it no longer makes a defaults object for every node in every frame. |
| S4 | Done. Every widget is `defineWidget(name, build)`; `allocation`, `histogram` and `thermometer` share `widgets/bar.js`. The specs of 259 widget calls were compared before and after: no difference. No shared spec skeleton: the keys vary too much between widgets. |
| S5 | **Skipped: the finding did not hold.** `move` and `slide` store different anchors, and their session layouts are in the public `Session` type. The two repeated shapes are 2 to 4 lines a driver and differ in what they lock and when they clear. The `move` driver's `hoverout` branch is reachable (an `edit.custom` with `pick: 'move'`). |
| S6 | **Skipped: the finding did not hold.** `brush` picks the nearest node within a threshold; `brushRect` needs the pointer inside a rect. `classifyZone` reads encoded positions, not node bounds, and the session keys of both are public. |
| S7 | Partly. The four searches share one rule for which nodes they take (`targetable()`: carries a row, not locked). `rectAt` used to take locked rects; that was a bug and has a test. They are not one function: each measures distance its own way. `axisDrag`'s search finds axis handles, not rows, and stays. |
| S8 | Done. The 20 variants in ten marks are `oriented(foo, 'vertical')` (`plot/mark.js`). The axis and grid pairs were already one line each. |
| S9 | **Skipped: the two routines differ.** `space()` and `removeOverlaps` differ in what holds still, the push direction, the pair test, the wall clamp, the number of passes and the pair order, so merging them would move nodes. P15 stays with it. |
| S10 | Done. One cell walker for `clamp` and `snap`, one series sweep for `monotonic` and `spacing`, one "needs an option" branch for five rules. Old and new were run over 12,000 random proposals (Dates, locked and context rows, ties, values on the walls): no difference. |
| S11 | Partly. The grammar tables were already shared. The two walks do different work at every step, so there is no shared walker; `axes` and `legends` are one keyed-options table, and the positional descriptor has one copy. |
| S12 | Done. `placeRow()` reads x, y, radius and angle for `build` and `nodeBox` of point, ellipse, shape and image (and track's route). A row with no x or y now has no box; it used to get one at the plot centre while nothing was drawn. Line and area already shared their series grouping, and handle setup was already shared. |
| S13 | Done for the helpers with several copies: `numOf`, `seriesKeyOf`, `clamp`, `degToRad`, `drawsRows`, `rowKey` and the frame fallback are in `core/util.js`; `keyFieldOf` is the schema's; `isBandScale` is `isBand`. About 40 inline sites use them. Left: the constraints' own `numOf` (it coerces with `Number`, on purpose); `Math.min(hi, Math.max(lo, v))` sites, which differ from `clamp` when `lo > hi`; the `[Math.min(...d), Math.max(...d)]` sites, since `d3.extent` differs on empty and non-numeric input; the frame fallback in `ui/pointer.js`, which uses its own window. |
| S14 | Done. `resetInteraction({ kill, keepRows })` in `dispatch.js` replaces `abortStroke` and `dropStroke`; undo, `setData`, another chart's commit, a cancelled pointer and a stage change call it. It fixed one bug: a stage change left the plane stroke latched, so an old-stage sweep kept writing after `setStage`. Undo now drops the chart's own hover too (`fix/found-bugs`). |
| S15 | Done. `CHANNEL_FACTS` in `core/encoding.js` holds the seven lists; `legends.js` and `magnify.js` read from it. |
| S16 | Done. `scripts/declarations.mjs` reads `index.d.ts` for both scripts. `spec.schema.json` is byte-identical. |
| `render.js` | Done. `createRender` builds one context object and runs the passes in order: `render/layout.js` (bands, scales), `plane.js`, `build.js`, `live.js`, `ghost.js`, `guides.js`, `state.js`. `render.js` is 231 lines (was 1,067). Code motion only. |
| Import cycle | Done. `widgets/theme.js` imports `custom` from `guides/custom.js`. |
| Section 7 | Done for what is internal: three unused names removed, about 30 names no longer exported, two do-nothing wrappers and three unreachable or unread bits gone. **Left for D8**, since they are public: `invertPoint`, `AXIS_CHROME`, `isWebMercator`, `DEFAULT_PICK_THRESHOLD`, `STANDARD_STYLE_CHANNELS`, `degToRad`, `paramChannels`, and the node fields `sweepAxis`, `orientation` and `midAngle`. **Not dead after all:** `autoEditGuides`' `seen` set (two marks may share an id), `flattenFeatures`, `resolveCurve` and `definedPoint`. |

Not taken from the structure list: the 49 imports from `core/` up into other layers (one is gone:
`core/lock.js` no longer imports `plot/mark.js`) and the `@type {any}` casts.

Seen during the split and not touched (none measured): `buildPass` calls `activeEdits(feature)`
five times for each feature and `planeState` up to three; `treeOf` is called in three passes;
while effects fade, `statePass` runs a regex over every fade weight key every frame.

**Decisions, section 6** (branch `fix/audit-decisions`, 8 December). The owner answered each; five
agents (Opus) confirmed the finding in the code and made the change, each with a test file
(`test/decision-*.test.js`), its docs and a changelog line. A second batch (D1, D2, D5 by three agents; D7, D9 and two D5
follow-ups by the lead) is commit `966a5e7`. The full chain passes: 2,013 unit tests, 103 MCP
tests, 858 browser checks, no warnings.

| Item | Decision | Result |
|---|---|---|
| D1 | `ticks` is a count, `tickValues` the exact values, as in d3 and Vega-Lite. | Done. `ticks` takes a number on `axis`, `grid`, `axisRadial` and `legend`; an array on it warns `invalid-value` and draws the default count. The legend gains `tickValues` and draws a ramp's ticks through the axis's `tickData`. `ticks` still passes a d3 time interval through to the scale (untyped). A legend given `tickValues` formats its labels for the `ticks` count, as an axis does. |
| D2 | `ranking.items` and `allocation.categories` → `options`; `lineCone.x` / `y` → `xTitle` / `yTitle`; `question` defaults to `''` on all 13; `bins` stays. | Done. Row columns are unchanged (`item` / `rank`, `cat` / `share`, `r` / `spread`), and a fixture of the old specs holds the new names to the same output. An old name warns with the new one and is not read. Since then (merged, `4a9001a`, branch `fix/audit-leftovers`): `guides.quadrants` takes `xTitle` / `yTitle` too, and the MCP notes a widget card with no `question`. `apps/docs/explorations/vibe` still calls `ranking({ items })`: it runs on its own vendored bundle, built before the rename, so the old name is right there until that bundle is rebuilt. |
| D3 | `cornerRadius` a channel on both; `dx` and `dy` the same kind; default sizes stay. | Done. `cornerRadius` is a channel on `bar` as on `rect` (the option is its constant). A field on it with no scale had the B28 problem on `rect` (scaled into `[3, 18]` px) and is now read as pixels on both. `node`'s `dy` is a label channel like `dx`. No spelling stopped working. |
| D4 | Honour a reversed domain. | Done. The finding was wider than reported: zoom, pan and an axis-end drag also flipped a reversed axis, even with one field. A shared axis takes the direction of the first field that states one; fields that disagree warn `invalid-value`. |
| D5 | A zoom does not change which values are valid, and the declared domain is kept so the chart can go back to it. | Done, with no new public name. The schema's domain stays the drawn window (`getSchema()`, `setDomain`, zoom, pan and undo are unchanged), and the declared schema (`seedSchemaSpec`, which `setDomain(field, null)` restores) gives the limit: the hull of the declared domain and the current one (`valueDomain` in `core/schema.js`), so a zoom in leaves the limit and a domain grown past the declared one widens it. A scale carries it as `limit` once its domain has moved. Readers: a drag (`invertOnScale`), `ds.set`, `set()`, `editText()`, `clamp` and the other constraints' `ctx.domain`, map pins and boxes, the keyboard step, `control().accepts().domain`. A field declared with no domain has no limit under a zoom. Since then (merged, `4a9001a`, branch `fix/audit-leftovers`): `slide` and a span's recentre read the limit, and a `samples` count or time interval is laid on it; the default `samples` still follows the ticks drawn. |
| D6 | Both leave context rows out. | Done. `maintainSum` sums the answers only for all three strategies and never writes a context row; its cap guide and `guides.remaining` agree. `unique` still counts context rows (a context row holds its key), and `monotonic` and `spacing` treat them as locked walls: both left as they are. |
| D7 | Keep `index: 0` on element nodes and write the exception into the rule. | Done: `packages/elicitjs/AGENTS.md` and `.claude/rules/marks.md`. No code change. |
| D8 | Drop the seven nothing uses; the rest is kept for later (the owner wants to look into it first). | First part done: 118 `authoring` exports. The list for the rest is `AUTHORING-EXPORTS.md`: a stricter count finds 59 of the 118 used nowhere outside `src` (27 to keep and document, 32 to drop, by the agent's reading), and 9 more used only by tests that import the source file. Of the three node fields, only `sweepAxis` is in the public type; `orientation` and `midAngle` are untyped, and `midAngle` is read by one test. |
| D9 | Read both tokens. | Done. A guide's label takes `theme.font.labelSize` and an axis title `theme.font.titleSize` (after the axis's `titleFontSize` option and `theme.axis.titleFontSize`). Both are `null` in the default theme, meaning one px above the base size, so the default theme draws as before and an axis title still follows its axis's own `fontSize`. (Proposed as a default of 11; `null` keeps that link.) The `survey` theme sets them: guide labels 12 → 13 px, axis titles 12 → 15 px. |
| D10 | Every guide reads its options each frame; one fallback label size. | Done. `crosshair`, `tip`, `proximity` and `image` resolve their options each frame (a constant costs one type check), and the JSON grammar lists them as functions. Structural options stay fixed: `mark`, a crosshair's `x` / `y`, `format`, a tip's `text`. The fallback label size is `font.size + 1` (D9 puts `font.labelSize` before it): under the default theme a rule label goes 12 → 11 px and a crosshair readout 10 → 11. The widget guides in `widgets/theme.js` still read their options once. |
| D11 | Fix all three. | Done. `fold.js` reads the mark's `tableRole`. `monotonic` without `along` orders by row position (no docs example relied on the default). `core/encoding.js` asks `flagsOfType` in `core/scales.js`; one `type === "log"` check is left in `resolve.js`, for the log-domain warning. |

Found on the way, fixed (merged, `4a9001a`, branch `fix/audit-leftovers`): `apps/docs/STYLE.md` said `mintDatum` is not
exported, and it is; the authoring page's "Glyphs" section told readers to guard on `node.channel`,
where the marks rule says to use `claimEdge`.

---

## 1. Summary

**Tests.** The full chain takes 21.5 minutes on this machine, and 98% of that is the two browser
gates. The unit tests are not the problem (16 s). The gates are slow because they drive a Next
**dev** server:

1. The dev server compiles each page on demand (about 3.5 s) and keeps only a few, so the 79
   routes are compiled again on nearly every visit.
2. About 4 minutes are fixed sleeps (400 ms after every navigation, a sleep after every drag).
3. Everything runs in series on one browser page.

I ran the same two scripts, unchanged, against the static export. The export builds in 27 s and
both gates then finish in 5.5 minutes. **That is 21 minutes down to 6 with no test rewritten**
(section 2.2). The same run was green; both dev-server runs ended red on the known docs-shell
hydration error, which says nothing about the library.

**Library.** The design rules in `AGENTS.md` are mostly held: no `console.*` outside `dev.js`, no
`eval`, no TODO or commented-out code, one import cycle, one `@ts-ignore`. The problems are
narrower than "the code is messy":

- **13 bugs in how data, undo and listeners are kept** (section 3.1). Most can lose or corrupt
  elicited data, and most are edge cases of constraints, locks and undo meeting each other.
- **27 drawing or interaction bugs** (section 3.2).
- **The render path does the same work two or three times per frame** (section 4). Scales are
  resolved twice, layouts re-settle when nothing moved, and the SVG renderer re-binds about ten
  listeners on every mark on every frame.
- **About 1,800 lines can be removed by sharing code** (section 5), roughly 4% of `src`. The
  code is not bloated; the bigger issue is a few very large closures.

---

## 2. Tests

### 2.1 What I measured

10-core Mac. The fast steps were timed on an idle machine; the browser gates while the
reviewers were reading files, so they may be a little slower than on an idle machine.

| Step | Time |
|---|---|
| `typecheck` | 3.0 s |
| `check:exports` | 1.2 s |
| `npm test` (83 files, 1,656 tests) | 16.2 s |
| `build:lib` + `check:bundle` | 1.6 s |
| `check:warnings` | **499 s** (8.3 min) |
| `verify:browser` | **766 s** (12.8 min), ended red on a docs hydration error |
| **Full chain** | **21.5 min** |
| `test:mcp` (not in the chain) | 23.7 s |

Inside the browser gates:

| Fact | Number |
|---|---|
| Navigations in a full chain | about 363 (158 in `check:warnings`, 205 in `verify:browser`) |
| Time the dev server spent answering page requests | 58% of wall time (1,067 s of 1,838 s over three passes) |
| Compiles per route over those three passes | 5 to 6 (458 "Compiled" lines for 80 routes): about one per visit |
| `check:warnings` a second time on the same server | 573 s. No faster than the first, so nothing stays warm |
| The route sweep at the start of `verify:browser` | 267 s of its 766 s |
| Fixed sleeps (estimate from the code) | about 3 min in `verify:browser`, 1 min in `check:warnings` |
| Checks in `verify:browser` | 760 in 73 sections, plus the sweep |

### 2.2 Three experiments

Same scripts, same checks, different server. Run in a scratch worktree (Turbopack in the main
tree, because it rejects a symlinked `node_modules`).

| Server | `check:warnings` | `verify:browser` | Both |
|---|---|---|---|
| Today: `next dev` (webpack) | 499 s | 766 s, red (hydration) | **21.1 min** |
| `next dev` keeping its compiled pages (one config line) | 425 s | 457 s, red (hydration) | 14.7 min |
| Static export: 27 s build, then a plain file server | 75 s | 254 s, green, 850 of 850 | **5.9 min** with the build |
| `next dev --turbopack`, the 40 `/marks` routes only | 94 s (webpack: about 250 s for the same visits) | not run | |

Time per navigation: 3.4 s today, 1.2 to 1.5 s with pages kept, 0.9 to 1.4 s under Turbopack,
0.47 s on the export. Of that 0.47 s, 0.40 s is the fixed sleep in the script.

Three things the export run does not prove:

- **Warnings were off.** `core/dev.js:54` disables them when `NODE_ENV === 'production'`, so
  the 75 s `check:warnings` pass checked only that 411 examples build from their JSON form.
  The one `verify:browser` check that listens for warnings (line 6574) had nothing to hear.
  The docs must call `setWarnings(true)` behind a build flag before this replaces the dev run.
  The time will be the same.
- **One green run is not proof the hydration error is gone.** It appeared in both dev runs
  and not in the one export run.
- **A production build drops React StrictMode's double mount,** which is what exercises
  `destroy()` on every example in dev.

### 2.3 Plan for the browser gates

In order of payoff per hour of work. T1 to T4 need no test rewritten. Times after T1 are estimates.

| # | Change | Effort | Result |
|---|---|---|---|
| T1 | **Run the full gates against the static export.** A `gate` build of the docs with its own `distDir` (so it never touches your dev server's `.next`) and `setWarnings(true)` behind an env flag; a 20-line static file server; both scripts with `--base`. Open routes with a trailing slash. | half a day | **21 min → 6 min** (measured, less the warnings caveat) |
| T2 | **Make the dev server usable for `--only` runs.** `onDemandEntries: { maxInactiveAge: 1 h, pagesBufferLength: 500 }` in `apps/docs/next.config.mjs` (measured: 21 → 15 min for a full run, and a revisit drops from 3.4 s to 1.3 s). Then try `next dev --turbopack` for the gates: the config already has a `turbopack` block, and the 40 `/marks` routes passed `check:warnings` under it at 2.6 times the speed. | 1 h | everyday `check:changed` runs about twice as fast |
| T3 | **Wait for a signal, not a clock.** On the export, sleeps are most of what is left. `ExampleLive` sets a `data-ready` attribute when a card's chart is mounted; `open()` and `check:warnings` wait for that and lose the 400 ms. Emulate `prefers-reduced-motion` by default (motion duration is then 0, `core/motion.js:54`), so a helper can wait two animation frames after a gesture; the five motion sections opt out. Drop the 6 to 8 ms sleep per drag step: `pointermove` is handled synchronously. | 1 day | about 6 min → 3 min; also removes the silent pass described below |
| T4 | **One route pass.** `check:warnings` and the sweep in `verify:browser` both visit all 79 routes. Collect everything in one visit (`.live-error`, page errors, failed requests, `[elicit]` warnings, the JSON card status) and drop the sweep from `verify:browser`. Attach a page error to the section that was running, not to one check at the end of the run. | 3 h | saves 79 navigations; a red check names its section |
| T5 | **Run sections in parallel.** Each section takes its own `page`; no section reads another's variables (the reviewer checked all 73). Move to Playwright Test: cut the 7,123-line file by line range into about ten spec files by area, and keep `check()` as a wrapper over `expect.soft` so the 760 call sites stay as they are. You get workers, retries, traces, `--grep` and `--last-failed`. | 1 to 2 days, mechanical | about 3 min → under 1 min on 4 to 8 workers |
| T6 | **Point `check:changed` at spec files.** With one spec file per area, a change under `src/edit` runs the edit specs, and the route guessing in `libRoutes()` goes away. Fix its holes at the same time (section 2.6). | 3 h | a sound everyday run |
| T7 | **Put a browser job in CI.** CI runs no browser check today. Same export, same suite, 2 to 4 shards, one retry. | half a day | a browser gate that runs without you |
| T8 | **Shrink the browser suite.** About two thirds of the 760 checks only assert "gesture → data" and need no real browser; 26 sections have a vitest file that already asserts the same thing. Delete those, move the rest into jsdom as each area is touched, and keep one browser check per gesture family. | ongoing | a browser suite of about 250 checks |

The silent pass T3 removes: `visit()` and `check:warnings` read the page 400 ms after `load`
without knowing the examples have run. On a slow route they can pass having checked nothing.
In JSON mode each card first builds from JavaScript and then from JSON, so a selector wait can
read the wrong chart.

The hydration error (a Radix `useId` mismatch on the "Colour theme" button, a different route
each run) should also be fixed in the docs shell: render that dropdown on the client only.

Not recommended now: a separate fixture page that mounts specs without the docs shell, and
Vitest browser mode. Both mean rewriting checks by hand, and the export already removes the cost
of the docs shell.

### 2.4 Target

| Tier | When | What | Time |
|---|---|---|---|
| 1 | on save | `vitest` watch | seconds |
| 2 | before a commit | `check:changed`: typecheck, exports, all unit tests, the browser specs for the changed area on your running dev server | under 1 min |
| 3 | before a push, and in CI | everything, on the static export | 6 min after T1, about 1 min after T5 |

### 2.5 Unit tests

The suite is fast, but it is harder to work in than it should be.

| # | Finding | Checked |
|---|---|---|
| U1 | **`vitest related` selects nothing.** 74 of 83 test files import `src/index.js`, which imports everything. `vitest related src/plot/bar.js` ran 77 of 83 files. `check:changed` should just run `npm test`. | reported (reviewer ran it); import count: run |
| U2 | **Twelve grab-bag files hold 5,049 lines** (`audit-*`, `audit-pass-*`, `papercuts`, `draws-wrong`, `dead-edits`), split by review round, not by feature. There is no test file for bar, line, area, arc, trend, face, text, guides, legend, axes or constraints: that coverage is inside the grab-bags. The `handles` rule is tested in four files. | reported |
| U3 | **No shared helpers.** `tick` is defined in 56 files, a byte-identical `mount` in 11, warning capture in about 22. 48 of the 66 files that append to `document.body` never clean up. A `test/helpers.js` plus a global `afterEach` removes about 450 lines. | tick count: run; rest reported |
| U4 | **68 of 83 files start their own jsdom.** Environment setup is 38% of the run. With `isolate: false` the jsdom files ran in half the time (9.7 s → 4.9 s on half the suite). It is not safe yet: `fade.test.js` fails when another file ran before it in the same worker. U3's cleanup comes first. | reported |
| U5 | **`spec-schema.test.js` "is current" takes 3.2 s** because it regenerates the whole schema through the TypeScript compiler. It is the longest file, so it sets the wall time. Make it a hash of its inputs, or a `check:generated` script that runs only when `src` or the generator changed. `warnings.test.js` has the same kind of test (0.7 s). | timing: run |
| U6 | **Real sleeps, about 3.5 s in total.** `frame()` (40 ms) and `linger()` (420 ms) in `ui-fixtures.js`, `zoom.test.js:49` (400 ms), five waits in `audit-pass-render.test.js`. Other files already use fake timers. | reported |
| U7 | **Tests that cannot fail.** `edit-types.test.js:16` and `json-compile.test.js:35,45` wrap the body in `try { … } catch { return; }`. Five tests assert that a warning text is absent, so they pass if the message is reworded. | reported |
| U8 | **`spec-schema.test.js:33` reads `packages/mcp/assets/docs-index.json`**, a built file of another package (it is modified in your working tree right now). This breaks the "no cross-package path" rule and makes a library test depend on when the MCP was last built. | reported |
| U9 | **`test:mcp` takes 24 s.** `card.test.js` (20 s) launches Chromium for 15 pages; `docs.test.js` (16 s) runs 420 examples one at a time in one jsdom. Split the card test into its own script and shard the examples. | reported |
| U10 | Stale comments: `vitest.config.js` says one file mounts a chart (68 do); `verify-browser.mjs:7` says "there is no unit-test suite". | read |

With U3, U4 and U5 the unit suite should run in about 8 s.

### 2.6 `check:changed`

The idea is right and the script is close. Its gaps:

| # | Finding | Checked |
|---|---|---|
| C1 | **On `main` it only sees uncommitted files.** The merge-base of `main` with `main` is `HEAD`. You commit on `main` often, and after a commit the plan is empty. On `main`, compare with `@{upstream}`. | read |
| C2 | **Deleted files are dropped** (`fs.existsSync` filter), so deleting a source file or a docs page runs nothing. | read |
| C3 | **`package.json`, the lockfile, `vite`/`tsconfig` and `spec.schema.json` run nothing.** A Next or Playwright upgrade is unchecked. | reported |
| C4 | **Mappings that run too little.** `edit/*` → `/editing` only (misses network, hierarchy, legend edits); `ui/*` → `/ui` only; `layout/*` → `/layout` only; `json/*` → `/json` only, though a compile change can break any example; `plot/bar.js` → `/marks/bar` only. A change to `ExampleLive.tsx` runs only the sweep, though every section depends on it. | reported |
| C5 | **Mappings that run everything.** Any `plot/` file whose name is not a route (`dotStack.js`, `linkRouter.js`, `nodeBox.js`, `stack.js`, …), all of `renderers/`, `core/graph/*`. | reported |
| C6 | `verify-touch.mjs` is run by nothing: not the chain, not `check:changed`, not CI. `verify:browser -- --json` likewise. | read |

T6 replaces C4 and C5 with a table from `src` directory to spec file.

---

## 3. Bugs

### 3.1 Data, undo and listeners

Fix these first. Each needs a unit test with the fix.

| # | Bug | Where | Checked |
|---|---|---|---|
| B1 | **`count({ max })` with a `lock` duplicates the locked row and loses two others.** `count` drops the oldest rows without asking whether they are locked; the lock then restores by index. Old `[free, locked]`, a create adds `new` → `[locked, locked]`. | `constraints/count.js:47` | run |
| B2 | **`ordering`, `follow`, `symmetric` and `maintainSum` accept a whole-table proposal that breaks them.** They only look at the active row. `line.draw`, `moveSeries`, a plane `rotate` and the trend and geo edits send no active row, so a draw can push `mean` past `hi`. | `constraints/ordering.js:71`, `follow.js:29`, `symmetric.js:28`, `maintainSum.js:80,111` | run |
| B3 | **`layout.custom` can delete rows and columns.** A returned array replaces the table unchecked: `rows.filter(...)` loses rows, `rows.map(r => ({ x: r.x + 1 }))` loses every other column. | `core/fit.js:966` | run |
| B4 | **An absolute `slide` on a time or band scale writes a string.** `lo + t * (hi - lo)` on Dates gives `"Wed Jan 01 2020 …17128799999.99"`; on a band it gives `"aNaN"`. The same arithmetic is in `edit/legend.js:80`. | `edit/shared.js:500` | run |
| B5 | **`undo()` during a drag is lost and wipes redo.** Undo clears the preview but not the stroke, so the next `drag` event writes onto the restored rows. | `core/engine/history.js:81`, `core/elicit.js:382` | run |
| B6 | **`line.newSeries`, `line.draw` (domain mode) and `stack.cut` create rows with `id: null`** on a table with a key field. Only `mintDatum` fills the key. Refs and selection by key then break. | `edit/line.js:106,235`, `edit/stack.js:225` | run (`newSeries`) |
| B7 | **A value outside an `open` domain has no position.** The scale domain is the declared list only, so a seed row or `ds.set` with a new category draws nothing on a band axis. The colour scale shows it, by accident (B8). | `core/resolve.js:339` | run |
| B8 | **Encoding changes an ordinal scale.** d3's implicit domain appends an unseen value during the mark pass, so a legend built afterwards lists categories no schema declares, and colours depend on row order. | `core/scales.js:248` | run |
| B9 | **The chart throws when the last row of an undeclared field is deleted.** With rows it warns and infers; with none, `resolveScales` throws mid-session. | `core/resolve.js:293` | run |
| B10 | **A cancelled gesture commits.** `pointercancel` is sent to drivers as a normal `dragend`. For `network.rewire`, an end that lands on no node removes the link, so a touch scroll taking over a drag can delete a link. | `renderers/pointer.js:251`, `edit/network.js:334` | reported |
| B11 | **`edit.axis.scale` on a log axis.** Dragging the max handle of `[1, 1000]` to the middle gives `[1, 1999]`; past the anchor gives `[-4994, 1]` and every position becomes NaN. | `edit/axis.js:72` | run |
| B12 | **A temporal domain written as ISO strings is drawn but never enforced.** `Number('2020-01-01')` is NaN, so `ds.set` is not clamped and seed rows are not checked. A JSON spec always has this form: `compile` revives dates in `data` but not in `schema.domain`, and the recorder writes `Infinity` as `null`. | `core/schema.js:1020,1074`, `json/record.js:157`, `json/compile.js:341` | run |
| B13 | **`chart.destroy()` leaves `chart.on('change' \| 'select' \| 'hover')` listeners on a shared dataset.** They keep firing and keep the chart in memory. Undo snapshots also hold a destroyed chart as layout owner. | `core/engine/api.js:390`, `core/engine/history.js:60` | run (listener) |

### 3.2 Wrong drawing or interaction

| # | Bug | Where | Checked |
|---|---|---|---|
| B14 | A wheel zoom splits into one undo step per tick when the pointer moves between ticks: a `hover` event closes the transaction. | `core/engine/dispatch.js:670` | run |
| B15 | A plain area (no series) cannot be found by `edit.line.moveSeries`, `anchor` or `draw`: its nodes carry `series: undefined`, where `line` uses `'__single__'`. No warning. | `plot/area.js:111` | run |
| B16 | Two links A→B and B→A on an undirected table draw on top of each other. | `plot/link.js:221` | run |
| B17 | A composed `legend()` ignores `title`, `edit` and `field` given on the channel: the factory reads them from its closure. The edit is registered but the legend is inert. | `core/legends.js:102,170`, `plot/legend.js:133` | run |
| B18 | A legend with an empty domain and `edit.scale.categories()` cannot add its first category: `build` returns before drawing "＋". | `plot/legend.js:304` | run |
| B19 | A colour ramp over dates labels its ticks in milliseconds. | `plot/legend.js:206` | run |
| B20 | `dodge` with more than 80 rows leaves overlaps without a warning, and moves the rows again on every settle (81 rows: 52 overlapping pairs, 24 px drift). | `core/fit.js:62,688` | run |
| B21 | The force layout does not converge above about 100 nodes: re-running it on its own output moves nodes 91 px (N=100) to 429 px (N=300). It also takes 1 s at N=300. | `core/graph/stress.js:139`, `core/graph/index.js:62` | reported (reviewer ran it) |
| B22 | A stacked bar whose value channel is `{ fn }` or `{ datum }` draws zero-height segments. | `plot/bar.js:155` | run |
| B23 | `ruleY({ channels: { y: { fn } } })` draws nothing. | `plot/rule.js:32` | run |
| B24 | Handles nobody can grab: area's `y1` dot when only `y2` has an edit; trend's intercept grip with only a slope edit. | `plot/area.js:207`, `plot/trend.js:122` | run |
| B25 | Distance to a rect ignores y unless the mark sets `bandAxis`, so a `nearest` pick can take a square 300 px away. | `edit/pick.js:32` | run |
| B26 | Two unnamed `node()`, `sticker()` or `composite` marks in one chart share feature ids, so picking and hover for one resolve to the other. | `plot/node.js:45`, `plot/composite.js:359` | run |
| B27 | Box-mode composite parts get `i = 0` and `data = [d]` in a `{ fn }` channel, and lose `this` and `ctx`. | `plot/composite.js:330` | run |
| B28 | A field-bound `width` or `height` channel gets a `[0, 1]` px range, so rects are 1 px wide unless the author adds `scale: null`. | `core/encoding.js:517` | reported |
| B29 | A waffle value below the domain minimum fills cells as if it were above it. | `plot/waffle.js:216` | run |
| B30 | `trend` draws a straight pixel line on log and pow scales. | `plot/trendGeometry.js:260` | reported |
| B31 | Guides are not clipped by `spec.clip` or a zoomed view, in either renderer. | `renderers/shared.js:122` | reported |
| B32 | `geoRect`: a box across the antimeridian becomes a box around the globe; the hit rect is the corners' bounding box, not the drawn shape (32 px off under Mercator). `geoLine` row mode picks a different shape than it draws. | `plot/geo.js:791,802,578` | run (hit rect) |
| B33 | Text, needle, arc, trend, dotStack and waffle hard-code their default colours. On the `dark` theme, text (`#111`) and needles (`#1e293b`) are close to the background (`#0f172a`). Most geo marks do the same. | `plot/text.js:62`, `plot/needle.js:126`, `plot/geo.js` | read |
| B34 | A chart smaller than its margins gets a negative inner size and reversed scales, with no warning. | `core/engine/render.js:180` | reported |
| B35 | `tileCover` has no limit: `minZoom: 8` on a world view makes 87,552 image nodes, every frame. | `core/tiles.js:79` | reported |
| B36 | Long tick labels with no axis title are not given room. | `plot/axis.js:362` | read |
| B37 | Canvas and SVG differ: miter limit (10 vs 4, so text halos spike on canvas), `dominant-baseline: middle`, `pointer-events` default per node type. `strokeLinejoin` is emitted by a widget design and dropped by both. | `renderers/canvas/draw.js:124`, `d3-renderer/index.js:1465,1602` | read (miter); rest reported |
| B38 | Canvas: a pending pointer frame throws after `destroy()`; a remount leaves the old canvas, its listeners and its `ResizeObserver`; a device-pixel-ratio change is not noticed; the image cache never evicts. | `renderers/pointer.js:197`, `canvas/index.js:98,145`, `canvas/draw.js:23` | reported |
| B39 | `ui`: overlay positions are wrong inside a CSS-transformed ancestor; hover-only grips cannot be reached by keyboard or touch; a throwing part breaks the render. | `ui/place.js:69`, `ui/parts/handles.js:51`, `ui/attach.js:69` | reported |
| B40 | An unknown name in a context `expr` returns `undefined` silently: `{ expr: "meen" }` draws nothing and says nothing. | `json/expr.js:323` | reported |

### 3.3 Silent degradation (the rule says warn)

**Done** (merged, `37b9b7a`, branch `fix/silent-degradation`, 8 December; three Opus agents by area, then
the lead). Every finding below held. Each now warns with an existing code and keeps the fallback
it had; the sweep of each area found more of the same kind (the changelog lists them all). Two
things changed beyond a warning: a widget option the widget cannot use is dropped so its default
applies (a bad `domain` used to be read as given and could throw), and `ui.contextMenu` lists
a locked row's values disabled (it wrote through `ds.set`, which now warns on a locked row).
Two bad writes found by the sweep are fixed (merged, `d770645`, branch `fix/nan-writes`): `clamp({ min, max })` given
`null` or a non-number wrote 0 or NaN, and `maintainSum({ total: NaN })` wrote NaN. Left:
`plot.trendBand`'s `render` fell back without a warning; it warns `invalid-value` now, with `distribution` and `grip` (branch `fix/trend-band`). A mark's `contains` padding now warns as the layout's does (merged, `4a9001a`, branch
`fix/audit-leftovers`). `ds.set` refused by a constraint says nothing, and that stays: a
constraint refusing a write is the rule at work, not a mistake in the spec, `set` returns
`false`, and `ui.handles` meets it on every move.

Reported, not re-checked: an invalid `mode`, `axis` or `strategy` on `slide`, `move`, `axis.scale`,
`count`, `unique`, `maintainSum` falls back without a warning (only `view.zoom` and `ordering`
validate); `ds.set` on a locked row returns `false` silently (`core/dataset.js:361`); a second
mark's conflicting `scale` on one axis is ignored (`core/resolve.js:199`); `layout` options with
bad values (`layout/index.js:150`, `core/arrange.js:73`); widgets with a wrong `domain` shape
or an unknown `extends` design; the orthogonal router skips its repair above about 125 nodes
(`plot/linkRouter.js`); nested `ui` option keys are never validated.

---

## 4. Performance

The table is the audit as first written, before anything was measured. P0 is now done, and what
it measured follows the table. Read that first: several items below turned out to cost almost
nothing.

| # | Finding | Where | Checked |
|---|---|---|---|
| P0 | **Add a benchmark first.** A node script that mounts five charts in jsdom (200-point line, 500-point scatter, 100-node network, a map, a shared dataset with three charts) and times `update()` over 100 drag events. Without it none of the items below can be shown to help. | new | n/a |
| P1 | **The SVG renderer re-binds listeners on every mark on every frame.** Each redraw calls `.on()` five times and `.call(drag)` (five more) per element, with new closures, and d3 removes and re-adds each listener. Inert marks get the same. Bind once on enter, and only for marks that can be grabbed, hovered or focused. | `renderers/d3-renderer/index.js:1467` and four more blocks | read |
| P2 | **Scales are resolved two or three times per render.** `hasAxisTitles` is true for every chart with an axis, because every axis defines `measureTitle`, so the layout pass resolves all scales and the resolve pass does it again; magnify adds a third. Each resolve copies every row value of every channel into an array. | `core/elicit.js:146`, `core/engine/render.js:227`, `core/resolve.js:227` | read |
| P3 | **`settleLayout` runs on every render** for every layout table, including motion frames and hover. It is a fixed point, so it does nothing most of the time; a force layout makes that expensive. | `core/engine/render.js:280`, `core/engine/nodes.js:571` | reported |
| P4 | **`guides.tip` and `crosshair` rebuild the whole chart on every pointermove** to move a tooltip. | `core/engine/dispatch.js:484` | reported |
| P5 | **About 15 spec guards run per feature on every render.** They deduplicate their message, but still do the checking. | `core/engine/render.js:447,486` | reported |
| P6 | **Orthogonal link routing allocates per link.** Each link that crosses a box allocates the search grid again (about 6 MB at 100 nodes) and re-classifies it: about 6 ms per link, on every update. | `plot/linkRouter.js:653` | reported (reviewer timed it) |
| P7 | **Maps refit the projection up to five times per update** (13.6 ms each on a 50k-vertex domain) and re-project the whole basemap every frame. | `core/projection.js:232,380`, `plot/geo.js:187,404` | reported |
| P8 | **Edits are copied on every lookup.** `collectEdits` makes a new object for each channel edit each time, about ten times per feature per render; four places then test "same edit" in four ways, one of which can never match. | `edit/route.js:31`, `core/engine/dispatch.js:148,626` | run |
| P9 | **A sweep commits once per crossed row per pointermove**, each with a full constraint pass. | `edit/drivers/sweep.js:140` | reported |
| P10 | **Shared datasets:** every commit re-renders every other chart synchronously and deep-clones the dataset when a `change` listener exists; selection is followed twice per commit. | `core/dataset.js:123`, `core/engine/compute.js:342,390` | reported |
| P11 | **Quadratic lookups:** `refDomain` (`core/schema.js:703`), neighbour lighting (`core/neighbours.js:41`), `outlineFor` by `find` (`core/effects.js:400`), `chart.scene()` with `spec.context` (`core/engine/view.js:108`), tree depth by ancestors (`core/hierarchy.js:118`). | as listed | reported |
| P12 | **Forced layout reads each frame:** `getBoundingClientRect` in the SVG render (`d3-renderer/index.js:166`), `getComputedStyle` in canvas (`canvas/index.js:73`), `clientWidth` in reflow mode (`core/engine/render.js:1020`). | as listed | reported |
| P13 | **Per-row work that belongs outside the loop:** composite box mode rebuilds the frame scales per part per row (a face is 6 parts); `track` re-parses its path per row; `waffle` recomputes chart constants per row; line and area resolve the full style again per handle; `sticker` measures each label twice. | `plot/composite.js:325`, `track.js:55`, `waffle.js:161`, `line.js:145`, `sticker.js:132` | reported |
| P14 | **`ui` parts query the scene once or twice per pointermove**, and a menu-only part still pays for move tracking. | `ui/parts/actions.js:57`, `ui/parts/handles.js:361` | reported |
| P15 | **Layouts:** `dodge` packing is O(n⁴) in the worst case and runs on every drag tick in preview; `layout.pack` is O(n³); the force layout holds three dense N×N arrays. | `core/fit.js:737`, `core/arrange.js:301`, `core/graph/stress.js:21` | reported |
| P16 | Canvas paints invisible hit nodes (fat transparent strokes). Each image load triggers a full repaint. | `renderers/canvas/draw.js:124,23` | reported |
| P17 | `inferDomainFromValues` uses `Math.min(...values)` and overflows the stack at 300k values. | `core/encoding.js:410` | run |

### 4.1 Measured, and what was fixed (merged, `3fb70c6`)

`npm run bench -w elicitjs` mounts five charts in Chromium, drags across each (5 strokes of 100
drag events) and reports the mean script time of one drag event: dispatch, constraints and a full
render. `--profile` lists the functions that took most. `CONTRIBUTING.md` has the options.

| Chart | Before | After | Change |
|---|---|---|---|
| line, 200 points | 2.16 ms | 0.91 ms | -58% |
| scatter, 500 points | 4.35 ms | 1.79 ms | -59% |
| network, 100 nodes, force layout | 5.33 ms | 2.21 ms | -59% |
| map, 10,000-vertex basemap, declared projection | 9.69 ms | 0.29 ms | -97% |
| shared dataset, 3 charts of 100 rows | 3.04 ms | 1.38 ms | -55% |

In jsdom the same run gives -45% to -62%, and -91% on the map. With the browser's style and layout
counted after each event (`--layout`) it is -47% to -57%, and -97% on the map. Paint is not
measured by either.

What was changed, in commit order:

| Item | Change | Effect alone |
|---|---|---|
| P1 | A mark's listeners (click, double click, drag, hover, keyboard) are made once per renderer and bound when a node is first drawn. They read the datum when they fire. | -20 to -30% |
| P12 | The SVG renderer measures the svg (a forced layout) only on a touch screen; a touch press measures for itself. Canvas and reflow mode are not changed. | with P1: -40% |
| P7 | A declared projection is kept per plot size and map window, and `geoBasemap` keeps its paths while it is handed the same projection. A live d3 projection is still read every frame. | map: -97% |
| new | The SVG renderer writes an attribute, a style or a label's text only when it differs from what the node has. Before, every node had 20 to 30 writes per frame, changed or not. | to -52% |
| new | The effect style pass skips a node that is in no state and had no effect style last frame. | to -58% |

Not taken, with the reason:

- **P2, P5, P8: measured, too small to be worth the risk.** `resolveScales` and `resolveView`
  together are 2.5% of a drag event, the spec guards 0.1% and `collectEdits` 0.1%. The duplication
  they describe is real and belongs with the consolidation in step 6 (S items), not here.
- **P3: 12% of a network drag, not clearly redundant.** `settleLayout` spends it measuring node
  boxes (`nodeBox`, `extentOf`) for the layout that holds the other nodes while one is dragged.
  Keeping the boxes of rows that did not change would cut it; that needs a rule for when a box is
  stale, so it was left.
- **P10: half of a shared-dataset drag is the other charts redrawing** (`refreshOthers`). They show
  the rows that changed, so the redraw is not redundant; drawing them once per frame, not once per
  event, would be a behaviour change and is yours to decide.
- **P7, the rest:** `geoPolygon`, `geoLine` and `geoRect` still project every row each frame.
- **P4, P6, P9, P11, P13 to P17** are not covered by the five scenarios and were not looked at.
  Add a scenario before changing one.

What is left in a frame, from the profile of all five: the renderer 65% (comparing each node with
the DOM is now most of it), building nodes 17%, the layout 4%, the state pass 3%, scales 2.5%.
Redrawing the other charts of a shared dataset is 10%, counted inside the renderer and the build
as well. The next step that would matter is not drawing a node
whose datum did not change, which needs the engine to say which rows changed.

P1, P2, P3 and P5 apply to every chart on every frame and are the ones to do first.

---

## 5. Duplication and simplification

Line counts are the reviewers' estimates.

| # | What | Saves | Checked |
|---|---|---|---|
| S1 | **Eight unknown-option warners** (`plot/mark.js:935,1010`, `guides/shared.js:69`, `core/looks.js:39`, `layout/define.js:37`, `constraints/define.js:57`, `widgets/shared.js:20`, `ui/guard.js:10`). They have drifted: two skip the `warningsEnabled()` check, three ignore the "did you mean" table, the wording differs. One helper. | 100 | read (six of the eight) |
| S2 | **The SVG renderer's draw blocks.** Background, guides and effects are the same join per shape type (260 lines); the five mark blocks share a scaffold (250 lines). A table of `[type, class, geometry]` and one helper. Also split the 1,956-line file: text editor, gestures and `<defs>` code move out. | 270 | reported |
| S3 | **Per-layer default paint** is written out in the SVG renderer, the canvas renderer and `looks/rough.js`. One table. Canvas's four paint functions become one `drawNode`. | 160 | reported |
| S4 | **Widgets.** All 13 repeat the same destructure, option warning and spec skeleton; `allocation`, `histogram` and `thermometer` are one widget three times. `defineWidget()` and one bar widget. | 190 | reported |
| S5 | **Driver lifecycle.** Two shapes repeat across 11 drivers ("ring on hover" and "lock at dragstart, run, clear"). One helper fixes B10 in one place. `move` and `slide` drivers are the same code. | 200 | reported |
| S6 | **`brushSpan` is `brushRect` with one axis.** Removes `classifyZone` and one driver. | 120 | reported |
| S7 | **Five proximity searches** (`nearestMark`, `nearestNode`, `nearestMarkOnAxis`, `rectAt`, axisDrag's own) with different rules about locked, ghost and guide nodes: `rectAt` grabs locked rects. One `nearestTarget` with options. | 80 | reported |
| S8 | **X/Y variant factories.** Ten `fooX` / `fooY` pairs of about 14 lines each. One `oriented(factory)`. The keywords stay. | 120 | reported |
| S9 | **Two overlap-removal routines** (`fit.js` `space()` and `graph/shared.js` `removeOverlaps`) and two `pack` fallbacks. One, with a spatial grid, also fixes B20 and P15. | 130 | reported |
| S10 | **Constraint helpers:** `clamp` and `snap` walk cells the same way; `monotonic` and `spacing` share a sweep; five "warn and accept" branches. | 80 | reported |
| S11 | **`json/compile.js` and `json/record.js` walk the grammar twice**, one per direction. One walker table. | 80 | reported |
| S12 | **Point-like marks** (point, ellipse, shape, image, track, composite) each encode `cx, cy, size, angle` twice, in `build` and in `nodeBox`, with different defaults; the two disagree on rows with missing values. One `placeRow()`. Line and area share one series-grouping helper (fixes B15). Handle setup is copied seven times. | 110 | reported |
| S13 | **Small helpers with several copies:** Date-to-number (`numOf` ×4, one drifted, plus 6 inline); `seriesKeyOf` ×2; `drawsRows` ×3 plus 4 inline; `isBand` / `isBandScale`; `clamp` (53 inline sites, 3 local helpers that differ when `lo > hi`); degrees to radians (23 sites, though `degToRad` exists); `[Math.min(...d), Math.max(...d)]` (about 25 sites, where `d3.extent` is used elsewhere); the row key `table\0index` built 9 ways; `raf` fallback ×3; `keyFieldOf` ×2, one throws and one does not. | 100 | seriesKeyOf, drawsRows: run; rest reported |
| S14 | **One reset for an interrupted gesture.** `applyStage`, `abortStroke`, `dropStroke` and undo each clear a different subset of the latches. One `resetInteraction()` fixes B5 and removes a class of stale-state bugs. | 25 | reported |
| S15 | **One table of channel facts.** Colour, opacity, symbol, dash, legendable, length and frame families are seven separate lists across `encoding.js`, `legends.js` and `magnify.js`. | 50 | reported |
| S16 | **Scripts:** `check-exports.mjs` and `gen-spec-schema.mjs` each parse `index.d.ts` their own way. | 50 | reported |

Structure, without a line count:

- **Very large closures.** `createRender` is 908 lines and takes about 60 named dependencies;
  `settleLayout` is one 618-line function; `createDispatch` 648; `createNodes` 610; `link()` 480.
  These are where the per-frame duplication in section 4 hides. Splitting `render.js` into its
  passes (layout, resolve, build, state, guides) as separate functions over one context object is
  the single most useful refactor, and P2, P3 and P5 are easier after it.
- **`core` is not a base layer.** 49 imports go from `core/` up into `plot`, `edit`, `guides`,
  `constraints` and `renderers` (`core/lock.js` imports `plot/mark.js` for `seriesKeyOf`,
  `core/fit.js` imports `plot/linkRouter.js`, `core/engine/view.js` imports `renderers/shared.js`).
  `ARCHITECTURE.md` states no rule about this. Either state one and move the shared helpers
  down, or accept it; today it is accidental.
- **One import cycle:** `guides/index.js` ↔ `widgets/theme.js`. Import `custom` from
  `guides/custom.js` directly.
- **611 `@type {any}` casts**, 141 of them in the SVG renderer. The typecheck passes, but it
  checks little there.

---

## 6. Inconsistencies that need your decision

These change the public surface, so each needs a `CHANGELOG.md` line.

| # | Question |
|---|---|
| D1 | `ticks: [array]` is a second spelling of `tickValues` on axis, grid and axisRadial; legend takes only the array form. One name? |
| D2 | Widgets name their list of choices `options`, `categories`, `bins` and `items`. `lineCone.x` is a label; `region.domain.x` is a range. Eight widgets default `question` to a sentence, five to `''`. |
| D3 | `cornerRadius` is an option on bar, a channel on rect, absent on area. Default `size` is 5 (point), 5 unclamped (ellipse), 6 (shape, track), 16 (image), 7 (dotStack). `node` takes `dx` as a channel and `dy` as an option. |
| D4 | A reversed declared domain (`[10, 0]`) inverts the axis for one field and is silently flipped back when two fields share the axis (`core/encoding.js:426`). Which is the rule? |
| D5 | Zooming writes the zoomed window as the schema domain, and `ds.set` then clamps to the window, not to the declared domain (`edit/view.js:221`). Intended? |
| D6 | `maintainSum` counts context rows; `count` excludes them. |
| D7 | Element nodes use `index: 0`, and a constant rule uses `index: -1`, where the rule is "a node's `index` is a row index". Allow a node with no index? |
| D8 | 53 of 125 `authoring.*` exports are used nowhere outside `src`, and seven are used nowhere at all. `authoring/index.d.ts` is 1,591 lines. Document them or drop them? |
| D9 | `theme.muted` and `theme.font.titleSize` are set by presets and read by nothing. |
| D10 | Guides: `rule`, `region`, `image` and `remaining` resolve options per frame; `crosshair`, `tip` and `proximity` read them once, though the header says every option may be a function. Label size falls back to 10, 11 or `font.size + 1` depending on the guide. |
| D11 | `fold.js:131` selects link marks by `type === 'link'`, against "capabilities are declared". `monotonic`'s `along` defaults to the literal column `'x'`, against "never default to a column name". `core/encoding.js:281,406,467` branch on a requested scale type string. |

---

## 7. Dead code

All confirmed by search across `src`, `test`, `scripts`, `apps/docs` and `packages/mcp`.

- **Used nowhere:** `ARRANGEMENTS` (`core/arrange.js:13`), `clearMeasureCache`
  (`core/measure.js:211`), `MAX_MERCATOR_LAT` (`core/tiles.js:15`), `invertPoint`
  (`core/projection.js:288`), `AXIS_CHROME` (`plot/mark.js:999`), the `warn` import in
  `core/scales.js:16`.
- **Public but used nowhere:** `isWebMercator`, `DEFAULT_PICK_THRESHOLD`,
  `STANDARD_STYLE_CHANNELS`, `degToRad`, `paramChannels`.
- **About 40 names exported but used only in their own file** (the sweep lists them:
  `magnifyOf`, `invertOnScale`, `deepMerge`, `LEGEND_OPTIONS`, `IMAGE_FITS`, …).
- **State and fields nothing reads:** `ui.selection` (`core/elicit.js:167`), `chart.contextRows`,
  the dataset's `tables` setter; node fields `sweepAxis`, bar's `orientation`, arc's `midAngle`;
  `STYLE_FIELDS.base` (null in all eight rows); `LinkShapeOptions.sourceSide` / `targetSide`;
  the axis `grid` property.
- **Unreachable:** the `move` driver's `hoverout` branch; `autoEditGuides`' `seen` set (its key
  includes a unique index); the `case 'image'` in canvas `paintMark`.
- **Wrappers that do nothing:** `normalizeChannels` (`core/encoding.js:558`), `flattenFeatures`
  (`core/axes.js:28`, its callers pass flat lists), `scopedOptions` (`layout/index.js:59`),
  `makeConstraint` (one caller).

The sweep's scripts can be re-run; they are in the scratch directory named at the end.

---

## 8. Order of work

The day counts are my estimates.

1. **Done, except T4.** **Tests, quick wins (2 days): T1, T2, T3, T4, C1, C2, U1.** Everything after this is
   cheaper to verify. Target: a full local run in about 3 minutes, green on an untouched tree.
2. **Done.** **Data-loss bugs (2 to 3 days): B1 to B13,** each with a unit test. S14 and S5 were
   not taken with them and stay in step 6.
3. **Done.** **A benchmark, then the per-frame costs: P0,
   then P1, P12, P7 and two costs the benchmark found.** P2, P3, P5 and P8 were measured and left
   (section 4.1). Splitting `render.js` into its passes moves to step 6.
4. **Done; U5 measured and left.** **Tests, structure (3 to 4 days): T5, T6, T7, U3, U4, U5.** Parallel browser specs by area,
   a CI job, an 8 s unit suite. Target: everything in about a minute.
5. **Done.** **Drawing bugs (about a week, can be spread out): B14 to B40,** by area. The matching
   simplifications (S12, S9, S7) were not taken with them and stay in step 6.
6. **Done; S5, S6 and S9 did not hold and are skipped.** **Consolidation (about a week): S1 to S16** not already done, and the dead code in section 7.
   Do S1, S13 and section 7 first: they are mechanical and low risk.
7. **Done, except the rest of D8, kept for later.** **Decisions D1 to D11,** in one pass before the next alpha, so the changelog takes one set of
   renames.
8. **Ongoing: U2 and T8.** Move tests to per-feature files and browser checks into unit tests
   as each area is touched.

Items 2 and 3 change behaviour inside the engine, so by your own rule each should be its own branch.

---

## 9. Not covered

- `apps/docs` and `packages/mcp` source (tests were timed only).
- Line coverage: `@vitest/coverage-v8` is not installed, so "untested" claims are by name
  search only. Install it and run one coverage pass before T8.
- No library code was timed in a real browser; only the gates were. Section 4 is from
  reading the code, with node timings where noted.
- Accessibility and the `.d.ts` types were not reviewed on their own.
- Findings marked "reported" are one reviewer's reading. Everything I re-ran reproduced, so I
  expect most to hold, but confirm each before fixing it.

Reviewer scratch files, including every reproduction script and the sweep's analysis scripts:
`/private/tmp/claude-501/-Users-akarduni-Desktop-work-elicitJS-elicitjs/63444003-f149-47b4-90d3-5faaf62b0e9d/scratchpad/agents/`. That directory is temporary; copy what you want to keep.
