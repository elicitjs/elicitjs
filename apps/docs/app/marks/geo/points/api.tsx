import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "geoPoint / geoText",
    json: ['plot.geoPoint', 'plot.geoText'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">geoPoint</code> draws a dot and <code className="inline">geoText</code> a label at each row&rsquo;s <code className="inline">lon</code> and <code className="inline">lat</code>. <code className="inline">geoText</code> is <code className="inline">text</code> placed by the projection, so <code className="inline">editText</code>, <code className="inline">cycle</code> and <code className="inline">rotate</code> work on it unchanged.
      </>
    ),
    signatures: [
      "geoPoint({ channels: { lon, lat, size, fill }, edits }) → Mark",
      "geoText({ channels: { lon, lat, text }, dx, dy, format }) → Mark",
    ],
    options: [
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            <code className="inline">geoText</code> display formatter for the{" "}
            <code className="inline">text</code> channel. Display-only.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "lon / lat",
        type: "quantitative",
        desc: "Position in degrees. One dot per row on geoPoint, the anchor on geoText; on geoLine, connects the rows into one path; on geoPolygon, into one closed region.",
      },
      {
        name: "text",
        type: "string",
        desc: (
          <>
            geoText label content (raw, unscaled). Retype it with <code className="inline">editText()</code>.
          </>
        ),
      },
      {
        name: "fontSize / textAnchor / lineAnchor / angle",
        type: "literal",
        desc: (
          <>
            geoText glyph channels — same as the <code className="inline">text</code> mark.
          </>
        ),
      },
      {
        name: "dx / dy",
        type: "px",
        desc: "geoText visual nudge off the anchor (does not move the lon/lat a drag writes).",
      },
      {
        name: "fill / stroke / size",
        type: "style",
        desc: "Ordinary style scales (not projected).",
      },
    ],
    returns: "Marks emitting circle / text nodes in projected pixel space.",
  },
  {
    name: "edit.geo.move() · edit.geo.create()",
    json: ['edit.geo.move', 'edit.geo.create'],
    summary: (
      <>
        Geo-scoped edits (<code className="inline">scope: "geo"</code>). They write <code className="inline">lon</code>/<code className="inline">lat</code> through the chart projection, and a declared domain on those fields limits them. Delete a pin with <code className="inline">remove</code>.
      </>
    ),
    signatures: [
      "edit.geo.move() — drag a geoPoint, a geoText or a geoLine vertex",
      "edit.geo.create() — click to place a lon/lat row",
    ],
  },
];
