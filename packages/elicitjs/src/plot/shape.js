// @ts-check
// shape — one path per row, centred at (x, y): a d3 symbol name or an SVG path.
// The shape comes from the `symbol` channel: a field through an ordinal scale onto
// names or paths, or the `symbol` shorthand (a constant or a function of the row).
// Default 'circle'. `size` is the radius of the box it fits; `angle` rotates it.
// Size, angle and position are baked into `d` (a path node carries no `angle`),
// plus an outline `points` polygon and `cx`/`cy` for picking.
import { resolveStyle, resolveImage, normalizeMarkOptions, themeOf, markDefaults, positionalKeys, markCommon, resolveSymbol, placeRow } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { warn } from '../core/dev.js';
import { unitShape, placeShape, unitOutline, DEFAULT_SHAPES } from './shapes.js';

/**
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function shape(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'shape', allow: MARK_OPTIONS.shape });
    const { channels: declared = {} } = opts;
    // A symbol channel with no range of its own takes the named-shape vocabulary
    // (point's default range is text glyphs, which this mark cannot draw).
    const channels = declared.symbol && declared.symbol.field != null && declared.symbol.scale == null
        ? { ...declared, symbol: { ...declared.symbol, scale: { range: [...DEFAULT_SHAPES] } } }
        : declared;

    /**
     * The unit shape for a row, with a loud fallback.
     * @param {any} spec @returns {{ segments: any[] }}
     */
    const unitOf = (spec) => {
        const unit = unitShape(spec == null ? 'circle' : String(spec));
        if (unit) return unit;
        warn(
            'invalid-value', `shape:symbol:unparsed:${String(spec).slice(0, 24)}`,
            `shape(): "${String(spec).slice(0, 40)}" is not a shape name (${DEFAULT_SHAPES.join(', ')}) ` +
            `or an SVG path this mark can read; drawing a circle instead.`
        );
        return /** @type {any} */ (unitShape('circle'));
    };

    return {
        ...markCommon(opts),
        type: 'shape',
        channels,
        rawChannels: ['image'],
        discreteScale: 'point',
        ...positionalKeys(channels),

        /**
         * The shape as a network node: the square its unit form fits, and the
         * outline it draws (`placeShape`'s polygon, upright), so links and ports
         * meet the shape itself. None for a row with no position.
         * @param {any} d @param {number} i @param {any[]} rows
         * @param {import('../types').ScaleMap} scales @param {number} width @param {number} height
         * @returns {import('../types').NodeBox | null}
         */
        nodeBox: (d, i, rows, scales, width, height) => {
            /** @type {import('../types').NodeBox} */
            const box = { cx: 0, cy: 0, hw: 0, hh: 0, angle: 0 };
            if (!placeRow(box, scales, channels, d, i, rows, width, height, 6)) return null;
            const r = box.hw;
            box.outline = unitOutline(unitOf(resolveSymbol(scales, channels, d, i, rows)))
                .map(([x, y]) => /** @type {[number, number]} */ ([x * r, y * r]));
            // The box is the outline's: a wide shape is not as tall as its radius.
            if (box.outline.length) {
                box.hw = Math.max(...box.outline.map((p) => Math.abs(p[0])));
                box.hh = Math.max(...box.outline.map((p) => Math.abs(p[1])));
            }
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
            const defaults = markDefaults(scales, 'shape', { fill: themeOf(scales).ink });
            const at = { cx: 0, cy: 0, hw: 0, hh: 0, angle: 0 };
            return currentData.flatMap((d, i) => {
                // A row with no x or y value has no position: no shape.
                if (!placeRow(at, scales, channels, d, i, currentData, width, height, 6)) return [];
                const { cx, cy, hw: size, angle } = at;
                const style = resolveStyle(scales, channels, d, defaults, i, currentData);
                const unit = unitOf(resolveSymbol(scales, channels, d, i, currentData));
                const { d: pathD, points } = placeShape(unit, cx, cy, size, angle);
                return {
                    type: 'path',
                    d: pathD,
                    points,
                    polygon: true,
                    cx, cy,
                    // How `d` was made from (cx, cy), so the engine can draw the
                    // shape somewhere else (eased drawing, core/motion.js).
                    placed: { unit, r: size, angle },
                    ...style,
                    ...resolveImage(channels, 'image', d, i, currentData),
                    data: d,
                    index: i,
                };
            });
        },
    };
}
