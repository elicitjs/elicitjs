# Readable network layouts: search for the drawing, then move one node at a time

- **Status:** Proposed. Built and used in DiaCode (plain JavaScript, `packages/core/src/layouts/`). Nothing here is in ElicitJS yet.
- **Date:** 2026-12-24
- **Scope:** Core library: `src/core/graph/`, `src/layout/`, `src/core/fit.ts`, the network widgets.

This document is meant to be enough to build from. It gives the method, every constant, the measurements, what was tried and dropped, and
where each part goes in this repository. The references are at the end, checked, so there is no need to search for them again.

## Contents

1. [Problem / Motivation](#problem--motivation)
2. [Proposed design](#proposed-design): the API, then parts A to E
3. [Efficiencies](#efficiencies), with measurements
4. [How it maps onto this repository](#how-it-maps-onto-this-repository)
5. [Plan of work](#plan-of-work)
6. [Trade-offs](#trade-offs)
7. [Open questions](#open-questions)
8. [References](#references)

## Problem / Motivation

**1. Ranks force crossings.** `layout.network.layered` decides each node's rank first, and only then orders the ranks to cut crossings. Some
graphs cannot be drawn that way without crossings, whatever the order. The smallest is two nodes that both lead to the same two others
(a → c, a → d, b → c, b → d): with a and b in one rank and c and d in the next, two links always cross. Put a on one side and b on
the other, and none do.

Average over 6 random graphs of each size, left to right, 120 × 50 px nodes, about 1.35 links per node:

| Nodes | Layout | Crossings | Turns | Length | Time | Size |
| --- | --- | --- | --- | --- | --- | --- |
| 14 | `network.layered` (this repository) | 3.3 | 18.3 | 3.4k px | under 1 ms | 1000 × 433 |
| 14 | search, `flow` | 0.5 | 11.2 | 3.8k px | 58 ms | 1138 × 493 |
| 14 | search, `untangled` | 0.3 | 5.8 | 2.4k px | 71 ms | 920 × 530 |
| 22 | `network.layered` | 12.3 | 29.3 | 7.6k px | 1 ms | 1205 × 684 |
| 22 | search, `flow` | 2.5 | 19.8 | 9.9k px | 142 ms | 1565 × 786 |
| 22 | search, `untangled` | 0.7 | 18.3 | 6.6k px | 171 ms | 1132 × 738 |
| 32 | `network.layered` | 22.7 | 42.7 | 11.5k px | 1 ms | 1234 × 970 |
| 32 | search, `flow` | 6.7 | 34.5 | 14.9k px | 286 ms | 1666 × 1098 |
| 32 | search, `untangled` | 4.0 | 26.2 | 13.1k px | 310 ms | 1540 × 1083 |

Read this table with care. All rows were scored by DiaCode's wire sketch (part B), which is also what the search optimises, and
not by ElicitJS's router. `layered` was run with `gap: 40, rankGap: 56`. **The first task is to measure again with `routeLinks`.**

**2. A whole layout for one node loses the drawing you know.** People find their way in a diagram by where things were: the *mental map*
[5]. Laying everything out again for one new node gives the better picture and costs the reader the old one. `place: 'new'` already keeps
the others still. It puts the new node at its offset from the nearest anchor in a fresh layered drawing and pushes overlaps apart. It does
not look at what the new node's links would cross.

`layered` itself is not slow and has nothing to fix here: 320 nodes and 442 links take about 19 ms.

## Proposed design

### API

One keyword for the search, with a taste as an option, and nothing new for single nodes:

```js
layout.network.readable({
    table: 'links',
    direction: 'right',        // 'down' | 'right' | 'up' | 'left'
    prefer: 'flow',            // 'flow' | 'untangled' | 'compact' | 'hub'
    gap: 40, rankGap: 56,
    place: 'new',              // as everywhere: 'new' | 'all'
})
```

| `prefer` | What it is for |
| --- | --- |
| `flow` (default) | A diagram with a start and an end: plans, tasks, processes, data flow. Every link goes forward. It runs longer. In DiaCode this read best, and it is the default for all four main diagrams. |
| `untangled` | The fewest crossings on one page, when direction matters less. |
| `compact` | The smallest drawing. Small panels. |
| `hub` | The busiest node in the middle, what it talks to around it. No direction. |

- `place: 'all'` runs the search (parts A to C).
- `place: 'new'` fits only the new nodes, each at the cheapest free place (part D).
- `tidyDrop` (part E) is a helper for a finished drag. Whether it is a layout option, an edit option or a function in `authoring` is
  [open](#open-questions).

`layered` stays the default of the widgets until the browser measurements say otherwise.

### A. The search

A drawing is a **grid**: each node has an integer column and row, and nothing else is stored. The grid is turned into pixels, the links are
sketched, and the picture gets a price. Moves change the grid. This is simulated annealing [1], as Davidson and Harel used it for graphs
[2]. They move nodes freely in the plane with straight links. The grid, the orthogonal links, the frames and the page are ours.

**Setting a grid out in pixels.** Each column is as wide as its widest node and each row as tall as its tallest. Nodes of a column share
their left edge, and nodes of a row share their middle, so any state of the search is already lined up. Between neighbours:

- columns: `max(gapX, label width of a link that joins two neighbours in one row, 36 + 12 × links that turn in this gap)`, `gapX` 56 (48 top to bottom)
- rows: `max(gapY, label height of a link that joins two neighbours in one column, 30 + 10 × links that turn in this gap)`, `gapY` 40
- where a container begins or ends, its padding is added, and nested containers add up

**Containers.** A container is the block of cells its nodes span. A state is *sound* when no two nodes share a cell, no container's block
holds a node that is not in it, and two separate containers' blocks do not overlap. Unsound states are thrown away before they are priced.
This lets the search see a link from inside one container to inside another. Laying each container out by itself cannot.

**The price.** One crossing is worth about 10 to 30. All lengths are in px.

```
over    = max(width / page.w, height / page.h)         page = 1240 × 720 (720 × 1240 top to bottom)
price   = max(0, over − 1) · page                      longer than a page
        + (over + width · height / (page.w · page.h)) · room
        + for each link:   back    if it runs against the direction (a quarter of that if it closes a cycle)
                           beside  if both ends are in the same column
        + for each start:  first · its column          a start: a node with links out, and none in but those that close a cycle
        + centre · distance of the busiest node from the middle / 100
        + for each drawn link:  turn · turns + far · length / 100
                                + 60 per node it runs over + 4 per container name it runs over
                                + 5 per container it runs over and has no end in
                                + 4 if it has a label and no straight run long enough for it
        + cross · crossings + 4 · pairs of unrelated links on one line
```

| | `cross` | `turn` | `far` | `back` | `beside` | `first` | `centre` | `page` | `room` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `flow` | 28 | 1.5 | 0.5 | 40 | 10 | 3 | | 15 | 2 |
| `untangled` | 32 | 1.5 | 0.6 | 6 | 1 | 2 | | 25 | 2 |
| `compact` | 18 | 1.2 | 1 | 3 | 0.5 | 1 | | 60 | 14 |
| `hub` | 16 | 1.5 | 2 | 0 | 0 | 0 | 8 | 25 | 4 |
| `web` (only for part D, in a `force` drawing) | 28 | 1.5 | 2 | 0 | 0 | 0 | | 15 | 2 |

Crossings weigh most because that is what readers minded by far the most in Purchase's study; turns and symmetry mattered less [3].
Judging the finished drawing as a whole, as a person setting it out does, is HOLA's idea [4]. **The numbers themselves are ours, tuned
by eye and on 41 diagrams. No paper backs them.** In `flow`, `back` is above `cross` on purpose: it would rather cross two links than run
one backwards.

**Starts.** The search begins from drawings other layouts make: `layered`, `tree` and a plain grid layering, each in both directions,
read back into a grid (coordinates within 12 px are one line). It prices all of them and runs from the best two, with half the moves each.
A bad start then does not decide the end.

**Moves.** While any links cross, half the single-node picks are aimed at an end of a link that crosses. The rest are random.

| Share | Move |
| --- | --- |
| 30% | a node to one of the eight cells round a node it is linked to |
| 15% | a node to any cell, one past each edge included |
| 15% | two nodes change places |
| 25% | a node or a whole container into a new column, row or both, opened for it |
| 7% | a container (or node) turned over left-right or top-bottom, or slid up to two cells |
| 4% | two whole columns or rows change places |
| 4% | two neighbouring columns or rows become one |

Empty columns and rows are closed after each move.

**Accepting.** With `n` moves in a run, at move `k` the heat is `6 · 0.06^(k/n)`: it ends at 6% of where it began. The threshold is
drawn *before* pricing: `most = current − heat · ln(random)`. A move is kept when its price is at most `most`. This is the usual
`exp(−Δ/heat)` rule turned round, and it is what makes the early exits below possible.

**Polish.** From the best state found, each node is tried in the 24 cells within two of it, up to three rounds, keeping any
improvement. This has its own budget, the same size as the search's.

**Same input, same drawing.** The random numbers come from a seeded generator (mulberry32; seed `nodes · 7919 + links`), and work is
counted in moves, never in milliseconds. A slow machine makes the same picture.

### B. Sketching the links

A layout that only knows ranks cannot see what the router will do. So the price is taken from links drawn roughly as the router would.

**In ElicitJS, a layout never chooses a link's side** (`.claude/rules/network.md`). Keep that. The sketch must *predict* the sides, not
set them. Two ways:

1. **Use the library's own rules.** Call `sidesFacing` / `flowAxes` (`plot/linkEnds.ts`) for the sides and a cheap shape for the route. The
   sketch then agrees with the drawing by construction. This is the recommended way.
2. DiaCode's rules, given here because the numbers above were measured with them. Reading left to right (top to bottom is the same, turned
   over the diagonal):
   - target ahead by 18 px or more and level (within 14 px): right → left; if a node is between them, top → top, else bottom → bottom
   - ahead, and the source has more than one link going ahead: out of the bottom or top, one turn, into the left (a *branch*)
   - ahead, and the target has more than one link coming in: out of the right, one turn, into the top or bottom (a *merge*)
   - otherwise right → left
   - not ahead, 18 px clear above or below: bottom → top (or top → bottom)
   - otherwise round underneath, bottom → bottom
   - each only if its way is clear of other nodes by 6 px; else right → left
   - ends that share a side stand 10 px apart, in order of the angle they leave at, on the middle 80% of the side

**Shapes tried**, cheapest first: straight; one turn; two turns at the middle, then near either end; round the outside, along the line 20 px
past some node. A shape's cost is its length + 40 per turn + 100,000 for each node it runs through + 150 for each container name.

**Crossings.** Split every link into level and upright legs, sort the upright ones by x, and for each level leg binary search the first
upright leg inside it. Two legs on nearly the same line (within 6 px, sharing more than 12 px) are drawn side by side by the router, so
count how often they must still cross in the better of the two orders.

### C. What to keep fixed, and cycles

- A link that closes a cycle (found depth first, in the order of the rows) goes back whatever is done. Charging full price for it bends the
  rest of the drawing for nothing, so it costs a quarter. A node whose only incoming links close a cycle still counts as a start. Without this,
  `x ⇄ y` was drawn with y above x and not after it.
- Locked rows and `place: 'new'` must not go through the search. Use part D.

### D. Fit one node into a drawing that stays

For each new node, in an order where what leads to it is placed first:

1. **Candidates.** Lines, not a raster. For x: the left edge of every other node, one gap right of it, one gap left of it, the middle of the
   nodes it is linked to, and the lines just outside every container. For y: the middles of the others, one gap under and over, and the same for
   containers. Gaps are 56 × 40 px, or the link's label if that is more. Take the 48 nearest lines each way to the middle of its linked
   nodes (or of its container, or of everything), and all their pairs.
2. **Price without links:** the page terms and `back`/`beside` from part A, plus
   - 10,000,000 for standing on a node (it must clear them by 12 px), 10,000 for a container that would hold or touch a stranger, or for
     standing in one it does not belong to
   - `beside` becomes `back` for a link *into* the new node: it stands after what leads to it where there is a choice
   - 40 for going past the top left of the page, since the whole drawing then has to shift
   - a node with no links: its distance to its container's other nodes, or to the space under the drawing
3. **Price with links** for the 150 cheapest, in order, and stop at the first whose price *without* links is no better than the best so far.
   All links are sketched, not only the new node's: it may push another link round.

With several new nodes, look at each once more when all have a place. The result says whether it was `clear`. When it was not (a container
with no room left), lay out the whole, or widen the container.

**When to fit and when to lay out the whole.** DiaCode's rule, which has worked well:

| What changed | What is placed |
| --- | --- |
| nothing has a place yet, or the user asks (an *Arrange* button) | everything |
| a new node; a node's first link ever; a node moved to another container | that node |
| more than one such node, and more than a third of the diagram | everything, unless the user has placed something by hand |
| a label, a link between nodes that had links, a node removed | nothing |

**Cost:** 2 to 5 ms for one node in diagrams of 12 to 30. **What it gives up**, growing a graph one node at a time against
laying it out whole (average crossings, left to right):

| Nodes | Grown one at a time | Laid out whole |
| --- | --- | --- |
| 12 | 0.0 | 0.2 |
| 20 | 2.2 | 0.8 |
| 30 | 7.4 | 2.0 |

No overlaps in any run. This is why there has to be an *Arrange* button.

### E. Tidy the one node you drop

When a drag that moved exactly one node ends:

- Candidates: where it is; the left edges of others, the middle of linked nodes, and row middles, each only **within 14 px**; and, only if it was
  dropped on another node, the four places beside that node, 24 px clear.
- Price: as in D, plus 2 for each axis on which it is in line with nothing, plus a tenth of the distance moved.
- Leave it alone if the best place is where it already is.

Rules learned in use:

- Do it at release, never during the drag, and **inside the drag's undo step**. One undo must take both back. The hook is where a gesture is
  committed (`transaction`).
- Only when the drag moved one node and did nothing else. Not when a container moved, a row was added, or nesting changed.
- Not for arrow-key moves. That is the way to put a node exactly where you want it.
- Do not do it in a server or in a `setData`. A stored position is exact.

`layout.tidy` (`core/graph/tidy.ts`) lines up a whole hand layout. This is the same wish for one node, with its links looked at.

## Efficiencies

DiaCode's first version took 0.5 s for 30 nodes, 4.8 s for 100 and 28 s for 160. These are the changes that fixed it, in order of effect.
Each is general, and useful in other parts of the library that try many drawings.

| Change | What it does | Where else in ElicitJS it may help |
| --- | --- | --- |
| **Budget by size, in moves** | `moves = clamp(9,000,000 / (nodes · (links + 1)), 120, 4000)`. Pricing one drawing costs about nodes × links, so total time stops growing. No clock, so results stay repeatable. | any pass that iterates (`stress`, `removeOverlaps` passes) if it has to be bounded |
| **Draw the threshold first, stop at it** | The acceptance threshold is known before pricing, so pricing stops as soon as the running cost passes it. Order the terms cheap to dear: page and direction, then a lower bound on length (a link is at least as long as the gap between its nodes), then link by link, then crossings. | any search for a best candidate: `placeLabels`, `freeSpot`, candidate routes |
| **Remember priced grids** | A search returns to the same states. Key: columns and rows as a string. Store the exact cost, or, for a drawing given up early, "at least this much". | memoising by exact input, as `routeLinks` does already |
| **Length before obstacles** | For each candidate shape, length and turns take a few additions; the test against every node is the dear part. Do the first, and skip the second if the shape has already lost. Profiling showed most time went to checking detours against all nodes. | A* candidate lines and straight or one-turn attempts in `linkRoutes.ts` |
| **Prefilter nodes per link** | All plain shapes stay within the box of the two ends plus a stub. Collect the nodes that touch that box once per link, and test shapes only against them. Shapes that go round the outside still need all nodes. | `BoxIndex` does this in the router; the sketch needs its own |
| **Bounded crossing count** | Stop counting when the count alone passes the threshold. Sorted legs and a binary search, not all pairs of links. | `crossings()` in `layered.ts` compares all pairs in a rank gap. It is fast enough today (see below) |
| **Fit one node, not all** | Part D: 2 to 5 ms where a whole search takes 50 to 300. | `place: 'new'` |

Time for `flow` before and after, one random graph per size, same machine:

| Nodes | Before | Budget only | All of the above |
| --- | --- | --- | --- |
| 30 | about 500 ms | | 260 to 480 ms (25 and 40 nodes) |
| 60 | 1290 ms | 866 ms | 430 to 520 ms |
| 100 | 4773 ms | 967 ms | 390 to 420 ms |
| 160 | 28 s | 1.7 s | about 560 ms |
| 250 | | | about 720 ms |

The early exits changed no drawing in the tests except where two prices tied to the last float digit.

How many moves are enough (average crossings, 6 graphs per size):

| Moves | 8 nodes | 14 | 22 | 32 | Time at 32 |
| --- | --- | --- | --- | --- | --- |
| 1000 | 0.3 | 0.0 | 1.5 | 7.0 | |
| **4000** | 0.3 | 0.0 | 0.5 | 4.3 | 256 ms |
| 9000 | 0.3 | 0.0 | 0.7 | 4.3 | 340 ms |

**Not worth doing.** `layered` at 80 nodes and 115 links takes 4 ms and at 320 nodes 19 ms. Its all-pairs crossing count and the string
keys in `alignAndCompact` look improvable, but they do not matter at the sizes people draw.

**Tried and dropped.** Early exits without the length-first check gave the same drawings and no speed-up: measure before adding one. More
moves for big graphs (18 M instead of 9 M at 80 nodes) went from 67 to 57 crossings for twice the time.

## How it maps onto this repository

Read `.claude/rules/network.md` ("Layouts that place nodes"), `.claude/rules/public-api.md` and `packages/elicitjs/AGENTS.md` first.

| Part | Goes in | Notes |
| --- | --- | --- |
| Grid (A) | new `src/core/graph/grid.ts` | Pure. Boxes here are `{ cx, cy, hw, hh }` in px, links are index pairs. Work in `right` and turn with `frameOf`. |
| Sketch (B) | new `src/core/graph/sketch.ts` | Pure. Give it the side rule as a function, so `core/graph/` does not import `plot/`. |
| Search (A, C) | new `src/core/graph/readable.ts` | `readable(boxes, edges, { direction, gap, rankGap, labels, prefer, frames })` → centres. Starts come from `layered` and `tidyTree`. |
| Fit and drop (D, E) | new `src/core/graph/fitNode.ts` | `fitNodes(...)`, `tidyDrop(...)`. |
| The switch | `placeNetwork` in `src/core/graph/index.ts` | A new `algorithm: 'readable'` case. With `place: 'new'` and rows that keep their place, call `fitNodes`, not `anchored`. Keep the "bigger than the plot" and "keep the middle" code that follows. |
| Labels | `src/core/fit.ts`, the `labels:` line of the GRAPH pass | Passed only for `layered` and `force` today. Add the new algorithm. |
| The factory | `src/layout/index.ts`, next to `layered` | `pass: 'network'`, `structure: 'network'`, `needs: 'links'`. Check `prefer` with `oneOf`. |
| Types | `src/types.ts` (`ReadableLayoutOptions`), `src/api.ts` | Doc comments become the reference. |
| Vocabulary | `src/vocabulary.ts`: the option list and the `where: ROW` entry; `src/agent/catalog.ts` | Then `npm run gen:source` and `npm run gen:schema`. |
| Widgets | `flowchart`, `stateMachine`, `architecture`, `dataModel` | Later, and only with before/after pictures. `widgets/place.ts` lays compounds out with `layered`. |

**Containers.** Today GRAPH places the top-level rows only, and a link to a nested row is lifted to its container (`linkEdges`). The first
version should do the same: a container is one box. Passing `frames` so the search sees inside them is a second step, because it moves
nested rows and touches `placeNested`, `containers()` and the order places are applied in.

**Rules that must still hold**

- A layout of its own output moves nothing ("Seed every choice from the current drawing"). The search does not promise this. With
  `place: 'all'` it runs on every settle, so either add the current drawing as a start *and* skip the search when no link, size or row
  has changed, or key the result by its input. Decide this first: without it the diagram jumps on every commit.
- It runs on a commit or a release, never mid-stroke or in a preview.
- `locked` and `held` rows never move.
- Size: `npm run check:bundle`. DiaCode's grid, sketch, search and fit are about 970 lines with comments and types.

**Tests to write** (`test/graph-layout.test.js` has the pure and in-chart groups to copy)

- a → c, a → d, b → c, b → d has no crossings; the same graph through `layered` has one or more
- the same input gives the same centres, twice, and in another process
- `flow`: every link of an acyclic graph goes forward; `x ⇄ y` puts x before y
- no overlaps, and no container holds a stranger, over 50 random graphs
- 160 nodes end within a time that fails if the budget is removed (use a generous one, such as 8 s)
- `place: 'new'`: the new node is the only row that changes; it stands after its source; it is on nothing
- `tidyDrop`: 7 px off a row goes onto it; 60 px off stays; dropped on a node goes beside it; one undo takes back the drag and the tidy
- option checks: `test/allow-lists.test.js`, `test/option-values.test.js`

**Checks:** `npm run typecheck`, `npm run check:exports`, `npm test`, `npm run build:lib`, `npm run check:bundle`,
`npm run bench -- --diagrams`.

## Plan of work

Each step is useful alone and can be reviewed alone.

1. **Measure.** Score `layered` and DiaCode's output with `routeLinks` in this repository, on the diagrams in the docs. Go on only if the gap
   holds up.
2. **Fit one node** (D) behind `place: 'new'` of `layered`. It needs the sketch and the price, not the search, and helps every widget.
3. **Tidy a drop** (E).
4. **The search** (A to C) as `layout.network.readable`, containers as single boxes.
5. **Containers seen from inside.**
6. **Widgets**, one at a time, with pictures.

## Trade-offs

| Choice | For | Against |
| --- | --- | --- |
| Search over ranks | far fewer crossings and turns | 50 to 300 ms and not 1 ms; a small change to the graph may give a quite different drawing |
| `flow` as the default taste | reads from start to end | about as long as `layered`, or longer (up to 1.35 times as wide); wide panels suit it, narrow ones want `untangled` or `down` |
| Fit one node | keeps the drawing the reader knows, 2 to 5 ms | grows worse than a whole layout from about 20 nodes; needs an *Arrange* button |
| Tidy a drop | neat rows without a grid on screen | a node cannot be dropped 10 px off a line; the arrow keys can |
| A sketch, not the router | fast enough to price thousands of drawings | wrong wherever the two disagree, so keep them on the same side rule and test that |
| Budget in moves | same drawing on every machine | a slow phone waits longer. Consider a Web Worker, or `layered` first and the search after |

Past about 80 nodes the search has few moves to spend: at 100 nodes it had 125 crossings to 250 for DiaCode's `layered`. Better, but such a
diagram needs folding or splitting more than it needs a layout.

## Open questions

1. **Name.** `readable`? `search`? DiaCode shows people the tastes as *Flow*, *Untangled*, *Compact*, *Hub*. Note that `FlowLayoutOptions`
   is already the type of `layout.row` and `layout.column`, so `network.flow` would confuse.
2. **`place: 'all'` on every commit.** Which of the two answers above: skip when the graph is unchanged, or cache by input?
3. **Where does the drop tidy live?** An option on `edit.move` (`settle: 'tidy'`), an option of the layout, or an `authoring` helper.
4. **Page size.** 1240 × 720 suits a desktop window. ElicitJS knows the plot's own size: use that? It would make the drawing depend on
   the chart's width, so resizing could move nodes.
5. **Turned boxes, circles and shapes.** Use `boxBounds` for layout and obstacles, as the router does. The sketch's 14 px "level" rule
   has only been tried on rectangles.
6. **Undirected graphs.** `hub` and `web` ignore direction. Is one of them better than `force` for concept maps? Not tested.

## References

[1] S. Kirkpatrick, C. D. Gelatt, M. P. Vecchi. *Optimization by Simulated Annealing.* Science 220(4598), 671–680, 1983.
doi:[10.1126/science.220.4598.671](https://doi.org/10.1126/science.220.4598.671). The acceptance rule and cooling.

[2] R. Davidson, D. Harel. *Drawing Graphs Nicely Using Simulated Annealing.* ACM Transactions on Graphics 15(4), 301–331, 1996.
doi:[10.1145/234535.234538](https://doi.org/10.1145/234535.234538). Annealing a priced drawing, then a fine-tuning phase. Straight links,
nodes anywhere in the plane.

[3] H. C. Purchase. *Which Aesthetic Has the Greatest Effect on Human Understanding?* Graph Drawing (GD '97), LNCS 1353, 248–261, 1997.
doi:[10.1007/3-540-63938-1_67](https://doi.org/10.1007/3-540-63938-1_67). Fewer crossings matters most by far; fewer bends and symmetry
less; angles and orthogonality had no significant effect.

[4] S. Kieffer, T. Dwyer, K. Marriott, M. Wybrow. *HOLA: Human-like Orthogonal Network Layout.* IEEE Transactions on Visualization and
Computer Graphics 22(1), 349–358, 2016. doi:[10.1109/TVCG.2015.2467451](https://doi.org/10.1109/TVCG.2015.2467451). Learning from how
people lay diagrams out by hand. We take the aim, not the algorithm.

[5] K. Misue, P. Eades, W. Lai, K. Sugiyama. *Layout Adjustment and the Mental Map.* Journal of Visual Languages and Computing 6(2),
183–210, 1995. doi:[10.1006/jvlc.1995.1010](https://doi.org/10.1006/jvlc.1995.1010). Why the rest of the drawing should stay.

For the layouts it starts from and is compared with:

[6] K. Sugiyama, S. Tagawa, M. Toda. *Methods for Visual Understanding of Hierarchical System Structures.* IEEE Transactions on Systems,
Man, and Cybernetics 11(2), 109–125, 1981. doi:[10.1109/TSMC.1981.4308636](https://doi.org/10.1109/TSMC.1981.4308636)

[7] E. R. Gansner, E. Koutsofios, S. C. North, K.-P. Vo. *A Technique for Drawing Directed Graphs.* IEEE Transactions on Software
Engineering 19(3), 214–230, 1993. doi:[10.1109/32.221135](https://doi.org/10.1109/32.221135). Trading neighbours in a rank.

The seeded generator is mulberry32 by Tommy Ettinger (public domain).

**Source to port from** (DiaCode, `packages/core/src/layouts/`): `untangle.js` (search and price), `grid.js` (cells to pixels, containers),
`wires.js` (sketch, crossings), `ports.js` (sides), `fit.js` (one node, drop), `engines.js` (`TASTES`), and `../layout.js`
(`placeUnplaced`: when to fit and when to lay out the whole). The tests beside them are `untangle.test.js`, `fit.test.js` and `layout.test.js`.
