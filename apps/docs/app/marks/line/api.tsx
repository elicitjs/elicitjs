import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "line(options) · lineY(options) · lineX(options) · path(options) · polygon(options)",
    json: ['plot.line', 'plot.lineY', 'plot.lineX', 'plot.path', 'plot.polygon'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. One non-interactive connector path per series, drawn under one draggable <code className="inline">circle</code> handle per datum. <code className="inline">lineY</code>/<code className="inline">lineX</code> pin the value axis; <code className="inline">path</code> defaults to <code className="inline">connect: "sequence"</code>.
      </>
    ),
    signatures: [
      "line({ channels, orientation, curve, connect, handles, handleSize, handleColor, edits, id }) → Mark",
      "lineY(options) → Mark   // value on y (time series)",
      "path(options) → Mark   // connect: \"sequence\"",
      "polygon(options) → Mark   // path with closed: true",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Channel map — see <b>Channels</b>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            Which axis the value runs along (<code className="inline">'vertical'</code> = y). Inferred from a band scale or the lone bound channel; <code className="inline">lineY / lineX</code> pin it.
          </>
        ),
      },
      {
        name: "channels.series",
        type: "channel",
        default: "auto",
        desc: (
          <>
            The column grouping points into lines. A <b>channel</b>, because it names a column. Defaults to <code className="inline">fill</code>&rsquo;s field (then <code className="inline">stroke</code>&rsquo;s), so a coloured chart auto-groups.
          </>
        ),
      },
      {
        name: "channels.order",
        type: "channel",
        default: "—",
        desc: (
          <>
            The column each series is sorted by. Also a channel — a route&rsquo;s <code className="inline">stop</code> number orders the line and encodes nothing, so there is no other channel to point at.
          </>
        ),
      },
      {
        name: "connect",
        type: "'domain' | 'sequence'",
        default: "'domain'",
        desc: "How points connect when no order channel is given: sorted by the domain axis, or as drawn. The mode only — it names no column.",
      },
      {
        name: "closed",
        type: "boolean",
        default: "false (true on polygon)",
        desc: (
          <>
            Join each line&rsquo;s last point to its first and fill the inside: the <code className="inline">fill</code> you give, or a tint of the stroke. <code className="inline">edit.line.moveSeries()</code> drags the region by its inside.
          </>
        ),
      },
      {
        name: "curve",
        type: "string",
        default: "'linear'",
        desc: (
          <>
            Interpolation between handles (e.g. <code className="inline">"catmullRom"</code>, <code className="inline">"step"</code>).
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true with an edit",
        desc: (
          <>
            <code className="inline">true</code> draws a grabbable circle per datum. <code className="inline">'hit'</code> keeps the grab target but draws nothing. <code className="inline">false</code> is neither drawn nor grabbable, so a sweep or nearest pick has nothing to target. The default is <code className="inline">true</code> when the mark carries an edit and <code className="inline">false</code> otherwise.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Pixel radius of each handle.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            Handle fill. Defaults to the series&rsquo; stroke, so each handle matches its line; the ring is the theme&rsquo;s <code className="inline">handleStroke</code>.
          </>
        ),
      },
      {
        name: "edits, id",
        type: "—",
        default: "—",
        desc: (
          <>
            As on every mark. Line authoring edits live under <code className="inline">edit.line.*</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x",
        type: "linear | band | time",
        desc: "Domain or value axis (per variant / inference).",
      },
      {
        name: "y",
        type: "linear | band | time",
        desc: "The other axis; the value axis carries the handle edit.",
      },
      {
        name: "stroke",
        type: "const | field",
        desc: (
          <>
            Line colour; a field here also becomes the default <code className="inline">series</code> grouping.
          </>
        ),
      },
      {
        name: "strokeWidth, opacity",
        type: "const | field",
        desc: "Standard style surface for the connector + handles.",
      },
      {
        name: "strokeDash",
        type: "const | field",
        desc: (
          <>
            Dash pattern. A constant is an SVG dash array (<code className="inline">'4 2'</code>); a field maps each category onto a dash vocabulary through an ordinal scale. Takes <code className="inline">legend: true</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> with <code className="inline">supportsSeries: true</code>. Emits one <code className="inline">path</code> per series (<code className="inline">pointerEvents:"none"</code>) plus one indexed <code className="inline">circle</code> handle per datum, each tagged with its <code className="inline">series</code>.
      </>
    ),
  },
];
