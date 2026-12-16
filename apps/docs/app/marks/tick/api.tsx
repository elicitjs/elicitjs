import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "tick(options) · tickY(options) · tickX(options)",
    json: ['plot.tick', 'plot.tickY', 'plot.tickX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">tickY</code> draws the value on y, across the x band. <code className="inline">tickX</code> draws the value on x, across the y band. <code className="inline">tick</code> infers the value axis from the channels and scales. All three take these options.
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
            The channels: a band axis that the tick crosses, and a linear axis for the value. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            Sets the value axis: <code className="inline">'vertical'</code> puts the value on y, and <code className="inline">'horizontal'</code> on x. When <code className="inline">orientation</code> is unset, <code className="inline">tick</code> infers the value axis from the span channels, then from the axis that has a band scale, then from the single bound axis. <code className="inline">tickY</code> and <code className="inline">tickX</code> set the orientation.
          </>
        ),
      },
      {
        name: "inset",
        type: "number",
        default: "0",
        desc: (
          <>
            Shortens each end of the tick by this many px. <code className="inline">length</code> takes precedence over <code className="inline">inset</code>.
          </>
        ),
      },
      {
        name: "length",
        type: "number",
        default: "—",
        desc: (
          <>
            Sets a fixed tick length in px. On a band axis, the tick centres in the band. When the crossing axis also has a channel, as in a scatter with <code className="inline">x</code> and <code className="inline">y</code>, the tick centres on that channel&rsquo;s position, so a short tick sits on the row&rsquo;s point.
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
        name: "stroke, strokeWidth, …",
        type: "style",
        default: "stroke:'steelblue'",
        desc: (
          <>
            Constant styles for every tick, set on the mark. <code className="inline">strokeWidth</code> defaults to <code className="inline">2</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x",
        type: "band | linear",
        desc: (
          <>
            The category on a band scale for <code className="inline">tickY</code>, or the value on a linear scale for <code className="inline">tickX</code>.
          </>
        ),
      },
      {
        name: "y",
        type: "band | linear",
        desc: (
          <>
            The value on a linear scale for <code className="inline">tickY</code>, or the category on a band scale for <code className="inline">tickX</code>. Put <code className="inline">edit: move()</code> on the value channel to drag the tick.
          </>
        ),
      },
      {
        name: "stroke, strokeWidth, opacity",
        type: "const | field",
        desc: "A constant, or a field converted through the channel’s scale.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">line</code> per row.
      </>
    ),
  },
];
