# Choosing, using and adding widgets

**Status** — Proposed first step. This work can ship independently of the [optional authoring layer](./elicitation-layer.md).

**Date** — 2026-12-19

## Problem / Motivation

A person building a survey should be able to answer three questions before mounting a widget. Which widget fits the question? What can the respondent do? What rows will the application save? A contributor adding a technique should have one place to explain those decisions and one way to test them.

Keep the existing model. Each widget builds a whole `ElicitSpec` from ordinary marks, edits, constraints and guides. The dataset owns the answer. The current [widget rules](../.claude/rules/widgets.md) already specify shared option names, themes, designs and UI presets. The main gaps concern discovery, validation and what the resulting rows mean.

### What happens today

The [27 exported widgets](../packages/elicitjs/src/widgets/index.js) include 13 question widgets and 14 boards with UI presets. The following observations come from the source and local probes of the current factories, `validateSpec`, `auditSpec` and `compile`.

| Observation | Consequence for authors |
| --- | --- |
| A [slider](../packages/elicitjs/src/widgets/slider.js) writes `{value}`, a [thermometer](../packages/elicitjs/src/widgets/thermometer.js) writes `{cat, value}`, and numeric [labeledValue](../packages/elicitjs/src/widgets/labeledValue.js) writes `{cat, n}`. | Switching the display can break a consumer that reads the first numeric field or assumes `row.value`. |
| The [catalog](../packages/elicitjs/src/agent/catalog.js) describes typing a number with `labeledValue`. Its numeric branch attaches a vertical drag. Its text branch edits `label` and also allows movement. | A generated caption can teach the wrong gesture. Moving a text label can change rows without answering the question. |
| A slider with `step: -1` passes static validation and audit. The [runtime check](../packages/elicitjs/src/widgets/shared.js) warns and drops the step. | A checked instrument can collect finer answers than its author requested. |
| A default redistribution with `total: 100` and `value: [40, 30]` for two options passes static checks and compiles with a total of 70. The same seed fits a capped budget. | The validity of an option can depend on another option. |
| The SDK [formats the generated schema](../packages/elicitjs/src/agent/catalog.js). [MCP recipes](../packages/mcp/src/recipes.js) separately parse TypeScript declarations. The [option tests](../packages/elicitjs/test/allow-lists.test.js) list widget source files by hand. | A contributor can update one description or list and miss another. |

## Proposed design

### 1. Give authors a decision table

Start the widget guide and the agent catalog with the information the author needs to collect. Group alternatives by the task, then show the feature that changes the choice. Keep the existing flat `widgets.*` names and JSON keywords.

| If the question asks for… | Start with | Choose differently when… |
| --- | --- | --- |
| One bounded number | `slider` | Use `thermometer` for a vertical level or numeric `labeledValue` for a draggable readout. For typed numeric input, check the host's controls. |
| One ordered judgment | `likert` | Use `matrix` to repeat the scale across prompts. Use `multipleChoice` for an unordered subset. |
| A complete ordering | `ranking` | Use `cardSort` for groups where order has no meaning. |
| A split of a fixed total | `allocation` with `redistribute` | Use `cap` when the respondent may leave some unspent. |
| A distribution over bins | `probabilityTokens` | Use `histogram` for independent counts. A token limit alone does not require a complete distribution. |
| A central estimate and two limits | `interval` | Use `region` for bounds on two axes. Explain what each limit means in the prompt. |
| A relationship and its spread | `lineCone` | Use a drawn line for an arbitrary curve. The cone asks for a correlation and spread in two stages. |
| Ideas and links | `conceptMap` | Use `causalMap` for directed effects with a sign. Check which actions require the host toolbar. |

Each entry should lead to the same short reference. Show a minimal working call, what appears initially, how to change and undo an answer, the exact rows before and after, the closest alternative and any input limitations. Put optional styling last. Keep long guidance in the skill and docs. Give agents the short entry first and expand only the selected widget.

#### Example reference for an author

**Split the whole budget.** Choose `allocation` when increasing one amount should decrease the others. The current JavaScript call and JSON descriptor take the same options.

