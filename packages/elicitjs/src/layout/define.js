// @ts-check
// define.js: layout descriptor normalizer, option checking, and `defineLayout`
// (`layout.custom`).
//
// A layout is a chart-level spatial settling process over one table's rows:
//   { type, pass, options, table?, structure?, arrange?, algorithm?, apply? }
// `pass` says which step of `core/fit.js` runs it (`contain`, `slot`, `dodge`,
// `tidy`, `network`, `custom`); the engine reads that, never the type. A slot
// layout names its `arrange` (core/arrange.js), a network layout its `algorithm`
// (core/graph/). A scoped layout (`layout.network.*`, `layout.hierarchy.*`) names
// the structure it needs in `structure` and its type is its dotted path.

import { warn, warningsEnabled } from '../core/dev.js';
import { LAYOUT_UNIVERSAL_OPTIONS, LAYOUT_OPTIONS } from '../vocabulary.js';

/**
 * Mistaken layout option keys, with the correction to show.
 * @type {Record<string, string>}
 */
const MISTAKEN_LAYOUT_OPTIONS = {
    arrange: 'arrangements are their own layout factories: layout.row(), layout.column(), layout.grid(), layout.pack() or layout.dodge().',
    columns: '`columns` only applies to layout.grid({ columns }).',
    keep: '`keep` only applies to layout.pack({ keep: "distance" | "angle" }).',
    axis: 'use `fit: true | "x" | "y"` on layout.hierarchy.contain({ fit }) to pick which axes fit.',
    padding: '`padding` belongs on layout.hierarchy.contain({ padding }).',
    fit: '`fit` belongs on layout.hierarchy.contain({ fit }).',
    mode: 'a network layout takes `place: "new" | "all"`: position only rows that have none, or every row.',
};

/**
 * Warn on options a layout factory does not read, and return them unchanged.
 * @template T
 * @param {string} type the factory name
 * @param {T} options
 * @returns {T}
 */
export function layoutOptions(type, options) {
    if (!options || !warningsEnabled()) return options;
    const allow = [...LAYOUT_UNIVERSAL_OPTIONS, ...(LAYOUT_OPTIONS[type] || [])];
    for (const key of Object.keys(options)) {
        if (allow.includes(key)) continue;
        const fix = MISTAKEN_LAYOUT_OPTIONS[key];
        warn(
            'unknown-option', `layoutopt:${type}:${key}`,
            fix
                ? `layout.${type}({ ${key}: … }): ${fix}`
                : `layout.${type}({ ${key}: … }) is not an option this layout reads, so it is ignored. ` +
                  `layout.${type} options are: ${allow.slice().sort().join(', ')}.`, { at: key, hint: fix },
        );
    }
    return options;
}

/** The words `in` takes on every layout that has it; a predicate is the fourth form. */
export const LAYOUT_SCOPES = ['all', 'roots', 'containers'];

/**
 * A layout's `in`: one of `LAYOUT_SCOPES` or a predicate, else unset with a warning.
 * @param {string} type @param {any} scope
 */
export function scopeOption(type, scope) {
    if (scope === undefined || typeof scope === 'function') return scope;
    if (typeof scope === 'string' && LAYOUT_SCOPES.includes(scope)) return scope;
    warn(
        'invalid-value', `layout:${type}:in`,
        `layout.${type}({ in: ${JSON.stringify(scope)} }) is not a valid scope. ` +
        `Use ${LAYOUT_SCOPES.map((s) => `"${s}"`).join(', ')}, or a predicate function (parent, i, rows) => boolean.`, { at: 'in' }
    );
    return undefined;
}

/**
 * A row predicate (`where`), or undefined with a warning when it is not a function.
 * @param {string} type @param {any} where
 * @returns {((d: any, i: number, rows: any[]) => boolean) | undefined}
 */
export function rowTest(type, where) {
    if (where === undefined || typeof where === 'function') return where;
    warn(
        'invalid-value', `layout:${type}:where`,
        `layout.${type}({ where }) takes a function (d, i, rows) => boolean. Every row takes part.`, { at: 'where' }
    );
    return undefined;
}

/**
 * A size in px (`gap`, `rankGap`, `snap`, `length`): a finite, non-negative number,
 * else the default, with a warning when one was given.
 * @param {string} type @param {string} key @param {any} v @param {number} fallback
 * @returns {number}
 */
export function pixels(type, key, v, fallback) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    if (v !== undefined) {
        warn(
            'invalid-value', `layout:${type}:${key}`,
            `layout.${type}({ ${key}: ${JSON.stringify(v)} }) takes a number of px, 0 or more. Using ${fallback}.`, { at: key }
        );
    }
    return fallback;
}

/**
 * Normalize a layout spec into its descriptor.
 * @param {{ type: string, pass: import('../types').LayoutPass, options?: Record<string, any>, table?: string, structure?: 'network' | 'hierarchy', needs?: 'links' | 'tree', accepts?: 'links' | 'tree', arrange?: string, algorithm?: string, apply?: (ctx: import('../types').LayoutContext) => any }} spec
 * @returns {import('../types').LayoutSpec}
 */
export function makeLayout(spec) {
    return {
        type: spec.type,
        pass: spec.pass,
        options: spec.options || {},
        ...(spec.table != null ? { table: spec.table } : {}),
        ...(spec.structure ? { structure: spec.structure } : {}),
        ...(spec.needs ? { needs: spec.needs } : {}),
        ...(spec.accepts ? { accepts: spec.accepts } : {}),
        ...(spec.arrange ? { arrange: spec.arrange } : {}),
        ...(spec.algorithm ? { algorithm: spec.algorithm } : {}),
        ...(typeof spec.apply === 'function' ? { apply: spec.apply } : {}),
    };
}

/**
 * Author a spatial layout process (`layout.custom`). Runs after the built-in
 * passes against `{ rows, tables, tree, nodeBox, extentOf, scales, width, height,
 * locked, anchors, yields, preview, shift, shiftTree, write }`. It changes rows
 * through `write` and `shift` only; what it returns is not read. With `where`, it
 * changes only the rows `where` picks.
 * @param {(ctx: import('../types').LayoutContext) => void} fn
 * @param {{ table?: string, where?: (d: any, i: number, rows: any[]) => boolean }} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function defineLayout(fn, options = {}) {
    const { table, where } = layoutOptions('custom', options);
    const test = rowTest('custom', where);
    return makeLayout({
        type: 'custom',
        pass: 'custom',
        table,
        options: test ? { where: test } : {},
        apply: fn,
    });
}
