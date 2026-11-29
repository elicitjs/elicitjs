import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "needle(options)",
    json: ['plot.needle'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. One needle (+ hub) per datum.
      </>
    ),
    signatures: [
      "needle({ channels, length, handles, handleSize, handleColor, baseWidth, tipWidth, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Must include <code className="inline">theta</code> — the polar angular position. (<code className="inline">angle</code> is a mark&rsquo;s rotation in place and is not read here.) Optional <code className="inline">x</code>/<code className="inline">y</code> place the pivot (default: plot centre).
          </>
        ),
      },
      {
        name: "length",
        type: "number",
        default: "40% of min(w,h)",
        desc: (
          <>
            Needle length in px. Or drive via the <code className="inline">size</code> channel.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true",
        desc: (
          <>
            The hub always draws. <code className="inline">true</code> paints it as a handle. <code className="inline">false</code> or <code className="inline">'hit'</code> paints it in the needle&rsquo;s own fill and stroke.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Hub circle radius in px. The hub is the needle's handle.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            Hub fill. Defaults to the theme&rsquo;s <code className="inline">handle</code> colour.
          </>
        ),
      },
      {
        name: "baseWidth",
        type: "number",
        default: "10",
        desc: "Width of the needle base in px.",
      },
      {
        name: "tipWidth",
        type: "number",
        default: "0",
        desc: (
          <>
            Width of the needle tip in px. <code className="inline">0</code> tapers to a point. Set it equal to <code className="inline">baseWidth</code> for a bar of even width, such as a limb you grab far from its pivot.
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
            The elicited value, mapped to degrees by its scale. Default range <code className="inline">[180, 0]</code>.
          </>
        ),
      },
      {
        name: "x / y",
        type: "linear | point",
        desc: "Optional pivot position — categorical or quantitative.",
      },
      {
        name: "fill / stroke",
        type: "style",
        desc: "Needle colour.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> emitting a filled needle <code className="inline">path</code> and hub <code className="inline">circle</code> per datum.
      </>
    ),
  },
];
