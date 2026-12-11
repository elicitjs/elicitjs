# elicitjs-mcp

An [MCP](https://modelcontextprotocol.io) server for writing [ElicitJS](https://elicitjs.github.io) charts. An assistant connected to it can put a chart in front of a person and read their answer, look up the grammar and the docs, and test a spec the way a person would answer it.

Specs are JSON, as `compile()` takes them. The local server also runs JavaScript in the dialect of the docs examples.

| Tool | What it does |
|---|---|
| `ask_with_visual` | Puts the chart in front of the person as an MCP App card. It checks the spec first and draws nothing if there is something to fix. The result names the chart's `chartId`. With `chartId`, draws that chart again with its current rows. `display` asks the host for `inline`, `fullscreen` or `pip`. |
| `read_chart` | The chart as it is now: who changed it last, what changed from the seed, and all its rows. Without `chartId`, lists the newest 10 charts. |
| `update_chart` | Writes all of a chart's rows, with the `rev` that `read_chart` gave; the card on screen picks them up. A write made on an older `rev` is refused and returns the current rows. Also takes `display`. |
| `elicitjs_docs` | Reads anything by one string: `guide`, a guide reference (`steps`, `expressions`, `code`), a namespace (`widgets`), a keyword or type (`barY`, `FieldSchema`), a docs id (`index`, `marks/line`, `example:…`), or words to search. |
| `check_spec` | Builds the chart headlessly. Lists what to fix (errors and `[elicit]` warnings) and the edit names. With `steps`, answers it and reports what each step changed and the final rows. With `render`, also returns a PNG from headless Chromium or SVG from jsdom. |
| `export_html` | Writes a page with the chart, in the system's light or dark mode, a live view of its rows and Undo/Redo/Copy JSON, carrying the library so it opens from disk. `library: "file"` writes a small page plus `elicitjs.js`, a classic script that sets `window.elicitjs`, for your own page to load with `<script src>`. Local server only. |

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

## Requirements

- Node 20.11 or later.
- The library comes as the `elicitjs` dependency. In the [ElicitJS monorepo](../../README.md), npm links the workspace package beside this one, so the tools run what you are editing.
- Optional: Playwright's Chromium, for PNG rendering. Everything else works without it.

## Install

From npm, a client starts the server with `npx -y elicitjs-mcp`; the configurations below do that. For PNG rendering, also run `npx playwright install chromium` once.

`npx -y elicitjs-mcp setup [folder]` points a project's coding agents at the skill. It writes a short block into the project's `AGENTS.md` (and into its `CLAUDE.md`, when that file does not already read `AGENTS.md`) telling them to read `node_modules/elicitjs/skills/elicit/SKILL.md` before changing ElicitJS code. The block sits between `<!-- elicitjs:start -->` and `<!-- elicitjs:end -->`, so running it again refreshes the block and leaves the rest of the file alone.

To work on the server, from the root of the monorepo:

```bash
npm install
npx playwright install chromium   # only for PNG rendering
npm run test:mcp
```

## Connect a client

To run your own checkout instead of the npm package, replace `npx -y elicitjs-mcp` with `node <repo>/packages/mcp/src/cli.js`.

**Claude Code**

```bash
claude mcp add elicitjs-build --scope user -e ELICITJS_MCP_MODE=build -- npx -y elicitjs-mcp
```

Leave out `-e ELICITJS_MCP_MODE=build` for every tool (`all`).

The prompt becomes a slash command: `/mcp__elicitjs-build__author_elicit_chart a forecast of unemployment for 2024–2030, drawn as a line`.

**Claude Desktop.** Add this to `claude_desktop_config.json`, then restart the app. Claude Desktop starts servers from `/`, so set `ELICITJS_MCP_OUT` to choose where files go if you use `all` (`chat` writes no files).

```json
{
  "mcpServers": {
    "elicitjs": {
      "command": "npx",
      "args": ["-y", "elicitjs-mcp"],
      "env": { "ELICITJS_MCP_MODE": "chat", "ELICITJS_MCP_OUT": "<a folder for exported pages>" }
    }
  }
}
```

**VS Code.** Add `.vscode/mcp.json`:

```json
{ "servers": { "elicitjs": { "type": "stdio", "command": "npx", "args": ["-y", "elicitjs-mcp"] } } }
```

**MCP Inspector.** Run `npm run inspect -w elicitjs-mcp` to call the tools by hand.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ELICITJS_MCP_OUT` | `./elicitjs-out` in the client's working directory, else `~/elicitjs-out` | Where `check_spec` (with `render`) and `export_html` save a relative `file`. An absolute `file` is used as given. |
| `ELICITJS_MCP_MODE` | `all` | `chat`, `build` or `all`; see [Modes](#modes). |

## Using it

Ask for what you want. For example:

> Build a chart where people allocate 100 points across five policy priorities, with a readout of what's left. Check it sums to 100 when I drag one bar up.

A typical run:
1. Write the spec, with `elicitjs_docs("maintainSum")` for an option it is unsure of.
2. `check_spec` until there is nothing to fix.
3. `check_spec` with `steps` that drag one bar up, to confirm the total holds, and `render: "png"` to look at it.
4. `ask_with_visual` it, or `export_html`.

A widget question in a chat host is one call: `ask_with_visual` with `{ "widget": { "type": "slider", … } }`.

### Specs

A JSON spec writes each factory call as an object with a `type`:

```json
{
  "width": 420, "height": 260,
  "data": [{ "cat": "A", "n": 30 }, { "cat": "B", "n": 50 }, { "cat": "C", "n": 20 }],
  "schema": { "cat": { "type": "categorical" }, "n": { "type": "quantitative", "domain": [0, 100] } },
  "constraints": [{ "type": "maintainSum", "total": 100 }],
  "marks": [{ "type": "barY", "channels": { "x": { "field": "cat" }, "y": { "field": "n", "edit": { "type": "move" } } } }]
}
```

On the local server, `code` takes the dialect of the docs examples, so any docs example runs as written:

```js
const chart = Elicit({ /* the same spec, with barY(), move(), maintainSum() */ });
mount(chart.dom());
```

In that dialect, marks, elements, constraints and universal edits are bare names (`barY`, `axisX`, `clamp`, `move`), and scoped edits stay under `edit.*` (`edit.line.draw()`). `vancouver`, the docs' GeoJSON sample, is in scope.

### specId and patches

Every spec a tool receives gets an id (`s1`, `s2`, …), even one with something to fix, and the result names it. The next call can send `{ "specId": "s4", "patch": [ … ] }` (a [JSON Patch](https://datatracker.ietf.org/doc/html/rfc6902)) instead of the whole spec, and gets a new id. A path may name an array item by its `id`, its `name`, or its `type` when only one item has it: `/marks/barY/channels/y`, `/constraints/maintainSum/total`. Two items with the same type need an index or an `id`. The server keeps the last 100 specs in memory, so they are gone after a restart. `ask_with_visual` hands a patched spec to the card in the result's `_meta`.

### Checking

`check_spec` reports nothing to fix only when there are no errors **and** no `[elicit]` warnings. ElicitJS warns when a spec is wrong but still draws: an option the mark ignores, a column the schema doesn't declare, an edit that can never fire. The one exception is a renderer note from the headless check, which has no WebGL or filters. Those warnings go under "Noted", and `check_spec` with `render: "png"` draws them in Chromium.

An edit without a `name` is named by its position: `m0.y.move` is the `move` edit on mark 0's `y` channel. Names you set yourself are kept.

Both tools also check how the card asks (`src/design.js`). Seeds that break a `maintainSum` total are something to fix, and so is a card wider than 600 px under `ask_with_visual`, where it would scroll sideways in a chat. So is a `likert`, `multipleChoice` or `matrix` widget with no `options` (or, for `matrix`, no `questions`): those lists default to empty, so the widget would draw only its question. A spec with edits but no `title` or `caption` draws, with a note to put the question and the gestures on the card.

### The `ask_with_visual` card

In a host that draws MCP App cards, `ask_with_visual` is how a person answers or edits a chart in the conversation, with the assistant:

1. `ask_with_visual` runs the same check as `check_spec`. If anything needs fixing, it returns an error that lists it and draws nothing; the card says the assistant is revising the chart. Otherwise the server keeps the chart under a new `chartId` (such as `c3f9a1b`), and the result tells the assistant to say what to do on the card and end its turn.
2. The card draws the chart live, with Undo, Redo and Reset, Full screen and Float where the host offers those modes, and Submit where the host takes a message from the card.
3. After each change, the card sends the person's rows to the server with `card_sync`. Every 2 seconds while it is visible, it asks the server for anything newer. MCP Apps has no push into an open card, so polling is how the assistant's changes arrive.
4. The assistant reads the chart with `read_chart` whenever it needs it: after Submit, when the person types about the chart, or before it changes it. It writes with `update_chart`. The card shows the new rows within a poll, and says the assistant changed the chart. Undo there puts back the rows from before that change.
5. Submit sends a message as the person, which starts the assistant's turn: `My answer to "Split the budget" (chart c1): A 40; B 30; C 20; D 10.` The message names each row's value while the card is one table of 12 rows or fewer; otherwise it says only that they answered. Either way the assistant reads the rows with `read_chart`. The card stays editable, and a later change can be submitted again. Only a click sends a message. A host without `ui/message` shows no Submit.
6. Each change also goes to the assistant's context through `updateModelContext`, for hosts that deliver it: the card's `chartId` and `specId`, the cells that changed from the starting rows, rows added or removed, the rows still at their seed, and the stage.

The card calls `card_sync` whether or not the host lists `serverTools`, because hosts differ on that. After a save goes through, the card says "Saved". If a call fails, the card says so, stops polling until a later change gets through, and its context readback tells the assistant that those rows are newer than `read_chart`'s. Until a card reaches the server, `read_chart` warns that a readback that came with the person's message is newer than the rows it returns.

Every write counts up the chart's `rev`. `update_chart` takes the `rev` the assistant read. If the person changed the chart since, nothing is written, and the result carries their rows to start from. The person's changes always land: their card shows what they did. When a change of theirs replaces an assistant write they hadn't seen yet, the next `read_chart` says so.

`update_chart` checks the rows the way the library does: a value that contradicts the schema's type is refused. So are values that break a `maintainSum` total.

A chart outlives its card. `ask_with_visual` with `chartId` draws it again at the bottom of the chat with its current rows. Add a `spec`, or a `specId` and `patch`, to change how it looks; its rows stay. Two cards for one chart stay in step.

Charts are files, one per chart, in `~/.elicitjs-mcp/charts/` (or `ELICITJS_MCP_CHARTS`). A host may run more than one server process: Claude Desktop sends the model's calls to one and the card's calls to another, and the files are what they share. Every call reads the chart's file and replaces it whole. Charts outlast a restart and a new chat; the newest 50 are kept. Without `chartId`, `read_chart` lists the newest 10.

`display` on `ask_with_visual` or `update_chart` asks the host to show the card `inline`, `fullscreen` or as `pip`, a floating window that stays while the chat scrolls. The card asks only for a mode the host lists in `availableDisplayModes`, and the host decides.

The rows still at their seed are listed for a one-table dataset only: a value the person has not moved is the assistant's seed, not their answer. A diagram's untouched nodes are not listed.

The card follows the host's light or dark mode, or the system's when the host names none. In dark mode the chart draws in the library's `dark` theme with no backdrop of its own, so it sits on the host's surface. A spec's own `theme` layers on top. When the mode changes, the card draws the chart again with the person's rows and stage as they are; their undo history starts again. The buttons and status line take the host's colours, with dark fallbacks for a host that sends none.

The card reads the spec from the result's `_meta`, or from the tool call's input. The result carries the edit names, the `chartId` and the `specId`. The context update carries all the rows only while there are 50 or fewer; past that, only the changes. A host that reopens a card without its result gets it back: the card calls `card_sync` with its own arguments, and the server returns the chart that call opened.

The card is `ui/`, built into one self-contained file, `assets/view.html`, by `npm run build:ui -w elicitjs-mcp`. Rebuild it after the library changes.

### Steps

`check_spec` with `steps` answers the chart as a person would. Each step goes through the same dispatch as a pointer, so constraints, stages, locks and undo behave as they would for a person. `{ "control": "m0.y.move", "index": 1, "set": 30 }` drives an edit by a data value; `{ "stroke": [[2024, 5], [2030, 9]] }` and `{ "click": [x, y] }` press in data units. The full table is the skill's `references/steps.md` (`elicitjs_docs("steps")`).

## Security

`code` runs JavaScript on your machine with your privileges, as a local script would. A 5-second timeout stops an accidental infinite loop; it isn't a sandbox. `createServer({ local: false })` builds a server with no `code` input and no tool that writes a file.

## Troubleshooting

- **PNG fails with a Playwright or Chromium message**: run `npx playwright install chromium`, and use `render: "svg"` meanwhile.
- **Search says the docs index is missing**: run `npm run build:docs-index -w elicitjs-mcp`.
- **`ask_with_visual` says the card is not built**: run `npm run build:ui -w elicitjs-mcp`.
- **The server doesn't appear in the client**: run `node src/cli.js` yourself. It prints `[elicitjs-mcp] ready …` on stderr and waits.
- **Library changes don't show up**: the server imports the library once. Restart it after editing the library (in Claude Code, `/mcp` → reconnect).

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
assets/         docs-index.json and the vancouver sample (built from apps/docs), and view.html (the built card)
```

Nothing here lists the grammar by hand. The catalogue walks the library's `authoring.NAMESPACES` and its vocabulary and `SPEC_*` tables, so a new keyword or option appears with no change to the server. `test/catalog.test.js` fails if a keyword is missing.

Commands below run from the monorepo root. `npm run build:mcp` rebuilds both built assets.

After the docs change, run `npm run build:docs-index -w elicitjs-mcp`. It reads `apps/docs` (or the path you pass) and records each example's JSON form by running it. `test/docs.test.js` fails when the index does not match the docs pages and examples (by a hash of their text), when a docs example no longer runs, or when an example loses its JSON form.

`test/server.test.js` holds a token budget: it fails when the tool definitions, the instructions or a skill file pass a set size. Raise a limit only on purpose; the first two are paid on every turn. `test/protocol.test.js` starts `src/cli.js` and connects as a 2026-07-28 client and as a 2025-era one.

`test/card.test.js` runs the card in Chromium under a host built on ext-apps' `AppBridge`, which passes the card's calls to the real server: it drags a bar and checks the readback the assistant receives and the rows `read_chart` returns, presses Submit and checks the message, writes rows with `update_chart` and checks the card shows them and Undo takes them back, asks for fullscreen and pip from the card and from the assistant, draws a chart again by `chartId`, and switches the host from dark to light after a drag and checks the bars kept their heights. It skips when Chromium is not installed.
