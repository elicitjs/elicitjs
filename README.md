# elicitjs-mcp

An [MCP](https://modelcontextprotocol.io) server that gives an AI assistant hands-on access to [ElicitJS](https://elicitjs.github.io). With it, the assistant can look up the grammar, search the docs, run a spec, see it, answer it like a respondent would, and hand you a page to open.

It reads your **working copy** of the library (`../elicitjs/src`), so what it validates is what you are editing.

| Tool | What it does |
|---|---|
| `elicit_vocabulary` | Lists every keyword (marks, elements, edits, constraints, guides, widgets, formatters) with its options. |
| `elicit_describe` | Shows the full reference for one keyword: its signature, doc comment, options, TypeScript options interface, docs link and shortest examples. Also takes type names (`ElicitSpec`, `ChannelSpec`). |
| `elicit_search_docs` | Searches the docs pages, all 335 live examples and the library's README/ARCHITECTURE. |
| `elicit_read_doc` | Reads a page, a section, an example's code or a library doc. |
| `elicit_validate` | Runs a spec headlessly. It reports errors, every `[elicit]` warning, the marks and edits, the edit names you can drive, and the data and schema. |
| `elicit_render` | Returns a PNG from headless Chromium, or SVG from jsdom. |
| `elicit_simulate` | Answers the chart step by step (drive an edit by value, drag or click in data units, undo, change stage) and reports the data after each step. |
| `elicit_export_html` | Writes a standalone page with the chart, a live data panel and Undo/Redo/Copy JSON. |

The server also sends a short authoring primer as its MCP instructions. It offers it as the resource `elicitjs://primer`, along with every docs page as `elicitjs://docs/<page>`, and a prompt, `elicit-chart`, that runs the whole build loop for a goal.

## Requirements

- Node 20.11 or later.
- The library next to this folder, with its dependencies installed (`cd ../elicitjs && npm install`; the server needs its `d3`).
- Optional: the docs repo at `../elicitjs-docs`, for search, examples and docs links. Without it, search covers the library's own docs only.
- Optional: Playwright's Chromium, for PNG rendering. Everything else works without it.

```
elicitJS/
├── elicitjs/        the library (required)
├── elicitjs-docs/   the docs site (optional; enables search and examples)
└── elicitjs-mcp/    this server
```

## Install

```bash
cd elicitjs-mcp
npm install
npx playwright install chromium   # only for PNG rendering; skip if already installed
npm test                          # spawns the server and calls every tool
```

## Connect a client

Use absolute paths in client configs. The examples below use this machine's layout; replace `/Users/akarduni/Desktop/work/elicitJS` with yours.

### Claude Code

```bash
claude mcp add elicitjs --scope user -- node /Users/akarduni/Desktop/work/elicitJS/elicitjs-mcp/src/server.js
```

`--scope user` makes it available in every project. Use `--scope project` to write it to the current repo's `.mcp.json` so collaborators get it too. Check it with `claude mcp list`, or with `/mcp` inside a session.

The prompt shows up as a slash command:

```
/mcp__elicitjs__elicit-chart a forecast of unemployment for 2024–2030, drawn as a line after the observed years
```

### Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows), then restart the app:

```json
{
  "mcpServers": {
    "elicitjs": {
      "command": "node",
      "args": ["/Users/akarduni/Desktop/work/elicitJS/elicitjs-mcp/src/server.js"],
      "env": { "ELICITJS_MCP_OUT": "/Users/akarduni/Desktop/elicitjs-out" }
    }
  }
}
```

If the app can't find `node`, give its absolute path (`which node`). Claude Desktop starts servers from `/`, so set `ELICITJS_MCP_OUT` to choose where files go. Without it they land in `~/elicitjs-out`.

### VS Code, Cursor and other MCP clients

Any client that runs stdio servers works. For VS Code, add `.vscode/mcp.json`:

```json
{
  "servers": {
    "elicitjs": {
      "type": "stdio",
      "command": "node",
      "args": ["/Users/akarduni/Desktop/work/elicitJS/elicitjs-mcp/src/server.js"]
    }
  }
}
```

### MCP Inspector

To call the tools by hand in a browser UI:

```bash
npm run inspect
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ELICITJS_PATH` | `../elicitjs` | The library folder (the one holding `src/index.js`). Point it at `node_modules/elicitjs` to use a published copy. |
| `ELICITJS_DOCS_PATH` | `../elicitjs-docs` | The docs repo. |
| `ELICITJS_MCP_OUT` | `./elicitjs-out` in the client's working directory, else `~/elicitjs-out` | Where `render` and `export_html` save a relative `file`. An absolute `file` is used as given. |

Pass these with `-e KEY=value` to `claude mcp add`, or in the `env` block of a JSON config.

## Using it

Ask for what you want, and the assistant picks the tools. For example:

> Build a chart where people allocate 100 points across five policy priorities, with a readout of what's left. Check it sums to 100 when I drag one bar up, then export it.

A typical run: `elicit_search_docs("allocate a budget")`, then `elicit_read_doc` on the closest example. After that comes `elicit_describe("maintainSum")` and `elicit_validate` until there are no warnings. Then `elicit_render` to look at it, `elicit_simulate` to drag a bar and confirm the total holds, and `elicit_export_html` for the page.

### The code dialect

Every tool that runs code takes the same dialect as the docs examples, so any docs example runs as-is, and anything that validates here pastes into the docs playground:

```js
mount(Elicit({
  width: 420, height: 260,
  schema: {
    cat: { type: "categorical", domain: ["A", "B", "C"] },
    n:   { type: "quantitative", domain: [0, 100] },
  },
  data: [{ cat: "A", n: 30 }, { cat: "B", n: 50 }, { cat: "C", n: 20 }],
  constraints: [maintainSum({ total: 100 })],
  marks: [barY({ channels: { x: { field: "cat" }, y: { field: "n", edit: move() } } })],
}))
```

- Marks, elements, constraints and universal edits are bare names: `barY`, `axisX`, `clamp`, `move`. Scoped edits stay namespaced: `edit.line.draw()`, `edit.stack.cut()`. `guides`, `widgets`, `format`, `when`, `d3` and `themes` are in scope.
- `mount(node)` places a chart, or any DOM node such as a readout, on the page. You can instead end the code with an `Elicit(...)` call, a spec object or a widget call (`widgets.slider({ ... })`).
- `vancouver`, the docs' GeoJSON sample, is available when the docs repo is present.

### Validation

`elicit_validate` returns `ok: true` only with no errors **and** no warnings. ElicitJS warns whenever a spec is wrong but still draws: an option the mark ignores, a column the schema doesn't declare, an edit that can never fire, a mark missing the scale it needs. Treat every warning as a bug.

Each chart's summary lists its `controls`: the edits `elicit_simulate` can drive by name. An edit without a `name` gets one from its position: `m0.y.move` is the `move` edit on mark 0's `y` channel, and `m1.create` is a mark-level `create` on mark 1. Names you set yourself (`move({ name: "guess" })`) are kept.

### Simulation steps

`elicit_simulate` mounts the spec and runs `steps` in order. Each step goes through the same dispatch as a pointer, so constraints, stages, locks and undo behave as they would for a respondent. It reports the data after every step, whether it changed, and any warning it raised.

| Step | Effect |
|---|---|
| `{ control: "m0.y.move", index: 1, set: 30 }` | Drives an edit on row 1 by a **data value**. Works for direct edits and for `nearest` and `sweep` picks. Use `{ x: 3, y: 40 }` for a 2-D edit. |
| `{ control, index, fire: true }` | Fires a trigger edit such as `cycle`, `remove` or `toggle`. |
| `{ control, accepts: true }` | Reports the values the edit's channel accepts (domain, kind). |
| `{ stroke: [[2024, 5], [2030, 9]] }` | Drags the pointer through points in **data units**, resampled to cross every column. Use it for `edit.line.draw`, brushes and other gestures that need a pointer path, or to test a sweep stroke as a respondent would draw it. `null` on an axis means the plot centre. Add `shift: true` or `alt: true` for a modifier. |
| `{ click: [x, y] }`, `{ dblclick: [x, y] }` | Presses at a point in data units: click-to-create, click-to-select. |
| `{ undo: true }`, `{ redo: true }` | Steps the history. |
| `{ select: 2 }`, `{ setStage: 1 }`, `{ nextStage: true }` | Sets the selection or the stage. |
| `{ setData: [...] }`, `{ setDomain: { field, domain } }` | Reseeds the data, or sets a domain (`null` restores the declared one). |
| `{ emit: { type, x, y } }` | Sends a raw gesture event in inner pixels. |

`index` counts the rows `getData()` reports, so context rows don't count. When a `control` step changes nothing, it carries a `hint`. Either the edit finds its target from the pointer (ElicitJS warns, so use `stroke` or `click`), or a constraint, the lock or the stage stopped it.

### Rendering

- `png` (default) runs the library in headless Chromium, with real fonts and text measurement, and returns the image. It's what a respondent would see.
- `svg` renders in jsdom with no browser. Text widths are estimated, so labels may sit slightly differently than in a browser. A chart using `CanvasRenderer` has no SVG; use `png`.

Pass `file` to save either one.

### Exporting

`elicit_export_html` writes a page that mounts the chart beside a live JSON panel with Undo, Redo and Copy JSON.

- `bundle: "inline"` (default) embeds your working copy of the library and d3, about 650 KB. It opens from disk, works offline, and runs the code you validated.
- `bundle: "cdn"` loads the **published** `elicitjs` at your working copy's version number, plus d3, from jsDelivr. The page is a few KB but needs a network, and it runs the published build, so local changes you haven't published won't be in it.

Pass `open: true` to open the page in your browser.

## Security

The tools that run code (`validate`, `render`, `simulate`, `export_html`) execute it on your machine with your privileges, the way running a local script would. A 5-second timeout stops an accidental infinite loop; it isn't a sandbox. Only connect this server to an assistant you'd let run JavaScript locally.

## Troubleshooting

- **`ElicitJS not found at …`**: set `ELICITJS_PATH` to the library folder.
- **`Cannot find package 'd3'`**: run `npm install` in the library folder.
- **PNG fails with a Playwright or Chromium message**: run `npm install` here, then `npx playwright install chromium`. Use `format: "svg"` meanwhile.
- **Search says the docs repo is missing**: set `ELICITJS_DOCS_PATH`.
- **The server doesn't appear in the client**: run `node src/server.js` yourself. It should print `[elicitjs-mcp] ready …` on stderr and then wait. Check the client's MCP log for the error.
- **Library changes don't show up**: the server imports the library once per process. Restart the server after editing `src/` (in Claude Code, `/mcp` → reconnect). The inline export bundle rebuilds by itself whenever `src/` changes.

## Development

```
src/
  server.js    MCP wiring: tools, resources, prompt
  runtime.js   headless jsdom runtime: run code, capture warnings, summarise, simulate
  scope.js     the bare-name scope, shared with exported pages
  catalog.js   the grammar from exports + vocabulary.js + index.d.ts / types.d.ts
  docs.js      docs corpus, search, read
  html.js      standalone page and the esbuild library bundle
  browser.js   Playwright screenshots
  primer.md    the authoring primer (MCP instructions + elicitjs://primer)
test/smoke.mjs end-to-end check over stdio
```

`npm test` runs the end-to-end check. Each tool is a thin layer over the library's public API (`Elicit`, `getData`, `control`, `emit`, `undo`, …) and its own vocabulary and type files. A new mark, edit or option therefore shows up here with no change to the server.
