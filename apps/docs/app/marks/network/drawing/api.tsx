import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "link(options)",
    json: ['plot.link'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. One line per row of the
        links table, drawn between the two nodes it references.
      </>
    ),
    signatures: [
      "link({ channels, curve, curvature, spread, arrow, sourceArrow, targetArrow, arrowSize, inset, sourceInset, targetInset, loopRadius, cornerRadius, sourceSide, targetSide, sourceOffset, targetOffset, dock, gap, labelBackground, labelPadding, labelRadius, labelOpacity, format, handles, handleSize, handleColor, table, edits, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            All optional. The links table&rsquo;s schema names the two ends, so no channel does.{" "}
            <code className="inline">x</code>/<code className="inline">y</code> say how a <em>node</em> is
            positioned (default: the node table’s <code className="inline">x</code> and{" "}
            <code className="inline">y</code>). <code className="inline">text</code> draws a label on the
            path. <code className="inline">curve</code>, <code className="inline">arrow</code>,{" "}
            <code className="inline">sourceArrow</code>, <code className="inline">targetArrow</code> and{" "}
            <code className="inline">arrowSize</code> take a column, so one mark can draw several kinds
            of connector. Style channels (
            <code className="inline">stroke</code>, <code className="inline">strokeWidth</code>,{" "}
            <code className="inline">opacity</code>) read the link row.{" "}
            <code className="inline">sourceSide</code>/<code className="inline">targetSide</code>{" "}
            and <code className="inline">sourceOffset</code>/<code className="inline">targetOffset</code>{" "}
            with a <code className="inline">field</code> name the columns a connection writes
            its sides and places to.
          </>
        ),
      },
      {
        name: "curve",
        type: '"line" | "step" | "stepBefore" | "stepAfter" | "orthogonal" | "arc" | "bezier"',
        default: '"line"',
        desc: (
          <>
            The connector’s shape. <code className="inline">step</code> and its two variants
            are right-angled elbows drawn between node centres; <code className="inline">orthogonal</code>
            is the flowchart elbow, docked to each node&rsquo;s box edge.{" "}
            <code className="inline">arc</code> is a quadratic bow and{" "}
            <code className="inline">bezier</code> a cubic with square tangents. A link
            whose source and target are the same node draws a loop whatever you set here.
          </>
        ),
      },
      {
        name: "curvature",
        type: 'number | "auto"',
        default: '"auto"',
        desc: (
          <>
            How far a link bows, as a fraction of its length.{" "}
            <code className="inline">"auto"</code> reads it off the data: links sharing a
            pair of nodes fan apart, and a pair joined by one link stays straight. A number
            bows every link by that amount.
          </>
        ),
      },
      {
        name: "spread",
        type: "number",
        default: "0.16",
        desc: (
          <>
            The gap between adjacent links of one pair under{" "}
            <code className="inline">curvature: "auto"</code>.
          </>
        ),
      },
      {
        name: "arrow",
        type: '"auto" | "none" | "target" | "source" | "both"',
        default: '"auto"',
        desc: (
          <>
            Which ends carry a marker. <code className="inline">"auto"</code> draws
            one at the target end when the links table declares{" "}
            <code className="inline">directed: true</code>, and none otherwise.{" "}
            <code className="inline">true</code> and <code className="inline">false</code>{" "}
            are accepted for <code className="inline">"target"</code> and{" "}
            <code className="inline">"none"</code>.
          </>
        ),
      },
      {
        name: "sourceArrow / targetArrow",
        type: '"triangle" | "open" | "dot" | "circle" | "diamond" | "bar" | "one" | "onlyOne" | "zeroOrOne" | "many" | "oneOrMany" | "zeroOrMany"',
        default: '"triangle"',
        desc: (
          <>
            The marker an end draws, where <code className="inline">arrow</code> puts one. Reads
            per row; as a channel, from a categorical column whose values are marker names. An
            unknown name logs a warning and draws a triangle. See{" "}
            <a href="#markers">Arrowheads and markers</a>.
          </>
        ),
      },
      {
        name: "arrowSize",
        type: "number",
        default: "8",
        desc: (
          <>
            A marker&rsquo;s size in px: a triangle&rsquo;s length and width. Every marker is drawn
            on it. Reads per row. The line stops where a solid marker begins, so the tip touches
            the node&rsquo;s outline.
          </>
        ),
      },
      {
        name: "loopRadius",
        type: "number",
        default: "22",
        desc: <>How far a self-loop reaches out from its node, in px. More loops on one node take other edges, then nest.</>,
      },
      {
        name: "inset",
        type: "number",
        default: "0",
        desc: (
          <>
            The connection buffer: how far from a node&rsquo;s outline a link stops, in px,
            along the link&rsquo;s own direction there.{" "}
            <code className="inline">sourceInset</code> and{" "}
            <code className="inline">targetInset</code> set each end separately. An end at a
            port touches the port. With no node mark, it is measured from the
            node&rsquo;s position.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "number",
        default: "8",
        desc: <>Rounds the turns of a <code className="inline">"orthogonal"</code> connector, in px. <code className="inline">0</code> draws square corners.</>,
      },
      {
        name: "sourceSide",
        type: '"auto" | "top" | "right" | "bottom" | "left"',
        default: '"auto"',
        desc: (
          <>
            Which side the connector leaves the source node by.{" "}
            <code className="inline">"auto"</code> (the default) leaves it unpinned: it meets
            the facing port, or a node without ports as{" "}
            <code className="inline">dock</code> says. A named side pins it there.{" "}
            <code className="inline">targetSide</code> does the same for the other end. Both
            read per row like <code className="inline">curve</code>. As a channel with a{" "}
            <code className="inline">field</code>, the column is also what{" "}
            <code className="inline">connect</code> and <code className="inline">rewire</code>{" "}
            write.
          </>
        ),
      },
      {
        name: "sourceOffset",
        type: "number | channel",
        default: "unset",
        desc: (
          <>
            Where along its side the source end sits, as a fraction of the side from its
            middle, <code className="inline">-0.5</code> to <code className="inline">0.5</code>{" "}
            (the corners); the node&rsquo;s outline stops it at its edge. Positive runs
            clockwise around the box. Unset, ends sharing a side spread{" "}
            <code className="inline">gap</code> px apart.{" "}
            <code className="inline">targetOffset</code> does the same for the other end.
            Both read per row like a side, and neither writes to the dataset.
          </>
        ),
      },
      {
        name: "dock",
        type: '"auto" | "side" | "slide" | channel',
        default: '"auto"',
        desc: (
          <>
            How an unpinned end meets a node without ports.{" "}
            <code className="inline">"side"</code>: on the side facing the other node.{" "}
            <code className="inline">"slide"</code>: on the outline, where the line toward
            the other end leaves it. <code className="inline">"auto"</code> is{" "}
            <code className="inline">"side"</code> for <code className="inline">"orthogonal"</code>{" "}
            and <code className="inline">"slide"</code> for the other curves. Reads per row
            like <code className="inline">curve</code>; see{" "}
            <a href="/marks/network/ports#routing">Where a link meets a node</a>.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "10",
        desc: (
          <>
            The space kept between links, in px. Ends sharing a side of a node spread this far
            apart, ordered so they don&rsquo;t cross by the node, and parallel legs of{" "}
            <code className="inline">"orthogonal"</code> links run this far apart.{" "}
            <code className="inline">0</code> puts them on one line.
          </>
        ),
      },
      {
        name: "labelBackground",
        type: "boolean | string",
        default: "true",
        desc: (
          <>
            A plate behind <code className="inline">channels.text</code>, so a label
            sitting on its own connector stays readable.{" "}
            <code className="inline">true</code> uses the theme&rsquo;s backdrop, which
            reads as a gap in the line; a colour string sets it outright;{" "}
            <code className="inline">false</code> draws the text alone.
          </>
        ),
      },
      {
        name: "labelOpacity",
        type: "number",
        default: "0.9",
        desc: <>The plate&rsquo;s fill opacity — lower it to let the connector show through.</>,
      },
      {
        name: "labelPadding",
        type: "number",
        default: "3",
        desc: <>Space between the label and the plate&rsquo;s edge, in px.</>,
      },
      {
        name: "labelRadius",
        type: "number",
        default: "3",
        desc: <>The plate&rsquo;s corner radius, in px.</>,
      },
      {
        name: "sourceInset / targetInset",
        type: "number",
        default: "inset",
        desc: <>Override <code className="inline">inset</code> for one end only.</>,
      },
      {
        name: "targetOffset",
        type: "number | channel",
        default: "unset",
        desc: <>Where along its side the target end sits; see <code className="inline">sourceOffset</code>.</>,
      },
      {
        name: "targetSide",
        type: '"auto" | "top" | "right" | "bottom" | "left"',
        default: '"auto"',
        desc: <>Which side the connector enters the target node by; see <code className="inline">sourceSide</code>.</>,
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Display formatter for <code className="inline">channels.text</code>: a d3-format
            string, or <code className="inline">(v) ={'>'} string</code>. It formats the label;
            the column keeps its value.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true",
        desc: (
          <>
            Endpoint grips, drawn where a channel carries an edit. <code className="inline">'hit'</code> keeps the grip grabbable and
            invisible.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Pixel radius of each endpoint grip.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: <>Grip fill. Defaults to the theme&rsquo;s <code className="inline">handle</code> colour.</>,
      },
      {
        name: "table",
        type: "string",
        default: "the only links table",
        desc: (
          <>
            Which links table to draw, by name. A dataset with one needs no{" "}
            <code className="inline">table</code>, whatever you called it. With several, a
            nesting table among them, a <code className="inline">link</code> that names none
            warns and draws nothing.
          </>
        ),
      },
    ],
  },
  {
    name: "node(options)",
    json: ['plot.node'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. A dot with a label, as one
        mark — a preset over <code className="inline">composite</code>, so it desugars into
        an ordinary <code className="inline">point</code> and{" "}
        <code className="inline">text</code>. Not network-specific: point it at any table.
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
            <code className="inline">x</code>/<code className="inline">y</code> are stated
            once for both parts. A <code className="inline">text</code> channel draws the
            label. Label channels (<code className="inline">fontSize</code>,{" "}
            <code className="inline">textAnchor</code>, <code className="inline">dx</code>,{" "}
            <code className="inline">dy</code>) go to the text; every other channel (<code className="inline">fill</code>,{" "}
            <code className="inline">stroke</code>, <code className="inline">size</code>,{" "}
            <code className="inline">symbol</code>) goes to the dot.
          </>
        ),
      },
      {
        name: "dx / dy",
        type: "number | (d) => number",
        default: "0 / -16",
        desc: <>The label&rsquo;s offset from the dot in px, positive right and down. Both are label channels, so a field or a function sets them per row.</>,
      },
      {
        name: "shape",
        type: '"circle" | "square"',
        default: '"circle"',
        desc: <>Passed to the dot.</>,
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Display formatter for the label: a d3-format string, or{" "}
            <code className="inline">(v) ={'>'} string</code>. Display-only.
          </>
        ),
      },
    ],
    returns: (
      <>
        Add the edits you want. Put{" "}
        <code className="inline">move()</code> on <code className="inline">x</code>,{" "}
        <code className="inline">editText()</code> on <code className="inline">text</code>,
        and <code className="inline">edit.network.connect()</code> on a{" "}
        <code className="inline">ports</code> channel. An edit on{" "}
        <code className="inline">x</code>/<code className="inline">y</code> grabs the dot.
      </>
    ),
  },
];
