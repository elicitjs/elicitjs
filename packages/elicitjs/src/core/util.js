// @ts-check
// util.js — small helpers every layer shares. Imports nothing.

/**
 * A value as a number for arithmetic: a Date by its time. Anything else is
 * returned as it is, so a category stays a string.
 * @param {any} v
 * @returns {any}
 */
export function numOf(v) {
    return v instanceof Date ? v.getTime() : v;
}

/**
 * A series value as a grouping key: a Date groups by its time, so equal but
 * distinct Date objects share one series.
 * @param {any} v
 * @returns {any}
 */
export const seriesKeyOf = numOf;

/**
 * `v` kept within `lo` and `hi`. When `lo` is above `hi` the answer is `lo`.
 * @param {number} v @param {number} lo @param {number} hi
 * @returns {number}
 */
export function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

/**
 * @param {number} deg
 * @returns {number}
 */
export function degToRad(deg) {
    return (deg * Math.PI) / 180;
}

/**
 * Does this feature draw the dataset's rows? An element draws a scale, a guide
 * draws state, and map chrome (`views: 'state'` on a mark) draws its own shapes.
 * @param {any} feature
 * @returns {boolean}
 */
export function drawsRows(feature) {
    return !feature.views || feature.views === 'data';
}

/**
 * One key for a row of a table.
 * @param {string} table @param {number} index
 * @returns {string}
 */
export function rowKey(table, index) {
    return `${table}\u0000${index}`;
}

/**
 * Run `cb` on the next animation frame, or in 16 ms where there are no frames.
 * @param {(time?: number) => void} cb
 * @returns {any} the handle `cancelFrame` takes
 */
export function requestFrame(cb) {
    return typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16);
}

/** @param {any} handle */
export function cancelFrame(handle) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle); else clearTimeout(handle);
}
