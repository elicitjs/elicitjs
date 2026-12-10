// @ts-check
// trendBand.js: the uncertainty around a parametric line, drawn as the family of
// lines allowed by an interval on the intercept and on the slope. The model is in
// plot/trendGeometry.js; this file is the paint.
//
//   trendBand({ channels: {
//     intercept: { field: 'a' }, interceptSpread: { field: 'aSd' },
//     slope:     { field: 'b' }, slopeSpread:     { field: 'bSd' },
//   }})
//
// `render`:
//   'region'   (default) one polygon, the exact envelope.
//   'gradient' `levels` nested envelopes stacked at low opacity, darkening toward
//              the line.
//   'samples'  `samples` lines drawn from the family; `distribution` is 'normal'
//              (bounds = `sigma` envelope) or 'uniform'.
//
// The band nodes are inert and painted in the background layer. The spread grips
// draw where an edit reaches the row (or as `handles` says), and follow trend's `grip`:
//   circle at `anchor`      → channel:'interceptSpread'
//   circle at each edge end → channel:'slopeSpread' (grip: 'end', the default)
//   circle at `probe`       → channel:'slopeSpread' (grip: 'probe')
//
// Declare a plane/probe edit on the band or the line, not both, or it runs twice
// per gesture (see warnDuplicatePlaneEdits).

import { resolveStyle, normalizeMarkOptions, markDefaults, themeOf, encodeValue, positionalKeys, resolveHandles, handlePaint, handleRule, markCommon, missingValue } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import {
    trendChannels, trendRequires, warnProbeIgnored, readParams, anchorsOf, valueAt,
    envelopePolygon, nestedEnvelopes, sampleLines, drawnLine, curvePath, pathEnds,
    handleAt, edgeOf, dataX, bends, GRIPS
} from './trendGeometry.js';
import { checkOneOf } from '../edit/shared.js';

const RENDERS = ['region', 'gradient', 'samples'];

/**
 * @param {import('../types').TrendBandOptions} [options]
 * @returns {import('../types').Mark}
 */
