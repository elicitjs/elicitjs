import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "track(options)",
    json: ['plot.track'],
    summary: (
      <>
        Draws a value as a length along a route. The <code className="inline">path</code> option sets the route, and the <code className="inline">length</code> channel sets the fraction of the route that the bar covers. Each row draws its whole route as an invisible grab area, then draws its bar.
      </>
    ),
    signatures: [
      "track({ path, join, channels, edits, id, table, tip }) → Mark",
    ],
    options: [
      {
        name: "path",
        type: "string | (d, i, data) => string",
        default: "—",
        desc: (
          <>
            The route: an SVG path, or a function of the row that returns one. Each <code className="inline">M</code> starts a lane, and only lanes hold value. The path takes plot pixels, or unit form when <code className="inline">x</code>, <code className="inline">y</code> or <code className="inline">size</code> is bound. A path that Elicit.js can&rsquo;t read draws nothing and logs a warning.
          </>
        ),
      },
      {
        name: "join",
        type: "'round' | 'straight' | 'none'",
        default: "'none'",
        desc: (
          <>
            What <code className="inline">track</code> draws between one lane and the next. A join holds no value. <code className="inline">&apos;round&apos;</code> draws a curve that leaves along one lane and arrives along the next.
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
            Edits on the whole mark. <code className="inline">move()</code> on <code className="inline">length</code> moves the end of the bar along the route as far as the pressed point travels. <code className="inline">mode: &quot;absolute&quot;</code> puts the end at the pointer. <code className="inline">slide()</code> adds to the value as you drag along one axis.
          </>
        ),
      },
      {
        name: "stroke, strokeWidth, opacity, …",
        type: "style",
        default: "stroke: theme ink, strokeWidth: 2",
        desc: "Shorthands for constant channels. track draws the bar as a stroke, and a fill channel logs a warning and draws nothing.",
      },
    ],
    channels: [
      {
        name: "length",
        type: "linear",
        desc: (
          <>
            How much of the route the bar covers. The scale&rsquo;s range is <code className="inline">[0, 1]</code>, so the schema&rsquo;s domain spans the whole route. Without <code className="inline">length</code>, the bar covers the whole route. A row with no value draws no bar, and the row&rsquo;s route still takes a grab. Put <code className="inline">move()</code> on <code className="inline">length</code> to drag the bar.
          </>
        ),
      },
      {
        name: "x / y",
        type: "linear | point",
        desc: (
          <>
            The centre of a unit-form path. Binding <code className="inline">x</code> or <code className="inline">y</code> places the path.
          </>
        ),
      },
      {
        name: "size",
        type: "linear",
        desc: (
          <>
            The radius of the box that a unit-form path fits, in px. Defaults to 6.
          </>
        ),
      },
      {
        name: "angle",
        type: "linear",
        desc: "The rotation of a unit-form path, in degrees counter-clockwise from east.",
      },
      {
        name: "stroke / strokeWidth / strokeDash / opacity",
        type: "const | field",
        desc: "The bar's paint.",
      },
    ],
  },
];
