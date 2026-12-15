import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.custom(build)",
    json: ['guides.custom'],
    summary: (
      <>
        Draw your own non-interactive nodes from the live render context. One word for &ldquo;author your own&rdquo; in every namespace — cf. <code className="inline">edit.custom</code> and <code className="inline">constraints.custom</code>.
      </>
    ),
    signatures: [
      "guides.custom((ctx) => FeatureNode[]) → Guide",
    ],
    options: [
      {
        name: "ctx",
        type: "object",
        default: "—",
        desc: "The guide context: { scales, state, features, featureNodes, ui, effects, width, height, stage }.",
      },
      {
        name: "return",
        type: "FeatureNode[]",
        default: "—",
        desc: "Nodes to draw. Every one is tagged pointerEvents: 'none', so a custom guide can never capture a gesture.",
      },
      {
        name: "node.background",
        type: "boolean",
        default: "false",
        desc: "Draw this node behind the marks — a track, a cell grid — rather than in front.",
      },
    ],
  },
  {
    name: "Instrument affordances",
    json: ['guides.prompt', 'guides.options', 'guides.cellGrid', 'guides.sliderTrack', 'guides.quadrants'],
    summary: (
      <>
        The chrome a survey instrument draws itself with. Guides like any other — pass them in <code className="inline">guides: [...]</code>. The built-in <a href="/widgets">widgets</a> are assembled from these, so a hand-built instrument gets the same look.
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
        default: "—",
        desc: "Lift the prompt clear of whatever sits below it — column headers, an axis title.",
      },
      {
        name: "options.size / labelOffset",
        type: "number",
        default: "design / 30",
        desc: "Ring radius in px, and the label's distance below it.",
      },
      {
        name: "options.control",
        type: '"radio" | "check"',
        default: '"radio"',
        desc: "One answer or several: which control a box design draws in each option.",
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
        desc: "How the two end labels read.",
      },
      {
        name: "quadrants.xTitle / yTitle",
        type: "string",
        default: "—",
        desc: "The variable name to label each axis's high and low ends with.",
      },
    ],
  },
];
