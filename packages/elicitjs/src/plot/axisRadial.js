// @ts-check
import { ELEMENT_OPTIONS } from '../vocabulary.js';
// axisRadial.js — a circular / semicircular axis as a chart element. It draws the
// `theta` scale (polar angular position, not `angle`): arc spine, ticks, labels and
// optional categorical bands. The span is the theta scale's range. With
// `channel: 'radius'` it draws concentric rings.
//
//   elements.axisRadial({ outerRadius: 110, bands: true, ticks: 5 })
//
// The one element with a channel map: `channels.x` / `channels.y` draw one ring
// per row (around small-multiple needles), and `fill` colours the bands.
// It takes no edits.

import { positionOnScale, isDiscrete } from '../core/scales.js';
import { DEFAULT_PALETTE } from '../core/encoding.js';
import { encodeChannel, fieldChannels, warnUnknownElementOptions } from './mark.js';
import { tickData, tickCountOf, chromeOf } from './axis.js';
import { encodeOn } from './legend.js';
import { warn } from '../core/dev.js';
import {
    arcSpine,
    arcPath,
    angularBand,
    polarToXY,
} from './polar.js';

/**
 * Text anchor for a label at `x` about centre `cx`, so labels grow away from the
 * ring: `start` on the right, `end` on the left, `middle` near the vertical.
 * @param {number} x @param {number} cx @param {number} [eps]
 * @returns {'start' | 'middle' | 'end'}
 */
function anchorFor(x, cx, eps = 1) {
    if (x > cx + eps) return 'start';
    if (x < cx - eps) return 'end';
    return 'middle';
}

/** @type {string[]} */
const AXIS_RADIAL_OPTIONS = ELEMENT_OPTIONS.axisRadial;

/**
 * @param {any} [options]
 * @returns {import('../types').ChartElement}
 */
