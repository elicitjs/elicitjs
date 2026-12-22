// plot/ — the mark vocabulary. A mark views data: one node per row, and a channel
// carrying an `edit` writes its column back. This namespace holds mark keywords
// only; building blocks go in `authoring.*`.
//
// `barX` / `barY` and siblings force one orientation; the bare form infers it.

// ── Rectangular / interval ──────────────────────────────────────────────────
export { bar, barY, barX } from './bar.ts';
export { rect, rectX, rectY } from './rect.ts';
export { tick, tickX, tickY } from './tick.ts';
export { rule, ruleX, ruleY } from './rule.ts';
export { waffle, waffleX, waffleY } from './waffle.ts';

// ── Point / token ───────────────────────────────────────────────────────────
export { point } from './point.ts';
// One path per row — a pictogram, a d3 symbol, any SVG path — with every
// x/y mark's behaviour (edits, node box, ports).
export { shape } from './shape.ts';
export { track } from './track.ts';
export { ellipse } from './ellipse.ts';
// One picture per row at (x, y).
export { image } from './image.ts';
export { dotStack, dotStackX, dotStackY } from './dotStack.ts';

// ── Connected sequences ─────────────────────────────────────────────────────
// `line` reads a value against a domain axis; `path` connects points in creation
// order with both axes free (a lasso, a trace, a connected scatter).
export { line, lineY, lineX, path, polygon } from './line.ts';
export { area, areaY, areaX } from './area.ts';
export { curve, curveX, curveY } from './curve.ts';

// ── Angular ─────────────────────────────────────────────────────────────────
// `donut` is a preset of `arc` that pins an inner radius. A pie is `arc()`.
export { arc, donut } from './arc.ts';
export { needle } from './needle.ts';

// ── Text ────────────────────────────────────────────────────────────────────
export { text, textX, textY } from './text.ts';

// ── Parametric — channels are parameters of a curve, not columns of free rows ─
export { trend } from './trend.ts';
export { trendBand } from './trendBand.ts';

// ── Glyphs ──────────────────────────────────────────────────────────────────
// `composite` is a group of ordinary marks over the same rows.
export { composite } from './composite.ts';
export { face } from './face.ts';
// Presets over `composite`: a dot with a label, and a padded note of text.
export { node } from './node.ts';
export { sticker } from './sticker.ts';

// ── Network ─────────────────────────────────────────────────────────────────
// Draws a links-table row at positions held in the nodes table.
export { link } from './link.ts';

// ── Geographic ──────────────────────────────────────────────────────────────
// Placed through the chart's `projection` rather than through x/y scales.
export { geoBasemap, geoTile, geoPoint, geoPolygon, geoLine, geoText, geoRect } from './geo.ts';