```js
const options = {
  question: "How would you split 100 points?",
  options: ["Home", "Travel"],
  total: 100,
  value: [60, 40]
}

const spec = widgets.allocation(options)
const json = { widget: { type: "allocation", ...options } }
```

The bars start at 60 and 40. Drag Home to 70 and Travel falls to 30. Read `chart.getData()` after the edit.

```json
[
  { "cat": "Home", "share": 70 },
  { "cat": "Travel", "share": 30 }
]
```

Call `chart.undo()` to restore 60 and 40. With `strategy: "cap"` and the same starting values, Home cannot rise until Travel falls. Omit `value` to start a capped budget at zero. The displayed remainder may be part of the answer.

### 2. Keep one owner for each fact

Give each widget a small **contract** that describes its purpose, variants, answer fields and interaction requirements. Keep the definition private to the library initially. Generate a serializable catalog for the SDK, docs and MCP. The contract describes the factory's observable behavior. It never executes gestures or stores a second copy of the rows.

| Fact | Owner and consumers |
| --- | --- |
| Names and option types | Keep the [TypeScript interfaces](../packages/elicitjs/src/types.d.ts) authoritative. Extend existing source generation to derive widget option keys in [vocabulary.js](../packages/elicitjs/src/vocabulary.js). Keep that file import-free. Generate the JSON schema with the existing JSON rules, including the JS-only `onChange` distinction. |
| Values, defaults and relationships between options | Extract pure checks and default resolution from `SHAPES` and each factory. Share common checks for ranges, lists and steps. Keep rules specific to one widget beside its builder. |
| Purpose, alternatives, answer roles and variant-specific behavior | Write a small per-widget description beside the factory. Reference existing option and field names. A build check resolves the references against the generated schema and example outputs. |
| Actual rows, constraints, edits and controls | Continue to build them in the factory. Use fixtures to check the description against the mounted instrument, including `chart.semantics()`, `chart.control()` and any `.ui` preset. |
| Names available in a host | Discover built-ins from the existing exports. Keep the host's catalog restrictions. Expose the same descriptions through `elicitjs/agent` so MCP can drop its declaration parser. |

Keep descriptions and test fixtures out of the core bundle. Generate the catalog at build time from static exports. Avoid a mutable global registry, new members of `widgets.*` for metadata, and a second handwritten inventory of widgets. Keep the current option coverage checks until an equivalent generated check exists.

### 3. Make a contract concrete

Here is a sketch of the proposed catalog entry for one variant. The object describes the result of resolving the options. Authors still pass ordinary widget options.

```json
{
  "widget": "allocation",
  "when": { "strategy": "redistribute" },
  "purpose": "Divide the whole budget among the options.",
  "alternative": "Use cap if some of the budget may remain.",
  "answer": {
    "table": "data",
    "onePer": "options",
    "item": "cat",
    "amount": "share"
  },
  "initial": "Split equally unless the author supplies value.",
  "action": "Drag one bar. The other shares adjust to keep the total.",
  "example": {
    "options": ["Home", "Travel"],
    "total": 100,
    "value": [60, 40]
  }
}
```

Resolve the variant after applying defaults. For `cap`, the same fields hold amounts, the default is zero, the sum may fall below the total and a press in an empty column can start a bar. Test both variants. Document how whole steps distribute a remainder when the total cannot split evenly.

A contract can name a scalar, a row per option, repeated rows such as tokens, or several named tables. For a board, identify the keys and links to preserve. A layout coordinate may itself be an answer in a spatial task. Classify it per technique. Keep the existing raw rows and field names in every case. A future consumer can project the declared fields into a simpler answer.

### 4. Use one validation path with explicit policies

Run the same pure checks before a factory builds a chart and when the SDK validates widget JSON. Return issues with a code, path, message and suggested fix. Preserve the original input. The caller decides how to handle issues.

- **Existing factory calls** keep their documented warning and fallback behavior. Route warnings through the existing diagnostic system.
- **Authoring tools** show the same issue before rendering. Treat a change to the requested precision, options or answer constraints as a blocking error when preparing an instrument for submission. Introduce stricter checks explicitly and document the compatibility impact.
- **Audit** explains consequences such as a missing question or an unanswerable empty list. Reuse validation results to avoid reporting an issue twice.

