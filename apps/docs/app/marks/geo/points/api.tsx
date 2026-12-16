import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "geoPoint / geoText",
    json: ['plot.geoPoint', 'plot.geoText'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">geoPoint</code> draws a dot, and <code className="inline">geoText</code> draws a label, at each row&rsquo;s <code className="inline">lon</code> and <code className="inline">lat</code>. <code className="inline">geoText</code> draws a <code className="inline">text</code> mark that the projection places, so <code className="inline">editText</code>, <code className="inline">cycle</code> and <code className="inline">rotate</code> apply to <code className="inline">geoText</code> unchanged.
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
            Formats the <code className="inline">text</code> channel&rsquo;s value for display on{" "}
            <code className="inline">geoText</code>. The row keeps the unformatted value.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "lon / lat",
        type: "quantitative",
        desc: "The position in degrees. geoPoint draws a dot at each row's position, and geoText anchors a label there. geoLine joins the rows into one path, and geoPolygon joins the rows into one closed region.",
      },
      {
        name: "text",
        type: "string",
        desc: (
          <>
            The label&rsquo;s text on geoText, drawn without a scale. <code className="inline">editText()</code> retypes the text.
          </>
        ),
      },
      {
        name: "fontSize / textAnchor / lineAnchor / angle",
        type: "literal",
        desc: (
          <>
            Set the glyphs of geoText, as on the <code className="inline">text</code> mark.
          </>
        ),
      },
      {
        name: "dx / dy",
        type: "px",
        desc: "Offsets the label from the anchor in px on geoText. A drag still writes the anchor's lon and lat.",
      },
      {
        name: "fill / stroke / size",
        type: "style",
        desc: "Style channels on ordinary scales. The projection places only lon and lat.",
      },
    ],
    returns: "Marks that draw circle and text nodes at projected pixel positions.",
  },
  {
    name: "edit.geo.move() · edit.geo.create()",
    json: ['edit.geo.move', 'edit.geo.create'],
    summary: (
      <>
        Edits with <code className="inline">scope: "geo"</code>. The edits convert the pointer through the chart&rsquo;s projection and write <code className="inline">lon</code> and <code className="inline">lat</code>. A declared domain on <code className="inline">lon</code> or <code className="inline">lat</code> limits where the edits write. Delete a pin with <code className="inline">remove</code>.
      </>
    ),
    signatures: [
      "edit.geo.move() — drag a geoPoint, a geoText or a geoLine vertex",
      "edit.geo.create() — click to place a lon/lat row",
    ],
  },
];
