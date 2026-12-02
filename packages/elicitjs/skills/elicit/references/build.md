# Building ElicitJS into an app

For an agent writing code in a project: a page, a survey, an app. The spec is the same grammar as in the guide; here it lives in your code and you may use JavaScript.

## Install and mount

`npm install elicitjs` (d3 v7 is a peer). ESM only.

```js
import { Elicit, plot, edit, constraints } from "elicitjs";
const chart = Elicit({ width: 420, height: 250, data, schema, marks: [plot.barY({ channels: { x: { field: "cat" }, y: { field: "n", edit: edit.move() } } })] });
container.append(chart.dom());
```

A JSON spec works too: `Elicit(compile(spec))`. A plain HTML page with no bundler maps `d3` and `elicitjs` in an import map (`elicitjs_docs("start#install")`). A page that must open from disk or offline: `export_html` with `"library": "file"` writes `elicitjs.js` (a classic script that sets `window.elicitjs`, d3 included) beside a small page; write your own page with `<script src="elicitjs.js"></script>` and `const { Elicit, compile } = window.elicitjs;`. In React or Vue, create the chart in an effect on a container element and call `chart.destroy()` on cleanup.

## Read and write the answer

- `chart.on("change", (rows) => …)` or `onChange` in the spec fires after each committed edit with a copy of the rows. `chart.getData()` reads them at any time. Save these rows: they are the answer. Store the installed `elicitjs` version beside them, so an answer can be read again after an upgrade.
- `chart.setData(rows)` seeds or restores rows; `chart.undo()`, `redo()`, `getStage()`, `nextStage()` drive history and stages from your own buttons.
- Several charts over one dataset stay in step: `elicitjs_docs("dataset")`.

## What code adds over JSON

- Pass functions directly: `fill: (d) => …`, `format: (v) => …`, a predicate `lock`.
- `edit.custom((ctx) => newRow)` writes your own gesture logic.
- `ui.attach(chart, [ui.network(), ui.contextMenu(…)])` adds menus, icons and handles (`elicitjs_docs("ui")`).
- `registerFunction(name, fn)` lets a JSON spec name your function as `{ "fn": name }`.
- Themes, sizing and app-wide defaults: `elicitjs_docs("theming")`, `elicitjs_docs("sizing")`.

## Test before you write the file

`check_spec` takes your spec as JSON or as `code` (`elicitjs_docs("code")`): it lists what to fix, answers it with `steps`, and renders it with `render: "png"`. These tools run the elicitjs version they report; install the same version in the project. `export_html` without `library` writes one self-contained demo page (~650 KB); don't edit inside it.

## Verify

1. `elicitjs` and `d3` are in the project's `package.json`, installed with its package manager.
2. The chart mounts with no `[elicit]` warning in the console ([warnings.md](warnings.md)).
3. The rows from `change` or `getData()` are saved where the app keeps its data, and `setData` restores them on reload.
4. In React or Vue, `chart.destroy()` runs on unmount: mount, unmount and mount again, and only one chart is on the page.
5. Every gesture still works at phone width and by touch.

## Sources

- https://elicitjs.github.io/start.md: install, mount and read the answer.
- https://elicitjs.github.io/llms.txt: every docs page.
