# Mark & element contracts

Author-facing predictability matrix for every factory. Kind, channels, create fitness,
handles / signifiers, and scale requirements. Scale chrome lives in `elicit.elements.*`.

Live docs: `apps/docs` → `/concepts/contracts`.

## Legend

<table>
<thead>
<tr><th>Kind</th><th>Meaning</th></tr>
</thead>
<tbody>
<tr><td><b>data</b></td><td>Views dataset rows; channels name columns</td></tr>
<tr><td><b>parametric</b></td><td>One-row (or few-row) belief; channels are parameters, not free create targets</td></tr>
<tr><td><b>map chrome</b></td><td>Basemap / tiles; not create targets</td></tr>
<tr><td><b>element</b></td><td>Views a SCALE (<code>views: 'scale'</code>) — an axis for a positional one, a legend for one non-positional ENCODING; domain edits, not row creates</td></tr>
</tbody>
</table>

**create/remove:** natural = `edit.create` / `edit.remove` (or scoped siblings) make sense.
N/A = use a different edit family (documented).

**handles:** one rule on every mark that draws handles (`handleRule` in `plot/mark.js`). Unset: a
handle draws where an edit reaches the row. `true`: drawn (as ink when nothing edits the mark).
`false`: neither drawn nor grabbable. `'hit'`: grabbable but invisible.

**spans:** a mark that takes an `x1`/`x2` (`y1`/`y2`) pair draws a span from one end alone; the
missing end is the baseline (`spanEnds` in `plot/mark.js`).

---

## Data marks

