import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "needle(options)",
    json: ['plot.needle'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">needle</code> draws one needle per row: a round hub at the pivot that tapers to the tip.
      </>
    ),
    signatures: [
      "needle({ channels, length, handleSize, baseWidth, tipWidth, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Requires <code className="inline">theta</code>, the polar angular position. <code className="inline">needle</code> ignores <code className="inline">angle</code>, which rotates other marks in place, and warns when <code className="inline">angle</code> is set without <code className="inline">theta</code>. Optional <code className="inline">x</code> and <code className="inline">y</code> place the pivot, which defaults to the plot&rsquo;s centre.
          </>
        ),
      },
      {
        name: "length",
        type: "number",
        default: "40% of min(w,h)",
        desc: (
          <>
            Sets the needle&rsquo;s length in px. Without <code className="inline">length</code>, the <code className="inline">size</code> channel sets the length.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: (
          <>
            Sets the radius of the hub in px. The hub belongs to the needle&rsquo;s single shape and takes the needle&rsquo;s <code className="inline">fill</code> and <code className="inline">stroke</code>. <code className="inline">0</code> draws the taper without a hub.
          </>
        ),
      },
      {
        name: "baseWidth",
        type: "number",
        default: "10",
        desc: "Sets the width of the needle's base in px.",
      },
      {
        name: "tipWidth",
        type: "number",
        default: "0",
        desc: (
          <>
            Sets the width of the needle&rsquo;s tip in px. <code className="inline">0</code> tapers the needle to a point. Set <code className="inline">tipWidth</code> equal to <code className="inline">baseWidth</code> for a bar of even width, such as a limb that the reader grabs far from its pivot.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "theta",
        type: "linear | point (deg)",
        desc: (
          <>
            Encodes the elicited value. The <code className="inline">theta</code> scale converts the value to degrees, and the range defaults to <code className="inline">[180, 0]</code>.
          </>
        ),
      },
      {
        name: "x / y",
        type: "linear | point",
        desc: "Optional. Place the pivot, from a categorical or a quantitative field.",
      },
      {
        name: "fill / stroke",
        type: "style",
        desc: "Set the needle's colour.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one filled <code className="inline">path</code> per row, with the hub and the body in one shape.
      </>
    ),
  },
];
