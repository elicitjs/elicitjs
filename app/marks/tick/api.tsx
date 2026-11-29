import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "tick(options) · tickY(options) · tickX(options)",
    json: ['plot.tick', 'plot.tickY', 'plot.tickX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">tick</code> infers the value axis from which axis is a band; <code className="inline">tickY</code> marks a value on y (spans the x band), <code className="inline">tickX</code> on x.
      </>
    ),
    signatures: [
      "tick({ channels, orientation, inset, length, edits, id }) → Mark",
      "tickY(options) → Mark   // value on y",
      "tickX(options) → Mark   // value on x",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            One band axis (span) + one linear axis (the marked value). See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            Which axis the value runs along (<code className="inline">'vertical'</code> = y). Inferred from which axis is a band; <code className="inline">tickY / tickX</code> pin it.
          </>
        ),
      },
      {
        name: "inset",
        type: "number",
        default: "0",
        desc: "Pixels to shrink each end of the span.",
      },
      {
        name: "length",
        type: "number",
        default: "—",
        desc: (
          <>
            Explicit centred span length in pixels. On a band axis it centres in the band; when the span axis also has a channel (e.g. scatter <code className="inline">x</code>+<code className="inline">y</code>), it centres on that channel’s encoded position so a short tick sits on the datum.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: "Mark-level edits; per-channel edits live in the channels map.",
      },
      {
        name: "stroke, strokeWidth, …",
        type: "style",
        default: "stroke:'steelblue'",
        desc: "Style shorthands / channels.",
      },
    ],
    channels: [
      {
        name: "x",
        type: "band | linear",
        desc: "Category (band) or value (linear), per orientation.",
      },
      {
        name: "y",
        type: "band | linear",
        desc: (
          <>
            The other axis; the value axis carries <code className="inline">edit: move()</code> to drag the tick.
          </>
        ),
      },
      {
        name: "stroke, strokeWidth, opacity",
        type: "const | field",
        desc: "Standard style surface.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> emitting one <code className="inline">line</code> per datum (a bar with zero thickness).
      </>
    ),
  },
];
