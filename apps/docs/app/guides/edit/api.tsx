import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guide (on an edit)",
    summary: (
      <>
        Draws an edit&rsquo;s own rules. <code className="inline">guide: true</code> turns on <code className="inline">bounds</code> and <code className="inline">catchment</code> at their defaults. An object turns each part on and restyles the part.
      </>
    ),
    signatures: [
      "guide: true | false | { bounds, catchment, track, annotate, color }",
    ],
    options: [
      {
        name: "bounds",
        type: "boolean | object",
        default: "on with guide: true",
        desc: (
          <>
            Draws the constraint boundaries on the edit&rsquo;s value channel: a <code className="inline">clamp</code>&rsquo;s band and limit lines, a <code className="inline">snap</code>&rsquo;s stops and a <code className="inline">maintainSum</code> cap.
          </>
        ),
      },
      {
        name: "catchment",
        type: "boolean | object",
        default: "on with guide: true",
        desc: (
          <>
            Draws the reach of a proximity pick: the radius within which the pointer resolves to a mark. Only an edit whose pick selects a target draws a catchment, and such an edit draws the catchment when <code className="inline">guide</code> is unset.
          </>
        ),
      },
      {
        name: "track",
        type: "boolean | object",
        default: "off",
        desc: (
          <>
            Draws where a handle can travel, or a track mark&rsquo;s whole route, faintly beneath its bar. Turn <code className="inline">track</code> on when the mark does not show the handle&rsquo;s range.
          </>
        ),
      },
      {
        name: "annotate",
        type: "boolean | string | object",
        default: "off",
        desc: (
          <>
            Draws an annotation that points at the edit&rsquo;s mark, with the options of <code className="inline">guides.annotate</code>. <code className="inline">true</code> writes the edit&rsquo;s gesture.
          </>
        ),
      },
      {
        name: "color",
        type: "string",
        default: "theme.constraint.color",
        desc: (
          <>
            Sets one colour for every part. A part&rsquo;s own <code className="inline">color</code> overrides the guide&rsquo;s.
          </>
        ),
      },
      {
        name: "<part>.dash · width · opacity",
        type: "any",
        default: "—",
        desc: (
          <>
            The stroke dash, width and opacity of one part. <code className="inline">bounds</code> also takes <code className="inline">bandOpacity</code>, <code className="inline">fontSize</code>, <code className="inline">tickLength</code> and <code className="inline">tickOpacity</code>.
          </>
        ),
      },
    ],
  },
];
