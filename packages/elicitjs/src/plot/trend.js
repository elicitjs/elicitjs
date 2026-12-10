// @ts-check
// trend.js: a parametric line. A row { intercept, slope } draws
// y = intercept + slope*x, clipped to the plot, plus handles:
//   - an intercept handle at x = anchor (0 when in the x domain, else the domain
//     start). Dragging it moves the line vertically and holds the slope.
//   - slope handles. `grip: 'end'` (default) puts one at each end of the drawn line;
//     `grip: 'probe'` puts one at x = `probe`. A drag turns the line about the
//     intercept handle through the pointer, so any slope is reachable. There are two
//     end grips because the far end swaps sides as the line passes vertical.
//   A handle whose point is outside the plot moves to the nearest point of the
//   drawn line, so every handle stays in the frame; it carries the data x it sits
//   at (`at`), and every handle the intercept handle's (`pivot`).
//
//   Elicit({ schema: { x: { type: 'quantitative', domain: [-10, 10] },
//                      y: { type: 'quantitative', domain: [-10, 10] } },
//            data: [{ intercept: 0, slope: 1 }],
//            marks: [ trend({ channels: {
//              intercept: { field: 'intercept', edit: edit.trend.intercept() },
//              slope:     { field: 'slope',     edit: edit.trend.slope({ stage: 1 }) },
//            }}) ] })
//
// `x`/`y` name the plot's axes, not fields of the row. `intercept` and `slope` are
// unscaled channels (renameable, or pinned with `{ datum }`). The shared model is
// in plot/trendGeometry.js. The mark is inert until an edit is attached.
//
// Both handle kinds live on one feature over one row, so each carries a `channel`
// tag ('intercept' | 'slope') that the trend edits claim.

import { resolveStyle, normalizeMarkOptions, markDefaults, encodeValue, positionalKeys, resolveHandles, handlePaint, handleRule, markCommon, missingValue, themeOf } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { trendChannels, trendRequires, warnProbeIgnored, readParams, anchorsOf, editReaches, lineSegment, segmentEnds, linePath, pathEnds, bends, valueAt, handleAt, edgeOf, dataX, GRIPS } from './trendGeometry.js';
import { checkOneOf } from '../edit/shared.js';

/**
 * @param {import('../types').TrendOptions} [options]
 * @returns {import('../types').Mark}
 */
