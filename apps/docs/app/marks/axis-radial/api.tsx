import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "axisRadial(options)",
    json: ['elements.axisRadial'],
    summary: (
      <>
        Import <code className="inline">elements</code> from <code className="inline">elicitjs</code>. <code className="inline">axisRadial</code> draws a polar scale as an arc spine with ticks and labels, with optional coloured bands behind the spine. The axis takes no edits: <code className="inline">edit</code>, <code className="inline">edits</code>, <code className="inline">field</code> and <code className="inline">table</code> each warn and are ignored.
      </>
    ),
    signatures: [
      "axisRadial({ channel, outerRadius, bands, ticks, tickPadding, fill, … }) → ChartElement",
    ],
    options: [
      {
        name: "channel",
        type: "'theta' | 'radius'",
        default: "'theta'",
        desc: (
          <>
            The scale that the axis draws. <code className="inline">&apos;radius&apos;</code> draws concentric rings at the radius scale&rsquo;s ticks, as a key for an arc with a <code className="inline">radius</code> channel.
          </>
        ),
      },
      {
        name: "outerRadius",
        type: "number",
        default: "42% of min(w,h)",
        desc: (
          <>
            The arc&rsquo;s radius in px. The arc spans the <code className="inline">theta</code> scale&rsquo;s <code className="inline">range</code>. With <code className="inline">channel: &apos;radius&apos;</code>, the axis ignores <code className="inline">outerRadius</code> and warns, and draws each ring at the radius scale&rsquo;s own value.
          </>
        ),
      },
      {
        name: "bands",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Fills one annular sector per category when the <code className="inline">theta</code> scale is discrete.
          </>
        ),
      },
      {
        name: "bandWidth",
        type: "number",
        default: "18",
        desc: (
          <>
            The radial thickness of each band in px, when <code className="inline">innerRadius</code> is 0.
          </>
        ),
      },
      {
        name: "innerRadius",
        type: "number",
        default: "0",
        desc: "The inner edge of the bands in px. A non-zero value replaces bandWidth, so each band runs from innerRadius to the arc.",
      },
      {
        name: "ticks / tickValues / tickFormat",
        type: "…",
        default: "5",
        desc: (
          <>
            The tick options of a Cartesian axis: a tick count, a list of tick values, and a d3-format string or a function. On a discrete scale, the axis labels every category and ignores <code className="inline">ticks</code>. <code className="inline">ticks: 0</code> on a continuous scale draws no ticks and no labels.
          </>
        ),
      },
      {
        name: "tickSize / tickPadding",
        type: "number",
        default: "theme (6) / 14",
        desc: "The tick length in px, drawn inward from the rim, and the label's distance beyond the rim in px. tickSize: 0 draws the labels without tick lines.",
      },
      {
        name: "fontSize / fill",
        type: "…",
        default: "theme (10 / '#374151')",
        desc: "The tick labels' font size and colour.",
      },
      {
        name: "stroke / strokeWidth",
        type: "…",
        default: "theme ('#6b7280') / 1.25",
        desc: (
          <>
            <code className="inline">stroke</code> colours the spine and the ticks. <code className="inline">strokeWidth</code> sets the spine&rsquo;s width, and the ticks stay 1 px wide. An unset option takes the theme&rsquo;s <code className="inline">axis</code> token, as on <code className="inline">axis</code>.
          </>
        ),
      },
      {
        name: "title",
        type: "string",
        default: "—",
        desc: "A caption that the axis draws below the arc. With channel: 'radius', the caption sits at the top of the plot.",
      },
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Placement and colour channels. <code className="inline">x</code> and <code className="inline">y</code> place one axis per row, and <code className="inline">fill</code> colours the bands. The axis draws a scale and writes no field, so these channels take no edits.
          </>
        ),
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "An identifier that stays the same across renders, as on every mark.",
      },
    ],
    channels: [
      {
        name: "theta",
        type: "linear | point",
        desc: "The angular position. Encode the same field and range as the needle that the axis keys.",
      },
      {
        name: "fill",
        type: "ordinal",
        desc: (
          <>
            Colours the bands when <code className="inline">bands</code> is <code className="inline">true</code>. Set a palette with <code className="inline">scale: {'{'} scheme: "…" {'}'}</code> or <code className="inline">scale: {'{'} range: [...] {'}'}</code>. <code className="inline">reverse: true</code> flips the palette.
          </>
        ),
      },
      {
        name: "x / y",
        type: "linear | point",
        desc: "The axis centre, which defaults to the plot centre. When x or y encodes a field, the axis draws one arc per row, around small-multiple needles.",
      },
    ],
    returns: (
      <>
        A chart <b>element</b> that draws its paths, lines, circles and labels in the background layer, under the marks.
      </>
    ),
  },
];
