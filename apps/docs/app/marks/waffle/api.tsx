import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "waffle(options) · waffleY(options) · waffleX(options)",
    json: ['plot.waffle', 'plot.waffleY', 'plot.waffleX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">waffleY</code> grows the blocks upward, with the category on x. <code className="inline">waffleX</code> grows the blocks rightward, with the category on y. A bare <code className="inline">waffle</code> reads the direction from its channels: the bound category channel sets the band axis, and <code className="inline">count</code> runs along the other axis.
      </>
    ),
    signatures: [
      "waffleY({ channels, orientation, unit, multiple, shape, showEmpty, emptyFill, gap, edits, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
One category channel, <code className="inline">x</code> or <code className="inline">y</code>, on a band axis, and <code className="inline">count</code>, which encodes the magnitude. Put <code className="inline">edit: edit.waffle.fill()</code> on <code className="inline">count</code>. The edit fills the block up to the cell under the pointer, on a drag by default or on a click with <code className="inline">gesture: "click"</code>.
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
        default: "from the channel map",
        desc: (
          <>
            Sets the direction the blocks grow. <code className="inline">waffleY</code> and <code className="inline">waffleX</code> fix the direction. Otherwise the direction follows the category channel you bind, as on <code className="inline">bar</code>.
          </>
        ),
      },
      {
        name: "unit",
        type: "number",
        default: "1",
        desc: (
          <>
            Sets the quantity that <b>one cell</b> stands for. A value fills <code className="inline">value / unit</code> cells. Raise <code className="inline">unit</code> for large counts, and lower <code className="inline">unit</code>, above 0, for fine fractions.
          </>
        ),
      },
      {
        name: "multiple",
        type: "number",
        default: "auto",
        desc: (
          <>
            Sets the number of cells across the band. When <code className="inline">multiple</code> is unset, Elicit.js picks the largest number of columns whose square cells still fill the block, from the band&rsquo;s width and the count axis&rsquo;s length. Each row of cells then spans <code className="inline">multiple · unit</code>.
          </>
        ),
      },
      {
        name: "shape",
        type: "'square' | 'circle'",
        default: "'square'",
        desc: (
          <>
            Sets the cell shape: <code className="inline">'square'</code> cells or <code className="inline">'circle'</code> dots, as on <code className="inline">point</code>. A <code className="inline">symbol</code> channel draws a glyph in each cell instead.
          </>
        ),
      },
      {
        name: "showEmpty",
        type: "boolean",
        default: "true",
        desc: (
          <>
            Draws the unfilled cells, which form the track that the fill runs along. <code className="inline">false</code> draws the unfilled cells transparent, and the pointer can still grab the unfilled cells to raise the count.
          </>
        ),
      },
      {
        name: "emptyFill",
        type: "string",
        default: "theme.widget.track",
        desc: (
          <>
            Sets the colour of the unfilled cells when <code className="inline">showEmpty</code> is <code className="inline">true</code>. Filled cells take the mark&rsquo;s style options.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "1",
        desc: "Sets the gap between cells, in px.",
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "band",
        desc: "Encode the category on a band axis. Bind one of the two, and the count runs along the other axis.",
      },
      {
        name: "count",
        type: "linear",
        desc: (
          <>
            Encodes the magnitude, in data units, on its own count axis, separate from x and y. One cell stands for <code className="inline">unit</code> of the field.
          </>
        ),
      },
      {
        name: "xOffset / yOffset",
        type: "band",
        desc: "Nests a second category inside each band and draws one block per value, side by side.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one node per cell, a <code className="inline">rect</code> or a <code className="inline">circle</code>. Every cell carries the row, so the whole block acts as one target for a drag or a click.
      </>
    ),
  },
];
