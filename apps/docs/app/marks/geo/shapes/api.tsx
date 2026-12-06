import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "geoLine / geoPolygon / geoRect",
    json: ['plot.geoLine', 'plot.geoPolygon', 'plot.geoRect'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">geoLine</code> and <code className="inline">geoPolygon</code> draw a path or a region, from rows of <code className="inline">lon</code> and <code className="inline">lat</code> or from GeoJSON on each row. <code className="inline">geoRect</code> draws a box aligned to lon/lat.
      </>
    ),
    signatures: [
      "geoPolygon({ channels: { geometry, fill } }) → Mark  // one region per row, drawn from GeoJSON",
      "geoPolygon({ channels: { lon, lat, series }, handles, handleSize, handleColor }) → Mark  // one region across rows; a vertex is a row",
      "geoLine({ channels: { lon, lat, series, order }, handles, handleSize, handleColor, closed }) → Mark  // one line across rows; a vertex is a row",
      "geoLine({ channels: { coordinates }, handles }) → Mark  // one line per row, drawn from a list",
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
    returns: "Marks emitting path / rect nodes in projected pixel space.",
  },
  {
    name: "edit.geo.draw() · edit.geo.moveSeries() · edit.geo.brush() · edit.geo.createRect()",
    json: ['edit.geo.draw', 'edit.geo.moveSeries', 'edit.geo.brush', 'edit.geo.createRect'],
    summary: (
      <>
        Geo-scoped edits (<code className="inline">scope: "geo"</code>). They write <code className="inline">lon</code>/<code className="inline">lat</code> through the chart projection, and a declared domain on those fields limits them. <code className="inline">edit.geo.move()</code> drags a vertex. Delete a vertex or a box with <code className="inline">remove</code>.
      </>
    ),
    signatures: [
      "edit.geo.draw({ minDist }) — drag to draw a geoLine or geoPolygon, a row per vertex (minDist: 8 px between vertices)",
      "edit.geo.moveSeries() — drag a whole geoLine, or a geoPolygon by its inside",
      "edit.geo.brush({ resize, move, edgeInset }) — resize/move a geoRect (resize: 'both' | 'x' | 'y' | 'none')",
      "edit.geo.createRect({ width, height, edgeInset }) — click open map to mint a bbox (degrees)",
    ],
  },
];
