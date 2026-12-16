import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ellipse(options)",
    json: ['plot.ellipse'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">ellipse</code> draws a dot with <b>two independent radii</b>. <code className="inline">point</code> has one <code className="inline">size</code> channel because a circle has one radius. <code className="inline">ellipse</code> splits the radius into <code className="inline">rx</code> and <code className="inline">ry</code>, so each radius can carry its own field and its own edit, and one shape elicits two numbers.
      </>
    ),
    signatures: [
      "ellipse({ channels, edits, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "Channels",
        default: "{}",
        desc: (
          <>
            <code className="inline">x</code>, <code className="inline">y</code>, <code className="inline">rx</code>, <code className="inline">ry</code>, <code className="inline">angle</code> and the standard style channels.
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
        name: "size",
        type: "number | ChannelSpec",
        default: "5",
        desc: (
          <>
            Sets each radius that has no channel of its own. <code className="inline">ellipse({'{'} size: 6 {'}'})</code> draws a circle of radius 6.
          </>
        ),
      },
      {
        name: "fill, stroke, …",
        type: "style",
        default: "theme ink",
        desc: "The style options that every mark takes.",
      },
    ],
    channels: [
      { name: "x, y", type: "linear | band | point", desc: (
          <>
            Place the centre. Without an <code className="inline">x</code> or <code className="inline">y</code> channel, the centre sits at the middle of the plot on that axis.
          </>
        ) },
      {
        name: "rx",
        type: "size",
        desc: (
          <>
            Sets the horizontal radius in px. The range defaults to <code className="inline">[3, 18]</code>. Edit the radius with <code className="inline">slide({'{'} axis: 'x' {'}'})</code>.
          </>
        ),
      },
      {
        name: "ry",
        type: "size",
        desc: (
          <>
            Sets the vertical radius in px. The range defaults to <code className="inline">[3, 18]</code>. Edit the radius with <code className="inline">slide({'{'} axis: 'y' {'}'})</code>. <code className="inline">rx</code> and <code className="inline">ry</code> both fall back to <code className="inline">size</code>.
          </>
        ),
      },
      { name: "angle", type: "linear", desc: "Tilts the ellipse about its centre, in math degrees. Elicit.js hit-tests a tilted ellipse in its own rotated frame, so the pointer grabs the ellipse where it is drawn." },
    ],
    returns: <>A <b>mark</b> that draws one <code className="inline">ellipse</code> node per row.</>,
  },
];
