import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "point(options)",
    json: ['plot.point'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">point</code> draws a circle or a square for each row. Each channel converts its field through the chart&rsquo;s scale for that channel, as on any mark.
      </>
    ),
    signatures: [
      "point({ channels, shape, edits, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            The channels. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            A background image: Elicit.js paints the image at a URL inside each dot in place of the fill. The channel takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: "shape",
        type: "'circle' | 'square'",
        default: "'circle'",
        desc: (
          <>
            Sets the dot&rsquo;s shape. <code className="inline">'square'</code> draws a centred square of side <code className="inline">2 × size</code>, which an <code className="inline">angle</code> channel rotates. Any other value logs a warning and draws a circle.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            The edits that act on the whole mark. An edit on one channel goes in <code className="inline">channels</code>.
          </>
        ),
      },
      {
        name: "tip",
        type: "true | string[] | (d) => string",
        default: "—",
        desc: (
          <>
            Shows a tooltip for the row under the pointer, as on every mark. <code className="inline">true</code> lists every column, an array lists the named columns, and a function returns your own text. See <a href="/guides/tooltips#tips">Tooltips</a>.
          </>
        ),
      },
      {
        name: "motion",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Eases the drawing, as on every mark. When the rows change, the mark&apos;s shapes travel to their new places. On a channel with a band or point scale, a grabbed row follows the pointer and eases into the row&apos;s slot on release. Elicit.js eases only the drawing: the rows take their new values at once. See <a href="/widgets#ranking">Ranking</a>.
          </>
        ),
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "—",
        desc: (
          <>
            Selects the rows that the mark draws, as on every mark. The mark draws, hit-tests and measures only the rows for which <code className="inline">where</code> returns <code className="inline">true</code>. See <a href="/concepts#one-dataset">Several marks drawing one dataset</a>.
          </>
        ),
      },
      {
        name: "fill, stroke, size, angle, …",
        type: "style",
        default: "fill: 'steelblue'",
        desc: (
          <>
            Constant styles for every dot, set on the mark. <code className="inline">size</code> and <code className="inline">angle</code> take constants the same way.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x",
        type: "linear | band",
        desc: (
          <>
            The horizontal position. Without an <code className="inline">x</code> channel, the dot sits at the horizontal centre of the plot.
          </>
        ),
      },
      {
        name: "y",
        type: "linear | band",
        desc: (
          <>
            The vertical position. Without a <code className="inline">y</code> channel, the dot sits at the vertical centre of the plot.
          </>
        ),
      },
      {
        name: "size",
        type: "linear",
        desc: (
          <>
            The circle&rsquo;s radius, or half the square&rsquo;s side, in px. Defaults to <code className="inline">5</code>. A theme&rsquo;s <code className="inline">marks.point.size</code> replaces the default, and each house theme, such as <code className="inline">nyt</code>, sets one. Put <code className="inline">edit: resize()</code> on <code className="inline">size</code> to drag the radius.
          </>
        ),
      },
      {
        name: "angle",
        type: "linear",
        desc: (
          <>
            The rotation in math degrees: 0° points along +x, and angles increase counter-clockwise. Put <code className="inline">edit: rotate({'{'} pivot: 'mark', fold: false, pick: 'direct' {'}'})</code> on <code className="inline">angle</code> to spin each dot. Squares and symbols rotate, and a circle looks the same at every angle.
          </>
        ),
      },
      {
        name: "fill",
        type: "const | field",
        desc: (
          <>
            The fill colour. A categorical field takes an <code className="inline">ordinal</code> scale, and a quantitative field a <code className="inline">sequential</code> scale.
          </>
        ),
      },
      {
        name: "stroke, strokeWidth, opacity",
        type: "const | field",
        desc: "A constant, or a field converted through the channel’s scale.",
      },
      {
        name: "symbol",
        type: "const | field",
        desc: (
          <>
            Draws the point as a text glyph, such as an emoji or a unicode shape, sized by <code className="inline">size</code>. Elicit.js logs a warning for an SVG path. Use <a href="/marks/shape"><code className="inline">plot.shape()</code></a> for path shapes.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">circle</code> or <code className="inline">rect</code> per row, or one text glyph per row when a <code className="inline">symbol</code> channel is set.
      </>
    ),
  },
];
