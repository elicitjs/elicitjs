# Contributing to ElicitJS

This file covers working on the library, the docs and the MCP server from a checkout. If you only want to *use*
ElicitJS, the [README](README.md) and the [documentation site](https://elicitjs.github.io/)
are the place to start.

## Repository layout

One repository, npm workspaces:

```
elicitjs/
├── packages/
│   ├── elicitjs/    the library, published to npm as `elicitjs`
│   ├── a2ui/        A2UI adapter (npm run verify:browser -- --only=/agents)
│   ├── json-render/ React adapter (npm test -w elicitjs-json-render with Playwright Chromium)
│   ├── openui/      OpenUI Lang adapter (npm test -w elicitjs-openui)
│   └── mcp/         the MCP server, `elicitjs-mcp` (published on its own)
├── apps/
│   └── docs/        the documentation site (Next.js), and the regression surface
├── brand/           the open-letter wordmarks, icons and type rules (see its README)
├── proposals/       unified index of design proposals, roadmaps and future ideas
└── package.json     workspaces + root scripts
```

The AG-UI and Vercel AI SDK example uses `apps/docs/public/useElicitAgent.js`. The live demo imports the same hook that readers download. Test both clients with `npm run verify:browser -- --only=/agents/co-authoring/ag-ui`.

The docs import the library through an `@elicit` → `packages/elicitjs/src` alias, so
they read your working tree directly: an edit to the library shows up in the docs on
save, with no build step and no `npm link`. The playground reads the spec's JSON Schema
the same way, through `@elicit-schema` → `packages/elicitjs/spec.schema.json`, so run
`npm run gen:schema -w elicitjs` and `npm run gen:api -w elicitjs-docs` after an API change
for its completions and hovers to follow. `gen:api` also rebuilds the playground's
example search from the docs' examples (`lib/playground/docs-examples.generated.json`), so
run it after adding or changing an example too. The two browser gates below drive the docs
the same way.

```bash
git clone https://github.com/elicitjs/elicitjs.git
cd elicitjs && npm install
```

There is one lockfile, at the root. Run every command below from the repo root.

## Everyday commands

```bash
npm run dev            # the docs site, live → http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Serve the docs site (live examples) |
| `npm run build:lib` | Compile the library to `packages/elicitjs/lib/` (JavaScript and declarations) and bundle it as `dist/elicit.js` |
| `npm run build:site` | Build the static docs export → `apps/docs/out/`, with `llms.txt`, `llms-full.txt` and a `.md` per page |
| `npm run typecheck` | `tsc --noEmit` over the library, including that each export matches its declaration in `src/api.ts` |
| `npm test` | Unit tests (vitest): dispatch, option validation, the vocabulary gates, a jsdom smoke round-trip |
| `npm run check:exports` | Gate: the runtime surface, `src/api.ts` and `src/vocabulary.ts` agree in both directions |
| `npm run check:bundle` | Gate: the built bundle still carries its `[elicit]` diagnostics and ships in the tarball. Strict TypeScript consumers check all three code entry points from the tarball under NodeNext and Bundler resolution. |
| `npm run verify:browser` | Regression gate: real Chromium driving gestures over the docs |
| `npm run check:warnings` | Regression gate: zero `[elicit]` warnings on every docs route |
| `npm run check:changed` | Run only the checks that cover what changed since `main` (see below) |
| `npm run test:mcp` | The MCP server's tests |
| `npm run bench -w elicitjs` | Time a drag across five charts in Chromium (see below) |
| `npm run build:mcp` | Rebuild the MCP's `ask_with_visual` card and its docs index, and record the docs' MCP demos (see [The MCP server](#the-mcp-server)) |
| `node apps/docs/scripts/check-mdx.mjs <route> …` | Compile a route's `page.mdx` and `api.tsx` without a dev server, to catch syntax errors before a docs gate runs. |
| `npm run format:examples -w elicitjs-docs` | Format the docs' example code (`_examples/*.example.txt` and the js/json fences in each `page.mdx`) to the 56-character code pane: Prettier, one key per line in an object of options, one data row per line. `check:changed` runs it with `--check` when an example or page changed. |

Library-only scripts (`gen:source`, `gen:schema`, `gen:warnings`, …) run in the package:
`npm run gen:schema -w elicitjs`. The MCP's run with `-w elicitjs-mcp`.

## TypeScript

The library is written in TypeScript, in `packages/elicitjs/src`. You need Node 22.18 or
later to work on it: Node runs the source by erasing its types, so the tests, the docs and
the MCP server never wait for a build. Three rules keep that working, and the compiler
checks each one:

- An import names the file with its extension: `import { warn } from '../core/dev.ts'`.
- An import of a type says so: `import type { Mark } from '../types.ts'`.
- Only syntax that can be erased: no `enum`, no `namespace` with code, no parameter
  properties.

`src/api.ts` declares the public API and `src/types.ts` its option types. They are what a
user's editor shows. `src/api.check.ts` makes the compiler compare every export with its
declaration, so a factory that stops matching fails `npm run typecheck`. Add a line there
for a new top-level export.

Users get JavaScript. `npm run build:lib` compiles `src/` to `lib/`, and `npm pack` points
the packed `package.json` at `lib/` (`scripts/pack-manifest.mjs`). Publish the tarball, not
the folder: `npm publish` on the folder reads the repo's `package.json`, whose entry points
are the TypeScript files.

`gen:source` reads the properties declared directly on `PointOptions`, `MoveOptions`
and `CountOptions` in `src/types.ts` and the string choices for `shape`, `mode`
and `strategy`, and writes the marked block in `src/vocabulary.ts`. It also writes
`src/optionTypes.ts`, the type of every option, which `src/core/optionValues.ts` checks
option values against at run time. After changing an option's type run it, then
`npm run gen:schema -w elicitjs`. Both typecheck and the build reject stale output.

The number of `any` types in `src/` only falls. `npm run typecheck` counts them against
`packages/elicitjs/scripts/any-count.json`: a new one fails, and after removing some, record
the lower count with `npm run check:any -w elicitjs -- --write` (`--list` prints the count of
each file). The shapes the engine's modules share are in `src/core/engine/types.ts`.

`gen:schema` writes `packages/elicitjs/spec.schema.json`, the JSON Schema of a JSON spec, from the
keyword and option tables and the declared types. `gen:warnings` writes the skill's
`references/warnings.md` from the warning codes in `src/core/dev.ts`. `npm test` fails when either
file is stale, so run them after changing an option, a type or a warning code.

## The gates

There is no separate hand-written integration suite: **the documentation is the
regression surface.** Every example on every docs page is a real spec, so an
example that stops behaving is a library bug, and both browser gates read the docs
rather than fixtures.

Run all of them before committing a structural change:

```bash
npm run typecheck && npm run check:exports && npm test && \
npm run build:lib && npm run check:bundle && \
npm run check:warnings && npm run verify:browser
```

`npm run check:changed -- --full` runs that same chain, with the browser gates on a
production build of the docs: about three minutes, against over twenty on `next dev`,
which compiles each route on its first visit. For everyday changes, run only what
covers the change:

```bash
npm run check:changed              # plan from the diff against main, then run it
npm run check:changed -- --dry     # print the plan only
npm run check:changed -- --full    # the full chain
npm run check:changed -- --browser # the two browser gates on every route, nothing else
```

CI runs the `--browser` form in its `browser` job on every push and pull request, beside
the jobs for the library's other gates, the docs export and the MCP's tests.

It reads every file changed since the branch left `main` (commits, edits, new and
deleted files). On `main` itself it compares with what is pushed.

| What changed | What runs |
|---|---|
| `src/core/`, `src/plot/`, `src/edit/`, `src/constraints/`, `src/renderers/`, `src/index.ts`, `vocabulary.ts` | typecheck, `check:exports`, every unit test, both browser gates in full: a change there can break any chart |
| `src/widgets/`, `src/ui/`, `src/looks/`, `src/layout/`, `src/guides/`, `src/elements/`, `src/json/` | the same three checks, then the spec files of the browser gate for that area, and `check:warnings` on the routes they open (everywhere for `src/json/`) |
| a docs page (`apps/docs/app/marks/bar/…`) | `check:warnings` on that route and the browser tests that open it |
| the docs shell (`components/`, `lib/`, styles, config) | both browser gates in full |
| a spec file of the browser gate (`browser/edits.spec.mjs`) | that file |
| the rest of the browser gate (`browser/kit.mjs`, its scripts) | both browser gates in full |
| the MCP (`packages/mcp/`, not its `*.md`) | the MCP's unit tests |
| the root `package.json` or the lockfile | the full chain and the MCP's unit tests |
| the library's `package.json`, `tsconfig.json`, vite or vitest config, `scripts/gen-source.mjs`, `scripts/check-bundle.mjs`, `spec.schema.json` | typecheck, `check:exports`, every unit test, the build and `check:bundle` (the schema also runs both browser gates on `/playground`) |
| prose (`*.md`), workflows, anything else | nothing |

The table from a library area to its spec files is `AREAS` in `scripts/check-changed.mjs`.

The browser gates share one docs server. When they visit every route or more than a
dozen (`--full`, the core, the docs shell) it is a production build in `apps/docs/.next-gate`,
served with `next start`; it never touches `.next`, so your `npm run dev` can keep
running. The build keeps `[elicit]` warnings on (`NEXT_PUBLIC_ELICIT_WARNINGS=1`), and
`check:warnings` provokes one warning to prove it. A production build has no React
StrictMode double mount, so a bug that shows only on a remount needs a dev server.
For a few routes the gates use your `npm run dev` if it is running in `apps/docs`,
otherwise a `next dev` started for the run. `npm run check:warnings` and
`npm run verify:browser` run directly also start `next dev`.

Both gates also run by hand on a part of the docs:

```bash
npm run verify:browser -- --list                  # every test, its spec file and the routes it opens
npm run verify:browser -- --only=/marks/face,legend,edits   # by route (and routes under it), title word or spec file
npm run check:warnings -- --only=/editing
npm run verify:browser -- --base=http://localhost:3000   # use your running dev server
npm run verify:browser -- --base=http://localhost:3000 --last-failed --trace=on   # the failed tests again, with a trace
```

The gates open a route and wait until every example card on it carries `data-ready`
(`apps/docs/components/ExampleLive.tsx` sets it once the card's charts have drawn their
first frame, and drops it while a rebuild is pending). `check:warnings` visits routes on
four pages at once; `--workers=N` changes that for either gate.

`verify:browser` drives real pointer events over real layout. The unit tests drive the
same drivers in jsdom, so what a gesture writes is tested there; the browser gate keeps one
real-page check for each kind of gesture and what only a browser shows.
On `next dev` it is also mildly flaky through no fault of the library: Next compiles
routes on demand, and a prefetch that races a compile can 404 or time out. **A red test
on a dev server is often noise; run it again with `--last-failed` before investigating.**

### The browser gate

`verify:browser` is Playwright Test over the docs app. The tests are in
`packages/elicitjs/browser/`, one spec file for each area:

| File | What it covers |
|---|---|
| `routes` | one test for each docs route: every example on it evaluates |
| `site` | the landing page and site shell, the intro walkthrough, the playground, responsive sizing |
| `marks`, `glyphs`, `stacks` | marks and scales; the face and composites; stacks and arcs |
| `edits` | gestures, locks, keyboard and visible focus, undo, external controls, probe, selection, shared datasets |
| `guides`, `legends` | guides, constraints and effects; legends |
| `network`, `hierarchy` | networks; hierarchies and layouts |
| `diagrams` | the Diagrams page: link ends, crossings and labels, and one gesture on each diagram |
| `widgets`, `ui`, `renderers` | widgets; the UI layer; canvas, looks and themes |
| `touch` | a phone-sized page driven by a finger: drags, taps, a tip, scrolling past a chart |

- A test opens its own route on its own page, so the tests run side by side, in any
  order. The whole gate takes about 35 seconds on the production build.
- `browser/kit.mjs` has what a test uses: `test`, `open(route, selector)`,
  `check(name, condition, detail)` and the gesture helpers (`dragPath`, `settled`,
  `data`, …). A failed `check` fails the test and the test runs on, so one run reports
  every broken check. A page error or a failed request fails the test that caused it.
- The last line of a run counts the checks as well as the tests. If a change drops
  checks, the count shows it.
- `scripts/verify-browser.mjs` starts the run. It turns `--only`, `--base` and `--json`
  into what Playwright takes, and passes every other argument on (`--workers`,
  `--last-failed`, `--trace=on`, `--headed`, `-g`).
- Add a browser check only for what jsdom cannot see: where something lands (measured
  boxes, text width, an overlay's placement, clipping), CSS (hover, opacity,
  `:focus-visible`, the popover layer), scrolling, the order of real pointer and touch
  events, motion over real frames. What a gesture writes to the data, the scene the
  engine builds and the warnings go in a unit test. Each kind of gesture keeps one check
  on a real page.
- To add a check, find the test for that route (`--list`) and add a `check(…)`. A new
  test is `test('Title', async ({ page }) => { await open('/route', '#id .chart svg'); … })`.
  Write a title as a plain string: `--only` and `check:changed` read it from the file.

### Writing a unit test

Unit tests are `packages/elicitjs/test/*.test.js`, one file for each feature:
`bar.test.js`, `edit-move.test.js`, `constraint-maintainSum.test.js`, `legend.test.js`. Put a
test in the file for the feature it tests, or start that file; never a file named for a review
round or a list of bugs. A file that mounts a chart starts with `// @vitest-environment jsdom`.
`test/helpers.js` has what most files need:

- `mount(spec)` makes a chart and puts it on the page. `attach(chart)` puts a chart you
  made on the page. Either way the chart is destroyed when the test ends.
- `tick()` waits for the chart's next draw. `wait(ms)` lets time pass: at once when the test
  has faked `setTimeout` (`vi.useFakeTimers`), so a linger or a throttle costs nothing.
- `captureWarnings(fn)` returns the console lines `fn` made. Await it when `fn` is async.

The files of a worker share one jsdom page and one copy of the library
(`isolate: false` in `vitest.config.js`), which is why the suite takes about 7 seconds
and not 22. So a test must leave nothing behind:

- `test/setup.js` empties the page and destroys mounted charts after every test, and
  turns warnings back on before every file.
- Put a chart on the page with `mount` or `attach`, never with
  `document.body.appendChild`, so that it is destroyed.
- A file that registers a driver takes it out again in `afterAll`, as
  `test/drivers.test.js` does. A design, an icon or a JSON function cannot be taken out,
  so give it a name no other test uses (`test-pill`).

To check that a new file depends on no other, run the suite in one worker in a
shuffled order: `npx vitest run --maxWorkers=1 --sequence.shuffle.files`.

`npm run test:coverage -w elicitjs` runs the suite with coverage and writes
`packages/elicitjs/coverage/index.html`. Before you delete or move a test, run it and compare:
the line and branch counts of every source file should not go down.

### The benchmark

`npm run bench:dataset -w elicitjs` runs the dataset alone in Node at 1,000 and
4,000 rows. It reports median milliseconds for five trials after a warmup. Each
trial checks committed data, undo grouping, listener counts or selected row
identities outside the timed calls. Compare the same script on both revisions
when changing history, selection or callbacks. There are no timing thresholds.

`npm run bench -w elicitjs` mounts five charts in Chromium (a 200-point line, a 500-point
scatter, a 100-node force network, a map with a 10,000-vertex basemap, three charts on one
dataset), drags across each and prints the mean time of one drag event: dispatch,
constraints and a full render. It is not a gate. Run it before and after a change meant to
make a frame cheaper:

```bash
npm run bench -w elicitjs -- --save=before       # keep this run (packages/elicitjs/.bench/, not committed)
npm run bench -w elicitjs -- --against=before    # print the change since it
npm run bench -w elicitjs -- --profile --only=scatter   # the functions that took most
npm run bench -w elicitjs -- --layout            # count the browser's style and layout too
npm run bench -w elicitjs -- --jsdom             # in node, no browser
npm run bench -w elicitjs -- --diagrams          # five large diagrams and hierarchies, by gesture
npm run bench -w elicitjs -- --diagrams --renderer=canvas --size=3   # on canvas, three times the elements
```

Times move a few percent between runs, so compare runs made on a quiet machine. A scenario
whose drag changes no data fails the run.

`packages/elicitjs/CLAUDE.md` and the path-scoped rules in `.claude/rules/` hold the design invariants
this codebase is expected to preserve. Read them, `packages/elicitjs/ARCHITECTURE.md` and
`packages/elicitjs/MARK_CONTRACTS.md` before changing anything structural.

## The MCP server

`packages/mcp` is `elicitjs-mcp`, an MCP server that lets an assistant show ElicitJS charts to a person,
look up the grammar and docs, and check, answer and render a spec. The docs' `/agents/mcp` section documents it for users;
its [README](packages/mcp/README.md) covers the source and tests; [packages/mcp/ROADMAP.md](packages/mcp/ROADMAP.md) tracks the agent UI generation roadmap.

It depends on the library as the `elicitjs` workspace package, so it runs your working tree.
Two of its files are built from the rest of the repo and committed:

- `assets/docs-index.json` (and `assets/vancouver.js`), read from `apps/docs`: every page,
  every example and its JSON form, and the library's README, ARCHITECTURE and MARK_CONTRACTS.
- `assets/view.html`, the `ask_with_visual` card, which bundles the library.

It also writes one file into the docs: `apps/docs/app/agents/mcp/_demos/recorded.json`. The docs'
`/agents/mcp` pages step through conversations listed in `scenarios.json` beside it, and
`scripts/record-demos.js` runs each step against the server and records the inputs and
results, with each tool's inputs for the tools reference.

`npm run build:mcp` rebuilds all three. Run it when a docs or library change should reach the
server, or when a demo scenario or what a tool says changes; `npm run test:mcp` fails when the
index no longer matches the docs pages and examples (it compares a hash of their text, so it
also fails in CI), when a demo scenario changed without a new recording, or when a docs
example no longer runs headlessly. The card test runs only when Playwright's Chromium
is installed (`npx playwright install chromium`). CI runs `test:mcp` without Chromium.

The server runs in one of three modes, `chat`, `build` or `all` (`ELICITJS_MCP_MODE`); each has its own tools,
instructions and server name, and `test/server.test.js` holds each to its token budget.
The server instructions list the widgets with their options, read at start-up from the
library's `authoring.WIDGET_OPTIONS` and `types.ts`, so a widget change needs no rebuild.
The guide is the `elicit` skill in `packages/elicitjs/skills/elicit/`. It ships in the library's
npm package, so an agent reads the copy that matches the installed version; the MCP serves the
same folder through the Skills extension and through the `elicitjs_docs` tool. `test/server.test.js` fails when the tool definitions,
the instructions or a skill file grow past a set size: every token there is paid on every turn.

## Publishing the library

```bash
cd packages/elicitjs
npm version prerelease --preid alpha     # 0.1.0-alpha.N → alpha.N+1
npm publish --tag alpha                  # publishConfig.tag is not honoured; pass it
git push && git push --tags
```

`prepublishOnly` checks that `spec.schema.json` and the skill's `warnings.md` are current, then
runs `build:lib`, so `dist/` is always rebuilt from the committed source. Check the publish output says **`with tag alpha`**. Add a line to `CHANGELOG.md`
before `npm version`.

Two things that shipped as real mistakes and are worth guarding against:

- **Run `npm publish` from `packages/elicitjs`.** Publishing from the repo root or
  a scratch directory publishes *that* directory (the root is private, so npm refuses). Use a subshell (`(cd /tmp/x && npm i …)`)
  or `npm --prefix`, so your shell never leaves the repo.
- **npm only refreshes the package page on publish.** A README fix does not reach
  npmjs.com until the next version goes out.

### Publishing the library and React adapters together

Update the versions, adapter peer ranges, changelog and lockfile first. Run
`npm run check:release` at the repository root with Chromium installed and access
to the npm registry. It runs the library prepublish checks, packs all four
packages and runs the co-authoring examples in isolated React apps. OpenUI uses
React 19. The other examples run on React 18 and 19.

The last line gives the directory of verified tarballs. From the root, run
`npm publish /absolute/path/to/package.tgz --tag alpha --access public` for the
library first, then for each adapter being released. Use the exact tarball
paths from that directory. Check each version with `npm view <name>@alpha version`.
The MCP server has a separate release.

## Publishing the MCP server

```bash
cd packages/mcp
npm version prerelease --preid alpha     # 0.1.0-alpha.N → alpha.N+1
npm publish --tag alpha
```

`prepublishOnly` rebuilds the card, the docs index and the recorded demos from the monorepo, so publish from
here. Its `elicitjs` dependency is a range (`^0.7.0-alpha.2`): when the library's minor
version moves, raise the range in the same commit, or npm stops linking the workspace and
installs the published library instead. Publish the library first when the server needs
its new version.

## Publishing the documentation

A push to `main` that touches `apps/docs/` or `packages/elicitjs/` builds the site in
GitHub Actions (`.github/workflows/deploy-pages.yml`) and pushes the export to the
`gh-pages` branch of `elicitjs/elicitjs.github.io`, which GitHub Pages serves at
<https://elicitjs.github.io/>. GitHub only serves an org site from a repo with that
name, which is why the output goes there. The workflow's header lists the one-time
setup (deploy key and Pages source). Nothing built is committed here, and there is
no deploy command to run.

```bash
npm run build:site && npx serve apps/docs/out    # preview exactly what would ship
```

`https://elicitjs.github.io/DEPLOY.json` names the commit the live build came from.

The build also writes the docs as Markdown for coding agents (`apps/docs/scripts/gen-llms.mjs`):
`/llms.txt` lists every page in sidebar order, `/llms-full.txt` holds them all, and each page has a
`<route>.md` with its prose, example code and API reference. A new page needs its entry in
`apps/docs/lib/nav.ts` to appear there; the script warns about a `page.mdx` the nav leaves out.
`npm run gen:llms -w elicitjs-docs` rewrites them into an existing `out/`.
