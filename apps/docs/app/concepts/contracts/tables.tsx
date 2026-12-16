/** Contract matrices — plain JSX tables (MDX has no remark-gfm). */
export function KindsTable() {
  return (
    <div className="api-table-wrap">
      <table className="api-table">
        <thead>
          <tr>
            <th>Kind</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><b>data</b></td>
            <td>Draws the dataset&rsquo;s rows. The channels name the fields.</td>
          </tr>
          <tr>
            <td><b>parametric</b></td>
            <td>The channels encode a curve&rsquo;s parameters, as on <code className="inline">trend</code>. A gesture does not create rows freely.</td>
          </tr>
          <tr>
            <td><b>map chrome</b></td>
            <td>Draws a basemap or map tiles, and lets the pointer through to the marks.</td>
          </tr>
          <tr>
            <td><b>element</b></td>
            <td>
              Draws a scale. An element&rsquo;s edits write the scale&rsquo;s domain, not rows.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function DataMarksTable() {
  return (
    <div className="api-table-wrap">
      <table className="api-table">
        <thead>
          <tr>
            <th>Factory</th>
            <th>Create and remove</th>
            <th>What you grab</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><code className="inline">point</code></td>
            <td>natural</td>
            <td>the mark</td>
          </tr>
          <tr>
            <td><code className="inline">shape</code></td>
            <td>natural</td>
            <td>the shape</td>
          </tr>
          <tr>
            <td>
              <code className="inline">bar</code> / <code className="inline">barX</code> /{' '}
              <code className="inline">barY</code>
            </td>
            <td>remove fits well, create fits poorly</td>
            <td>the bar</td>
          </tr>
          <tr>
            <td>
              <code className="inline">rect</code> / <code className="inline">rectX</code> /{' '}
              <code className="inline">rectY</code>
            </td>
            <td>natural</td>
            <td>
              the rect, or a zone that <code className="inline">brushRect</code> draws
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">tick</code> / <code className="inline">tickX</code> /{' '}
              <code className="inline">tickY</code>
            </td>
            <td>natural</td>
            <td>the tick</td>
          </tr>
          <tr>
            <td><code className="inline">ellipse</code></td>
            <td>natural</td>
            <td>
              the mark. <code className="inline">rx</code> and <code className="inline">ry</code> encode
              separate magnitudes.
            </td>
          </tr>
          <tr>
            <td><code className="inline">image</code></td>
            <td>natural</td>
            <td>
              the picture. A row with no <code className="inline">src</code> draws no picture.
            </td>
          </tr>
          <tr>
            <td><code className="inline">track</code></td>
            <td>natural</td>
            <td>
              any point on the route. <code className="inline">move</code> on{' '}
              <code className="inline">length</code> reads the pointer&rsquo;s place along the route.
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">curve</code> / <code className="inline">curveX</code> /{' '}
              <code className="inline">curveY</code>
            </td>
            <td>less natural</td>
            <td>a wide transparent hit path over the stroke</td>
          </tr>
          <tr>
            <td>
              <code className="inline">text</code> / <code className="inline">textX</code> /{' '}
              <code className="inline">textY</code>
            </td>
            <td>
              create fits poorly. Use <code className="inline">editText</code> to change a label.
            </td>
            <td>the label</td>
          </tr>
          <tr>
            <td>
              <code className="inline">line</code> / <code className="inline">path</code> /{' '}
              <code className="inline">polygon</code> / <code className="inline">area</code> (+ X/Y)
            </td>
            <td>
              natural (<code className="inline">edit.line.*</code>)
            </td>
            <td>
              a circle per row or per edge. <code className="inline">edit.line.moveSeries</code> grabs
              the inside of a closed path.
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">rule</code> / <code className="inline">ruleX</code> /{' '}
              <code className="inline">ruleY</code>
            </td>
            <td>less natural</td>
            <td>the segment, when a channel of the rule carries an edit</td>
          </tr>
          <tr>
            <td><code className="inline">dotStack</code></td>
            <td>natural, the mark&rsquo;s main use</td>
            <td>a token</td>
          </tr>
          <tr>
            <td><code className="inline">waffle</code></td>
            <td>
              N/A. Use <code className="inline">edit.waffle.fill</code>.
            </td>
            <td>a cell</td>
          </tr>
          <tr>
            <td><code className="inline">needle</code></td>
            <td>N/A</td>
            <td>
              the needle&rsquo;s path and hub. <code className="inline">handleSize</code> sets the hub&rsquo;s
              radius, and the hub takes the needle&rsquo;s paint.
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">arc</code> / <code className="inline">donut</code>
            </td>
            <td>
              <code className="inline">edit.stack.cut</code> /{' '}
              <code className="inline">edit.stack.merge</code>
            </td>
            <td>the dots on the rim between slices</td>
          </tr>
          <tr>
            <td><code className="inline">composite</code></td>
            <td>depends on the parts</td>
            <td>
              each part, which Elicit.js builds as its own feature. In box mode, each row&rsquo;s parts
              sit in a <b>local frame</b>.
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">node</code> / <code className="inline">sticker</code>
            </td>
            <td>depends on the parts</td>
            <td>
              the dot or the note. Both factories return a <code className="inline">composite</code>.
            </td>
          </tr>
          <tr>
            <td><code className="inline">link</code></td>
            <td>
              <code className="inline">edit.network.connect</code> / <code className="inline">remove</code>
            </td>
            <td>a transparent hit path, and a handle at each end that an edit writes</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function ParametricTable() {
  return (
    <div className="api-table-wrap">
      <table className="api-table">
        <thead>
          <tr>
            <th>Factory</th>
            <th>Notes</th>
            <th>Affordance</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><code className="inline">trend</code></td>
            <td>
              <code className="inline">x</code> and <code className="inline">y</code> name the <b>axes</b>.
              The intercept and the slope encode the line&rsquo;s parameters.
            </td>
            <td>
              a circle at <code className="inline">anchor</code>, and a slope circle at each end of the
              line. With <code className="inline">grip: &quot;probe&quot;</code>, one slope circle sits at{' '}
              <code className="inline">probe</code>.
            </td>
          </tr>
          <tr>
            <td><code className="inline">trendBand</code></td>
            <td>
              draws the spread around a <code className="inline">trend</code>, from the same rows
            </td>
            <td>spread grips, wherever an edit can write the row</td>
          </tr>
          <tr>
            <td><code className="inline">face</code></td>
            <td>
              a <b>preset</b> that returns a box-mode <code className="inline">composite</code> of
              ordinary marks. When no face parameter encodes a field, the emotion preset encodes{' '}
              <code className="inline">valence</code> and <code className="inline">arousal</code>.
            </td>
            <td>
              the shape of each part. Each part is its own mark, so the general edits apply, and
              Elicit.js has no <code className="inline">edit.face.*</code>.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function GeoTable() {
  return (
    <div className="api-table-wrap">
      <table className="api-table">
        <thead>
          <tr>
            <th>Factory</th>
            <th>Kind</th>
            <th>Create and remove</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code className="inline">geoPoint</code> / <code className="inline">geoLine</code> /{' '}
              <code className="inline">geoPolygon</code> / <code className="inline">geoRect</code> /{' '}
              <code className="inline">geoText</code>
            </td>
            <td>data</td>
            <td>
              natural (<code className="inline">edit.geo.*</code>)
            </td>
          </tr>
          <tr>
            <td>
              <code className="inline">geoBasemap</code> / <code className="inline">geoTile</code>
            </td>
            <td>map chrome</td>
            <td>N/A</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function ElementsTable() {
  return (
    <div className="api-table-wrap">
      <table className="api-table">
        <thead>
          <tr>
            <th>Factory</th>
            <th>Edits</th>
            <th>Handles</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code className="inline">axis</code> / <code className="inline">axisX</code> /{' '}
              <code className="inline">axisY</code>
            </td>
            <td>
              <code className="inline">edit.axis.scale</code>, <code className="inline">edit.scale.categories</code>
            </td>
            <td>grips at the domain ends, or the category labels</td>
          </tr>
          <tr>
            <td>
              <code className="inline">grid</code> / <code className="inline">gridX</code> /{' '}
              <code className="inline">gridY</code>
            </td>
            <td>none</td>
            <td>—</td>
          </tr>
          <tr>
            <td>
              <code className="inline">legend</code> / …
            </td>
            <td>
              <code className="inline">edit.legend.category</code> /{' '}
              <code className="inline">edit.legend.value</code>
            </td>
            <td>the ramp handle, or the swatches</td>
          </tr>
          <tr>
            <td><code className="inline">axisRadial</code></td>
            <td>none. <code className="inline">edit</code>, <code className="inline">edits</code>, <code className="inline">field</code> and <code className="inline">table</code> each warn.</td>
            <td>none. <code className="inline">x</code> and <code className="inline">y</code> can place one axis per row.</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
