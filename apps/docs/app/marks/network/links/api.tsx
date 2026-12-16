import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "link(options)",
    json: ['plot.link'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">link()</code> draws one
        line per row of the links table, between the two nodes that the row references.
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
            Every channel is optional. The schema of the links table names the two ends, so
            no channel names them. <code className="inline">x</code> and <code className="inline">y</code> set
            how a <em>node</em> is positioned, and default to the{" "}
            <code className="inline">x</code> and <code className="inline">y</code> columns of the nodes
            table. <code className="inline">text</code> draws a label on the path.{" "}
            <code className="inline">curve</code>, <code className="inline">arrow</code>,{" "}
            <code className="inline">sourceArrow</code>, <code className="inline">targetArrow</code> and{" "}
            <code className="inline">arrowSize</code> take a column, so one mark can draw several kinds
            of connector. The style channels, <code className="inline">stroke</code>,{" "}
            <code className="inline">strokeWidth</code>, <code className="inline">strokeDash</code> and{" "}
            <code className="inline">opacity</code>, read the link row. When{" "}
            <code className="inline">sourceSide</code>, <code className="inline">targetSide</code>,{" "}
            <code className="inline">sourceOffset</code> or <code className="inline">targetOffset</code>{" "}
            names a <code className="inline">field</code>, a connection writes the end&rsquo;s side or
            place to that column.
          </>
        ),
      },
      {
        name: "curve",
        type: '"line" | "step" | "stepBefore" | "stepAfter" | "orthogonal" | "arc" | "bezier"',
        default: '"line"',
        desc: (
          <>
            Sets the connector&rsquo;s shape. <code className="inline">step</code> and its two
            variants draw right-angled elbows between the node positions.{" "}
            <code className="inline">orthogonal</code> draws a flowchart elbow that docks to an edge
            of each node&rsquo;s box. <code className="inline">arc</code> draws a quadratic curve,
            and <code className="inline">bezier</code> draws a cubic curve whose ends leave along the
            horizontal or the vertical. A link whose source and target name the same node draws a
            loop, whatever <code className="inline">curve</code> says.
          </>
        ),
      },
      {
        name: "curvature",
        type: 'number | "auto"',
        default: '"auto"',
        desc: (
          <>
            Sets how far a link bows, as a fraction of its length.{" "}
            <code className="inline">"auto"</code> sets the bow from the rows: links that share a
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
            Sets the gap between adjacent links of one pair under{" "}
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
            Sets which ends carry a marker. <code className="inline">"auto"</code> draws
            a marker at the target end when the links table declares{" "}
            <code className="inline">directed: true</code>, and no marker otherwise.{" "}
            <code className="inline">true</code> stands for <code className="inline">"target"</code>,
            and <code className="inline">false</code> stands for{" "}
            <code className="inline">"none"</code>.
          </>
        ),
      },
      {
        name: "sourceArrow / targetArrow",
        type: '"triangle" | "open" | "dot" | "circle" | "diamond" | "bar" | "hollowTriangle" | "hollowDiamond" | "one" | "onlyOne" | "zeroOrOne" | "many" | "oneOrMany" | "zeroOrMany"',
        default: '"triangle"',
        desc: (
          <>
            Names the marker that an end draws, at each end where <code className="inline">arrow</code>{" "}
            puts a marker. The option reads per row. As a channel, the option reads a categorical
            column whose values are marker names. An unknown name logs a warning and draws a
            triangle. See <a href="#markers">Arrowheads and markers</a>.
          </>
        ),
      },
      {
        name: "arrowSize",
        type: "number",
        default: "8",
        desc: (
          <>
            Sets a marker&rsquo;s size in px: a triangle&rsquo;s length and width. Elicit.js draws
            every marker at this size, and reads the size per row. The line stops where a solid
            marker begins, and the marker&rsquo;s tip touches the node&rsquo;s outline.
          </>
        ),
      },
      {
        name: "loopRadius",
        type: "number",
        default: "22",
        desc: <>Sets how far a self-loop reaches out from its node, in px. Further loops on one node take the other edges, then nest.</>,
      },
      {
        name: "inset",
        type: "number",
        default: "0",
        desc: (
          <>
            Sets how far from a node&rsquo;s outline a link stops, in px, measured along the
            link&rsquo;s direction at that end.{" "}
            <code className="inline">sourceInset</code> and{" "}
            <code className="inline">targetInset</code> set each end separately. An end at a
            port touches the port. With no node mark, Elicit.js measures the inset from the
            node&rsquo;s position.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "number",
        default: "8",
        desc: <>Rounds the turns of an <code className="inline">"orthogonal"</code> connector, in px. <code className="inline">0</code> draws square corners.</>,
      },
      {
        name: "sourceSide",
        type: '"auto" | "top" | "right" | "bottom" | "left"',
        default: '"auto"',
        desc: (
          <>
            Sets the side by which the connector leaves the source node.{" "}
            <code className="inline">"auto"</code> leaves the end unpinned: the end meets the
            facing port, or meets a node without ports as{" "}
            <code className="inline">dock</code> sets. A named side pins the end to that side.{" "}
            <code className="inline">targetSide</code> does the same for the other end. Both
            options read per row, as <code className="inline">curve</code> does. As a channel with a{" "}
            <code className="inline">field</code>, the option names the column that{" "}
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
            Sets where along its side the source end sits, as a fraction of the side from the
            side&rsquo;s middle, from <code className="inline">-0.5</code> to{" "}
            <code className="inline">0.5</code> (the corners). The node&rsquo;s outline can clamp the
            end further. A positive offset runs clockwise around the box.
            When the offset is unset, ends that share a side spread{" "}
            <code className="inline">gap</code> px apart.{" "}
            <code className="inline">targetOffset</code> does the same for the other end.
            Both options read per row, as a side does. When both the side channel and the offset
            channel of an end name a <code className="inline">field</code>,{" "}
            <code className="inline">connect</code> and <code className="inline">rewire</code> write
            the offset where an end lands on an edge.
          </>
        ),
      },
      {
        name: "dock",
        type: '"auto" | "side" | "slide" | channel',
        default: '"auto"',
        desc: (
          <>
            Sets how an unpinned end meets a node without ports.{" "}
            <code className="inline">"side"</code> places the end on the side that faces the other node.{" "}
            <code className="inline">"slide"</code> places the end on the outline, where the line
            toward the other end leaves the outline. <code className="inline">"auto"</code> picks{" "}
            <code className="inline">"side"</code> for <code className="inline">"orthogonal"</code>{" "}
            and <code className="inline">"slide"</code> for the other curves. The option reads per
            row, as <code className="inline">curve</code> does. See{" "}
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
            Sets the space kept between links, in px. Ends that share a side of a node spread{" "}
            <code className="inline">gap</code> apart, in an order that keeps the links from crossing
            next to the node. Parallel legs of <code className="inline">"orthogonal"</code> links
            run <code className="inline">gap</code> apart. <code className="inline">0</code> puts the
            ends on one side at one point and draws legs that share a line on top of each other. With{" "}
            <code className="inline">0</code>, orthogonal links between one pair of nodes still part
            by their <code className="inline">curvature</code>.
          </>
        ),
      },
      {
        name: "labelBackground",
        type: "boolean | string",
        default: "true",
        desc: (
          <>
            Draws a plate behind <code className="inline">channels.text</code>, so a label
            that sits on its own connector stays readable.{" "}
            <code className="inline">true</code> fills the plate with the theme&rsquo;s backdrop,
            which reads as a gap in the line. A colour string fills the plate with that colour.{" "}
            <code className="inline">false</code> draws the text without a plate.
          </>
        ),
      },
      {
        name: "labelOpacity",
        type: "number",
        default: "0.9",
        desc: <>Sets the plate&rsquo;s fill opacity. Lower the opacity to let the connector show through the plate.</>,
      },
      {
        name: "labelPadding",
        type: "number",
        default: "3",
        desc: <>Sets the space between the label and the plate&rsquo;s edge, in px.</>,
      },
      {
        name: "labelRadius",
        type: "number",
        default: "3",
        desc: <>Sets the plate&rsquo;s corner radius, in px.</>,
      },
      {
        name: "sourceInset / targetInset",
        type: "number",
        default: "inset",
        desc: <>Sets the inset of one end, in place of <code className="inline">inset</code>.</>,
      },
      {
        name: "targetOffset",
        type: "number | channel",
        default: "unset",
        desc: <>Sets where along its side the target end sits, as <code className="inline">sourceOffset</code> does for the source end.</>,
      },
      {
        name: "targetSide",
        type: '"auto" | "top" | "right" | "bottom" | "left"',
        default: '"auto"',
        desc: <>Sets the side by which the connector enters the target node, as <code className="inline">sourceSide</code> does for the source end.</>,
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Formats <code className="inline">channels.text</code> for display: a d3-format
            string, or <code className="inline">(v) ={'>'} string</code>. The label shows the
            formatted text, and the column keeps its value.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true",
        desc: (
          <>
            Draws a grip at each end that an edit writes. <code className="inline">'hit'</code> keeps the grip grabbable and
            invisible, and <code className="inline">false</code> removes the grip.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Sets the radius of each endpoint grip, in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: <>Sets the fill of each endpoint grip. Defaults to the theme&rsquo;s <code className="inline">handle</code> colour.</>,
      },
      {
        name: "table",
        type: "string",
        default: "the only links table",
        desc: (
          <>
            Names the links table to draw. When a dataset declares one links table,{" "}
            <code className="inline">link()</code> draws that table under any name. When a dataset
            declares several, a nesting table among them, a <code className="inline">link()</code>{" "}
            without <code className="inline">table</code> logs a warning and draws nothing.
          </>
        ),
      },
    ],
  },
];
