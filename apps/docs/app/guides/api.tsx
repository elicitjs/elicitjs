import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.custom(build)",
    json: ['guides.custom'],
    summary: (
      <>
        <code className="inline">guides.custom</code> calls <code className="inline">build</code> with the guide context on each render and draws the nodes that <code className="inline">build</code> returns. Each namespace names its author-built form <code className="inline">custom</code>: <code className="inline">edit.custom</code>, <code className="inline">constraints.custom</code> and <code className="inline">guides.custom</code>.
      </>
    ),
    signatures: [
      "guides.custom((ctx) => FeatureNode[], { tracksPointer }) → Guide",
    ],
    options: [
      {
        name: "ctx",
        type: "object",
        default: "—",
        desc: (
          <>
            The guide context: <code className="inline">{'{'} data, scales, constraints, features, featureNodes, ui, effects, theme, width, height, margins, stage {'}'}</code>.
          </>
        ),
      },
      {
        name: "return",
        type: "FeatureNode[]",
        default: "—",
        desc: (
          <>
            The nodes to draw. Elicit.js draws every node with <code className="inline">pointerEvents: 'none'</code>, so gestures pass through a custom guide.
          </>
        ),
      },
      {
        name: "tracksPointer",
        type: "boolean",
        default: "false",
        desc: (
          <>
            With <code className="inline">true</code>, Elicit.js draws the guide again each time the pointer moves over the chart, so <code className="inline">build</code> can read <code className="inline">ctx.ui.pointer</code> and <code className="inline">ctx.ui.hit</code>.
          </>
        ),
      },
      {
        name: "node.background",
        type: "boolean",
        default: "false",
        desc: (
          <>
            With <code className="inline">true</code>, Elicit.js draws the node behind the gridlines and marks, as for a track or a cell grid.
          </>
        ),
      },
    ],
  },
  {
    name: "Instrument affordances",
    json: ['guides.prompt', 'guides.options', 'guides.cellGrid', 'guides.sliderTrack', 'guides.quadrants'],
    summary: (
      <>
        Guides that draw the chrome of a survey instrument. Pass these guides in <code className="inline">guides: [...]</code> like any other guide. The built-in <a href="/widgets">widgets</a> draw with these guides, so an instrument that you build by hand takes the same look.
      </>
    ),
    signatures: [
      "guides.prompt(text, { y }) → Guide            // the question, in the top margin",
      "guides.options({ labelOffset, size, control }) → Guide   // a choice's options",
      "guides.cellGrid({ padding }) → Guide          // a matrix's cells + headers",
      "guides.sliderTrack({ format }) → Guide        // a track with end labels",
      "guides.quadrants({ xTitle, yTitle }) → Guide            // centred axes + four end labels",
    ],
    options: [
      {
        name: "prompt.y",
        type: "number",
        default: "-18",
        desc: (
          <>
            The prompt&rsquo;s position in px, relative to the top of the plot. <code className="inline">y</code> defaults to <code className="inline">-18</code>. A lower value lifts the prompt clear of column headers or an axis title.
          </>
        ),
      },
      {
        name: "options.size / labelOffset",
        type: "number",
        default: "design / 30",
        desc: (
          <>
            <code className="inline">size</code> sets the ring&rsquo;s radius in px. <code className="inline">labelOffset</code> sets the distance from the ring&rsquo;s centre down to the label, in px.
          </>
        ),
      },
      {
        name: "options.control",
        type: '"radio" | "check"',
        default: '"radio"',
        desc: (
          <>
            The control that a box design draws in each option: <code className="inline">"radio"</code> for one answer, <code className="inline">"check"</code> for several.
          </>
        ),
      },
      {
        name: "cellGrid.padding",
        type: "number",
        default: "3",
        desc: "Each cell's inset from its band, in px.",
      },
      {
        name: "sliderTrack.format",
        type: "fn",
        default: "String",
        desc: "Formats the two end labels.",
      },
      {
        name: "quadrants.xTitle / yTitle",
        type: "string",
        default: "—",
        desc: "The variable name that labels the high and low ends of each axis.",
      },
    ],
  },
];
