import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "text(options) · textX(options) · textY(options)",
    json: ['plot.text', 'plot.textX', 'plot.textY'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">text</code> places each label by both <code className="inline">x</code> and <code className="inline">y</code>. <code className="inline">textX</code> and <code className="inline">textY</code> place each label along one axis and at the plot&rsquo;s centre on the other axis.
      </>
    ),
    signatures: [
      "text({ channels, orientation, format, wrap, lineHeight, edits, id }) → Mark",
      "textX(options) → Mark   // value on x",
      "textY(options) → Mark   // value on y",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            The channel map. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "—",
        desc: (
          <>
            Places the label along one axis and at the plot&rsquo;s centre on the other axis. <code className="inline">'vertical'</code> places the label along y. <code className="inline">textY</code> and <code className="inline">textX</code> set <code className="inline">orientation</code>. Without <code className="inline">orientation</code>, <code className="inline">text</code> places the label on each axis through that axis&rsquo;s channel, and at the centre of an axis with no channel.
          </>
        ),
      },
      {
        name: "text, fontSize, textAnchor, lineAnchor, dx, dy",
        type: "shorthand",
        default: "—",
        desc: (
          <>
            Shorthands for constant channels, such as <code className="inline">text({'{'} dy: -8, lineAnchor: "bottom" {'}'})</code>.
          </>
        ),
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Formats the displayed value with a d3-format string, such as <code className="inline">".1f"</code>, or with <code className="inline">(v) ={'>'} string</code>. The field keeps its raw value. The <code className="inline">format</code> export holds helpers such as <code className="inline">format.number</code> and <code className="inline">format.percent</code>.
          </>
        ),
      },
      {
        name: "wrap",
        type: "number | true | fn",
        default: "—",
        desc: (
          <>
            Wraps the label at this width, in px. <code className="inline">true</code> wraps at the plot width. A function <code className="inline">(d, i, data) ={'>'} number</code> returns a width for each row, so a label can fit the box it sits in.
          </>
        ),
      },
      {
        name: "lineHeight",
        type: "number",
        default: "1.35 × fontSize",
        desc: "The distance between wrapped lines, in px.",
      },
      {
        name: "avoidOverlap",
        type: "boolean | number",
        default: "false",
        desc: (
          <>
            Moves colliding labels apart, so titles and annotations stay readable.{" "}
            <code className="inline">true</code> keeps a 4 px gap, and a number sets the gap in px.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Edits on the whole mark. An edit on one channel goes in <code className="inline">channels[ch].edit</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "linear | band",
        desc: "The label's position. On an axis with no channel, the label sits at the centre of the plot.",
      },
      {
        name: "x1 / x2 · y1 / y2",
        type: "linear | band",
        desc: "A span. The label sits at the span's middle. An unset end sits at the baseline, as on a rule.",
      },
      {
        name: "text",
        type: "field | const",
        desc: (
          <>
            The value to draw, read without a scale and passed through <code className="inline">format</code>.
          </>
        ),
      },
      {
        name: "fontSize",
        type: "field | const",
        desc: "The font size in px, read without a scale. Defaults to 12.",
      },
      {
        name: "textAnchor",
        type: "field | const",
        desc: (
          <>
            The horizontal anchor: <code className="inline">start</code>, <code className="inline">middle</code> or <code className="inline">end</code>. Defaults to <code className="inline">middle</code>.
          </>
        ),
      },
      {
        name: "lineAnchor",
        type: "field | const",
        desc: (
          <>
            The vertical anchor: <code className="inline">top</code>, <code className="inline">middle</code> or <code className="inline">bottom</code>. Defaults to <code className="inline">middle</code>. Elicit.js converts the anchor into the SVG <code className="inline">dominant-baseline</code>.
          </>
        ),
      },
      {
        name: "dx / dy",
        type: "field | const",
        desc: "Offsets in px from the encoded (x, y). The offsets move only the drawing. move() converts the pointer's position through the scale, so after a drag the row's (x, y) sits at the pointer and the label sits dx and dy away from the pointer.",
      },
      {
        name: "angle",
        type: "field | const",
        desc: (
          <>
            The rotation in degrees. When the channel has a scale, the angle goes through the scale, so <code className="inline">rotate()</code> converts the pointer back into the field&rsquo;s exact value.
          </>
        ),
      },
      {
        name: "fill, opacity",
        type: "const | field",
        desc: "The label's colour and opacity.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">text</code> node per row.
      </>
    ),
  },
];
