# Elicit.js accessibility roadmap

Make every generated interface accessible by default. A person should be able to
understand the question, explore the information, change an answer, check the result and
submit the answer using their preferred input method.

Elicit.js should generate two synchronised views of the same interface. SVG or Canvas draws
the visual view. Native HTML presents the question, values, relationships and actions.
Both views read the same dataset, run the same edits and share constraints and undo history.

Phases 1–3 have a first implementation. The API sketches below describe the original
proposal. See [External controls](apps/docs/app/editing/external-controls/page.mdx)
for the current API. Native HTML controls and live assistive technology testing remain open.

## Coverage matrix for the first implementation

The [vocabulary](packages/elicitjs/src/vocabulary.ts) lists option sets for 31 mark
families, 55 edits, 27 widgets and four elements. The [17 drivers](packages/elicitjs/src/edit/drivers/index.ts)
interpret gestures. Direct edits and the nearest and sweep drivers can already target
a row. The probe driver now accepts a single encoded value for a choice or slider.
The HTML UI layer includes actions, context menus, grips and network and set presets.

The inventory ran all 458 documentation examples in the MCP test runtime. It examined
486 mounted charts after the first render. These counts measure what the library exposes.
They cannot tell us whether someone can complete a task with a screen reader.

- 426 charts supplied no chart-level label. Documentation often puts the question in
  surrounding prose. A standalone chart needs its own title, widget question or
  `accessibility.label`.
- 22 charts had no reported row with a drawn, indexed node. These include unanswered
  questions, axes and drawings that represent an entire series with a single path.
- Of 1,109 edit placements, 520 exposed `set`, 132 exposed `fire` and 14 exposed a
  single-value `perform` operation on the chart. The other 443 required `emit`.
  These are declarations, including edits outside the current stage. A declaration
  alone does not establish that every argument works.
- The patient waffle in the linked dataset example went from 400 Tab stops to four.
  The largest chart in the second pass still had 53. The proposed single Tab stop
  for a whole chart remains open.

| Task | Pointer | Keyboard | External control on SVG and Canvas | Semantic read |
| --- | --- | --- | --- | --- |
| Allocate a budget | Drag a bar | Arrow keys | Set a share through the edit | Category, share, total, selection, lock |
| Change a waffle count | Paint cells | One stop per count, arrow keys step by cell | Set a count | One row per category |
| Answer a Likert or multiple choice question | Click a choice | No mark to focus before the first choice | Perform a choice on the chart | Options before the first answer |
| Set a slider | Click or drag | Probe needs an alternative | Perform a value on the chart | Value and domain |
| Rank cards | Drag a card | Arrow keys on the rank axis | Set the rank | Items in rank order |
| Set interval limits | Drag handles | Nudge the handles | Set the bound on its own edit | Lower bound, estimate and upper bound |
| Draw or brush a region | Pointer path | Incomplete | Pixel events | Row values where drawn, no general path description |
| Connect or rewire nodes | Drag between endpoints | Incomplete | Pixel events | Link endpoints and referenced key fields |
| Pan, zoom or edit axes | Wheel or drag | Incomplete | Pixel events | Scale access through `chart.scale()` |
| Use toolbars, menus and grips | Click or drag | Buttons, menu keys and grip handlers vary by part | Host-specific | Outside `chart.semantics()` |

A Chromium check compared the allocation, Likert, multiple choice, slider, interval
and ranking widgets on SVG and Canvas. For one edit per widget, the rows, semantic
snapshot, undo and redo matched across renderers. The slider reported a request for
42 as adjusted to 40 with a step of five.

In Chromium with forced colours and reduced motion, Shift+Up on the Housing bar
changed the shares from 40, 20, 20, 20 to 50, 17, 17, 16. The Canvas control returned
the same rows and semantic snapshot. The focused SVG group kept its ring and updated
its accessible name. Tab reached a button after the chart. The accessibility tree
still placed the visible question after the bars.

Keyboard focus follows the shape of the mark using the hover outline. It leaves
pointer hover, linked charts and selection alone. In forced colours or when there is
no visible trace, the browser supplies the focus indicator.

The same read API serves both renderers. On Canvas, each focusable mark has a hidden element inside
the `<canvas>` with the Tab stop, role and name that its SVG shape has, and takes the same keys.
The keyboard column describes implemented paths, not a test of every widget, theme or
device. Check other themes, zoom, focus recovery after structural changes and the
manual testing matrix below before claiming equivalent access.

