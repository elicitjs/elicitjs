// @ts-check
// ellipse.js — a dot with two radii, `rx` and `ry`, each its own channel (so each
// can carry a field and an edit). `size` is the fallback for an unset radius, so
// `ellipse({ size: 6 })` is a circle.
// Emits an `ellipse` scene node, not a path, because renderers don't apply
// `angle` to paths.

import {
    encodeChannel, resolveStyle, resolveImage, normalizeMarkOptions,
    themeOf, markDefaults, positionalKeys, markCommon, placeRow } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';

/**
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function ellipse(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'ellipse', allow: MARK_OPTIONS.ellipse });
    const { channels = {} } = opts;

    return {
        ...markCommon(opts),
        type: 'ellipse',
        channels,
        rawChannels: ['image'],
        // A tick per category, like a dot.
        discreteScale: 'point',
        ...positionalKeys(channels),

        /**
         * The ellipse as a network node: its radii, met on the curve. A tilted
         * ellipse keeps its unrotated box. None for a row with no position.
         * @param {any} d @param {number} i @param {any[]} rows
         * @param {import('../types').ScaleMap} scales @param {number} width @param {number} height
         * @returns {import('../types').NodeBox | null}
         */
        nodeBox: (d, i, rows, scales, width, height) => {
            const box = placeRow({ cx: 0, cy: 0, hw: 0, hh: 0, round: true, angle: 0 }, scales, channels, d, i, rows, width, height, null);
            if (!box) return null;
            const size = encodeChannel(scales, channels, 'size', d, 5, i, rows);
            box.hw = Math.max(0, +encodeChannel(scales, channels, 'rx', d, size, i, rows) || 0);
            box.hh = Math.max(0, +encodeChannel(scales, channels, 'ry', d, size, i, rows) || 0);
            return box;
        },

        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height) => {
            const defaults = markDefaults(scales, 'ellipse', { fill: themeOf(scales).ink });
            const at = { cx: 0, cy: 0, angle: 0 };
            return currentData.flatMap((d, i) => {
                // A row with no x or y value has no position: no ellipse.
                if (!placeRow(at, scales, channels, d, i, currentData, width, height, null)) return [];
                const { cx, cy, angle } = at;
                const style = resolveStyle(scales, channels, d, defaults, i, currentData);
                // `size` is the fallback for both radii.
                const size = encodeChannel(scales, channels, 'size', d, 5, i, currentData);
                const rx = encodeChannel(scales, channels, 'rx', d, size, i, currentData);
                const ry = encodeChannel(scales, channels, 'ry', d, size, i, currentData);
                return {
                    type: 'ellipse',
                    ...resolveImage(channels, 'image', d, i, currentData),
                    cx,
                    cy,
                    rx,
                    ry,
                    ...style,
                    data: d,
                    index: i,
                    ...(angle ? { angle } : {}),
                };
            });
        }
    };
}
