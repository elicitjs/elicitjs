// @ts-check
// image.js — one picture per row, centred at (x, y), like an <img>. The `src`
// channel is its URL, and takes `fit` (object-fit, default 'contain') and
// `position` (object-position) as params. `size` is the radius in px, so the
// picture sits in a square of side `2 * size`. Drawn as a rect whose fill is the
// picture, so it picks, outlines and eases like any rect.

import { resolveStyle, resolveImage, normalizeMarkOptions, markDefaults, positionalKeys, markCommon, placeRow } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { warn } from '../core/dev.js';

/** The default radius, in px: a 32px picture. */
const IMAGE_SIZE = 16;

/**
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function image(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'image', allow: MARK_OPTIONS.image });
    const { channels = {} } = opts;
    if (!channels.src) {
        warn('missing-option', 'image:nosrc', 'plot.image() has no `src` channel, so it draws nothing. ' +
            'Pass a URL: src: "photo.png", or a column of URLs: channels: { src: { field: "…" } }.', { at: 'channels.src' });
    }

    /** @param {import('../types').ScaleMap} scales */
    const sizeDefault = (scales) => markDefaults(scales, 'image', {}).size ?? IMAGE_SIZE;

    return {
        ...markCommon(opts),
        type: 'image',
        channels,
        rawChannels: ['src'],
        discreteScale: 'point',
        ...positionalKeys(channels),

        /**
         * The square the picture sits in. None for a row with no position.
         * @param {any} d @param {number} i @param {any[]} rows
         * @param {import('../types').ScaleMap} scales @param {number} width @param {number} height
         * @returns {import('../types').NodeBox | null}
         */
        nodeBox: (d, i, rows, scales, width, height) => placeRow(
            { cx: 0, cy: 0, hw: 0, hh: 0, round: false, angle: 0 }, scales, channels, d, i, rows, width, height, sizeDefault(scales)),

        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height) => {
            // No fill of its own: the picture is the fill.
            const defaults = markDefaults(scales, 'image', { fill: 'none' });
            const size0 = sizeDefault(scales);
            const at = { cx: 0, cy: 0, hw: 0, hh: 0, angle: 0 };
            return currentData.flatMap((d, i) => {
                if (!placeRow(at, scales, channels, d, i, currentData, width, height, size0)) return [];
                const { cx, cy, hw: size, angle } = at;
                const picture = resolveImage(channels, 'src', d, i, currentData);
                // A row with no URL has nothing to draw.
                if (!picture.fillImage) return [];
                const style = resolveStyle(scales, channels, d, defaults, i, currentData);
                return {
                    type: 'rect',
                    x: cx - size,
                    y: cy - size,
                    width: size * 2,
                    height: size * 2,
                    ...style,
                    ...picture,
                    data: d,
                    index: i,
                    ...(angle ? { angle } : {}),
                };
            });
        },
    };
}