export function trend(options = {}) {
    const opts = normalizeMarkOptions(options, {
        mark: 'trend',
        allow: MARK_OPTIONS.trend
    });
    const {
        edits,
        anchor: anchorOpt,
        probe: probeOpt,
        grip: gripOpt,
        handles: handlesOpt,
        handleSize,
        handleColor,
    } = opts;

    const grip = checkOneOf('trend', 'grip', gripOpt, GRIPS, 'Using "end".') ? (gripOpt ?? 'end') : 'end';
    // `probe` is the probe grip's column, and nothing else reads it.
    warnProbeIgnored('trend', 'slope', "the line's own ends", probeOpt, grip);

    const channels = trendChannels(opts.channels || {});
    const anchors = { anchor: anchorOpt, probe: probeOpt };

    return {
        ...markCommon(opts),
        type: 'trend',
        channels,
        // Signals autoAxes to cross at the origin when the chart leaves `axes` unset.
        isTrend: true,
        supportsTrend: true,
        ...positionalKeys(channels),
        // build() bails to [] without both continuous axes; this says why.
        requires: trendRequires(),
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build(currentData, scales, width, height) {
            if (!scales.x || !scales.y) return [];
            // Unset: grips draw where an edit reaches the row. Read at build time,
            // since a composite merges edits into a part after the factory runs.
            const editsNow = (this && this.edits) || edits;
            const { handles, rowHandle } = handleRule(handlesOpt, { edits: editsNow, channels });
            const { anchor, probe } = anchorsOf(scales, anchors);

            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            // The theme's chart text ink: dark grey on the default theme, light on `dark`.
            const trendInk = themeOf(scales).axis.labelFill || '#333';
            const trendDefaults = markDefaults(scales, 'trend', { stroke: trendInk, fill: trendInk });
            // The mark's ink is the handle fallback.
            const handleStyle = resolveHandles(scales, { handles, handleSize, handleColor },
                { fill: trendDefaults.fill });

            currentData.forEach((/** @type {any} */ d, /** @type {number} */ i) => {
                // No intercept or slope: draw nothing.
                if (missingValue(channels, 'intercept', d) || missingValue(channels, 'slope', d)) return;
                const params = readParams(d, channels, scales, i, currentData);
                const style = resolveStyle(scales, channels, d, trendDefaults, i, currentData);

                // A straight line in data is a curve in pixels once a scale bends it.
                const curved = bends(scales, channels);
                const clipped = curved ? null : lineSegment(params, scales, channels, width, height);
                const path = curved ? linePath(params, scales, channels, width, height) : null;
                // The line's paint: every stroke-side style, never the fill.
                const { fill: _fill, fillOpacity: _fillOpacity, ...linePaint } = style;
                const paint = {
                    ...linePaint,
                    stroke: style.stroke || trendDefaults.stroke,
                    strokeWidth: style.strokeWidth || 2,
                    // Chrome: must not swallow the handles' drags.
                    pointerEvents: 'none'
                };
                if (clipped) nodes.push({ type: 'line', ...clipped, ...paint });
                if (path) nodes.push({ type: 'path', points: path, curve: 'linear', fill: 'none', ...paint });

                if (!handleStyle.grabbable) return;
                // Each handle carries anchor/probe/grip, and where it and the pivot sit,
                // so the edit works from what is drawn without repeating `anchor`.
                const drawn = curved ? path : (clipped ? [[clipped.x1, clipped.y1], [clipped.x2, clipped.y2]] : null);
                const inset = handleStyle.size + 1;
                // The intercept handle: at the anchor, else on the line nearest it. A line
                // that misses the plot keeps it at the plot's edge, to pull the line back.
                const placed = handleAt(/** @type {any} */ (drawn), anchor, valueAt(params, anchor), scales, channels, width, height, inset);
                const pivot = placed || edgeOf(scales, channels, anchor, valueAt(params, anchor), width, height);
                const handle = (/** @type {string} */ channel, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ at) => {
                    // Unset: a grip draws only where an edit grabs it. An explicit `handles` draws all.
                    if (handlesOpt === undefined && !editReaches(channels, editsNow, channel)) return;
                    // A line that has no pixel here (a log axis at a value <= 0) has no grip.
                    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
                    nodes.push({
                        type: 'circle',
                        cx, cy,
                        r: handleStyle.size,
                        ...handlePaint(handleStyle, handleColor || style.fill),
                        data: d, index: i, channel,
                        anchor, probe, grip, at, pivot: pivot ? pivot.x : anchor,
                        rowHandle, // dropped where no live edit reaches the row
                    });
                };

                if (pivot) handle('intercept', pivot.cx, pivot.cy, pivot.x);

                if (grip === 'probe') {
                    const p = handleAt(/** @type {any} */ (drawn), probe, valueAt(params, probe), scales, channels, width, height, inset);
                    if (p) handle('slope', p.cx, p.cy, p.x);
                    return;
                }
                // A grip at each end of the drawn line, inset from the plot edge.
                // No segment (line misses the plot) means no grips.
                for (const end of (curved ? pathEnds(path, inset) : segmentEnds(clipped, inset)) || []) {
                    // An end on the intercept handle is left out: the other end turns the line.
                    if (pivot && Math.hypot(end.x - pivot.cx, end.y - pivot.cy) < 2 * handleStyle.size) continue;
                    handle('slope', end.x, end.y, dataX(scales, channels, end.x));
                }
            });
            return nodes;
        }
    };
}
