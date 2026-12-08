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
        default: "'#e2e8f0' / theme.muted / 0.75",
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
];
