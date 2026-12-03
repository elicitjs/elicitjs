import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "projection (ElicitSpec)",
    json: ['spec'],
    summary: (
      <>
        Chart option. Accepts a named projection (fits the world), an options object fitted to a GeoJSON <code className="inline">domain</code>, or a live <code className="inline">d3.geo*</code> instance (required when setting <code className="inline">center</code> / <code className="inline">scale</code> directly). It frames the first view; <a href="/marks/geo#zoom-pan">zoom and pan</a> move the view through the <code className="inline">lon</code> and <code className="inline">lat</code> domains. Auto axes default off when set.
      </>
    ),
    signatures: [
      "projection: \"mercator\" | \"albers-usa\" | \"equal-earth\" | \"orthographic\" | …",
      "projection: { type, domain?, rotate?, parallels?, clipAngle?, precision?, inset?, … }",
      "projection: d3.geoMercator().center([lon, lat]).scale(s).translate([w / 2, h / 2])",
    ],
    options: [
      {
        name: "type",
        type: "string | fn",
        default: "—",
        desc: "Named projection (e.g. \"mercator\", \"albers-usa\", \"equal-earth\", \"orthographic\", \"identity\") or a d3.geo* factory.",
      },
      {
        name: "domain",
        type: "GeoJSON",
        default: "{ type: \"Sphere\" }",
        desc: (
          <>
            GeoJSON FeatureCollection, Feature, or Geometry fitted into the plot frame. Pass{" "}
            <code className="inline">{'{'} type: "MultiPoint", coordinates: [[w, s], [e, n]] {'}'}</code>{" "}
            to frame a lon/lat box with no polygon winding issues.
          </>
        ),
      },
      {
        name: "inset / insetTop / …",
        type: "number",
        default: "0",
        desc: "Pixel padding inside the plot frame when fitting domain.",
      },
      {
        name: "rotate",
        type: "[λ, φ, γ?]",
        default: "—",
        desc: "Spherical rotation in degrees. Pass [-lon, -lat] to centre a globe or conic projection on [lon, lat].",
      },
      {
        name: "parallels / clipAngle / precision",
        type: "d3-geo",
        default: "— / — / 0.15",
        desc: "Forwarded to the underlying d3-geo projection.",
      },
    ],
  },
  {
    name: "geoBasemap({ geojson, … })",
    json: ['plot.geoBasemap'],
    summary: (
      <>
        Inert background map. Pass topology as a mark option — <code className="inline">geojson</code> — not as <code className="inline">Elicit</code> data. Load your own: <code className="inline">const map = await fetch("…").then(r ={'>'} r.json())</code> then <code className="inline">geoBasemap({'{'} geojson: map {'}'})</code>. A FeatureCollection draws <b>one path per feature</b> so boundaries show.
      </>
    ),
    signatures: [
      "geoBasemap({ geojson, fill, stroke, strokeWidth, id }) → Mark",
    ],
    options: [
      {
        name: "geojson",
        type: "GeoJSON",
        default: "—",
        desc: "FeatureCollection, Feature, or Geometry. Required for a visible basemap.",
      },
      {
        name: "fill / stroke / strokeWidth",
        type: "style",
        default: "'#e2e8f0' / '#94a3b8' / 0.75",
        desc: "Chrome styling (also via channels).",
      },
    ],
  },
  {
    name: "geoTile({ url, … })",
    json: ['plot.geoTile'],
    summary: (
      <>
        Raster basemap from a slippy-map tile server (OSM, CARTO, satellite, or your own). Requires <code className="inline">projection: "mercator"</code> or a <code className="inline">d3.geoMercator()</code> instance: tiles are pre-rendered in Web Mercator, so other projections draw nothing and log a warning. Inert chrome, like <code className="inline">geoBasemap</code> — compose both to draw boundaries over imagery.
      </>
    ),
    signatures: [
      "geoTile() → Mark  // OSM standard + attribution",
      "geoTile({ url, subdomains, tileSize, opacity, attribution, attributionSize, minZoom, maxZoom, zoomOffset, id }) → Mark",
    ],
    options: [
      {
        name: "url",
        type: "string | fn",
        default: "OSM standard",
        desc: (
          <>
            Template <code className="inline">{'{'}s{'}'}/{'{'}z{'}'}/{'{'}x{'}'}/{'{'}y{'}'}</code>, or a function of the tile.
          </>
        ),
      },
      {
        name: "subdomains",
        type: "string[]",
        default: "[]",
        desc: (
          <>
            Hosts to rotate <code className="inline">{'{'}s{'}'}</code> across (e.g. a, b, c).
          </>
        ),
      },
      {
        name: "opacity",
        type: "number",
        default: "1",
        desc: "Dim the imagery so overlaid data reads.",
      },
      {
        name: "attribution",
        type: "string | null",
        default: "\"© OpenStreetMap contributors\"",
        desc: "Drawn bottom-right. A licence condition of every tile service — only pass null if you render the credit yourself.",
      },
      {
        name: "attributionSize",
        type: "number",
        default: "9",
        desc: "Attribution font size in px.",
      },
      {
        name: "zoomOffset / minZoom / maxZoom",
        type: "number",
        default: "0 / 0 / 19",
        desc: "Nudge or clamp the chosen zoom level (picked from the fitted scale).",
      },
      {
        name: "tileSize",
        type: "number",
        default: "256",
        desc: "Edge length of one tile in px. Set it for a server that serves retina tiles.",
      },
    ],
    returns: "A mark emitting image nodes into the background layer, keyed by {z}/{x}/{y} so on-screen tiles survive a re-render without re-fetching.",
  },
  {
    name: "geoPoint / geoPolygon / geoLine / geoText / geoRect",
    json: ['plot.geoPoint', 'plot.geoPolygon', 'plot.geoLine', 'plot.geoText', 'plot.geoRect'],
    summary: (
      <>
        Editable overlays. Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">geoText</code> is <code className="inline">text</code> with the projection doing the placement — it shares the node shape, so <code className="inline">editText</code> / <code className="inline">cycle</code> / <code className="inline">rotate</code> work on it unchanged.
      </>
    ),
    signatures: [
      "geoPoint({ channels: { lon, lat, size, fill }, edits }) → Mark",
      "geoPolygon({ channels: { geometry, fill } }) → Mark  // one region per row, drawn from GeoJSON",
      "geoPolygon({ channels: { lon, lat, series }, handles, handleSize, handleColor }) → Mark  // one region across rows; a vertex is a row",
      "geoLine({ channels: { lon, lat, series, order }, handles, handleSize, handleColor, closed }) → Mark  // one line across rows; a vertex is a row",
      "geoLine({ channels: { coordinates }, handles }) → Mark  // one line per row, drawn from a list",
      "geoText({ channels: { lon, lat, text }, dx, dy, format }) → Mark",
      "geoRect({ channels: { west, south, east, north } }) → Mark",
    ],
    options: [
      {
        name: "closed",
        type: "boolean",
        default: "false",
        desc: (
          <>
            <code className="inline">geoLine</code> with <code className="inline">lon</code>/
            <code className="inline">lat</code> channels: join the last vertex to the first and fill
            the region. A <code className="inline">geoPolygon</code> with those channels is this form.
            On the <code className="inline">coordinates</code> form it logs a warning.
          </>
        ),
      },
      {
        name: "handles / handleSize / handleColor",
        type: "boolean | 'hit' / number / string",
        default: "handles where an edit reaches the row / 5 / the line's stroke",
        desc: (
          <>
            Vertex handles on <code className="inline">geoLine</code> and a{" "}
            <code className="inline">lon</code>/<code className="inline">lat</code>{" "}
            <code className="inline">geoPolygon</code>, as on <code className="inline">line</code>.{" "}
            <code className="inline">true</code> draws one at every vertex,{" "}
            <code className="inline">false</code> draws none, and{" "}
            <code className="inline">"hit"</code> keeps them grabbable but unseen. A line from a{" "}
            <code className="inline">coordinates</code> cell draws them only when you set{" "}
            <code className="inline">handles</code>. A <code className="inline">geometry</code>{" "}
            <code className="inline">geoPolygon</code> has no vertex rows, so these options log a warning there.
          </>
        ),
      },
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
        name: "geometry",
        type: "GeoJSON",
        desc: "geoPolygon path geometry on each row. Drawn as given; to edit vertices use lon / lat rows.",
      },
      {
        name: "coordinates",
        type: "[[lon,lat],…]",
        desc: "geoLine vertex list, one line per row. Drawn as given; to edit vertices use lon / lat rows.",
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
        name: "west/south/east/north",
        type: "quantitative",
        desc: "geoRect geographic AABB.",
      },
      {
        name: "fill / stroke / size",
        type: "style",
        desc: "Ordinary style scales (not projected).",
      },
    ],
    returns: "Marks emitting path / circle / text / rect nodes in projected pixel space.",
  },
  {
    name: "edit.geo.*",
    json: ['edit.geo.move', 'edit.geo.create', 'edit.geo.draw', 'edit.geo.moveSeries', 'edit.geo.brush', 'edit.geo.createRect'],
    summary: (
      <>
        Geo-scoped edits (<code className="inline">scope: "geo"</code>). Each is a universal edit on the map&rsquo;s channels: <code className="inline">move</code>, <code className="inline">create</code>, <code className="inline">line.draw</code>, <code className="inline">line.moveSeries</code> and <code className="inline">brushRect</code>. They write <code className="inline">lon</code>/<code className="inline">lat</code> through the chart projection, and a declared domain on those fields limits them. Delete a pin, a vertex or a box with <code className="inline">remove</code>.
      </>
    ),
    signatures: [
      "edit.geo.move() — drag a geoPoint, a geoText or a geoLine vertex",
      "edit.geo.create() — click to place a lon/lat row",
      "edit.geo.draw({ minDist }) — drag to draw a geoLine or geoPolygon, a row per vertex (minDist: 8 px between vertices)",
      "edit.geo.moveSeries() — drag a whole geoLine, or a geoPolygon by its inside",
      "edit.geo.brush({ resize, move, edgeInset }) — resize/move a geoRect (resize: 'both' | 'x' | 'y' | 'none')",
      "edit.geo.createRect({ width, height, edgeInset }) — click open map to mint a bbox (degrees)",
    ],
  },
];
