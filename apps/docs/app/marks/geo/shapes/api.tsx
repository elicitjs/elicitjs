import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "geoLine / geoPolygon / geoRect",
    json: ['plot.geoLine', 'plot.geoPolygon', 'plot.geoRect'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">geoLine</code> draws a path and <code className="inline">geoPolygon</code> draws a region, from rows of <code className="inline">lon</code> and <code className="inline">lat</code> or from GeoJSON on each row. <code className="inline">geoRect</code> draws a box whose edges follow meridians and parallels.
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
            On a <code className="inline">geoLine</code> with <code className="inline">lon</code> and{" "}
            <code className="inline">lat</code> channels, joins the last vertex to the first and fills
            the region. A <code className="inline">geoPolygon</code> with <code className="inline">lon</code>{" "}
            and <code className="inline">lat</code> channels draws this closed form. On the{" "}
            <code className="inline">coordinates</code> form, <code className="inline">closed</code> logs
            a warning and has no effect.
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
            <code className="inline">true</code> draws a handle at every vertex,{" "}
            <code className="inline">false</code> draws none, and{" "}
            <code className="inline">"hit"</code> keeps each handle draggable but hidden. A line from a{" "}
            <code className="inline">coordinates</code> cell draws handles only when you set{" "}
            <code className="inline">handles</code>. A <code className="inline">geoPolygon</code> drawn
            from <code className="inline">geometry</code> has no vertex rows, so the three options log a
            warning there.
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
        name: "geometry",
        type: "GeoJSON",
        desc: "The GeoJSON geometry of each row's region on geoPolygon, drawn as given. To edit vertices, use lon and lat rows.",
      },
      {
        name: "coordinates",
        type: "[[lon,lat],…]",
        desc: "The vertex list of each row's line on geoLine, drawn as given. To edit vertices, use lon and lat rows.",
      },
      {
        name: "west/south/east/north",
        type: "quantitative",
        desc: "The edges of a geoRect box, in degrees.",
      },
      {
        name: "fill / stroke / size",
        type: "style",
        desc: "Style channels on ordinary scales. The projection places only lon and lat.",
      },
    ],
    returns: "Marks that draw path and rect nodes at projected pixel positions.",
  },
  {
    name: "edit.geo.draw() · edit.geo.moveSeries() · edit.geo.brush() · edit.geo.createRect()",
    json: ['edit.geo.draw', 'edit.geo.moveSeries', 'edit.geo.brush', 'edit.geo.createRect'],
    summary: (
      <>
        Edits with <code className="inline">scope: "geo"</code>. The edits convert the pointer through the chart&rsquo;s projection and write <code className="inline">lon</code> and <code className="inline">lat</code>, or a box&rsquo;s edges. A declared domain on each of those fields limits where the edits write. <code className="inline">edit.geo.move()</code> drags a vertex. Delete a vertex or a box with <code className="inline">remove</code>.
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
