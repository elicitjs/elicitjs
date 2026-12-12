import * as d3 from 'd3';

/**
 * Resolve a format option into a `(value) => string` function.
 *   - function  → used as-is
 *   - string    → d3.format(specifier)
 *   - null or undefined → String(v) (null/undefined → '')
 */
export function resolveFormat(format: string | ((v: any) => string) | null | undefined): (v: any) => string {
    if (typeof format === 'function') return format;
    if (typeof format === 'string') {
        const fmt = d3.format(format);
        return v => (v == null || v === '' ? '' : fmt(v));
    }
    return v => (v == null ? '' : String(v));
}
