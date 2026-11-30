# elicitjs-mcp

An [MCP](https://modelcontextprotocol.io) server for writing [ElicitJS](https://elicitjs.github.io) charts. An assistant connected to it can learn the spec format, look up the grammar, search the docs, check a spec, see it, and answer it the way a person would.

Specs are JSON, as `compile()` takes them. The local server also runs JavaScript in the dialect of the docs examples.

| Tool | What it does |
|---|---|
| `elicit_skill` | Explains how to write a spec: the JSON form, the model, expressions, widgets and the workflow. Returns the whole guide, or one `section`. |
| `elicit_keywords` | With no `name`, lists every keyword by namespace, with its options and where it goes in a JSON spec. With a `name`, returns that keyword in full: signature, doc comment, options, JSON form, options interface, docs link and the shortest docs examples. Type names (`ElicitSpec`, `ChannelSpec`) work too. |
| `elicit_search_docs` | Searches the docs pages, the live examples and the library's README, ARCHITECTURE and MARK_CONTRACTS. |
| `elicit_read_doc` | Reads a page, a section, a library doc, or an example. An example comes as both its JSON spec and its code. |
| `elicit_validate` | Builds the chart headlessly. The first line says what to do next. "Fix" lists every error and `[elicit]` warning; "Noted" lists the edits you can drive. For `code`, it also returns the JSON form. |
| `elicit_render` | Returns a PNG from headless Chromium, or SVG from jsdom. |
| `elicit_simulate` | Answers the chart step by step and reports the rows after each step. A step can drive an edit by value, drag or click in data units, undo, or change the stage. |
| `elicit_export_html` | Writes a standalone page with the chart, a live view of its rows and Undo/Redo/Copy JSON. Local server only. |
| `show` | Puts the chart in front of the person as an MCP App card. It checks the spec first and draws nothing if there is something to fix. What the person does comes back to the assistant as context. |

The guide lives once, in `skills/elicit/SKILL.md`. The server gives it out in three ways: the `elicit_skill` tool, the resource `elicitjs://skill/elicit`, and the prompt `author_elicit_chart`, which starts the whole build loop for a goal. Every docs page is also a resource, `elicitjs://docs/<page>`.

## Requirements

- Node 20.11 or later.
- The library, as the `elicitjs` dependency: `file:../elicitjs`, the workspace package beside this one in the [ElicitJS monorepo](../../README.md), so the tools run what you are editing.
- Optional: Playwright's Chromium, for PNG rendering. Everything else works without it.

## Install

From the root of the monorepo:

```bash
npm install
npx playwright install chromium   # only for PNG rendering
npm run test:mcp
```

## Connect a client

Replace `<path>` with the absolute path to this folder, `<repo>/packages/mcp`.

**Claude Code**

```bash
claude mcp add elicitjs --scope user -- node <path>/src/cli.js
```

The prompt becomes a slash command: `/mcp__elicitjs__author_elicit_chart a forecast of unemployment for 2024–2030, drawn as a line`.

**Claude Desktop.** Add this to `claude_desktop_config.json`, then restart the app. Claude Desktop starts servers from `/`, so set `ELICITJS_MCP_OUT` to choose where files go.

```json
{
  "mcpServers": {
    "elicitjs": {
      "command": "node",
      "args": ["<path>/src/cli.js"],
      "env": { "ELICITJS_MCP_OUT": "<a folder for exported pages>" }
    }
  }
}
```

**VS Code.** Add `.vscode/mcp.json`:

```json
{ "servers": { "elicitjs": { "type": "stdio", "command": "node", "args": ["<path>/src/cli.js"] } } }
```

**MCP Inspector.** Run `npm run inspect -w elicitjs-mcp` to call the tools by hand.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ELICITJS_MCP_OUT` | `./elicitjs-out` in the client's working directory, else `~/elicitjs-out` | Where `render` and `export_html` save a relative `file`. An absolute `file` is used as given. |

## Using it

Ask for what you want. For example:

> Build a chart where people allocate 100 points across five policy priorities, with a readout of what's left. Check it sums to 100 when I drag one bar up.

A typical run:
1. `elicit_skill`.
2. `elicit_search_docs("allocate a budget")`, then `elicit_read_doc` on the closest example.
3. `elicit_keywords("maintainSum")`.
4. `elicit_validate` until there is nothing to fix.
5. `elicit_render` to look at it.
6. `elicit_simulate` to drag a bar and confirm the total holds.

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

### Validation

`elicit_validate` reports nothing to fix only when there are no errors **and** no `[elicit]` warnings. ElicitJS warns when a spec is wrong but still draws: an option the mark ignores, a column the schema doesn't declare, an edit that can never fire. The one exception is a renderer note from the headless check, which has no WebGL or filters. Those warnings go under "Noted", and `elicit_render` checks them in Chromium.

An edit without a `name` is named by its position: `m0.y.move` is the `move` edit on mark 0's `y` channel. Names you set yourself are kept.

### The `show` card

In a host that draws MCP App cards, `show` is how a person answers a chart in the conversation:

1. `show` runs the same check as `elicit_validate`. If anything needs fixing, it returns an error that lists it and draws nothing; the card says the assistant is revising the chart.
2. Otherwise the card draws the chart live, with Undo, Redo and Reset.
3. After each change, the card sends the assistant a short readback through `updateModelContext`: the cells that changed from the starting rows, rows added or removed, and the stage. All the rows go with it as structured content.

The server keeps nothing: the spec is in the tool call. A host that reopens a card without its result gets it back, because the card calls `show` again with its own arguments.

The card is `ui/`, built into one self-contained file, `assets/view.html`, by `npm run build:ui -w elicitjs-mcp`. Rebuild it after the library changes.

### Simulation steps

Each step goes through the same dispatch as a pointer, so constraints, stages, locks and undo behave as they would for a person.

| Step | Effect |
|---|---|
| `{ control: "m0.y.move", index: 1, set: 30 }` | Drives an edit on row 1 by a **data value**. Works for direct edits and for `nearest` and `sweep` picks. |
| `{ control, index, fire: true }` | Fires a trigger edit such as `cycle`, `remove` or `toggle`. |
| `{ control, accepts: true }` | Reports the values the edit's channel accepts. |
| `{ stroke: [[2024, 5], [2030, 9]] }` | Drags the pointer through points in **data units**. Use it for `line.draw`, brushes and other gestures that need a path. `null` on an axis means the plot centre. |
| `{ click: [x, y] }`, `{ dblclick: [x, y] }` | Presses at a point in data units. |
| `{ undo: true }`, `{ redo: true }`, `{ select: 2 }`, `{ setStage: 1 }`, `{ nextStage: true }` | History, selection and stage. |
| `{ setData: [...] }`, `{ setDomain: { field, domain } }` | Reseeds the rows, or sets a domain. |
| `{ emit: { type, x, y } }` | Sends a raw gesture event in inner pixels. |

## Security

`code` runs JavaScript on your machine with your privileges, as a local script would. A 5-second timeout stops an accidental infinite loop; it isn't a sandbox. `createServer({ local: false })` builds a server with no `code` input and no tool that writes a file.

## Troubleshooting

- **PNG fails with a Playwright or Chromium message**: run `npx playwright install chromium`, and use `format: "svg"` meanwhile.
- **Search says the docs index is missing**: run `npm run build:docs-index -w elicitjs-mcp`.
- **`show` says the card is not built**: run `npm run build:ui -w elicitjs-mcp`.
- **The server doesn't appear in the client**: run `node src/cli.js` yourself. It prints `[elicitjs-mcp] ready …` on stderr and waits.
- **Library changes don't show up**: the server imports the library once. Restart it after editing the library (in Claude Code, `/mcp` → reconnect).

## Development

```
src/
  cli.js        stdio entry point
  server.js     createServer(): tools, resources, prompt
  tools/        one module per tool group, and the shared spec input
  runtime.js    headless jsdom runtime: run a spec, record its JSON, summarise, simulate
  catalog.js    the grammar from the library's NAMESPACES, vocabulary tables and .d.ts files
  docs.js       search and read over assets/docs-index.json
  report.js     the "Fix" / "Noted" report
  skill.js      skills/*/SKILL.md, whole or by section
  scope.js      the bare-name scope of the code dialect, shared with exported pages
  html.js       standalone page and the esbuild library bundle
  browser.js    Playwright screenshots
ui/             the show card: view.html, src/main.js, src/readback.js
skills/elicit/SKILL.md   the guide
scripts/build-docs-index.js
assets/         docs-index.json and the vancouver sample (built from apps/docs), and view.html (the built card)
```

Nothing here lists the grammar by hand. The catalogue walks the library's `authoring.NAMESPACES` and its vocabulary and `SPEC_*` tables, so a new keyword or option appears with no change to the server. `test/catalog.test.js` fails if a keyword is missing.

Commands below run from the monorepo root. `npm run build:mcp` rebuilds both built assets.

After the docs change, run `npm run build:docs-index -w elicitjs-mcp`. It reads `apps/docs` (or the path you pass) and records each example's JSON form by running it. `test/docs.test.js` fails when the index is older than the docs, when a docs example no longer runs, or when an example loses its JSON form.

`test/card.test.js` runs the card in Chromium under a host built on ext-apps' `AppBridge`: it drags a bar and checks the readback the assistant receives. It skips when Chromium is not installed.
