# CLAUDE.md

ElicitJS monorepo (npm workspaces). One lockfile at the root; run commands from the root.

- `packages/elicitjs` — the library, published to npm. Its design rules are in
  `packages/elicitjs/AGENTS.md` and `.claude/rules/`, scoped by path. It ships the `elicit`
  agent skill, `packages/elicitjs/skills/elicit/`, the one copy every route serves.
- `apps/docs` — the documentation site (Next.js) and the library's regression surface. Follow
  `apps/docs/STYLE.md` for any docs prose.
- The AG-UI and Vercel AI SDK example uses `apps/docs/public/useElicitAgent.js`. The live demo imports the same hook that readers download. Test both clients with `npm run verify:browser -- --only=/agents/co-authoring/ag-ui`.
- `packages/openui` — OpenUI Lang adapter for React 19. Run `npm test -w elicitjs-openui` and `npm run verify:browser -- --only=/agents/co-authoring/openui`.
- `packages/a2ui` — A2UI 1.0 React adapter. Test all live adapters with `npm run verify:browser -- --only=/agents`.
- `packages/json-render` — React adapter for json-render. Run `npm test -w elicitjs-json-render` with Playwright Chromium installed.
- `packages/mcp` — `elicitjs-mcp`, the MCP server, published to npm on its own. It depends on the
  library as the `elicitjs` workspace package (a semver range npm links in the workspace), serves
  the library's skill, and reads `apps/docs` to build its docs index. It also records the docs'
  `/agents/mcp` demos and tools reference from the running server into
  `apps/docs/app/agents/mcp/_demos/recorded.json`, from the steps in `scenarios.json` there.
  The guides under `/agents/co-authoring` cover host actions, json-render, A2UI and OpenUI.
  The docs' `/agents` section documents the Agent SDK and MCP server for its users; `packages/mcp/README.md` covers its
  source and tests; `packages/mcp/ROADMAP.md` tracks the agent UI generation roadmap.
- `brand/` — the lab's type system: the open-letter wordmarks and icons for the lab, Elicit.js
  and DiaCode, outlined from Raleway by `python3 brand/build.py` (needs fontTools). The script
  also writes the docs' `app/icon.svg` and `components/site/brand-marks.ts`; edit the letters in
  `build.py`, never those files. `brand/README.md` has the rules.
- `proposals/` — unified index (`proposals/README.md`) of design proposals, explorations,
  roadmaps, and deferred work across the monorepo.

The accessibility coverage matrix lives in `ACCESSIBILITY_ROADMAP.md`. Test the semantic view and descriptor controls with `npm test -- semantics`.

## Commands

Root scripts wrap the library's. The full chain before committing a structural change:

```bash
npm run typecheck && npm run check:exports && npm test && \
npm run build:lib && npm run check:bundle && \
npm run check:warnings && npm run verify:browser
```

- `npm run gen:source -w elicitjs` writes, from the interfaces in `src/types.ts`, the option keys and choices for `point`, `move` and `count` into `src/vocabulary.ts`, and the type of every option into `src/optionTypes.ts`, which the runtime checks option values against. Run it after changing an option's type. Typecheck and the library build reject stale output.
- `npm run typecheck` also counts the `any` types in `src/` against `scripts/any-count.json` and fails on a new one. After removing some, record it: `npm run check:any -w elicitjs -- --write`.
- `npm run build:lib` compiles the library's TypeScript to `packages/elicitjs/lib/`, which npm serves, and builds `dist/elicit.js`. In the repo `elicitjs` resolves to `src/*.ts`, so the docs, the MCP server and the adapters need no build. Contributors need Node 22.18 or later, which runs TypeScript as it is; users of the package need 20.11.
- `npm run check:release` packs the library and three React adapters, tests the co-authoring guides in isolated apps with Chromium and prints the directory containing the verified tarballs. It requires npm registry access.
- `npm run check:bundle` checks the built bundle and typechecks imports from the packed library under strict NodeNext and Bundler resolution (including `elicitjs/authoring` and `elicitjs/agent`).
- `npm run check:changed` — runs only the checks that cover the diff against `main`; `-- --dry` prints
  the plan. Use it for everyday changes instead of the full chain. On `main` it compares with what is
  pushed, and a library change runs every unit test.
- `npm run check:changed -- --full` — the full chain above. When the browser gates visit every route
  (`--full`, a core, mark, edit or docs shell change) they run on a production build of the docs
  (`apps/docs/.next-gate`, `next start`, warnings kept on), about 4x faster than `next dev` and safe
  beside a running `npm run dev`. That build has no React StrictMode double mount. Running
  `npm run check:warnings` or `verify:browser` directly still starts `next dev`.
