// format.ts: display formatters. A `format` option takes a function or a
// d3-format specifier string (dates need a function, e.g. `format.time()`).
// Formatting is display-only; the field keeps its raw value.
// Every export here is a keyword; `resolveFormat` is `authoring.*`.

import * as d3 from 'd3';
import { resolveFormat } from './core/format.ts';

/**
 * A d3-format number formatter.
 * @param specifier d3-format specifier (e.g. '.1f', ',.0f', '.2s')
 */
export function number(specifier: string = ''): (v: any) => string {
    return resolveFormat(specifier);
}

/**
 * A percent formatter. Pass a d3-format specifier (default `.0%`); values are
 * expected in [0, 1] the way d3.format('%') expects them.
 */
export function percent(specifier: string = '.0%'): (v: any) => string {
    return resolveFormat(specifier);
}

/** SI-prefix compact numbers (e.g. 1.2k, 3.4M). Default `.2s`. */
export function si(specifier: string = '.2s'): (v: any) => string {
    return resolveFormat(specifier);
}

/** A d3-time-format date formatter. Values may be Date or parseable timestamps. */
export function time(specifier: string = '%Y-%m-%d'): (v: any) => string {
    const fmt = d3.timeFormat(specifier);
    return (v: any) => {
        if (v == null || v === '') return '';
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(+d) ? String(v) : fmt(d);
    };
}

/**
 * Prefix every formatted value with a fixed string (e.g. currency).
 * @param inner inner number format
 */
export function prefix(prefix: string, inner: string | ((v: any) => string) = ''): (v: any) => string {
    const fmt = resolveFormat(inner);
    return (v: any) => (v == null || v === '' ? '' : `${prefix}${fmt(v)}`);
}

/**
 * Suffix every formatted value with a fixed string (e.g. units).
 * @param inner inner number format
 */
export function suffix(suffix: string, inner: string | ((v: any) => string) = ''): (v: any) => string {
    const fmt = resolveFormat(inner);
    return (v: any) => (v == null || v === '' ? '' : `${fmt(v)}${suffix}`);
}
