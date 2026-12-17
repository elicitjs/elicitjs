import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "widgets.likert · multipleChoice · slider · matrix · lineCone · ranking · allocation · …",
    json: ['widgets.allocation', 'widgets.histogram', 'widgets.interval', 'widgets.labeledValue', 'widgets.likert', 'widgets.lineCone', 'widgets.matrix', 'widgets.multipleChoice', 'widgets.probabilityTokens', 'widgets.ranking', 'widgets.region', 'widgets.slider', 'widgets.thermometer'],
    summary: (
      <>
        Import <code className="inline">widgets</code> from <code className="inline">elicitjs</code>. Each widget function returns an <code className="inline">ElicitSpec</code>, which you pass to <code className="inline">Elicit</code>. The chart draws one dataset, so <code className="inline">getData()</code> returns the answer.
      </>
    ),
    signatures: [
      "likert({ question, options, value, onChange }) → ElicitSpec",
      "multipleChoice({ question, options, maxChoices, value, onChange }) → ElicitSpec",
      "slider({ question, domain, step, value, format, onChange }) → ElicitSpec",
      "thermometer({ question, domain, step, value, onChange }) → ElicitSpec",
      "matrix({ question, questions, options, value, onChange }) → ElicitSpec",
      "ranking({ question, options, onChange }) → ElicitSpec",
      "allocation({ question, options, total, strategy, step, labels, value, onChange }) → ElicitSpec",
      "histogram({ question, bins, domain, value, onChange }) → ElicitSpec",
      "probabilityTokens({ question, bins, maxTokens, onChange }) → ElicitSpec",
      "interval({ question, category, value: { mean, lo, hi }, domain, symmetric, onChange }) → ElicitSpec",
      "region({ question, domain: { x, y }, value: { x1, x2, y1, y2 }, onChange }) → ElicitSpec",
      "lineCone({ question, xTitle, yTitle, value: { r, spread }, render, samples, seed, onChange }) → ElicitSpec",
      "labeledValue({ question, input, value, domain, label, onChange }) → ElicitSpec",
    ],
    options: [
      {
        name: "question",
        type: "string",
        default: "''",
        desc: <>The prompt that Elicit.js draws in the chart&rsquo;s top margin. An empty <code className="inline">question</code> draws no prompt.</>,
      },
      {
        name: "onChange",
        type: "(data) => void",
        default: "—",
        desc: <>Elicit.js calls <code className="inline">onChange</code> with each committed answer. A hover preview does not call <code className="inline">onChange</code>.</>,
      },
      {
        name: "width / height / stage / theme",
        type: "—",
        default: "per widget",
        desc: (
          <>
            Ordinary spec options that every widget passes through to its spec, so a survey can size and theme every instrument in one place. <code className="inline">lineCone</code> sets its own two stages, so <code className="inline">lineCone</code> takes no <code className="inline">stage</code>. An option that a widget does not read logs a warning. See <a href="/theming">Theming</a> and <a href="/editing/probe#basics">Stages</a>.
          </>
        ),
      },
      {
        name: "options",
        type: "any[]",
        default: "[] / ['A','B','C','D']",
        desc: (
          <>
            The choices, placed on a band scale. <code className="inline">likert</code> answers with one choice, <code className="inline">matrix</code> with one choice for each question and <code className="inline">multipleChoice</code> with up to <code className="inline">maxChoices</code> choices. These three default to no choices. <code className="inline">ranking</code> puts the choices in order, and <code className="inline">allocation</code> splits its budget between the choices. Both default to <code className="inline">['A','B','C','D']</code>.
          </>
        ),
      },
      {
        name: "value",
        type: "any",
        default: "—",
        desc: (
          <>
            The starting answer, on every widget that takes one. One value for <code className="inline">likert</code>, <code className="inline">slider</code>, <code className="inline">thermometer</code> and <code className="inline">labeledValue</code>. A list for <code className="inline">multipleChoice</code> and <code className="inline">matrix</code>, and one number per option for <code className="inline">allocation</code> and one per bin for <code className="inline">histogram</code>. An object for <code className="inline">interval</code> (<code className="inline">{"{ mean, lo, hi }"}</code>), <code className="inline">region</code> (<code className="inline">{"{ x1, x2, y1, y2 }"}</code>) and <code className="inline">lineCone</code> (<code className="inline">{"{ r, spread }"}</code>). A key you leave out keeps its default. <code className="inline">ranking</code> and <code className="inline">probabilityTokens</code> take none.
          </>
        ),
      },
      {
        name: "maxChoices",
        type: "number",
        default: "∞",
        desc: (
          <>
            <code className="inline">multipleChoice</code>: the most picks allowed. A <code className="inline">count()</code> constraint rejects a pick over the limit.
          </>
        ),
      },
      {
        name: "domain / step",
        type: "[min, max] / number",
        default: "[0, 100] / —",
        desc: (
          <>
            The value range, on every widget that has one: <code className="inline">slider</code>, <code className="inline">thermometer</code>, <code className="inline">labeledValue</code>, <code className="inline">interval</code>, and <code className="inline">histogram</code>&rsquo;s count axis (default <code className="inline">[0, 40]</code>). <code className="inline">region</code> takes one per axis, <code className="inline">{"{ x, y }"}</code> (default <code className="inline">[0, 10]</code> each). <code className="inline">step</code> sets the increment that a <code className="inline">slider</code>, <code className="inline">thermometer</code> or <code className="inline">allocation</code> answer snaps to. An <code className="inline">allocation</code> with a <code className="inline">step</code> that divides <code className="inline">total</code> keeps the sum exact: every share lands on a step.
          </>
        ),
      },
      {
        name: "format",
        type: "string | fn",
        default: "auto",
        desc: (
          <>
            <code className="inline">slider</code>: the format of the end labels.
          </>
        ),
      },
      {
        name: "questions",
        type: "any[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">matrix</code>: the questions, one for each row.
          </>
        ),
      },
      {
        name: "total",
        type: "number",
        default: "100",
        desc: (
          <>
            <code className="inline">allocation</code>: the amount to split between the <code className="inline">options</code>. A <code className="inline">maintainSum</code> constraint holds the bars to the total in the way that <code className="inline">strategy</code> sets.
          </>
        ),
      },
      {
        name: "strategy",
        type: "'redistribute' | 'cap'",
        default: "'redistribute'",
        desc: (
          <>
            <code className="inline">allocation</code>: how the bars keep to <code className="inline">total</code>, named as on <code className="inline">maintainSum</code>. With <code className="inline">'redistribute'</code>, the bars start equal and always sum to <code className="inline">total</code>, so a drag on one bar adjusts the other bars. With <code className="inline">'cap'</code>, the bars start at 0 unless <code className="inline">value</code> sets them, the sum stays at or under <code className="inline">total</code>, and a drag stops at the amount left. A <code className="inline">'cap'</code> allocation also draws <code className="inline">guides.remaining</code>, which shows the amount left.
          </>
        ),
      },
      {
        name: "labels",
        type: "boolean",
        default: "false",
        desc: (
          <>
            <code className="inline">allocation</code>: <code className="inline">true</code> writes each bar&rsquo;s value above the bar. The value follows the bar during a drag. The value shows as many decimals as <code className="inline">step</code> has, so a whole <code className="inline">step</code> shows whole numbers. With no <code className="inline">step</code>, the value shows up to two decimals.
          </>
        ),
      },
      {
        name: "bins / maxTokens",
        type: "any[] / number",
        default: "— / 20",
        desc: (
          <>
            <code className="inline">histogram</code> and <code className="inline">probabilityTokens</code>: the bins, and the number of tokens that <code className="inline">probabilityTokens</code> lets you place.
          </>
        ),
      },
      {
        name: "category",
        type: "string",
        default: "'estimate'",
        desc: (
          <>
            <code className="inline">interval</code>: the name of the estimated quantity. <code className="inline">value</code> sets the starting estimate and bounds, and defaults to 50%, 30% and 70% of the domain.
          </>
        ),
      },
      {
        name: "symmetric",
        type: "boolean",
        default: "false",
        desc: (
          <>
            <code className="inline">interval</code>: a drag on one cap mirrors the other cap about the mean. <code className="inline">symmetric: true</code> adds <code className="inline">constraints.symmetric</code> to the widget’s <code className="inline">follow</code>, <code className="inline">ordering</code> and <code className="inline">clamp</code>.
          </>
        ),
      },
      {
        name: "xTitle / yTitle",
        type: "string",
        default: "'x' / 'y'",
        desc: (
          <>
            <code className="inline">lineCone</code>: the two axis titles, drawn on the quadrant frame. <code className="inline">value</code> sets the starting correlation <code className="inline">r</code> and its width <code className="inline">spread</code>, which both default to 0.
          </>
        ),
      },
      {
        name: "render / samples / seed",
        type: "string / number",
        default: "'samples' / 60 / 7",
        desc: (
          <>
            <code className="inline">lineCone</code>: how the cone draws the spread (<code className="inline">'samples'</code>, <code className="inline">'region'</code> or <code className="inline">'gradient'</code>), the number of sample lines, and the seed that keeps the sample lines the same across renders.
          </>
        ),
      },
      {
        name: "input / label",
        type: "'number' | 'text' / string",
        default: "'number' / 'value'",
        desc: (
          <>
            <code className="inline">labeledValue</code>: <code className="inline">input</code> picks a number or a text answer, and <code className="inline">label</code> sets the name drawn beside the answer.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>ElicitSpec</b>: an ordinary spec that you can read, change and pass on. Each widget draws its chrome with <a href="/guides#widget-guides">guides</a>: <code className="inline">guides.prompt</code>, <code className="inline">guides.options</code>, <code className="inline">guides.cellGrid</code>, <code className="inline">guides.sliderTrack</code> and <code className="inline">guides.quadrants</code>. The Likert plain-API version on this page draws the same look with <code className="inline">guides.custom</code>.
      </>
    ),
  },
  {
    name: "theme.widget",
    json: ['spec'],
    summary: (
      <>
        The widget tokens. Set them through <code className="inline">theme</code> on a widget, on <code className="inline">Elicit</code> or with <code className="inline">setTheme</code>. <code className="inline">design</code> names the <a href="#designs">design</a>, and the other tokens set the colours and sizes that the design reads. A widget reads its theme when the widget function builds the spec.
      </>
    ),
    signatures: [
      'theme: "survey" | "surveyBlocks" | "surveyLines"',
      'theme: { extends: "survey", widget: { design, accent, corner, … } }',
    ],
    options: [
      { name: "design", type: '"ring" | "box" | "block" | "line" | string', default: '"ring"', desc: <>How the widgets are drawn: a built-in design, or one you <a href="#new-design">registered</a>.</> },
      { name: "accent / onAccent", type: "string", default: '"#2563eb" / "#ffffff"', desc: "The colour of a committed answer, and of the text and ticks drawn on the answer." },
      { name: "tint", type: "string", default: '"#e9f0fe"', desc: "The wash on a chosen option in the box design, and on a grabbed card in the block design." },
      { name: "surface / soft / stroke", type: "string", default: "white / light grey / grey", desc: "The fill of an option box or a card, the fill of a block or a bar's track, and the edge of a box or a card." },
      { name: "ring / track", type: "string", default: '"#cbd5e1" / "#e2e8f0"', desc: "The colour of an empty control, and of a track or a hairline." },
      { name: "cellFill / cellStroke", type: "string", default: '"#f8fafc" / "#e2e8f0"', desc: "The fill and the edge of a matrix cell in the ring design." },
      { name: "label / question", type: "string", default: '"#334155" / "#0f172a"', desc: "The colour of an option's label, and of the prompt." },
      { name: "grip / shadow", type: "string", default: "grey / translucent black", desc: "The colour of a ranking card's drag handle, and of the shadow under a lifted card." },
      { name: "labelSize / itemSize", type: "number", default: "12 / 13", desc: "The text size of an option's label, and of a list row or a card." },
      { name: "questionSize / questionWeight", type: "number", default: "13 / 400", desc: "The prompt's size and weight." },
      { name: "radius", type: "number", default: "11", desc: "The radius of a ring or a radio, and half a checkbox's side." },
      { name: "corner", type: "number", default: "10", desc: "The corner radius of a box, a block or a card." },
      { name: "gap", type: "number", default: "8", desc: "The space between options and between cards." },
      { name: "optionHeight / rowHeight", type: "number", default: "74 / 40", desc: "The height of an option in a row of boxes, and of a list row or a card." },
    ],
  },
  {
    name: "authoring.registerDesign(name, design)",
    json: false,
    summary: (
      <>
        Adds a design. Every widget draws with the design when <code className="inline">theme.widget.design</code> names the design. State the parts you change, and the design takes the other parts from <code className="inline">extends</code>. See <a href="#new-design">Adding a design</a>.
      </>
    ),
    signatures: [
      "authoring.registerDesign(name, { extends, list, tiles, option, answer, grid, track, thumb, card, slots, bar, theme })",
      "authoring.designNames() → string[]",
      "authoring.labelNode(text, x, y, tokens, { width, anchor, fill, fontSize, fontWeight }) → node",
      "authoring.checkNode(cx, cy, tokens) → node",
      "authoring.controlNodes(cx, cy, control, selected, tokens) → node[]",
    ],
    options: [
      { name: "extends", type: "string", default: '"ring"', desc: "The design that supplies every part you leave out." },
      { name: "list / tiles", type: "boolean", default: "false", desc: <>
        <code className="inline">list</code> stacks multiple choice as a list. <code className="inline">tiles</code> sizes the plot to the options from <code className="inline">optionHeight</code>, <code className="inline">rowHeight</code> and <code className="inline">gap</code>.
      </> },
      { name: "option", type: "(option, tokens) => node[]", default: "from extends", desc: "Draws one option: its box, its empty control and its label." },
      { name: "answer", type: "(option, tokens) => { shape, size, corner, left, top }", default: "from extends", desc: <>Returns the answer&apos;s ink: a <code className="inline">dot</code> or a <code className="inline">square</code> on the control, or a <code className="inline">block</code> that fills the option.</> },
      { name: "grid / slots", type: "(box, tokens) => node[]", default: "from extends", desc: "Draw the chrome around a whole matrix, and the lines between the slots of a ranking list." },
      { name: "track / thumb", type: "(track, tokens) => node[] / (tokens) => { size, fill, stroke, strokeWidth }", default: "from extends", desc: "Draws a slider's track, and returns the style of the slider's handle." },
      { name: "card", type: "(card, tokens) => part[]", default: "from extends", desc: <>Returns a ranking card&apos;s parts, back to front: <code className="inline">body</code>, <code className="inline">badge</code>, <code className="inline">rank</code>, <code className="inline">label</code>, <code className="inline">grip</code>. Each part takes <code className="inline">left</code> or <code className="inline">right</code> and its own paint.</> },
      { name: "bar", type: "(tokens) => { corner, fillOpacity, track }", default: "from extends", desc: "Returns the style of a bar in the widgets drawn on chart axes." },
      { name: "theme", type: "ThemeSpec", default: "—", desc: <>Registers a named theme under the design&apos;s name, with <code className="inline">widget.design</code> set to it.</> },
    ],
  },
];