The first regression tests cover [keyboard focus](packages/elicitjs/browser/edits.spec.mjs)
and [semantic snapshots and writes](packages/elicitjs/test/semantics.test.js).
Keyed rows follow their identity through reordering. Unkeyed rows use positional item IDs.
Read fresh descriptors after another control replaces an unkeyed row.

## 1. Current capabilities

Elicit.js already separates the information in a chart from the drawing and the gestures
that change an answer.

| Capability | Current behaviour |
| --- | --- |
| Read rows | `chart.getData()` returns the rows that make up the answer. |
| Inspect the drawing | `chart.scene()` reports the pieces that each mark draws. |
| Discover interactions | `chart.edits()` lists declared edits and their availability for a target. |
| Discover domains | `chart.scale()` and `control.accepts()` describe values that a scale accepts. |
| Write through edits | `chart.control()` accepts a name or a descriptor from the same chart. |
| Follow changes | `chart.on()` reports changes to data, selection, stage and rendering. |
| Select and undo | Linked charts share selection and undo history through the dataset. |
| Use the keyboard | Both renderers provide arrow-key adjustments and keyboard activation for some interactions. |
| Reduce motion | [Chart motion](packages/elicitjs/src/core/motion.ts) respects the system preference for reduced motion. |
| Read names, roles and values | Some HTML controls expose accessible names and state. Chart objects need consistent semantics. |
| Navigate with a screen reader | The library needs a consistent reading order and a way to explore meaningful objects. |
| Use Canvas | Canvas takes keyboard focus and inline text editing as SVG does. |
| Replace complex gestures | Some operations still require a pointer position or path. |

The source review identified three initial gaps.

