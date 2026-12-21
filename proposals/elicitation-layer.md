# A simpler way to author elicitation instruments

**Status** — Proposed experiment after [widget contracts](./widget-contracts.md). All new syntax and API names below are sketches.

**Date** — 2026-12-19

## Problem / Motivation

The existing ElicitJS grammar already describes an elicitation instrument. An author can specify what the respondent sees, what they can change, which answers are possible and what rows the application receives. Widgets package common instruments into a single call.

Some questions still require an author to coordinate several decisions by hand. “Draw your forecast for the next ten weeks” requires a weekly grid, a rule for revising a stroke, an editable value with bounds and a way to tell whether every week has an answer. An easy mistake is to generate a beautiful line that accepts two forecasts for week one and none for week ten.

Add an optional way to state those decisions once. **The test of the layer is how much an author can safely leave out.** Keep direct widget calls for familiar instruments and the full grammar for custom designs.

### What to borrow from Flint

[Flint's semantic types](https://github.com/microsoft/flint-chart/blob/main/docs/design-semantics.md) let a chart author say what a field means. Its [compiler](https://github.com/microsoft/flint-chart/blob/main/docs/architecture.md) combines those facts with a chart request and emits native specifications. ElicitJS can use the meaning of a requested answer to derive coordinated edits, constraints and completion checks.

Two limits matter here. The range of observed data need not bound a person's forecast. A layout decision must preserve every required response option. Even when two techniques return the same units, the starting point and the effort of editing can influence what a person reports. Record those choices.

## Proposed design

### One question, one answer definition, optional technique

An author describes the question and the answer they need. They may choose a representation, a manipulation, or both. The compiler fills in omitted choices from a small set of tested recipes. The same JSON works in JavaScript and in an agent request.

```json
{
  "question": "How many sign-ups do you expect each week?",
  "answer": {
    "type": "forecast",
    "over": { "field": "week", "from": 1, "to": 10, "step": 1 },
    "value": { "field": "signups", "domain": [0, 500], "step": 10 }
  },
  "technique": {
    "representation": "line",
    "manipulation": "draw"
  }
}
```

The author supplied the horizon and precision because those affect the meaning of the response. The planner derives the ten positions, the schema, the line and its edits, the empty starting state, the caption and the coverage check. Omit `technique` to accept the documented default for this answer. An explicit choice always wins if feasible. If a required fact is missing, return an issue at its input path.

| Part | Author decides | Planner supplies |
| --- | --- | --- |
| `question` | The words the person sees | A question label and technique-specific instructions |
| `answer` | Fields, units, admissible values and which values are required | Dataset schema, constraints, coverage checks and a mapping from rows to the requested answer |
| `technique.representation` | Which visual form the person sees | A widget or an ordinary composition of marks and guides |
| `technique.manipulation` | How the person revises an answer | Suitable edits, targets, gestures and feedback |
| Optional `initial` and `context` | A starting proposal and any reference data the person should see | A disclosed seed, protected context and exclusion of reference rows from the answer |

Keep scales, channels, hit testing, drivers, layout and arbitrary mark composition in the existing grammar. A caller who needs to specify those details can take the generated spec and continue editing it directly.

### Describing a technique

A representation names what the person sees. A manipulation names what changes when they act. The same drag can change one independent value, redistribute a fixed total, or transfer a share between neighbors. The instruction “drag” alone cannot specify those effects.

Start with tested combinations. Let the author omit either part when the remaining request determines a supported default. Keep a gesture such as dragging, clicking or pressing a key in the recipe unless the author has a reason to require a specific input method. A host can require a keyboard path as a capability and reject recipes without one.

| Requested answer | Representation | Manipulation | What the recipe must guarantee |
| --- | --- | --- | --- |
| Bounded quantity | Track | Set | A position sets one value within the range, at the requested step. |
| Bounded quantity | Column | Set | An edit changes the level vertically and returns the same units. |
| Fixed allocation | Bars | Redistribute | The edited share stays fixed while other unlocked shares absorb the difference. |
| Fixed allocation | Pie | Transfer | Moving a boundary exchanges mass between adjacent slices. Other slices retain their shares. |
| Forecast | Line | Draw | A stroke writes the sampled weeks it crosses. A later stroke can revise the same weeks. |
| Forecast | Points | Set | A person can assign or revise one week independently. A missing week stays unanswered. |

This table describes design candidates. The pilot needs only the first two rows, a token distribution and the drawn forecast. A pie or an initially empty point editor needs its own verified recipe before the planner offers it.

### Switching representations

Consider a survey that records one number in degrees Celsius.

```json
{
  "question": "What room temperature would you prefer in °C?",
  "answer": {
    "type": "quantity",
    "field": "temperature",
    "unit": "°C",
    "domain": [16, 30],
    "step": 0.5
  },
  "initial": { "value": 21 },
  "technique": { "representation": "track" }
}
```

Change only `technique.representation` to `"column"`. The planner can use the following existing widgets. The table shows the rows after a respondent chooses 22.5 °C.

| Representation | Generated widget | Raw dataset | Requested answer |
| --- | --- | --- | --- |
| Track | [slider](../packages/elicitjs/src/widgets/slider.js) | `[{"value":22.5}]` | `{"temperature":22.5}` |
| Column | [thermometer](../packages/elicitjs/src/widgets/thermometer.js) | `[{"cat":"v","value":22.5}]` | `{"temperature":22.5}` |

Keep the seed, bounds, precision, units and confirmation policy fixed across these alternatives. Show that 21 °C is a starting suggestion. A person may explicitly accept it without moving the control. Preserve the raw rows for replay. The projected answer reads the committed rows at submission, so no second state needs to be synchronized.

A switch from redistribution to transfer changes what happens to the other shares. Require the author to choose that change explicitly when the existing request pins redistribution. For example, if only adjacent transfer is available for a pie, report the conflict at `technique.manipulation` and suggest either bars with redistribution or pie with transfer. Never quietly substitute one for the other.

### What gets built ahead of time?

Build a small collection of **recipes**. Each declares the answer shapes it accepts, the representation and manipulation it provides, supported inputs, its seed policy and the ordinary ElicitJS spec it produces. A recipe also supplies tests for the resulting rows and a way to read them. Use the [widget contracts](./widget-contracts.md) for widget-backed recipes.

- A **widget** can implement a complete technique. A slider already knows how to draw and edit a number. The planner only translates options and reads the value.
- A **composition** can use multiple existing features. A drawn forecast combines a line, sampling and constraints. It needs no new widget keyword.
- A **new technique** starts as an ordinary local ElicitJS instrument. Once its answer, controls and limitations are tested, add a recipe to the local planner. A new drawing or gesture primitive still belongs in the underlying grammar.

For the pilot, keep recipes in an explicit, finite list. Match the answer requirements first, filter by author and host requirements, then apply a documented default. Expose compatible alternatives and reasons for rejection. Avoid a cross product of shapes and gestures. A recipe needs evidence that the person can both produce and revise every required answer.

### What the compiler returns

A possible public entry point is `elicitjs/ask`. Prototype the planner privately before adding an export. The existing `compile(json)` continues to take ordinary ElicitJS JSON.

```js
const plan = planQuestion(request)
const chart = Elicit(compile(plan.spec))
const session = exchange(chart, { readiness: plan.readiness })

// On an explicit submission of the current revision
const status = session.readiness()
if (status.ready) {
  const snapshot = session.snapshot()
  const answer = plan.read(snapshot.data)
}
```

The sketch assumes planning succeeded. An invalid request returns path-specific issues and no mountable plan. On success, expose the generated spec, chosen recipe, applied defaults, answer schema, readiness rules, reader and alternatives. A developer should be able to inspect the result before mounting it.

Keep the portable output serializable. Store the request, resolved choices, library and recipe versions, generated JSON, and identifiers and parameters for the checks and reader. A trusted host resolves those identifiers to local functions. Keep UI presets in the host. Validate the generated JSON against the host's allowed catalog and audit the result before showing the instrument. Recheck the contract after manual changes or treat the edited spec as a standalone instrument.

### Three cases that should drive the prototype

#### One forecast per week

The [current forecast example](../apps/docs/app/agents/mcp/_chats.ts) binds a series field. The [draw driver](../packages/elicitjs/src/edit/drivers/draw.js) can start a new series when a stroke begins away from an existing line. In a headless probe, two strokes across weeks 1–5 produced ten rows and satisfied a test using `minRows: 10`. Weeks 6–10 were still empty. The example itself does not set that readiness rule.

For the request above, emit a single line with no series binding. The essential generated fragment uses the current grammar.

```json
{
  "data": [],
  "schema": {
    "week": { "type": "quantitative", "domain": [1, 10] },
    "signups": { "type": "quantitative", "domain": [0, 500] }
  },
  "marks": [{
    "type": "lineY",
    "channels": {
      "x": { "field": "week" },
      "y": { "field": "signups" }
    },
    "edits": [{ "type": "line.draw", "samples": 10 }]
  }],
  "constraints": [
    { "type": "clamp", "field": "signups", "min": 0, "max": 500 },
    { "type": "snap", "field": "signups", "step": 10 }
  ]
}
```

Check for exactly one finite, in-range, step-aligned answer per required week. Reject duplicates and unexpected weeks. Return rows ordered by week. In a second probe, redrawing the first half kept five rows, a full stroke covered ten weeks and undo restored the incomplete state. Verify these cases in a browser before shipping. If historical data appears, keep it outside the editable answer and its coverage check.

#### A complete probability distribution

```json
{
  "question": "When will the package arrive?",
  "answer": {
    "type": "distribution",
    "bins": ["Today", "Tomorrow", "Later"],
    "step": 0.05
  },
  "technique": { "representation": "tokens", "manipulation": "place" }
}
```

A probability step of 0.05 gives 20 equal tokens. Generate `probabilityTokens` with those bins and `maxTokens: 20`. The [widget](../packages/elicitjs/src/widgets/probabilityTokens.js) limits the count. The plan additionally checks membership and requires exactly 20 tokens for submission. Show how many remain. A host must provide an alternative removal action if the respondent cannot Alt-click.

Read eight “Today” rows and twelve “Tomorrow” rows as probabilities 0.4, 0.6 and 0 in the declared order. Keep the empty bin. Reject a step such as 0.03 that cannot divide a whole into equal tokens. An independent-count histogram needs a different recipe to enforce the same total.

#### An untouched or indirectly changed answer

One allocation edit from `[25, 25, 25, 25]` to `[40, 20, 20, 20]` marked all four changed rows as touched in a local probe. The [dataset](../packages/elicitjs/src/core/dataset.js) records changes caused by the action. A [readiness rule](../packages/elicitjs/src/agent/exchange.js) requiring four touched rows cannot prove that the person reviewed each amount.

For the pilot, require a valid current answer and explicit submission. Keep readiness separate from submission. Bind confirmation to the revision so later changes require review again. Decline requests for proof of direct review per item until the host or engine can record that evidence. Do not infer consent from a seed, a constraint update or an agent edit.

## Trade-offs

An extra authoring format means extra examples, errors and versioning. For a simple slider, the existing widget may already be the shortest clear specification. Keep it. The stronger cases involve coverage, constraints across rows, or switching techniques while keeping a common answer format.

A stable answer schema helps compare techniques. It cannot guarantee that respondents interpret different representations the same way. Preserve the exact technique and its starting values alongside responses for studies.

## Open questions

- Which requests can safely use a documented starting value, and which should require the author to supply one?
- Should host capability requirements live in planner options or travel with a research protocol?
- Can the existing agent catalog provide enough discovery and validation without introducing a public package entry point?

## Evaluation and decision

Complete the widget pilot first. Coordinate the experiment with [compact authoring and the agent benchmark](../packages/mcp/ROADMAP.md) and the [accessibility work](../ACCESSIBILITY_ROADMAP.md).

Compare direct grammar, improved widgets and the optional layer on the same tasks. Include one trivial widget as a control, the two temperature representations, a partial token distribution, a revised forecast and an incompatible request. Measure time to a working instrument, first-attempt correctness, repairs and specification length. Test the actual submitted rows, undo, unchanged confirmation, accessibility and whether authors can predict what an edit does.

Advance the layer only if it removes recurring decisions or errors beyond what the improved widgets solve. Reject any recipe that changes the requested answer domain, silently loses precision or accepts an incomplete response. If the gains come entirely from the widget catalog and checks, ship those improvements alone.
