// @ts-check
// palette.js: the named colours a diagram widget's node may take (`color`).
// A colour is data: a categorical field whose fill and stroke scales map each
// name to a fixed tint and its edge. 'none' is the theme's own box, so a node
// with no colour looks like the rest of the theme. Dark ink reads on every tint,
// in a light theme or a dark one (a sticker swaps its ink by contrast).

/** Light tints, and the edge drawn round each. */
export const TINTS = {
    blue: { fill: '#DBEAFE', stroke: '#3B82F6' },
    green: { fill: '#DCFCE7', stroke: '#22A355' },
    yellow: { fill: '#FEF3C7', stroke: '#D9960B' },
    orange: { fill: '#FFEDD5', stroke: '#EA7316' },
    pink: { fill: '#FCE7F3', stroke: '#DB4C94' },
    violet: { fill: '#EDE9FE', stroke: '#8B5CF6' },
    grey: { fill: '#F1F5F9', stroke: '#94A3B8' },
};

/** Every name a `color` takes, 'none' first. */
export const COLORS = ['none', ...Object.keys(TINTS)];

/** Ink on a tint. */
export const INK = '#1f2937';

/**
 * A given colour name, or 'none'.
 * @param {any} c
 * @returns {string}
 */
export function colorName(c) {
    return COLORS.includes(c) ? c : 'none';
}

/**
 * The fill and stroke channels of a node coloured by its `color` field: 'none'
 * takes `base`, the theme's box.
 * @param {{ fill: string, stroke: string }} base
 */
export function colorChannels(base) {
    const tint = (/** @type {'fill' | 'stroke'} */ k) => COLORS.map((c) => (c === 'none' ? base[k] : TINTS[/** @type {keyof typeof TINTS} */ (c)][k]));
    return {
        fill: { field: 'color', scale: { range: tint('fill') } },
        stroke: { field: 'color', scale: { range: tint('stroke') } },
    };
}

/**
 * The same paint as a function of the row, for a second mark that must not
 * share the first's colour scale (a container drawn in another base colour).
 * @param {{ fill: string, stroke: string }} base
 */
export function colorPaint(base) {
    const of = (/** @type {'fill' | 'stroke'} */ k) => (/** @type {any} */ d) => {
        const tint = TINTS[/** @type {keyof typeof TINTS} */ (d && d.color)];
        return tint ? tint[k] : base[k];
    };
    return {
        fill: { fn: of('fill'), scale: null },
        stroke: { fn: of('stroke'), scale: null },
    };
}