export function trendBand(options = {}) {
    const opts = normalizeMarkOptions(options, {
        mark: 'trendBand',
        allow: MARK_OPTIONS.trendBand
    });
    const {
        edits,
        render: renderOpt,
        levels = 5,
        samples = 60,
        seed = 7,
        // The bounds are the fan's edge, not an SD: samples use sd = spread / sigma.
        sigma = 1.96,
        distribution: distributionOpt,
        anchor: anchorOpt,
        probe: probeOpt,
        grip: gripOpt,
        handles: handlesOpt,
        handleSize,
        handleColor
    } = opts;

    const render = checkOneOf('trendBand', 'render', renderOpt, RENDERS, 'Drawing "region".') ? (renderOpt ?? 'region') : 'region';
    const distribution = checkOneOf('trendBand', 'distribution', distributionOpt, ['normal', 'uniform'], 'Using "normal".') ? (distributionOpt ?? 'normal') : 'normal';
    const grip = checkOneOf('trendBand', 'grip', gripOpt, GRIPS, 'Using "end".') ? (gripOpt ?? 'end') : 'end';
    warnProbeIgnored('trendBand', 'slopeSpread', "the band's own edge ends", probeOpt, grip);

    const channels = trendChannels(opts.channels || {});
    const anchors = { anchor: anchorOpt, probe: probeOpt };

    return {
        ...markCommon(opts),
        type: 'trendBand',
        channels,
        supportsTrend: true,
        // Gets the trend's origin-crossing axes.
        isTrend: true,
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
            // Read at build time: a composite merges edits into a part after the factory runs.
            const { handles, rowHandle } = handleRule(handlesOpt, { edits: (this && this.edits) || edits, channels });
            const { anchor, probe } = anchorsOf(scales, anchors);

            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            const handleStyle = resolveHandles(scales, { handles, handleSize, handleColor });
            const bandInk = themeOf(scales).ink;
            // A region uses `fillOpacity`, a fan of samples `strokeOpacity`; neither
            // is derived from the other.
            const bandDefaults = markDefaults(scales, 'trendBand',
                { fill: bandInk, stroke: bandInk, fillOpacity: 0.18, strokeOpacity: 0.15 });

            currentData.forEach((/** @type {any} */ d, /** @type {number} */ i) => {
                // No intercept or slope: no line, so no band about it.
                if (missingValue(channels, 'intercept', d) || missingValue(channels, 'slope', d)) return;
                const params = readParams(d, channels, scales, i, currentData);
                const style = resolveStyle(scales, channels, d, bandDefaults, i, currentData);
                const paint = style.fill || bandDefaults.fill;
                const alpha = style.fillOpacity;
                // `opacity` fades every form; a dash belongs to the sampled fan's lines.
                const fade = style.opacity != null ? { opacity: style.opacity } : {};
                const dash = style.strokeDasharray != null ? { strokeDasharray: style.strokeDasharray } : {};
                // A zero-width band draws nothing (handles still draw).
                const flat = params.aLo === params.aHi && params.bLo === params.bHi;

                if (!flat && render === 'samples') {
                    // On a bent scale each line is a curve.
                    const curved = bends(scales, channels);
                    for (const line of sampleLines(params, { samples, seed, distribution, sigma })) {
                        const pts = drawnLine(line, scales, channels, width, height);
                        if (!pts) continue;
                        nodes.push({
                            ...(curved
                                ? { type: 'path', points: pts, curve: 'linear', fill: 'none' }
                                : { type: 'line', x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1] }),
                            stroke: style.stroke || bandDefaults.stroke,
                            strokeWidth: style.strokeWidth != null ? style.strokeWidth : 1,
                            // Per line, so more samples darken the overlap.
                            strokeOpacity: style.strokeOpacity,
                            ...dash,
                            ...fade,
                            pointerEvents: 'none',
                            background: true
                        });
                    }
                } else if (!flat && render === 'gradient') {
                    // Per-level alpha that compounds to `alpha` at the centre.
                    const n = Math.max(1, Math.round(levels));
                    const perLevel = 1 - Math.pow(1 - Math.min(0.99, alpha), 1 / n);
                    for (const ring of nestedEnvelopes(params, n, scales, channels, width, height)) {
                        nodes.push({
                            type: 'path',
                            points: ring,
                            curve: 'linear',
                            fill: paint,
                            fillOpacity: perLevel,
                            stroke: 'none',
                            ...fade,
                            pointerEvents: 'none',
                            background: true
                        });
                    }
                } else if (!flat) {
                    const ring = envelopePolygon(params, scales, channels, width, height);
                    if (ring.length >= 3) {
                        nodes.push({
                            type: 'path',
                            points: ring,
                            curve: 'linear',
                            fill: paint,
                            fillOpacity: alpha,
                            stroke: 'none',
                            ...fade,
                            pointerEvents: 'none',
                            background: true
                        });
                    }
                }

                if (!handleStyle.grabbable) return;
                // Grips sit on the band's upper edge (the line, when the band is flat):
                // intercept spread at `anchor`, slope spread at the edge's ends or at
                // `probe`. One whose point is outside the plot moves to the nearest
                // point of the edge, so every grip stays in the frame.
                const edge = (/** @type {number} */ x) =>
                    flat ? valueAt(params, x) : params.aHi + Math.max(params.bLo * x, params.bHi * x);
                // Sampled with the kink at x = 0, so a straight edge stays exact there.
                const drawn = curvePath(edge, scales, channels, width, height, [0]);
                const inset = handleStyle.size + 1;
                const handle = (/** @type {string} */ channel, /** @type {{ cx: number, cy: number, x: number }} */ p) => {
                    nodes.push({
                        type: 'circle',
                        cx: p.cx, cy: p.cy,
                        r: handleStyle.size,
                        ...handlePaint(handleStyle, handleColor || paint),
                        // anchor/probe/grip and the x it sits at ride along for the spread edits.
                        data: d, index: i, channel, anchor, probe, grip, at: p.x,
                        rowHandle, // dropped where no live edit reaches the row
                    });
                };

                /** @type {{ cx: number, cy: number, x: number } | null} */
                let spreadAt = null;
                if (channels.interceptSpread) {
                    spreadAt = handleAt(drawn, anchor, edge(anchor), scales, channels, width, height, inset)
                        || edgeOf(scales, channels, anchor, edge(anchor), width, height);
                    if (spreadAt) handle('interceptSpread', spreadAt);
                }
                if (!channels.slopeSpread) return;
                if (grip === 'probe') {
                    const p = handleAt(drawn, probe, edge(probe), scales, channels, width, height, inset);
                    if (p) handle('slopeSpread', p);
                    return;
                }
                for (const end of pathEnds(drawn, inset) || []) {
                    // An end on the intercept-spread grip is left out; the other end reaches.
                    if (spreadAt && Math.hypot(end.x - spreadAt.cx, end.y - spreadAt.cy) < 2 * handleStyle.size) continue;
                    handle('slopeSpread', { cx: end.x, cy: end.y, x: dataX(scales, channels, end.x) });
                }
            });

            return nodes;
        }
    };
}
