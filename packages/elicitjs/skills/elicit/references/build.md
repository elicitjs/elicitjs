# Building ElicitJS into a page or an app

## Install

- **A project with a build:** `npm install elicitjs d3` (ESM only, d3 v7 as a peer), then `import { Elicit, compile } from "elicitjs"`. In React or Vue, create the chart in an effect and call `chart.destroy()` on cleanup.
- **A plain page, or one opened from disk:** load `elicitjs.js`, a classic script that sets `window.elicitjs`, d3 included. Without the tools, map `elicitjs` and `d3` in an import map (`elicitjs_docs("start#install")`).

## The page

```html
<div id="chart"></div>
<script src="elicitjs.js"></script>
<script>
  const { Elicit, compile, widgets, ui } = window.elicitjs;
  const spec = { /* the spec check_spec passed, unchanged */ };
  const chart = Elicit(compile(spec));
  document.getElementById("chart").append(chart.dom());
  // A board widget's own controls.
  const own = spec.widget && widgets[spec.widget.type].ui;
  if (own) ui.attach(chart, own(chart));
  chart.on("change", (rows) => console.log(rows)); // The rows are the answer.
</script>
```

`export_html` with a spec and `"library": "file"` writes this page and `elicitjs.js`: edit the page in place. `change` fires after each committed edit with a copy of the rows; `getData()` reads them at any time and `setData(rows)` restores them. JavaScript also takes functions, `edit.custom` and `ui.attach` ([code.md](code.md)).

## The page mounts specs and reads rows

- The page's code mounts each spec unchanged and reads the rows. A count of what is left, a hint or a label is a guide in the spec: `remaining`, `tip`, `annotate`.
- A second part of the question is a second spec in a second `<div>`. Add nothing the question did not ask for, and no buttons for what a widget's own controls do.
- Never rebuild or re-mount a chart inside its own `change` handler: the drag stops after one step.
- Put no element over the chart that takes the pointer.

## Finishing a card

Write these into the first spec.

| The card should | Write |
|---|---|
| Fit its container, a phone too | `"responsive": "reflow"` at the top (`"scale"` keeps the aspect ratio) |
| Take whole numbers or steps | `{ "type": "snap", "step": 1, "field": "n" }` in `constraints`, before `maintainSum` |
| Stay in range | `{ "type": "clamp", "min": 0, "max": 100, "field": "n" }` |
| Show each value on its mark | a `text` mark after it, with the mark's `x` and `y` and `"text": { "field": "n" }`, `"dy": -6`, `"lineAnchor": "bottom"` |
| Let a press anywhere in a column grab its bar | `"pick": "nearest"` on the `move` edit |
| Show what is left of a total | `maintainSum` with `"strategy": "cap"`, and `{ "type": "remaining" }` in `guides` |
| Hold one answer, placed by a click | `"data": []`, `{ "type": "count", "max": 1 }`, and `"edits": [{ "type": "create" }]` on the mark |
| Give one mark two gestures | `"when"` on each edit: `"plain"`, `"shift"`, `"alt"`, `"near"`, `"far"` |
| Keep words on the plot under the pointer | `"yield": false` on the `annotate` guide |

## Adapting a widget

A widget takes its own options (`elicitjs_docs("<widget>")`, or `<Name>Options` in `types.d.ts`): read them before you leave the widget for marks. This allocation starts at zero, takes whole points, shows each bar's points and the points left:

```json
{ "widget": { "type": "allocation", "question": "Split 100 points across the goals.",
    "options": ["Housing", "Transit", "Parks"], "total": 100,
    "strategy": "cap", "step": 1, "labels": true },
  "caption": "Drag a bar up to give it points." }
```

Keys beside `"widget"` replace the widget's own key whole: carry over what you keep.

## Verify

The `check_spec` steps are the test of the gestures: the page mounts the same spec, so do not repeat them in the page. Load the page once at desktop width and once at phone width. The chart mounts with no `[elicit]` warning ([warnings.md](warnings.md)), and the rows reach where the page sends them.
