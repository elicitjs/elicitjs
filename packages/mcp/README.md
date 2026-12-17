# elicitjs-mcp

An [MCP](https://modelcontextprotocol.io) server for writing [ElicitJS](https://elicitjs.github.io) charts. An assistant connected to it can put a chart in front of a person and read their answer, look up the grammar and the docs, and test a spec the way a person would answer it.

Specs are JSON, as `compile()` takes them. The local server also runs JavaScript in the dialect of the docs examples.

| Tool | What it does |
|---|---|
| `ask_with_visual` | Puts the chart in front of the person as an MCP App card. It checks the spec first and draws nothing if there is something to fix. The result names the chart's `chartId`. With `chartId`, draws that chart again with its current rows. `display` asks the host for `inline`, `fullscreen` or `pip`. |
| `read_chart` | The chart as it is now: who changed it last, what changed from the seed, and all its rows. Without `chartId`, lists the newest 10 charts. |
| `update_chart` | Writes all of a chart's rows, with the `rev` that `read_chart` gave; the card on screen picks them up. A write made on an older `rev` is refused and returns the current rows. Also takes `display`. |
| `elicitjs_docs` | Reads anything by name, one string or a list of up to six: `guide`, a guide reference (`steps`, `expressions`, `code`), a namespace (`widgets`), a keyword or type (`barY`, `FieldSchema`), a docs id (`index`, `marks/line`, `example:…`), or words to search. A docs page over 6,000 characters prints its opening and its sections by id (`ui#parts`); `#full` prints a page or an example whole. |
| `check_spec` | Builds the chart headlessly. Lists what to fix (errors and `[elicit]` warnings) and the edit names, grouped by the step that runs each. With `steps`, answers it and reports what each step changed and the final rows. With `render`, also returns a PNG from headless Chromium or SVG from jsdom. |
| `export_html` | Writes a page with the chart, in the system's light or dark mode, a live view of its rows and Undo/Redo/Copy JSON, carrying the library so it opens from disk. `library: "file"` writes a short page that mounts the spec, to edit in place, plus `elicitjs.js`, a classic script that sets `window.elicitjs`, for your own page to load with `<script src>`. Local server only. |

### Modes

One server, three jobs. `ELICITJS_MCP_MODE` picks the tools, the instructions and the name a host lists:

| Mode | Server name | Tools | For |
|---|---|---|---|
| `chat` | `elicitjs` | `ask_with_visual`, `read_chart`, `update_chart`, `elicitjs_docs` | asking the person in a chat host (Claude Desktop, claude.ai). Specs are JSON only. |
| `build` | `elicitjs-build` | `elicitjs_docs`, `check_spec`, `export_html` | an agent writing ElicitJS into an app (Claude Code, Cursor). The instructions point to `references/build.md`: install, mount, read and save the answer, and what JavaScript adds. |
| `all` (default) | `elicitjs` | all six | development and testing. |

`chat` and `all` also register `card_sync`, the card's own tool. It is app-only (`_meta.ui.visibility: ["app"]`), so a host keeps it from the model.

Configure one entry per job; both run the same `src/cli.js`. `ELICITJS_MCP_TOOLS=chat`, the earlier spelling, still means `chat`.

### What the assistant reads

The server keeps what every turn carries small: short tool definitions and the server instructions. The `ask_with_visual` description says when to reach for it in the words a person uses (rate, rank, split a budget, draw a trend, drop pins, add to a diagram). The instructions first help the model choose by the shape of the answer: a question widget for one value, choice, rating, range or split; a board widget for something the person builds; marks for anything else. They list the question widgets with what each asks and its options, which come from the library's `authoring.WIDGET_OPTIONS` and `types.d.ts`, so a widget question is one `ask_with_visual` call. They name each board widget only by its purpose: `elicitjs_docs("<name>")` gives its data, the tables its answer comes back as (read from the spec the widget builds) and an example. A board costs about 10 tokens a turn, not 30 to 50, so the list can grow. Only the purposes and the boards' short data shapes in `src/recipes.js` are hand-written.

The rest is the `elicit` skill: a short `SKILL.md` and reference files. It ships inside the library's npm package, `elicitjs/skills/elicit/`, so it always matches the library version the tools run. That folder is the only copy. A coding agent without this server reads it from `node_modules`; this server serves it three ways:
- the [MCP Skills extension](https://modelcontextprotocol.io/seps/2640-skills-extension) (`io.modelcontextprotocol/skills`), as `skill://elicitjs/elicit/SKILL.md`. A host that supports it shows the model only the skill's name and description, and loads the files when the model needs them;
- `elicitjs_docs("guide")` for `SKILL.md`, and a reference by its name (`elicitjs_docs("steps")`), for hosts without the extension;
- the prompts `author_elicit_chart` ("Ask with ElicitJS", or the build loop on the full server) and `design_elicitation` ("Design a new way to ask"), which loads `references/principles.md`, `design.md` and `glyphs.md` to invent a technique or glyph from existing marks and gestures, in JSON only.

`references/asking.md` (`elicitjs_docs("asking")`) is how to ask well: the technique for each shape of answer, the words on the card, when to seed a value and when to start neutral, and a checklist. The instructions point to it in one line.

Every docs page is also a resource, `elicitjs://docs/<page>`.

The server speaks MCP 2026-07-28 and answers 2025-era clients too (`serveStdio` from SDK v2).

## Documentation

The docs site has a section for the server, with demos that step through conversations recorded from it:

- [Overview](https://elicitjs.github.io/agents/mcp) and [example chats](https://elicitjs.github.io/agents/mcp/examples) show how to ask a question and read the answer.
- [Setup](https://elicitjs.github.io/agents/mcp/setup) and [configuration](https://elicitjs.github.io/agents/mcp/configuration) cover each client's configuration, the modes, the environment variables and troubleshooting.
- [Asking in a chat](https://elicitjs.github.io/agents/mcp/chat) and [updating a card](https://elicitjs.github.io/agents/mcp/updates) cover the card, the Submit message and context readback, `update_chart` and `rev`, the card checks, display modes and where charts are kept.
- [Building with an agent](https://elicitjs.github.io/agents/mcp/build) and [exporting a chart](https://elicitjs.github.io/agents/mcp/export) cover the `check_spec` loop, `specId` patches, steps, rendering, `export_html`, the code dialect and its security.
- [Chat tools](https://elicitjs.github.io/agents/mcp/tools) and [build tools](https://elicitjs.github.io/agents/mcp/build-tools) list every tool's inputs, the prompts and the resources.

## Install

Node 20.11 or later. A client starts the server with `npx -y elicitjs-mcp`. For PNG rendering, also run `npx playwright install chromium` once.

**Claude Code** (`build` mode):

```bash
claude mcp add elicitjs-build --scope user -e ELICITJS_MCP_MODE=build -- npx -y elicitjs-mcp
```

**Claude Desktop** (`chat` mode), in `claude_desktop_config.json`:

```json
{ "mcpServers": { "elicitjs": { "command": "npx", "args": ["-y", "elicitjs-mcp"], "env": { "ELICITJS_MCP_MODE": "chat" } } } }
```

`npx -y elicitjs-mcp setup [folder]` points a project's coding agents at the skill: it writes a block between `<!-- elicitjs:start -->` and `<!-- elicitjs:end -->` into the project's `AGENTS.md` (and its `CLAUDE.md`, when that file does not already read `AGENTS.md`).

To run your own checkout instead of the npm package, replace `npx -y elicitjs-mcp` with `node <repo>/packages/mcp/src/cli.js`. `npm run inspect -w elicitjs-mcp` opens the MCP Inspector.

## Security

`code` runs JavaScript on your machine with your privileges, as a local script would. A 5-second timeout stops an accidental infinite loop; it isn't a sandbox. `createServer({ local: false })` builds a server with no `code` input and no tool that writes a file.

## Development

```
src/
  cli.js        stdio entry point (serveStdio: MCP 2026-07-28 and 2025-era clients), and `setup`
  setup.js      `elicitjs-mcp setup`: the AGENTS.md block that points at the skill
  server.js     createServer(): tools, instructions, the skills catalog, resources, prompt
  tools/        ask_with_visual (show.js), elicitjs_docs (lookup.js), check_spec and export_html (spec.js), shared input
  recipes.js    the widget lines in the instructions, and a board's data and answer tables, from the library
  runtime.js    headless jsdom runtime: run a spec, record its JSON, summarise, simulate
  catalog.js    the grammar from the library's NAMESPACES, vocabulary tables and .d.ts files
  docs.js       search and read over assets/docs-index.json
  report.js     the "Fix" / "Noted" report
  design.js     how a card asks: seeds against the card's sum, width, empty choice lists, the words on it
  skill.js      the elicit skill (elicitjs/skills/elicit): SKILL.md and its references
  scope.js      the bare-name scope of the code dialect, shared with exported pages
  html.js       standalone page and the esbuild library bundle
  browser.js    Playwright screenshots
ui/             the ask_with_visual card: view.html, src/main.js, src/readback.js
scripts/build-docs-index.js
scripts/record-demos.js   the docs' MCP demos and tools reference, recorded from this server
assets/         docs-index.json and the vancouver sample (built from apps/docs), and view.html (the built card)
```

Nothing here lists the grammar by hand. The catalogue walks the library's `authoring.NAMESPACES` and its vocabulary and `SPEC_*` tables, so a new keyword or option appears with no change to the server. `test/catalog.test.js` fails if a keyword is missing.

Commands below run from the monorepo root. `npm run build:mcp` rebuilds the built assets and the docs' recorded demos.

After the docs change, run `npm run build:docs-index -w elicitjs-mcp`. It reads `apps/docs` (or the path you pass) and records each example's JSON form by running it. `test/docs.test.js` fails when the index does not match the docs pages and examples (by a hash of their text), when a docs example no longer runs, or when an example loses its JSON form.

The docs' `/agents/mcp` pages step through conversations that `scripts/record-demos.js` runs against this server. The steps are in `apps/docs/app/agents/mcp/_demos/scenarios.json`: a message, a tool call, or something the person does on the card (a drag, Submit, Undo, a poll), which the script plays the way `ui/src/main.js` does. The script writes every input and result, each tool's input schema and the tools of each mode to `recorded.json` beside the scenarios. Run `npm run build:mcp` after changing a scenario or what a tool says. `test/demos.test.js` fails when the scenarios changed without a new recording, and `node scripts/record-demos.js --check` fails when anything the server says has changed.

`test/server.test.js` holds a token budget: it fails when the tool definitions, the instructions or a skill file pass a set size. Raise a limit only on purpose; the first two are paid on every turn. `test/protocol.test.js` starts `src/cli.js` and connects as a 2026-07-28 client and as a 2025-era one.

`test/card.test.js` runs the card in Chromium under a host built on ext-apps' `AppBridge`, which passes the card's calls to the real server: it drags a bar and checks the readback the assistant receives and the rows `read_chart` returns, presses Submit and checks the message, writes rows with `update_chart` and checks the card shows them and Undo takes them back, asks for fullscreen and pip from the card and from the assistant, draws a chart again by `chartId`, and switches the host from dark to light after a drag and checks the bars kept their heights. It skips when Chromium is not installed.