- The [SVG renderer](packages/elicitjs/src/renderers/d3-renderer/gestures.ts#L584)
  now reserves the button role for click edits. Focus outlines default to on.
- The [Canvas renderer](packages/elicitjs/src/renderers/canvas/index.ts#L43)
  now focuses and edits the objects that SVG does (`canvas/focus.ts`).
- The [external control API](packages/elicitjs/src/core/engine/api.ts#L154) now accepts unnamed
  edit descriptors. Some controls still take pixel coordinates.

## 2. Architecture

Add a semantic view alongside the visual scene. Both views should use the existing
dispatch path for edits.

```text
                         Elicit(spec)
                              |
                 Dataset, schema and edits
                              |
                  +-----------+-----------+
                  |                       |
             Visual scene            Semantic view
                  |                       |
             SVG / Canvas             Native HTML
                  |                       |
           Pointer and touch       Keyboard, speech,
                                   screen reader,
                                   switch controls
                  |                       |
                  +-----------+-----------+
                              |
                      Existing dispatch
                              |
                   Constraints and history
                              |
                       Updated dataset
                              |
                     Refresh both views
```

Expose the semantic view through a public read API. Alternative interfaces, voice controls,
automated tests and agents could use the same descriptions and actions as the built-in HTML.

## 3. Reading an interface

The semantic view should let a person move from the question to the overall pattern, then
to an individual value and its available actions.

### Understanding the question

Present the purpose, instructions and current state before the first control. A budget
allocation widget could announce the following.

> How would you allocate your monthly budget? Four categories. Distribute 100 percent
> across the categories. Increasing one category reduces the others.

### Understanding the overall pattern

Describe the information a sighted person can perceive at a glance.

> Housing has the largest allocation at 40 percent. Food, transportation and savings
> each have 20 percent. The total is 100 percent.

Depending on the task, include ranges, totals, ordering, trends, relationships, selection,
remaining capacity and constraints. Keep descriptions neutral to avoid influencing answers.
Preserve any information that the task deliberately conceals. Expose the same information
at the same stage in both views.

### Exploring individual values

Choose a structure that conveys the relationships in the chart. A bar chart can use a
table. A network can list nodes and their connections. A ranking can use an ordered list.

| Category | Allocation | State |
| --- | ---: | --- |
| Housing | 40% | Editable |
| Food | 20% | Editable |
| Transportation | 20% | Editable |
| Savings | 20% | Editable |

Group the rectangle, icon, text and resize handles of a card into one object with several
actions. Exclude decorative pieces from the reading order.

### Discovering actions

On focus, convey the object's name, current value, unit, available actions and relevant limits.

> Housing. 40 percent. Editable. Minimum 0, maximum 100. Increasing the value
> redistributes the remaining budget.

Use `chart.edits()` and `chart.scale()` to discover actions and domains. Distinguish the
values that a scale accepts from the values that constraints allow in the current state.

## 4. Writing to an interface

Provide an equivalent operation for each meaningful interaction. Allow a person to complete
the task without dragging, drawing or locating a precise position wherever the task permits.

| Visual interaction | Accessible equivalent |
| --- | --- |
| Drag a slider | Range input and numeric input |
| Change a bar's height | Numeric input |
| Move a point | Two labelled coordinate inputs |
| Resize an interval | Lower and upper bound inputs |
| Select one option | Radio group |
| Select multiple options | Checkboxes |
| Cycle a category | Select menu or Next button |
| Reorder cards | Move up, Move down and Move to position |
| Sort cards into groups | Destination selector |
| Allocate proportions | Numeric inputs with a running total |
| Draw a forecast | Editable table of time and value pairs |
| Paint a histogram | Editable bin counts |
| Create a node | Add item form |
| Connect two nodes | Source and destination selectors |
| Rewire a connection | Endpoint selector |
| Brush a region | Range inputs or boundary controls |
| Rotate a mark | Angle input and increment buttons |
| Pan and zoom | Direction and zoom controls |
| Edit a label | Text input |
| Delete an object | Remove button |

Use native `<input>`, `<button>`, `<select>`, `<fieldset>`, `<legend>` and `<table>` elements
where possible. Preserve browser keyboard behaviour and provide visible labels for speech
and touch input. Apply the same constraints, locks, selection rules, stages and undo grouping
as the corresponding gesture.

## 5. Proposed extensions to external controls

The following sketches illustrate proposed APIs. Names and return types may change.

### A semantic read API

Build `chart.semantics()` on the existing [chart read surface](packages/elicitjs/src/core/engine/view.ts).
Return meaningful objects and relationships in reading order. Give each object a stable
identity across renders, a formatted value, state and available actions.

```js
// An example excerpt from the proposed chart.semantics() result.
({
  label: "Monthly budget",
  description: "Allocate 100 percent",
  groups: [
    {
      label: "Expenses",
      items: [
        {
          id: "housing",
          label: "Housing",
          value: 40,
          formattedValue: "40 percent",
          selected: false,
          locked: false,
          actions: [
            {
              kind: "adjust",
              label: "Change allocation",
              min: 0,
              max: 100,
              step: 1,
              available: true
            }
          ]
        }
      ]
    }
  ]
})
```

### Addressing unnamed edits

The existing API can drive an edit by name.

```js
chart.control("forecast", 2).set(65)
```

Give each edit an unambiguous identity. Allow a control to bind directly to an edit
returned by `chart.edits()`, including an edit that the author left unnamed.

```js
const [edit] = chart.edits({
  mark: "forecast",
  index: 2
})

chart.control(edit, 2).set(65)
```

Keep the target tied to the same object when a row moves. If a row disappears, prevent
a stale control from writing to the row that took its place.

### Operations in data space

Let edits and drivers declare which operations and parameters they accept. A person
should be able to choose two endpoints, a rank or a range directly.

```js
chart.control("connect").perform({
  source: "A",
  target: "B"
})

chart.control("rank", 2).perform({
  position: 1
})

chart.control("brush").perform({
  x: [10, 50],
  y: [20, 80]
})
```

Route each operation through the corresponding edit. Keep gesture interpretation in the
driver so the HTML controls can use the same operation across renderers.

### Feedback from edits

Report whether an operation succeeded, changed the requested value, left the answer
unchanged or failed. Include the committed value and an explanation when available.

```json
{
  "status": "adjusted",
  "requested": 95,
  "applied": 80,
  "reason": "Maximum allowed value is 80"
}
```

Prefer the declared edit for generated controls. A direct `chart.set()` call runs dataset
constraints and locks but bypasses edit-specific behaviour. A generated control should
offer only the writes that the task permits.

## 6. Author customisation

Generate the semantic view by default. Let authors supply meaning that Elicit.js cannot
infer from the chart. The following sketch proposes metadata for a forecast.

```js
Elicit({
  accessibility: {
    label: "Annual sales forecast",
    description:
      "Estimate sales for each of the next four years."
  },
  schema: {
    year: {
      type: "ordinal",
      label: "Year"
    },
    sales: {
      type: "quantitative",
      label: "Estimated sales",
      unit: "million dollars",
      domain: [0, 100]
    }
  },
  // The chart also declares data, marks and edits.
})
```

| Information | Proposed default source |
| --- | --- |
| Accessible name | Widget question or chart title |
| Object label | Category, identity or label channel |
| Current value | Dataset and encoded channels |
| Valid options | Schema and scale domains |
| Available actions | Declared edit capabilities |
| Limits and relationships | Dataset and edit constraints |
| Value formatting | Existing formatting configuration |
| Grouping | Marks, series, glyphs and tables |
| Current stage | Existing stage API |

Allow overrides for names, descriptions, reading order and instructions. A field named
`v` with a domain of `[0, 100]` could measure probability, confidence or temperature.
Warn authors when a task needs missing information. Let authors and generating agents
supply the units and meaning.

Accept the same declarative metadata in JavaScript and JSON, including MCP-generated specs.

## 7. Navigation and presentation

### Direct keyboard interaction

Preserve existing keyboard behaviour where possible. Validate the following conventions
for complex charts and preserve native shortcuts inside HTML controls.

| Key | Proposed behaviour |
| --- | --- |
| Tab and Shift+Tab | Enter or leave the chart without traversing every mark |
| Arrow keys | Navigate meaningful objects or adjust a value in editing mode |
| Enter | Activate an object or start editing |
| Escape | Cancel an edit or leave editing mode |
| Space | Select or toggle where appropriate |
| Home and End | Move to meaningful boundaries |
| Standard undo and redo shortcuts | Undo or redo chart actions when the chart has focus |

A chart with 2,000 points should allow a person to leave the chart in one Tab step.

### Visible data and controls

Keep the separate **Edit values** panel off by default for now. Omit its disclosure
and fields unless the author opts in. The semantic view and direct keyboard edits
remain available either way. Simple widgets can integrate native controls directly
into the visual design.

When enabled, the panel starts collapsed. Authors can place it beside or below the
chart. The expanded panel for a budget allocation could look like this.

```text
How would you allocate your budget?

            Visual allocation chart

▾ Edit values

Housing          [ 40 ] %    [−] [+]
Food             [ 20 ] %    [−] [+]
Transportation   [ 20 ] %    [−] [+]
Savings          [ 20 ] %    [−] [+]

Total              100%

[Undo] [Redo]
```

### Screen reader navigation

Present the question first and associate instructions with the relevant controls.
Make the semantic view discoverable without a visual settings menu. Keep focus on the
same object across redraws and provide a predictable destination when an object disappears.

Expose each action once in the accessibility tree. Avoid duplicate announcements from SVG
and HTML. Provide equivalent information and actions for Canvas.

## 8. Feedback after changes

A single edit can change several answers. Under `maintainSum`, increasing Housing from
40% to 50% can redistribute the remaining budget.

> Housing increased to 50 percent. Three other allocations were adjusted.
> Total remains 100 percent.

A rejected edit should explain the reason.

> Cannot increase Housing. The remaining allocations are locked.

A ranking change should convey the new position.

> Research moved to position 2 of 5.

| Event | Feedback |
| --- | --- |
| Value changed | Updated value and unit |
| Constraint adjusted a value | Actual value and explanation |
| Constraint rejected a change | Reason and available alternative |
| Several rows changed | Concise summary |
| Stage changed | New question and instructions |
| Selection changed | Selected item or count |
| Undo or redo | Result of the operation |
| External update | Which information changed |

Use native control state and [accessible status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).
Announce completed actions once. Suppress intermediate animation frames and pointer
movements. Coordinate announcements across linked charts that share a dataset.

## 9. Accessibility across input methods and display settings

Target [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/) across generated interfaces.

| Area | Planned improvements |
| --- | --- |
| Visual focus | Show visible, unobscured focus indicators on marks, controls and handles by default. |
| Low vision | Allow text scaling, responsive reflow and browser zoom. |
| Colour perception | Pair colour with labels, patterns, shapes or outlines. |
| Contrast | Check default themes, control boundaries and interaction states. |
| High contrast | Respect forced colours and system colour preferences. |
| Motor accessibility | Increase target sizes, offer adjustable steps and provide alternatives to dragging. |
| Cognitive accessibility | Give plain-language instructions, predictable controls and clear error recovery. |
| Motion sensitivity | Respect reduced motion across renderers and UI components. |
| Speech control | Include visible labels in accessible names. |
| Touch accessibility | Make every essential hover action available by touch. |
| Localisation | Allow translation of instructions, units and announcements. Format values for the locale. |

[WCAG 2.5.7, Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
requires a single-pointer alternative to dragging unless an exception applies. Test both
keyboard operation and completion by clicking or tapping without dragging.

## 10. Implementation phases

Phases 1–4 establish the first complete workflows. Phases 5–6 extend coverage.
Start the regression checks in phase 7 with the first change and expand them throughout.

### Phase 1 · Establish the baseline (P0)

- Inventory marks, edits, drivers, widgets, elements and UI parts.
- Record what a person can read and change through each input method.
- Enable visible keyboard focus by default and correct misleading SVG roles.
- Audit unnamed controls, keyboard traps and default themes.
- Add initial accessibility regression tests.

**Completion criterion**

A coverage matrix shows which tasks each input method can complete.

### Phase 2 · Extend external controls (P0)

- Give edits stable identities and allow controls to target unnamed edits.
- Expose operations and parameter types.
- Report accepted, adjusted, unchanged and rejected writes.
- Preserve object identity across insertion and reordering.
- Verify constraints, history, locks and stage behaviour.

**Completion criterion**

Common interactions can run programmatically using values and object identities.

### Phase 3 · Build the semantic view (P0)

- Introduce `chart.semantics()` and resolve meaningful objects from charts and widgets.
- Describe labels, units, groups, relationships and reading order.
- Provide summaries, tables, lists and relationship descriptions.
- Define how custom marks and edits describe their semantics.
- Add JSON metadata and author diagnostics.

**Completion criterion**

SVG and Canvas expose the same information and available actions.

### Phase 4 · Generate native controls (P0)

- Build the HTML view and synchronise changes in both directions.
- Mount the separate Edit values panel only when requested, with optional custom placement.
- Preserve focus and announce committed changes.
- Start with slider, Likert, multiple choice, allocation, interval and ranking widgets.

**Completion criterion**

Complete the first six widgets independently with a screen reader,
a keyboard or a pointer without dragging.

### Phase 5 · Cover complex interactions (P1)

- Extend forecasts, drawing, histograms and probability distributions.
- Add sorting, Kanban, scatterplots and maps.
- Cover networks, hierarchies, diagrams and whiteboards.
- Add brushes, zoom, viewport controls, editable axes, legends and scales.

**Completion criterion**

Each interaction family provides equivalent operations. Document any
exception where spatial input forms an essential part of the question.

### Phase 6 · Integrate generated interfaces (P1)

- Update all built-in widgets, menus, handles and toolbars.
- Integrate the HTML view into MCP `show` cards and standalone exports.
- Preserve focus and announce changes from an agent.
- Make stage progression and submission accessible.
- Extend MCP validation to flag missing semantics and inaccessible actions.
- Update the Elicit.js authoring skill, examples and documentation.

**Completion criterion**

The same accessibility features reach library consumers, documentation
examples, standalone exports and MCP-generated interfaces.

### Phase 7 · Prevent regressions (P0 throughout)

- Add unit tests for semantic descriptions and equivalent edits.
- Add Playwright keyboard workflows, accessibility tree assertions and axe-core scans.
- Test contrast, forced colours, reduced motion and focus after redraws.
- Measure navigation and update performance on large datasets.
- Test with assistive technologies and disabled participants.

**Completion criterion**

Each new feature includes accessibility checks as a release criterion.

## 11. Testing equivalent answers

Start each test with the same rows and the same task. For example, allocate 50% to
Housing using a pointer drag, the keyboard, a native number input and an external control.

Compare the complete resulting datasets, including every category that changed through
redistribution. Verify constraint outcomes, undo and redo behaviour, stage progression,
selection where applicable and submitted answers. Repeat the task on SVG and Canvas.

### Manual testing matrix

| Environment | What to verify |
| --- | --- |
| VoiceOver with Safari on macOS | Reading order, object descriptions and editing |
| NVDA with Firefox | Windows screen reader navigation |
| NVDA with Chrome | Chromium accessibility behaviour |
| VoiceOver with Safari on iOS | Touch exploration and editing |
| TalkBack with Chrome on Android | Mobile form interaction |
| Keyboard only | Full task completion and focus recovery |
| Voice Control | Discovery and activation by visible label |
| Forced colours | State and focus visibility |
| 200–400% zoom | Readability and reflow |

Automated scans cannot establish whether a person understands a question or can express
the intended answer. Conduct usability studies with disabled participants before making
broad accessibility claims.

## 12. First prototype

Start with the [allocation widget](packages/elicitjs/src/widgets/allocation.ts).
A single task exercises numerical editing, multiple objects, derived totals, redistribution,
feedback, shared datasets, focus and undo history.

1. Read the question, each category, the current allocation and the total.
2. Change Housing from 40% to 50% through each input method.
3. Verify that the chart and native controls agree on every resulting allocation.
4. Announce the redistribution once and keep focus on Housing.
5. Exercise a rejected change with locked allocations and explain the result.
6. Undo and redo the change. Verify the linked chart and the submitted rows.

Next, test an unanswered Likert scale, a ranking widget and a network editor.
The three tasks exercise creation, reordering and relationships that a table of existing
values alone cannot express.

The long-term goal is for authors to declare the information, edits and constraints once.
Elicit.js should use those declarations to explain the task and offer equivalent ways
to read and change the answer.