export function axisRadial(options = {}) {
    warnUnknownElementOptions('axisRadial', options, AXIS_RADIAL_OPTIONS);
    // The element-wide edit options do nothing here: it draws a scale and writes nothing.
    for (const key of ['edit', 'edits', 'field', 'table']) {
        if (options[key] !== undefined) {
            warn('ignored-option', `opt:axisRadial:${key}`, `axisRadial({ ${key}: … }): a radial axis takes no edits, so \`${key}\` is ignored. Put the edit on the mark it keys (a needle, an arc).`, { at: key });
        }
    }
    const {
        channels: bindings = {},
        id,
        channel = 'theta',
        outerRadius: outerRadiusOpt,
        innerRadius = 0,
        bandWidth = 18,
        ticks: ticksOpt,
        tickValues,
        tickFormat,
        tickSize: tickSizeOpt,
        tickPadding = 14,
        bands = false,
        title,
        // Chrome: the option, else the theme's axis tokens (chromeOf), at build time.
        fill: fillOpt,
        stroke: strokeOpt,
        strokeWidth = 1.25,
        fontSize: fontSizeOpt,
    } = options;

    const channels = fieldChannels(bindings);
    const ticks = tickCountOf(ticksOpt, 5);
    const xField = channels.x && channels.x.field;
    const yField = channels.y && channels.y.field;

    return {
        id,
        type: 'axisRadial',
        channel,
        // Placement and band colour only (see header).
        channels,
        isAxis: true,
        views: 'scale',
        layer: 'background',
        /**
         * @param {any[]} currentData
         * @param {any} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height) => {
            const scale = scales[channel];
            if (!scale) return [];
            // Chrome: the option, else the theme's axis tokens, as on `axis`.
            const c = chromeOf({ fill: fillOpt, stroke: strokeOpt, fontSize: fontSizeOpt, tickSize: tickSizeOpt }, scales, scale);
            const { fill: labelFill, stroke, fontSize, tickSize } = c;
            /** @type {any} */
            const font = {};
            if (c.fontFamily != null) font.fontFamily = c.fontFamily;
            if (c.fontWeight != null) font.fontWeight = c.fontWeight;

            // A radius axis: concentric rings at the scale's ticks, labelled up the vertical.
            if (channel === 'radius') {
                if (outerRadiusOpt != null) {
                    warn('ignored-option', 'axisRadial:outerRadius:ignored', 'axisRadial({ channel: "radius" }) draws rings at the radius scale\'s own extent; its `outerRadius` option is ignored.', { at: 'outerRadius' });
                }
                const bg = { background: true, pointerEvents: 'none' };
                const { values, format } = tickData(scale, { ticks, tickValues, tickFormat });
                const cx = encodeChannel(scales, channels, 'x', currentData[0], width / 2, 0, currentData);
                const cy = encodeChannel(scales, channels, 'y', currentData[0], height / 2, 0, currentData);
                /** @type {import('../types').FeatureNode[]} */
                const out = [];
                for (const v of values) {
                    const r = Number(encodeOn(scale, v));
                    if (!Number.isFinite(r) || r <= 0) continue;
                    out.push({ type: 'circle', cx, cy, r, fill: 'none', stroke, strokeWidth: 1, opacity: 0.6, ...bg });
                    out.push({ type: 'text', x: cx + 3, y: cy - r - 2, text: format(v), textAnchor: 'start', fill: labelFill, fontSize, ...font, ...bg });
                }
                if (title) {
                    out.push({ type: 'text', x: cx, y: cy - height / 2 + fontSize, text: title, textAnchor: 'middle', fill: c.titleFill, fontSize: fontSize + 1, ...font, ...bg });
                }
                return out;
            }

            // The scale's own range is the arc span; else the theta default, left to right over the top.
            const range = typeof scale.range === 'function' ? scale.range() : null;
            let a0 = 180;
            let a1 = 0;
            if (range && range.length >= 2 && typeof range[0] === 'number') {
                a0 = range[0];
                a1 = range[range.length - 1];
            }

            const bg = { background: true, pointerEvents: 'none' };
            const { values, format } = tickData(scale, { ticks, tickValues, tickFormat });
            const fillField = channels.fill && channels.fill.field;

            /**
             * One radial axis (bands, spine, ticks, labels, title) about a centre.
             * @param {number} cx @param {number} cy @param {number} r
             * @returns {import('../types').FeatureNode[]}
             */
            const drawAxis = (cx, cy, r) => {
                /** @type {import('../types').FeatureNode[]} */
                const out = [];

                // Colored categorical / ordinal sectors.
                if (bands && isDiscrete(scale)) {
                    const domain = scale.domain();
                    domain.forEach((/** @type {any} */ v, /** @type {number} */ i) => {
                        const band = angularBand(scale, v);
                        if (!band) return;
                        const [lo, hi] = band;
                        const row = fillField ? { [fillField]: v } : {};
                        let fill = encodeChannel(scales, channels, 'fill', row, null);
                        // No fill channel: the default categorical palette.
                        if (fill == null) fill = DEFAULT_PALETTE[i % DEFAULT_PALETTE.length];
                        const inner = innerRadius > 0 ? innerRadius : Math.max(0, r - bandWidth);
                        const d = arcPath(cx, cy, r, lo, hi, { innerRadius: inner });
                        if (!d) return;
                        out.push({ type: 'path', d, fill, stroke: 'none', fillOpacity: 0.9, ...bg });
                    });
                }

                // Arc spine.
                const spine = arcSpine(cx, cy, r, a0, a1);
                if (spine) {
                    out.push({ type: 'path', d: spine, fill: 'none', stroke, strokeWidth, ...bg });
                }

                // Ticks + labels.
                values.forEach((/** @type {any} */ v) => {
                    const deg = positionOnScale(scale, v);
                    if (deg == null || Number.isNaN(deg)) return;
                    const outer = polarToXY(cx, cy, r, deg);
                    const inner = polarToXY(cx, cy, r - tickSize, deg);
                    if (tickSize > 0) {
                        out.push({
                            type: 'line',
                            x1: outer.x, y1: outer.y,
                            x2: inner.x, y2: inner.y,
                            stroke, strokeWidth: 1, ...bg,
                        });
                    }
                    const label = polarToXY(cx, cy, r + tickPadding, deg);
                    out.push({
                        type: 'text',
                        x: label.x,
                        y: label.y,
                        text: format(v),
                        textAnchor: anchorFor(label.x, cx),
                        dominantBaseline: 'middle',
                        fontSize,
                        fill: labelFill,
                        ...font,
                        ...bg,
                    });
                });

                if (title) {
                    out.push({
                        type: 'text',
                        x: cx,
                        y: cy + r + tickPadding + fontSize + 8,
                        text: title,
                        textAnchor: 'middle',
                        fontSize: fontSize + 1,
                        fill: c.titleFill,
                        ...font,
                        ...bg,
                    });
                }

                return out;
            };

            // One ring per row when x/y place them; else one axis at the plot centre.
            if (xField || yField) {
                /** @type {import('../types').FeatureNode[]} */
                const nodes = [];
                const r = outerRadiusOpt != null ? outerRadiusOpt : Math.min(width, height) * 0.42;
                currentData.forEach((/** @type {any} */ d, /** @type {number} */ i) => {
                    const cx = encodeChannel(scales, channels, 'x', d, width / 2, i, currentData);
                    const cy = encodeChannel(scales, channels, 'y', d, height / 2, i, currentData);
                    nodes.push(...drawAxis(cx, cy, r));
                });
                return nodes;
            }

            const cx = encodeChannel(scales, channels, 'x', currentData[0], width / 2, 0, currentData);
            const cy = encodeChannel(scales, channels, 'y', currentData[0], height / 2, 0, currentData);
            const r = outerRadiusOpt != null ? outerRadiusOpt : Math.min(width, height) * 0.42;
            return drawAxis(cx, cy, r);
        },
    };
}
