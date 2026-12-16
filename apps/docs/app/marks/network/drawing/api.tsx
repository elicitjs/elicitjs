import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "node(options)",
    json: ['plot.node'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">node()</code> draws a dot
        with a label as one mark. <code className="inline">node()</code> is a preset over{" "}
        <code className="inline">composite</code> and expands into an ordinary{" "}
        <code className="inline">point</code> and <code className="inline">text</code>.{" "}
        <code className="inline">node()</code> draws the rows of any table, not only a network&rsquo;s nodes.
      </>
    ),
    signatures: [
      "node({ channels, dx, dy, shape, size, format, table, edits, id }) → Mark[]",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            You state <code className="inline">x</code> and <code className="inline">y</code>{" "}
            once, and both parts use them. A <code className="inline">text</code> channel draws the
            label. The label channels, such as <code className="inline">fontSize</code>,{" "}
            <code className="inline">textAnchor</code>, <code className="inline">dx</code> and{" "}
            <code className="inline">dy</code>, go to the text. Every other channel, such as{" "}
            <code className="inline">fill</code>, <code className="inline">stroke</code>,{" "}
            <code className="inline">size</code> and <code className="inline">symbol</code>, goes to the dot.
          </>
        ),
      },
      {
        name: "dx / dy",
        type: "number | (d) => number",
        default: "0 / -16",
        desc: <>The label&rsquo;s offset from the dot, in px, positive right and down. <code className="inline">dx</code> and <code className="inline">dy</code> are label channels, so a field or a function can set the offset per row.</>,
      },
      {
        name: "shape",
        type: '"circle" | "square"',
        default: '"circle"',
        desc: <>The shape of the dot. <code className="inline">node()</code> passes <code className="inline">shape</code> to the <code className="inline">point</code> part.</>,
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Formats the label for display: a d3-format string, or{" "}
            <code className="inline">(v) ={'>'} string</code>. The column keeps its value.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">node()</code> attaches no edits of its own. Put{" "}
        <code className="inline">move()</code> on <code className="inline">x</code>,{" "}
        <code className="inline">editText()</code> on <code className="inline">text</code>,
        and <code className="inline">edit.network.connect()</code> on a{" "}
        <code className="inline">ports</code> channel. An edit on{" "}
        <code className="inline">x</code> or <code className="inline">y</code> grabs the dot.
      </>
    ),
  },
];
