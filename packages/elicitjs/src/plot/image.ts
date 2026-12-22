// image.ts — one picture per row, centred at (x, y), like an <img>. The `src`
// channel is its URL, and takes `fit` (object-fit, default 'contain') and
// `position` (object-position) as params. `size` is the radius in px, so the
// picture sits in a square of side `2 * size`. Drawn as a rect whose fill is the
// picture, so it picks, outlines and eases like any rect.

import { resolveStyle, resolveImage, normalizeMarkOptions, markDefaults, positionalKeys, markCommon, placeRow } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import { warn } from '../core/dev.ts';
import type { Datum, FeatureNode, Mark, NodeBox, ScaleMap } from '../types.ts';

/** The default radius, in px: a 32px picture. */
const IMAGE_SIZE = 16;

export function image(options: any = {}): Mark {
    const opts = normalizeMarkOptions(options, { mark: 'image', allow: MARK_OPTIONS.image });
    const { channels = {} } = opts;
    if (!channels.src) {
        warn('missing-option', 'image:nosrc', 'plot.image() has no `src` channel, so it draws nothing. ' +
            'Pass a URL: src: "photo.png", or a column of URLs: channels: { src: { field: "…" } }.', { at: 'channels.src' });
    }

    const sizeDefault = (scales: ScaleMap) => markDefaults(scales, 'image', {}).size ?? IMAGE_SIZE;

    return {
        ...markCommon(opts),
        type: 'image',
        channels,
        rawChannels: ['src'],
        discreteScale: 'point',
        ...positionalKeys(channels),

        /** The square the picture sits in. None for a row with no position. */
        nodeBox: (
            d: Datum,
            i: number,
            rows: Datum[],
            scales: ScaleMap,
            width: number,
            height: number,
        ): NodeBox | null => placeRow(
            { cx: 0, cy: 0, hw: 0, hh: 0, round: false, angle: 0 }, scales, channels, d, i, rows, width, height, sizeDefault(scales)),

        build: (currentData: Datum[], scales: ScaleMap, width: number, height: number): FeatureNode[] => {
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