- `npm run check:changed -- --browser` — the two browser gates on every route and nothing else, on
  that same production build. CI runs it in the `browser` job of `.github/workflows/ci.yml`.
- `npm run verify:browser -- --only=/marks/face,legend,edits` — part of the browser gate, by route,
  title word or spec file (`--list` shows the tests). `check:warnings` takes `--only` too. Both take
  `--base=http://localhost:3000` to use a running dev server, and `--workers=N`. They wait for each
  example card's `data-ready` (set by `apps/docs/components/ExampleLive.tsx`), not a fixed pause.
- The browser gate is Playwright Test: `packages/elicitjs/browser/*.spec.mjs`, one file for each
  area, run in parallel (about 35 s in full). `scripts/verify-browser.mjs` starts it and passes
  other arguments to Playwright (`--last-failed`, `--trace=on`, `--headed`). `check:changed` maps
  a library area to its spec files (`AREAS` in `scripts/check-changed.mjs`).
- `npm run dev` — docs dev server on port 3000.
- `npm run build:site` — the static export, `apps/docs/out/`. It ends with `apps/docs/scripts/gen-llms.mjs`,
  which writes `llms.txt`, `llms-full.txt` and a `<route>.md` per page from `lib/nav.ts` and each `page.mdx`.
- `node apps/docs/scripts/check-mdx.mjs <route> …` compiles a route's `page.mdx` and `api.tsx`
  without a dev server, and reports syntax errors (a broken MDX attribute fails every route).
- `npm run format:examples -w elicitjs-docs` formats every docs example and js/json fence in a
  `page.mdx` to the 56-character code pane (Prettier, one key per line in an object of options).
  Run it after writing an example; `check:changed` fails on an unformatted one.
- `npm run test:mcp` — the MCP's tests. `npm run build:mcp` rebuilds its docs index and `show`
  card, and records the docs' MCP demos; run it after a docs or library change the MCP should
  see, and after changing a demo scenario or what a tool says. `test:mcp` fails, in CI too,
  when a docs page or example changed and the index was not rebuilt, or when a demo scenario
  changed and was not recorded.
- `npm run bench:dataset -w elicitjs` measures history, listeners, predicate copies and selection in Node. Run before and after dataset changes on a quiet machine.
- `npm run bench -w elicitjs` — times one drag event (dispatch, constraints and a full render) on
  five charts in Chromium. `-- --save=name` keeps a run in `packages/elicitjs/.bench/` (not
  committed) and `-- --against=name` prints the change since it; `--profile --only=scatter` lists the
  functions that took most. Run it before and after a change to the engine's passes or a renderer.
  `-- --diagrams` times hover, drag, release, fold and easing on five large diagrams and hierarchies;
  add `--renderer=canvas` for the canvas and `--size=3` for three times the elements.
- Anything not wrapped at the root runs with `-w elicitjs`, `-w elicitjs-docs` or `-w elicitjs-mcp`.
  `npm run gen:schema -w elicitjs` and `gen:warnings` regenerate `spec.schema.json` and the skill's
  `references/warnings.md`; `npm test` fails when either is stale.

## Deploying the docs

A push to `main` that touches `apps/docs` or `packages/elicitjs` runs
`.github/workflows/deploy-pages.yml`, which builds the export and pushes it to the `gh-pages`
branch of `elicitjs/elicitjs.github.io`. The org site must live in that repo; it holds only
built output. Never edit it by hand.

## Rules

- **Docs prose follows `apps/docs/STYLE.md`.** Read it before writing any docs text: `page.mdx`,
  the prose fields of `api.tsx`, example titles, blurbs, `try` text and code comments, and copy
  in docs components. An agent rewriting a page follows its "Procedure for agents" and "Hard
  limits" sections step by step. When you hand docs writing to a subagent, tell it to read
  `STYLE.md` first and give it the routes it owns.
- The docs import the library through the `@elicit` alias to `packages/elicitjs/src`. A change to
  the public surface needs its docs page in the same commit.
- A package never imports another package's files by path; the docs' aliases are the exception:
  `@elicit`, and `@elicit-schema` to `packages/elicitjs/spec.schema.json`, which the playground's
  editor reads for its completions and checks.
- Update `CONTRIBUTING.md` and the two `AGENTS.md` files when a path, script or workflow changes.