Check the resolved seed, including omitted entries, against the chosen strategy. Require unique item identifiers when the answer relies on them. Check finite values, bounds, lengths and step alignment. For an exact split, reject an impossible total such as 100 in whole steps of 3. A cap can leave one unit unspent. For a token instrument, reject an empty bin list while allowing zero initial tokens.

Keep three checks separate. A valid specification can start unanswered. A valid dataset can contain a proposed answer. Only the host knows when the person submits or confirms it.

### 5. Give contributors a rule for adding a technique

| What changes? | Where it belongs |
| --- | --- |
| Colors, typography or the drawing of existing parts | A theme or [widget design](../packages/elicitjs/src/widgets/designs.js). |
| Labels, bounds, precision or another choice within the same technique | An existing option or a narrowly scoped new option. |
| A recipe that one project needs | A local function returning an `ElicitSpec`. Keep the example usable without a permanent keyword. |
| A reusable instrument with a distinct way to answer | A widget using `defineWidget`. Share helpers once two implementations need them, as [barWidget](../packages/elicitjs/src/widgets/bar.js) already does. |
| A capability missing from every composition | Add the smallest reusable mark, edit, driver or constraint to the existing grammar first. |

For example, a likelihood dial could start as a local recipe using a needle and rotation. A repeated need for a dial with a documented range, step and keyboard alternative could justify a widget. A new color palette would remain a theme. A pointer operation that ordinary rotation cannot express belongs in the edit system.

#### Checklist for a new built-in

1. Write one question, a reason to use the technique over its closest alternative, and example rows before and after an answer. Name the fields the action may change indirectly.
2. Choose the smallest reusable implementation above. For a widget, use `defineWidget`, the existing theme, ordinary edits and dataset constraints. Use `question`, `value`, `domain`, `step`, `options` and `bins` only where they apply. Preserve named board inputs. Declare whether the widget accepts a stage, owns stages or has none.
3. Declare the options, checks, answer roles and example. Export the factory and type it. A board that needs commit actions supplies `.ui(chart)` for the host to attach. Keep UI parts out of JSON.
4. Run a shared fixture through the JS factory and JSON compiler. Compare starting rows, one actual edit, constrained rows, undo and redo. Check a bad option, an invalid combination and a boundary value. Test a seed equal to the submitted answer.
5. Verify the accessible question, available actions and declared control paths in SVG and Canvas. Exercise pointer and touch in the browser where promised. Record gaps, including interactions that require a modifier key or host control.
6. Check the generated catalog, schema, docs example, skill and MCP recipe against that fixture. Preserve old stored answers and record any migration. Follow the [repository checks](../AGENTS.md) for the affected packages.

## Trade-offs

A contract adds another artifact to maintain. Limit it to facts that types and a mounted example cannot explain, then test its claims. Keep existing output shapes even when two widgets could share a tidier field name. That choice preserves saved responses and leaves a small mapping cost for consumers.

## Open questions

- Should strict widget checks become the default in the SDK after a compatibility period?
- Which task descriptions belong in the compact catalog and which belong in the longer skill?
- Should third-party recipes eventually supply contracts, or should the first catalog cover only built-ins?

## Rollout and acceptance

1. Pilot `slider`, `thermometer`, both `allocation` strategies, `probabilityTokens` and one board such as `kanban`. Check a staged instrument with `lineCone`. Resolve the numeric `labeledValue` guidance mismatch in the same editorial pass.
2. Compare SDK and MCP output for each pilot. Require the same option names, valid examples, starting behavior, answer fields and actionable diagnostics. Keep the current public calls and saved rows unchanged.
3. Extend the checklist to the remaining widgets. Remove duplicate lists and parsing only after parity tests pass. Have a contributor add a dial locally and report every place that still needs a handwritten entry.
4. Evaluate the [authoring layer](./elicitation-layer.md) against the improved widgets. Proceed only where authors still have to coordinate decisions the widgets cannot express concisely.
