import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "rect(options) · rectX(options) · rectY(options)",
    json: ['plot.rect', 'plot.rectX', 'plot.rectY'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">rect</code> spans both axes; <code className="inline">rectX</code> forces value on x (y a span/band), <code className="inline">rectY</code> forces value on y. All three share these options.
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
            Channel map — spans (x1/x2, y1/y2), bands, or single x/y values per axis. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            The shape's background image: a URL painted inside each shape in place of the fill. Takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> as channel params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "—",
        desc: (
          <>
            Draws one axis from the baseline to the value (<code className="inline">'vertical'</code> = y). <code className="inline">rectY / rectX</code> set it. Bare <code className="inline">rect</code> reads each axis from its own channels: a span, a band or a value.
          </>
        ),
      },
      {
        name: "width / height",
        type: "number",
        default: "—",
        desc: (
          <>
            Fixed pixel extent for every rect, centred on its <code className="inline">x</code>/<code className="inline">y</code> anchor. Overrides the band cell and the baseline&rarr;value span. Also available per datum as channels.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "number | (d) => number",
        default: "theme (0)",
        desc: (
          <>
            Corner radius in px. Also available per datum as a <code className="inline">cornerRadius</code> channel. Defaults to the theme&rsquo;s <code className="inline">marks.rect.cornerRadius</code>.
          </>
        ),
      },
      {
        name: "gradient",
        type: "{ stops, direction }",
        default: "—",
        desc: (
          <>
            A linear-gradient fill over each rect&rsquo;s own box, in place of a flat <code className="inline">fill</code>. <code className="inline">stops</code> is a list of <code className="inline">[offset, colour]</code> with offsets 0–1; <code className="inline">direction</code> is <code className="inline">'vertical'</code> (default, bottom to top) or <code className="inline">'horizontal'</code> (left to right). Same option as on <code className="inline">bar</code> and <code className="inline">area</code>.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Mark-level edits; per-channel edits live in <code className="inline">channels[ch].edit</code>. Use <code className="inline">brushRect</code> for 2-D edge/corner/body editing.
          </>
        ),
      },
      {
        name: "fill, stroke, …",
        type: "style",
        default: "fill: 'steelblue'",
        desc: "Style shorthands / channels (the shared style surface).",
      },
    ],
    channels: [
      {
        name: "x1 / x2",
        type: "linear",
        desc: "Horizontal span endpoints. Share x’s resolved scale. With one end given, the other is the baseline.",
      },
      {
        name: "y1 / y2",
        type: "linear",
        desc: "Vertical span endpoints. Share y’s resolved scale. With one end given, the other is the baseline.",
      },
      {
        name: "x / y",
        type: "band | linear",
        desc: (
          <>
            A single value (baseline→value), or a band cell when that axis is categorical. For a heatmap, add <code className="inline">scale: {"{ padding: 0 }"}</code> so cells touch.
          </>
        ),
      },
      {
        name: "width / height",
        type: "px",
        desc: (
          <>
            Explicit pixel extent — the rect becomes a fixed-size box centred on its <code className="inline">x</code>/<code className="inline">y</code> anchor. Overrides band and baseline→value. Bound to a field, it reads the field as pixels. To scale the field instead, give it a <code className="inline">scale: {'{'} range {'}'}</code> in pixels.
          </>
        ),
      },
      {
        name: "cornerRadius",
        type: "px",
        desc: (
          <>
            Corner radius per rect. Bound to a field, it reads the field as pixels. To scale the field instead, give it a <code className="inline">scale: {'{'} range {'}'}</code> in pixels.
          </>
        ),
      },
      {
        name: "fill, stroke, strokeWidth, opacity",
        type: "const | field",
        desc: "Standard style surface; a field tints through the ordinal palette.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> emitting one <code className="inline">rect</code> per datum.
      </>
    ),
  },
];
