import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "area(options) · areaY(options) · areaX(options)",
    json: ['plot.area', 'plot.areaY', 'plot.areaX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">area</code> draws one filled path per series, and a draggable handle per row when handles are drawn. <code className="inline">areaY</code> fills to the y baseline, and <code className="inline">areaX</code> to the x baseline. <code className="inline">area</code> infers the value axis.
      </>
    ),
    signatures: [
      "area({ channels, orientation, curve, connect, handles, handleSize, handleColor, edits, id }) → Mark",
      "areaY(options) → Mark   // value on y",
      "areaX(options) → Mark   // value on x",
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
            A background image: Elicit.js paints the image at a URL inside each area in place of the fill. The channel takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            Sets the value axis: <code className="inline">'vertical'</code> puts the value on y, and <code className="inline">'horizontal'</code> on x. When <code className="inline">orientation</code> is unset, <code className="inline">area</code> infers the value axis from an endpoint pair, then from a band scale, then from the single bound channel. <code className="inline">areaY</code> and <code className="inline">areaX</code> set the orientation.
          </>
        ),
      },
      {
        name: "channels.series",
        type: "channel",
        default: "auto",
        desc: (
          <>
            Names the column that groups rows into separate areas. Defaults to the field of <code className="inline">fill</code>, then of <code className="inline">stroke</code>, then of <code className="inline">strokeDash</code>.
          </>
        ),
      },
      {
        name: "channels.order",
        type: "channel",
        default: "—",
        desc: (
          <>
            Names the column that orders the points of each series. Use <code className="inline">order</code> when neither the domain axis nor the row order gives the right sequence.
          </>
        ),
      },
      {
        name: "connect",
        type: "'domain' | 'sequence'",
        default: "'domain'",
        desc: (
          <>
            Sets how points join when no <code className="inline">order</code> channel is given. <code className="inline">'domain'</code> sorts the points by the domain axis, and <code className="inline">'sequence'</code> keeps the row order.
          </>
        ),
      },
      {
        name: "curve",
        type: "string",
        default: "'linear'",
        desc: (
          <>
            Sets the interpolation between points, such as <code className="inline">"catmullRom"</code> or <code className="inline">"step"</code>.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true with an edit",
        desc: (
          <>
            <code className="inline">true</code> draws a grabbable circle on each row. <code className="inline">'hit'</code> keeps the grab target and draws nothing. <code className="inline">false</code> removes the handles, so a sweep or a nearest pick has no target. When <code className="inline">handles</code> is unset, Elicit.js draws handles on the edges that an edit reaches, and none when the mark carries no edit.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Sets the radius of each handle in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            Sets the handle fill. Defaults to the area&rsquo;s own colour: the stroke, else the fill. The theme&rsquo;s <code className="inline">handleStroke</code> colours the ring.
          </>
        ),
      },
      {
        name: "gradient",
        type: "{ stops, direction }",
        default: "—",
        desc: (
          <>
            Fills the area with a linear gradient over the area&rsquo;s own box, in place of a flat <code className="inline">fill</code>. <code className="inline">stops</code> lists <code className="inline">[offset, colour]</code> pairs, with offsets from 0 to 1. <code className="inline">direction</code> defaults to <code className="inline">'vertical'</code>, from bottom to top. <code className="inline">'horizontal'</code> runs from left to right.
          </>
        ),
      },
      {
        name: "edits, id",
        type: "—",
        default: "—",
        desc: (
          <>
            As on every mark. The authoring edits for <code className="inline">area</code> come from <code className="inline">edit.line.*</code>, which <code className="inline">area</code> shares with <code className="inline">line</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "linear | point | time",
        desc: (
          <>
            The domain axis and the value axis, as on <code className="inline">line</code>.
          </>
        ),
      },
      {
        name: "y1 / y2 · x1 / x2",
        type: "linear",
        desc: (
          <>
            An endpoint <b>pair</b> on the value axis. The area fills between the two fields in place of the baseline, as in a confidence band or a fan chart. The pair draws through the value axis&rsquo;s scale, as <code className="inline">y</code> does, and the pair alone sets the value axis. With one end given, the other end sits at the baseline. When <code className="inline">handles</code> is unset, each edge that an edit reaches gets handles. <code className="inline">bar</code> and <code className="inline">rect</code> spell spans the same way.
          </>
        ),
      },
      {
        name: "fill / stroke",
        type: "const | field",
        desc: (
          <>
            The area&rsquo;s fill and outline. <code className="inline">fillOpacity</code> defaults to <code className="inline">0.35</code>. A field on <code className="inline">fill</code> or <code className="inline">stroke</code> also groups rows into series when no <code className="inline">series</code> channel is set.
          </>
        ),
      },
      {
        name: "strokeDash",
        type: "const | field",
        desc: (
          <>
            Sets the outline&rsquo;s dash pattern: an SVG dash array such as <code className="inline">'4 2'</code>, or a field converted to a set of dash patterns. Takes <code className="inline">legend: true</code>. A field on <code className="inline">strokeDash</code> also groups rows into series.
          </>
        ),
      },
    ],
    returns: "A mark that draws one filled path per series, and a handle circle per row when handles are drawn.",
  },
];
