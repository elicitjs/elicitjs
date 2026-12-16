import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "line(options) · lineY(options) · lineX(options) · path(options) · polygon(options)",
    json: ['plot.line', 'plot.lineY', 'plot.lineX', 'plot.path', 'plot.polygon'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">line</code> draws one path per series and, above the paths, one draggable <code className="inline">circle</code> handle per row. The path takes no pointer events, so a press reaches the handles. <code className="inline">lineY</code> and <code className="inline">lineX</code> fix the value axis, and <code className="inline">path</code> defaults to <code className="inline">connect: "sequence"</code>. <code className="inline">polygon</code> builds a <code className="inline">path</code> with <code className="inline">closed: true</code>.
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
            The channel map. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            The axis the value runs along. <code className="inline">'vertical'</code> puts the value on y. When <code className="inline">orientation</code> is unset, the value runs along the axis opposite a band scale, else along the one bound positional channel, else along y. <code className="inline">lineY</code> and <code className="inline">lineX</code> set <code className="inline">orientation</code>.
          </>
        ),
      },
      {
        name: "channels.series",
        type: "channel",
        default: "auto",
        desc: (
          <>
            The column that groups points into lines. <code className="inline">series</code> is a <b>channel</b> because it names a column. Defaults to the field on <code className="inline">fill</code>, then <code className="inline">stroke</code>, then <code className="inline">strokeDash</code>, so a chart coloured by a field draws one line per colour.
          </>
        ),
      },
      {
        name: "channels.order",
        type: "channel",
        default: "—",
        desc: (
          <>
            The column that sorts the points of each series, in place of <code className="inline">connect</code>. <code className="inline">order</code> is a channel because it names a column, such as a route&rsquo;s <code className="inline">stop</code> number, that orders the line and encodes nothing else.
          </>
        ),
      },
      {
        name: "connect",
        type: "'domain' | 'sequence'",
        default: "'domain'",
        desc: (
          <>
            How <code className="inline">line</code> orders the points of a series when no <code className="inline">order</code> channel is set. <code className="inline">'domain'</code> sorts the points along the domain axis, and <code className="inline">'sequence'</code> keeps row order. <code className="inline">connect</code> takes a mode rather than a column, so <code className="inline">connect</code> is an option.
          </>
        ),
      },
      {
        name: "closed",
        type: "boolean",
        default: "false (true on polygon)",
        desc: (
          <>
            Joins each line&rsquo;s last point to its first and fills the inside with the <code className="inline">fill</code> you set, or else a tint of the stroke. <code className="inline">edit.line.moveSeries()</code> drags the region by its inside.
          </>
        ),
      },
      {
        name: "curve",
        type: "string",
        default: "'linear'",
        desc: (
          <>
            The interpolation between points, such as <code className="inline">"catmullRom"</code> or <code className="inline">"step"</code>.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true with an edit",
        desc: (
          <>
            <code className="inline">true</code> draws a grabbable circle on every row. <code className="inline">'hit'</code> draws an invisible circle that still takes a grab. <code className="inline">false</code> draws no circle, so a sweep or a nearest pick finds no target. Defaults to <code className="inline">true</code> when the mark carries an edit, else <code className="inline">false</code>.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "The radius of each handle, in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            The fill of every handle. Defaults to the colour of the handle&rsquo;s series, so each handle matches its line. The theme&rsquo;s <code className="inline">handleStroke</code> sets the ring around each handle.
          </>
        ),
      },
      {
        name: "edits, id",
        type: "—",
        default: "—",
        desc: (
          <>
            The edits and the id, as on every mark. The edits that add points and lines are under <code className="inline">edit.line.*</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x",
        type: "linear | band | time",
        desc: "The domain axis or the value axis. lineY, lineX or orientation sets which, else Elicit.js infers it.",
      },
      {
        name: "y",
        type: "linear | band | time",
        desc: "The other axis. Put the handles' edit on the value axis.",
      },
      {
        name: "stroke",
        type: "const | field",
        desc: (
          <>
            The line&rsquo;s colour. A field on <code className="inline">stroke</code> also groups rows into lines when <code className="inline">series</code> and <code className="inline">fill</code> are unset.
          </>
        ),
      },
      {
        name: "strokeWidth, opacity",
        type: "const | field",
        desc: "The width and opacity of the path.",
      },
      {
        name: "strokeDash",
        type: "const | field",
        desc: (
          <>
            The dash pattern. A constant takes an SVG dash array, such as <code className="inline">'4 2'</code>. A field assigns each category a dash pattern through an ordinal scale. Takes <code className="inline">legend: true</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> with <code className="inline">supportsSeries: true</code>, which lets the <code className="inline">edit.line.*</code> edits act on its series. The mark draws one <code className="inline">path</code> per series, with <code className="inline">pointerEvents: "none"</code>, and one <code className="inline">circle</code> handle per row, tagged with the row&rsquo;s index and <code className="inline">series</code>.
      </>
    ),
  },
];
