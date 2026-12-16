import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "projection (ElicitSpec)",
    json: ['spec'],
    summary: (
      <>
        A chart option that places <code className="inline">lon</code> and <code className="inline">lat</code>. A projection name fits the world. An options object fits a GeoJSON <code className="inline">domain</code>. A live <code className="inline">d3.geo*</code> instance takes your own <code className="inline">center</code> and <code className="inline">scale</code>, which the options object does not accept. The projection frames the first view, and <a href="/marks/geo#zoom-pan">zoom and pan</a> move the view through the <code className="inline">lon</code> and <code className="inline">lat</code> domains. With a projection, <code className="inline">axes</code> defaults to <code className="inline">false</code>.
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
        desc: "A projection name, such as \"mercator\", \"albers-usa\", \"equal-earth\", \"orthographic\" or \"identity\", or a d3.geo* factory.",
      },
      {
        name: "domain",
        type: "GeoJSON",
        default: "{ type: \"Sphere\" }",
        desc: (
          <>
            The GeoJSON FeatureCollection, Feature or Geometry that the projection fits into the
            plot frame. Pass{" "}
            <code className="inline">{'{'} type: "MultiPoint", coordinates: [[w, s], [e, n]] {'}'}</code>{" "}
            to frame a lon/lat box, which has no ring winding to reverse.
          </>
        ),
      },
      {
        name: "inset / insetTop / …",
        type: "number",
        default: "0",
        desc: "The padding in px inside the plot frame when the projection fits domain.",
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
        desc: "Elicit.js passes each option to the d3-geo projection.",
      },
    ],
  },
  {
    name: "geoBasemap({ geojson, … })",
    json: ['plot.geoBasemap'],
    summary: (
      <>
        Draws a background map that edits leave unchanged. Pass the GeoJSON as the <code className="inline">geojson</code> mark option, apart from the <code className="inline">Elicit</code> data. Load your own file with <code className="inline">const map = await fetch("…").then(r ={'>'} r.json())</code>, then call <code className="inline">geoBasemap({'{'} geojson: map {'}'})</code>. A FeatureCollection draws one path per feature, so the boundaries between features show.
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
        desc: "The FeatureCollection, Feature or Geometry to draw. Without geojson, the basemap draws nothing.",
      },
      {
        name: "fill / stroke / strokeWidth",
        type: "style",
        default: "'#e2e8f0' / theme.muted / 0.75",
        desc: "The basemap's fill, stroke and stroke width. A { value } channel of the same name can also set each of the three.",
      },
    ],
  },
  {
    name: "geoTile({ url, … })",
    json: ['plot.geoTile'],
    summary: (
      <>
        Draws a raster basemap from a slippy-map tile server, such as OSM, CARTO, a satellite service or your own server. Tiles are pre-rendered in Web Mercator, so <code className="inline">geoTile()</code> requires <code className="inline">projection: "mercator"</code> or a <code className="inline">d3.geoMercator()</code> instance. Under any other projection, <code className="inline">geoTile()</code> draws no tiles and logs a warning. Like <code className="inline">geoBasemap</code>, <code className="inline">geoTile()</code> draws a background that edits leave unchanged. Layer <code className="inline">geoBasemap</code> over <code className="inline">geoTile()</code> to draw boundaries over the imagery.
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
            A URL template such as <code className="inline">{'{'}s{'}'}/{'{'}z{'}'}/{'{'}x{'}'}/{'{'}y{'}'}</code>, or a function that takes the tile and returns its URL.
          </>
        ),
      },
      {
        name: "subdomains",
        type: "string[]",
        default: "[]",
        desc: (
          <>
            The subdomains that fill <code className="inline">{'{'}s{'}'}</code> in turn, such as a, b and c.
          </>
        ),
      },
      {
        name: "opacity",
        type: "number",
        default: "1",
        desc: "The tiles' opacity. Lower the opacity to dim the imagery under your marks.",
      },
      {
        name: "attribution",
        type: "string | null",
        default: "\"© OpenStreetMap contributors\"",
        desc: "The credit text, drawn at the bottom right. Every tile service requires the credit as a licence condition. Pass null only when you draw the credit yourself.",
      },
      {
        name: "attributionSize",
        type: "number",
        default: "9",
        desc: "The attribution's font size in px.",
      },
      {
        name: "zoomOffset / minZoom / maxZoom",
        type: "number",
        default: "0 / 0 / 19",
        desc: "geoTile() picks the tile zoom level from the projection's scale. zoomOffset shifts that level, and minZoom and maxZoom clamp it.",
      },
      {
        name: "tileSize",
        type: "number",
        default: "256",
        desc: "Edge length of one tile in px. Set it for a server that serves retina tiles.",
      },
    ],
    returns: "A mark that draws image nodes in the background layer. Each node's key is its {z}/{x}/{y}, so a tile on screen stays loaded through a re-render.",
  },
];
