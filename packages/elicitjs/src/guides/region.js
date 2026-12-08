// @ts-check
import { GUIDE_OPTIONS } from '../vocabulary.js';
// guides.region: a shaded band between two values on an axis, positioned in data
// space. Any option may be a function of the guide context.
//
//   elicit.guides.region({ y: [40, 60] })          // horizontal band, y in [40,60]
//   elicit.guides.region({ x: ["Agree", "Strongly agree"] })
//   elicit.guides.region({ y: ({ data }) => [min(data), max(data)] })

import { resolveGuideOptions, warnUnknownGuideOptions, placeable, guideLabelSize } from './shared.js';
import { isBand, bandStartOf, bandwidthOf } from '../core/scales.js';

/**
 * @param {{ x?: any, y?: any, fill?: any, opacity?: any, stroke?: any, label?: any }} [options]
 *   `stroke` outlines the band; `label` names it (drawn at the band's top-left,
 *   in the plot's label ink).
 * @returns {import('../types').Guide}
 */
export function region(options = {}) {
    warnUnknownGuideOptions('region', options, GUIDE_OPTIONS.region);
    return {
        views: 'state',
        type: 'region',
        build: (_rows, _scales, _w, _h, ctx) => {
            const { scales, width, height } = ctx;
            // Fill/opacity default to the theme's region tokens; an option still wins.
            const rt = ctx.theme?.guide?.region || {};
            const {
                x, y, fill = rt.fill || '#64748b', opacity = rt.opacity ?? 0.1,
                stroke, label,
            } = resolveGuideOptions(options, ctx);
            // The label ink: the axis labels', so it follows a dark theme.
            const labelFill = ctx.theme?.guide?.rule?.labelFill || ctx.theme?.axis?.labelFill || '#374151';
            const fontSize = guideLabelSize(ctx.theme);

            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            /** @param {number} bx @param {number} by @param {number} bw @param {number} bh */
            const band = (bx, by, bw, bh) => {
                nodes.push({
                    type: 'rect', x: bx, y: by, width: bw, height: bh,
                    fill, opacity, pointerEvents: 'none', guide: true,
                    ...(stroke != null ? { stroke, strokeWidth: 1 } : {}),
                });
                if (label != null && label !== '') {
                    nodes.push({
                        type: 'text', x: bx + 4, y: by + fontSize + 2, text: String(label),
                        fill: labelFill, fontSize, textAnchor: 'start',
                        pointerEvents: 'none', guide: true,
                    });
                }
            };

            /**
             * A [lo, hi] pair's pixel span, or null when an end has no position.
             * On a band scale it runs from the first band's start to the last
             * band's end, so the named categories are covered whole.
             * @param {'x' | 'y'} axis @param {any} scale @param {any[]} pair
             * @returns {[number, number] | null}
             */
            const span = (axis, scale, pair) => {
                if (!placeable('region', axis, scale, pair[0]) || !placeable('region', axis, scale, pair[1])) return null;
                if (isBand(scale)) {
                    const a = bandStartOf(scale, pair[0]);
                    const b = bandStartOf(scale, pair[1]);
                    return [Math.min(a, b), Math.max(a, b) + bandwidthOf(scale, 0)];
                }
                const a = scale.encode(pair[0]);
                const b = scale.encode(pair[1]);
                return [Math.min(a, b), Math.max(a, b)];
            };

            const ys = Array.isArray(y) && scales.y ? span('y', scales.y, y) : null;
            if (ys) band(0, ys[0], width, ys[1] - ys[0]);

            const xs = Array.isArray(x) && scales.x ? span('x', scales.x, x) : null;
            if (xs) band(xs[0], 0, xs[1] - xs[0], height);

            return nodes;
        }
    };
}
