import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "rect(options) · rectX(options) · rectY(options)",
    json: ['plot.rect', 'plot.rectX', 'plot.rectY'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">rect</code> sets the extent on each axis from that axis&rsquo;s channels. <code className="inline">rectX</code> draws x from the baseline to the value, and <code className="inline">rectY</code> draws y from the baseline to the value. All three take these options.
      </>
    ),
    signatures: [
      "rect({ channels, orientation, width, height, cornerRadius, gradient, edits, id }) → Mark",
      "rectX(options) → Mark   // value on x",
      "rectY(options) → Mark   // value on y",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            The channels. Each axis takes a span (<code className="inline">x1</code>/<code className="inline">x2</code>, <code className="inline">y1</code>/<code className="inline">y2</code>), a band, a size or a single value. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            A background image: Elicit.js paints the image at a URL inside each rect in place of the fill. The channel takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "—",
        desc: (
          <>
            Draws one axis from the baseline to the value: <code className="inline">'vertical'</code> draws y, and <code className="inline">'horizontal'</code> draws x. <code className="inline">rectY</code> and <code className="inline">rectX</code> set the orientation. Without <code className="inline">orientation</code>, <code className="inline">rect</code> reads each axis from that axis&rsquo;s channels: a span, a size, a band or a value.
          </>
        ),
      },
      {
        name: "width / height",
        type: "number",
        default: "—",
        desc: (
          <>
            Sets a fixed size in px for every rect, centred on the row&rsquo;s <code className="inline">x</code> or <code className="inline">y</code>. A size takes precedence over a band and over a length from the baseline. The <code className="inline">width</code> and <code className="inline">height</code> channels set the size per row.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "number | (d) => number",
        default: "theme (0)",
        desc: (
          <>
            Sets the corner radius in px for every rect. A function of the row, or a <code className="inline">cornerRadius</code> channel, sets the radius per row. Defaults to the theme&rsquo;s <code className="inline">marks.rect.cornerRadius</code>.
          </>
        ),
      },
      {
        name: "gradient",
        type: "{ stops, direction }",
        default: "—",
        desc: (
          <>
            Fills each rect with a linear gradient over the rect&rsquo;s own box, in place of a flat <code className="inline">fill</code>. <code className="inline">stops</code> lists <code className="inline">[offset, colour]</code> pairs, with offsets from 0 to 1. <code className="inline">direction</code> defaults to <code className="inline">'vertical'</code>, from bottom to top. <code className="inline">'horizontal'</code> runs from left to right. <code className="inline">bar</code> and <code className="inline">area</code> take the same option.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            The edits that act on the whole mark. An edit on one channel goes in <code className="inline">channels[ch].edit</code>. Use <code className="inline">brushRect()</code> to resize a rect by its edges and corners and to move the rect by its body.
          </>
        ),
      },
      {
        name: "fill, stroke, …",
        type: "style",
        default: "fill: 'steelblue'",
        desc: (
          <>
            Constant styles for every rect, set on the mark. A style that encodes a field goes in <code className="inline">channels</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x1 / x2",
        type: "linear",
        desc: (
          <>
            The ends of a horizontal span. <code className="inline">x1</code> and <code className="inline">x2</code> draw through the x scale. With one end given, the other end sits at the baseline.
          </>
        ),
      },
      {
        name: "y1 / y2",
        type: "linear",
        desc: (
          <>
            The ends of a vertical span. <code className="inline">y1</code> and <code className="inline">y2</code> draw through the y scale. With one end given, the other end sits at the baseline.
          </>
        ),
      },
      {
        name: "x / y",
        type: "band | linear",
        desc: (
          <>
            A value drawn from the baseline, or a band cell when the axis is categorical. With no channel on an axis, the rect spans the whole plot along that axis. For a heatmap, add <code className="inline">scale: {"{ padding: 0 }"}</code> so the cells touch.
          </>
        ),
      },
      {
        name: "width / height",
        type: "px",
        desc: (
          <>
            Sets each rect&rsquo;s size in px, centred on the row&rsquo;s <code className="inline">x</code> or <code className="inline">y</code>. A size takes precedence over a band and over a length from the baseline. A field gives the size in px directly. To convert the field through a scale, give the channel <code className="inline">scale: {'{'} range {'}'}</code> in px.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "px",
        desc: (
          <>
            Sets each rect&rsquo;s corner radius in px. A field on <code className="inline">cornerRadius</code> gives the radius in px directly. To convert the field through a scale, give the channel <code className="inline">scale: {'{'} range {'}'}</code> in px.
          </>
        ),
      },
      {
        name: "fill, stroke, strokeWidth, opacity",
        type: "const | field",
        desc: (
          <>
            A constant, or a field converted through the channel&rsquo;s scale. On <code className="inline">fill</code> and <code className="inline">stroke</code>, a categorical field takes an <code className="inline">ordinal</code> scale and a quantitative field a <code className="inline">sequential</code> scale.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">rect</code> per row.
      </>
    ),
  },
];