<table>
<thead>
<tr>
<th>Factory</th>
<th>Kind</th>
<th>Channels (notes)</th>
<th>create/remove</th>
<th>Handles / signifiers</th>
<th>requires / capability</th>
</tr>
</thead>
<tbody>
<tr>
<td><code>point</code></td>
<td>data</td>
<td>x, y, size, fill, stroke, symbol, angle</td>
<td>natural</td>
<td>whole mark</td>
<td><code>discreteScale: point</code></td>
</tr>
<tr>
<td><code>shape</code></td>
<td>data</td>
<td>x, y, size (the radius of the box it fits), <b>symbol</b> (a shape name or an SVG path; a field maps onto the named shapes, the shorthand sets one shape or a function of the row; default <code>'circle'</code>), angle, image</td>
<td>natural</td>
<td>whole outline (size, angle and position baked into <code>d</code>, plus an outline <code>points</code> polygon and <code>cx</code>/<code>cy</code>)</td>
<td><code>discreteScale: point</code>; declares <code>nodeBox</code>, whose <code>outline</code> is the drawn shape, so links meet the shape</td>
</tr>
<tr>
<td><code>bar</code> / <code>barX</code> / <code>barY</code></td>
<td>data</td>
<td>band + value (or x1/x2, y1/y2 span); <code>stack</code> channel (raw) stacks; <code>cornerRadius</code> in px</td>
<td>remove ok; create awkward (aggregates). Stacked: <code>edit.stack.cut</code> / <code>merge</code></td>
<td>whole bar; stacked also boundary dots (<code>node.edge</code>) with a stack edit, or <code>handles: true</code></td>
<td>band on category; <code>supportsStack</code> when stacked; warns when rows share a band unstacked</td>
</tr>
<tr>
<td><code>rect</code> / <code>rectX</code> / <code>rectY</code></td>
<td>data</td>
<td>independent spans / band / value per axis; <code>width</code> / <code>height</code> / <code>cornerRadius</code> in px</td>
<td>natural (regions)</td>
<td>whole rect; <code>brushRect</code> zones</td>
<td>band when categorical</td>
</tr>
<tr>
<td><code>tick</code> / <code>tickX</code> / <code>tickY</code></td>
<td>data</td>
<td>value + span: band, <code>length</code>, or an explicit x1/x2 (y1/y2) pair</td>
<td>natural</td>
<td>whole tick</td>
<td>band on category (unless the span is stated)</td>
</tr>
<tr>
<td><code>ellipse</code></td>
<td>data</td>
<td>x, y, <b>rx / ry</b> (independent radii, <code>size</code> fallback), angle</td>
<td>natural</td>
<td>whole mark; each radius its own magnitude edit</td>
<td><code>discreteScale: point</code></td>
</tr>
<tr>
<td><code>image</code></td>
<td>data</td>
<td>x, y, <b>src</b> (a URL, raw; params <code>fit</code> default <code>'contain'</code>, <code>position</code>), size (half the square's side, default 16), angle</td>
<td>natural</td>
<td>whole picture (a rect node with <code>fillImage</code>); a row with no URL draws nothing</td>
<td><code>discreteScale: point</code></td>
</tr>
<tr>
<td><code>track</code></td>
<td>data</td>
<td><b>length</b> (range <code>[0, 1]</code>: the fraction of the route drawn), stroke, strokeWidth; the route is the <code>path</code> option (pixels, or unit form placed by x, y, size, angle). Each <code>M</code> starts a lane; <code>join</code> draws between lanes and holds no value</td>
<td>natural</td>
<td>a <code>hit</code> path over the whole route (all rows' hit paths beneath all bars) + the bar; both stamp <code>node.track</code>, which <code>move</code> on <code>length</code> inverts through</td>
<td><code>discreteScale: point</code></td>
</tr>
<tr>
<td><code>curve</code> / <code>curveX</code> / <code>curveY</code></td>
<td>data</td>
<td>chord (x1/x2 or <code>length</code>) + position; <b><code>curvature</code></b> (half-chord fractions), angle</td>
<td>create less natural</td>
<td>visible path inert; fat transparent HIT path (sampled <code>points</code>, <code>cx</code>/<code>cy</code> stamped)</td>
<td><code>discreteScale: point</code></td>
</tr>
<tr>
<td><code>text</code> / <code>textX</code> / <code>textY</code></td>
<td>data</td>
<td>x, y, text, …</td>
<td>create awkward; <code>editText</code> for content</td>
<td>whole label</td>
<td>—</td>
</tr>
<tr>
<td><code>line</code> / <code>lineX</code> / <code>lineY</code> / <code>path</code> / <code>polygon</code></td>
<td>data</td>
<td>x, y; series/order (a row per vertex; <code>closed</code> joins the last to the first)</td>
<td>natural (<code>edit.line.*</code>)</td>
<td>per-datum circles; path for proximity; the inside of a closed path for <code>edit.line.moveSeries</code></td>
<td><code>supportsSeries</code></td>
</tr>
<tr>
<td><code>area</code> / <code>areaX</code> / <code>areaY</code></td>
<td>data</td>
<td>baseline or y1/y2 (x1/x2) span</td>
<td>natural (<code>edit.line.*</code>)</td>
<td>edge circles (<code>channel</code> tag); path inert</td>
<td><code>supportsSeries</code></td>
</tr>
<tr>
<td><code>rule</code> / <code>ruleX</code> / <code>ruleY</code></td>
<td>data</td>
<td>value or span endpoints</td>
<td>create less natural</td>
<td>whole segment when edited</td>
<td>optional <code>discreteScale</code></td>
</tr>
<tr>
<td><code>dotStack</code> / <code>dotStackX</code> / <code>dotStackY</code></td>
<td>data</td>
<td>category (one positional channel); stack count geometry</td>
<td>natural (canonical)</td>
<td>tokens</td>
<td>—</td>
</tr>
<tr>
<td><code>waffle</code> / <code>waffleX</code> / <code>waffleY</code></td>
<td>data</td>
<td>band (one positional channel) + <code>count</code>; unit grid; <code>shape</code> <code>'square'</code> | <code>'circle'</code> (a <code>symbol</code> channel draws glyph cells)</td>
<td>N/A → <code>edit.waffle.fill</code></td>
<td>cells (<code>node.grid</code>, <code>node.effectShape</code>)</td>
<td>discrete on x or y; <code>supportsWaffle</code></td>
</tr>
<tr>
<td><code>needle</code></td>
<td>data</td>
<td><code>theta</code> belief (the sweep is the theta scale's range); optional x/y pivot</td>
<td>N/A</td>
<td>one path per row: the hull of a round hub (radius <code>handleSize</code>, 0 for none) and the taper, in the needle's own paint. Never <code>rowHandle</code>; it takes no <code>handles</code> or <code>handleColor</code></td>
<td>—</td>
</tr>
<tr>
<td><code>arc</code> / <code>donut</code></td>
<td>data</td>
<td><code>theta</code> magnitudes (raw; the mark normalizes them); optional x/y; optional <code>stack</code> (raw) orders slices</td>
<td><code>edit.stack.cut</code> / <code>merge</code></td>
<td>rim boundary dots (<code>node.edge</code>) with a stack edit, or <code>handles: true</code></td>
<td><code>supportsStack</code></td>
</tr>
<tr>
<td><code>composite</code></td>
<td>data</td>
<td>composite channels → parts. BOX MODE (switched on by a part stating <code>frame:</code>): x/y/size define a per-datum box and are withheld from the trickle; a local part with no x/y sits at the ORIGIN</td>
<td>depends on parts; mark-level edits ride the LAST part, or the BOX in box mode</td>
<td>per-part features; in box mode <code>node.frame</code> carries the scales an edit inverts through, and <code>node.dm</code> the positional local channels</td>
<td>stamps <code>discreteScale</code> and a <code>glyph</code> key (the parts PAINT as one object: nodes ordered by ROW, parts in declared order within it, so a later glyph covers an earlier one whole); in box mode emits the BOX first — one <code>hit</code> circle per row, kept at the bottom of the group, so an edit on x/y/size grabs the whole glyph without outranking a part. <code>clip</code> and <code>motion</code> are stamped on every part that states none, so <code>motion: true</code> eases the whole glyph and carries a grabbed row as one object; <code>where</code> goes to every part that states none, and to the box</td>
</tr>
</tbody>
</table>

## Network

<table>
<thead>
<tr>
<th>Factory</th>
<th>Kind</th>
<th>Channels (notes)</th>
<th>create/remove</th>
<th>Handles / signifiers</th>
<th>requires / capability</th>
</tr>
</thead>
<tbody>
<tr>
<td><code>link</code></td>
<td>data (a <b>JOIN</b> — the only mark whose geometry comes from another table)</td>
<td>the two ends come from the links table's schema (its <code>source</code>/<code>target</code> or <code>parent</code>/<code>child</code> columns), never from a channel; x/y override the NODE placement channels; <b><code>curve</code></b>, <b><code>arrow</code></b>, <b><code>sourceArrow</code>/<code>targetArrow</code></b> (marker names, <code>LINK_MARKERS</code>), <b><code>arrowSize</code></b>, <b><code>sourceSide</code>/<code>targetSide</code></b> and <b><code>dock</code></b> read raw, so any of them can be a column — but each is a mark option first, which is what keeps a drawing preference out of the elicited data unless the spec asks for it. The ends dock on the node mark's own outline (<code>Mark.nodeBox</code>: its <code>outline</code>, <code>round</code> or <code>cornerRadius</code>), which a link never restates; one ends pass (<code>resolveLinkEnds</code>) chooses sides, spreads ends that share one by <code>gap</code> and docks every end; one routing pass (<code>routeLinks</code>) routes every <code>orthogonal</code> row, legs of different links <code>gap</code> apart; one label pass (<code>placeLabels</code>) places every label clear of nodes, markers and other labels. TWO SURFACES, one channel map: <code>stroke</code>/<code>strokeWidth</code> are the LINE (and a marker's ink), <code>fill</code> is the LABEL — the stroke family never reaches the text, or a 2px connector outlines every glyph of its own label</td>
<td><code>edit.network.connect</code> (on the NODE mark) / plain <code>remove</code></td>
<td>fat transparent HIT path first (sampled <code>points</code>) so the BODY is grabbable; endpoint circles only where <code>source</code>/<code>target</code> carries an edit, <code>channel</code>-tagged for <code>claimEdge</code>; every node states <code>editBox</code> (a path has no x/y, so the inline editor had nowhere to mount), centred on the placed label; <code>labelBackground</code> (default <code>true</code>) adds a plate under the label, emitted before it; every node of a row carries <code>linkRoute</code> and <code>linkLabel</code>, read by <code>chart.scene()</code> as <code>route</code> and <code>labelPoint</code>; for <code>motion: true</code> each node says what it rides (<code>rides</code>: <code>route</code>, <code>source</code>, <code>target</code>, <code>label</code>) and the line carries <code>routeForm</code> and <code>routeEnds</code>, so a change of route form eases (<code>core/morph.js</code>); end handles and a marker at a port are <code>atop</code>, above the effects; a plate and a hollow marker take <code>backdropOf(theme)</code></td>
<td><code>tableRole: 'links'</code>, <code>supportsNetwork</code>; reads <code>directed</code> off the links table for arrows and separation</td>
</tr>
<tr>
<td><code>node</code></td>
<td><b>preset</b> → <code>composite</code> (plain)</td>
<td>x/y shared; text/font/anchor/dx/dy → the label; everything else → the dot</td>
<td>natural (the dot is LAST, so it takes the composite's channel edits)</td>
<td>the dot</td>
<td>none — it reads no schema and knows nothing about networks</td>
</tr>
<tr>
<td><code>sticker</code></td>
<td><b>preset</b> → <code>composite</code> (plain)</td>
<td>x/y shared; text/font/anchor → the label; everything else → the box. <b><code>width</code>/<code>height</code> auto-size from the MEASURED text</b> (core/measure.js) unless stated; a stated <code>width</code> is the WRAP width too, so a resize re-flows the note instead of cropping it; the label keeps the theme's text ink unless it fails 3:1 contrast on the box's fill, then takes a dark or light ink</td>
<td>natural via the BOX</td>
<td>the RECT owns every edit and is drawn first; the label is inert and drawn on top — putting <code>editText</code> on the label would give it a <code>fontSize</code>-radius hit disc dead centre of the note</td>
<td>none; pair with <code>editText({ multiline: true })</code> for a typable paragraph, and drag it with <code>move({ mode: 'relative' })</code> — a box has AREA, so an absolute move snaps its centre to the pointer on press</td>
</tr>
</tbody>
</table>

## Parametric glyphs

<table>
<thead>
<tr>
<th>Factory</th>
<th>Kind</th>
<th>Channels (notes)</th>
<th>create/remove</th>
<th>Handles / signifiers</th>
<th>requires / capability</th>
</tr>
</thead>
<tbody>
<tr>
<td><code>trend</code></td>
<td>parametric</td>
<td>x/y = <b>axes</b>; intercept/slope params (defaults field names)</td>
<td>N/A</td>
<td>an intercept circle at <code>anchor</code>, and slope circles at the line's ends (<code>grip: 'end'</code>, default) or one at <code>probe</code> (<code>grip: 'probe'</code>); <code>channel</code> tags; line inert</td>
<td>continuous x+y; <code>supportsTrend</code></td>
</tr>
<tr>
<td><code>trendBand</code></td>
<td>parametric</td>
<td>same + spreads</td>
<td>N/A</td>
<td>spread grips where an edit reaches the row; shared <code>handles</code></td>
<td>continuous x+y; <code>supportsTrend</code></td>
</tr>
<tr>
<td><code>face</code></td>
<td><b>preset</b> → <code>composite</code> (box mode)</td>
<td>six params forwarded to a part's channel (mouthCurve→curvature, eyeScale/eyeSquint→rx/ry, browHeight→y, browTilt/mouthAsym→angle); emotion preset binds valence/arousal if unbound</td>
<td>natural via the BOX (x/y/size and mark-level edits ride there)</td>
<td><b>shape is the control</b> — each feature is its own mark, so no arbitration and no <code>handles</code> option</td>
<td>none (it is a desugaring; there is no <code>edit.face.*</code>)</td>
</tr>
</tbody>
</table>

## Geographic

<table>
<thead>
<tr>
<th>Factory</th>
<th>Kind</th>
<th>Channels (notes)</th>
<th>create/remove</th>
<th>Handles / signifiers</th>
<th>requires / capability</th>
</tr>
</thead>
<tbody>
<tr>
<td><code>geoPoint</code></td>
<td>data</td>
<td>lon/lat</td>
<td><code>edit.geo.create</code> / <code>remove</code></td>
<td>whole point (<code>edit.geo.move</code>)</td>
<td><code>supportsGeo</code> + projection</td>
</tr>
<tr>
<td><code>geoLine</code></td>
<td>data</td>
<td>lon/lat rows (a row per vertex); or a coordinates cell, drawn only</td>
<td><code>edit.geo.draw</code> / <code>remove</code> on the row form</td>
<td>a handle per row where an edit reaches it; shared <code>handles</code></td>
<td><code>supportsGeo</code> (+ series in row mode)</td>
</tr>
<tr>
<td><code>geoPolygon</code></td>
<td>data</td>
<td>geometry (a region per row, drawn only); or lon/lat rows (a row per vertex: a closed <code>geoLine</code>)</td>
<td><code>edit.geo.draw</code> / <code>remove</code> on the row form</td>
<td>geometry: whole region. Rows: a handle per vertex, and the inside for <code>edit.geo.moveSeries</code></td>
<td><code>supportsGeo</code></td>
</tr>
<tr>
<td><code>geoRect</code></td>
<td>data</td>
<td>W/S/E/N</td>
<td><code>edit.geo.createRect</code> / <code>remove</code></td>
<td>edges/corners/body (<code>edit.geo.brush</code>, the <code>brushRect</code> driver)</td>
<td><code>supportsGeo</code></td>
</tr>
<tr>
<td><code>geoText</code></td>
<td>data</td>
<td>lon/lat + text</td>
<td>content via <code>editText</code></td>
<td>label</td>
<td><code>supportsGeo</code></td>
</tr>
<tr>
<td><code>geoBasemap</code></td>
<td>map chrome</td>
<td>GeoJSON option, not dataset</td>
<td>N/A</td>
<td>pointer-transparent</td>
<td><code>supportsGeo</code></td>
</tr>
<tr>
<td><code>geoTile</code></td>
<td>map chrome</td>
<td>tile URL; mercator only</td>
<td>N/A</td>
<td>pointer-transparent</td>
<td><code>supportsGeo</code></td>
</tr>
</tbody>
</table>

## Chart elements (`elicit.elements.*`)

<table>
<thead>
<tr>
<th>Factory</th>
<th>Kind</th>
<th>Notes</th>
<th>create/remove</th>
<th>Handles</th>
<th>Edits</th>
</tr>
</thead>
<tbody>
<tr>
<td><code>axis</code> / <code>axisX</code> / <code>axisY</code></td>
<td>element</td>
<td>singular <code>channel</code>; chrome options</td>
<td>N/A</td>
<td>domain end grips / category labels</td>
<td><code>edit.axis.scale</code> / <code>edit.scale.categories</code></td>
</tr>
<tr>
<td><code>grid</code> / <code>gridX</code> / <code>gridY</code></td>
<td>element</td>
<td>non-interactive chrome</td>
<td>N/A</td>
<td>—</td>
<td>none</td>
</tr>
<tr>
<td><code>legend</code> / <code>legendColor</code> / <code>legendSize</code> / <code>legendSymbol</code><br/><small>usually built from a channel's <code>legend:</code> or <code>legends: true</code></small></td>
<td>element</td>
<td>may reserve layout space</td>
<td>N/A</td>
<td>ramp grip / swatches</td>
<td><code>edit.legend.category</code> / <code>edit.legend.value</code> / <code>edit.scale.categories</code></td>
</tr>
<tr>
<td><code>axisRadial</code></td>
<td>element</td>
<td>theta scale chrome (the span is the scale's range); optional x/y/fill <b>placement</b> channels for per-row rings</td>
<td>N/A</td>
<td>inert</td>
<td>none: <code>edit</code>, <code>edits</code>, <code>field</code>, <code>table</code> warn</td>
</tr>
</tbody>
</table>

---

## Shared rules (quick)

1. Marks are **inert** until an edit names the column(s) it writes.
2. Edits write **fields** — `resolveChannels` drops constant `{ value }` channels.
3. Schema owns type + domain; data must not invent undeclared columns.
4. Guide = rules; Effect = state; never paint state as presentation attributes.
5. Encoding path: `encodeChannel` / `categoryOf` / `encodeValue` — not raw `scale.encode` in mark `build`.
   A mark that draws a category's INTERVAL (a bar, a block, a tick's span) takes it from
   `categorySlot`, which is the sub-band when `xOffset`/`yOffset` nests a second category.
6. A mark that partitions a total among a group of rows stamps `node.stack` (`plot/stack.js`) and
   sets `supportsStack`, so `edit.stack.*` inverts through the layout that drew it.
7. A mark that draws ONE row as MANY nodes states the row's whole shape as
   `node.effectShape` (a plain geometry node), or a hover/selection outline rings whichever
   node the effects pass finds first — a waffle's cell 0 rather than its filled cells.
8. Pictures follow CSS. `image` is a shape's background image and `src` is `plot.image`'s
   <img>; both are raw URLs whose settings (`fit`, `position`, and on `image`, `repeat`)
   are params of the channel. A mark that draws one lists it in `rawChannels` and stamps
   `node.fillImage` through `resolveImage` (`plot/mark.js`). Any other mark given one warns.
