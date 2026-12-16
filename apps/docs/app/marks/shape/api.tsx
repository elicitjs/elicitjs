import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "shape(options)",
    json: ['plot.shape'],
    summary: (
      <>
        Draws one SVG path per row, centred at <code className="inline">x</code> and <code className="inline">y</code>. The <code className="inline">symbol</code> channel sets the shape. <code className="inline">shape</code> takes every universal edit and a press anywhere inside its outline, and declares a node box for a <a href="/marks/network">network</a>.
      </>
    ),
    signatures: [
      "shape({ channels, symbol, edits, id, table, tip }) → Mark",
    ],
    options: [
      {
        name: "symbol",
        type: "string | (d, i, data) => string",
        default: "'circle'",
        desc: (
          <>
            Sets a constant <code className="inline">symbol</code> channel: a shape name, an SVG path, or a function of the row that returns either. A string that is neither draws a circle and logs a warning.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            The shape&rsquo;s background image: a URL that Elicit.js paints inside each shape in place of the fill. The channel takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> as params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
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
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Edits on the whole mark. <code className="inline">move</code>, <code className="inline">resize</code>, <code className="inline">rotate</code> and the other universal edits act on a shape as on a <code className="inline">point</code>.
          </>
        ),
      },
      {
        name: "fill, stroke, size, angle, …",
        type: "style",
        default: "fill: theme ink",
        desc: "Shorthands for constant channels.",
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "linear | point",
        desc: "The shape's centre. On an axis without a channel, the shape sits at the middle of the plot.",
      },
      {
        name: "symbol",
        type: "ordinal",
        desc: (
          <>
            The shape for each row. A field takes the named shapes <code className="inline">circle</code>, <code className="inline">square</code>, <code className="inline">triangle</code>, <code className="inline">diamond</code>, <code className="inline">star</code>, <code className="inline">cross</code>, <code className="inline">wye</code> in domain order, or the names and SVG path strings in <code className="inline">{'scale: { range: [...] }'}</code>. Defaults to <code className="inline">circle</code>.
          </>
        ),
      },
      {
        name: "size",
        type: "linear",
        desc: (
          <>
            The radius of the box that the shape fits, in px. Defaults to 6. Put <code className="inline">resize()</code> on <code className="inline">size</code> to drag the size.
          </>
        ),
      },
      {
        name: "angle",
        type: "linear",
        desc: (
          <>
            The rotation about the shape&rsquo;s centre, in degrees counter-clockwise from east. Put <code className="inline">{"rotate({ pick: 'direct', pivot: 'mark', fold: false })"}</code> on <code className="inline">angle</code> to turn the shape by dragging.
          </>
        ),
      },
      {
        name: "fill / stroke / strokeWidth / strokeDash / opacity",
        type: "const | field",
        desc: "Paint, as on any mark.",
      },
      {
        name: "ports",
        type: "true | sides | { out, in }",
        desc: (
          <>
            Where links may meet the shape&rsquo;s outline in a network. Put <code className="inline">edit.network.connect()</code> on <code className="inline">ports</code> to draw links from the ports.
          </>
        ),
      },
    ],
  },
];
