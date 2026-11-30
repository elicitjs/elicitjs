// @ts-check
// core/format.js: a `format` option -> a `(value) => string`. Not a keyword, so it
// lives outside the `format` namespace; `authoring.resolveFormat` exports it.

import * as d3 from 'd3';

/**
 * Resolve a format option into a `(value) => string` function.
 *   - function  → used as-is
 *   - string    → d3.format(specifier)
 *   - falsy     → String(v) (null/undefined → '')
 * @param {string | ((v: any) => string) | null | undefined} format
 * @returns {(v: any) => string}
 */
export function resolveFormat(format) {
    if (typeof format === 'function') return format;
    if (typeof format === 'string') {
        const fmt = d3.format(format);
        return (/** @type {any} */ v) => (v == null || v === '' ? '' : fmt(v));
    }
    return (/** @type {any} */ v) => (v == null ? '' : String(v));
}
