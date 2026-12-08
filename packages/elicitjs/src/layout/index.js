// @ts-check
// layout/ — chart-level spatial settling processes (`spec.layout`).
// Each reads the marks' rendered boxes (`nodeBox`, glyph extents) and writes
// settled positions/sizes back into the dataset through the channels' scales.
// The root layouts work on any table. A layout that needs a structure is scoped:
// `layout.network.*` places a network's nodes, `layout.hierarchy.*` a hierarchy's.

import { makeLayout, layoutOptions, defineLayout, scopeOption, rowTest, pixels } from './define.js';
import { KEEPS } from '../core/arrange.js';
import { DEFAULT_PADDING } from '../core/fit.js';
import { DIRECTIONS, PLACES } from '../core/graph/index.js';
import { warn } from '../core/dev.js';

export { defineLayout as custom };

const VALID_FIT = [true, false, 'x', 'y'];

/** The gap `dodge` and slot arrangements keep when none is stated, in px. */
const DEFAULT_GAP = 8;

/**
 * Container enclosure geometry: inner `padding` and optional auto-sizing (`fit`)
 * for the containers `where` picks. Which rows may hold others is not its call:
 * that is `constraints.contain` or a mark's `contains`.
 * @param {import('../types').ContainLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
function contain(options = {}) {
    const type = 'hierarchy.contain';
    const { where, padding, fit = false, table } = layoutOptions(type, options);
    let resolvedFit = fit;
    if (!VALID_FIT.includes(/** @type {any} */ (fit))) {
        warn(
            'invalid-value', 'layout:hierarchy.contain:fit',
            `layout.hierarchy.contain({ fit: ${JSON.stringify(fit)} }): use true, false, "x" or "y". Ignoring.`, { at: 'fit' }
        );
        resolvedFit = false;
    }
    checkPadding(type, padding);
    return makeLayout({
        type,
        pass: 'contain',
        structure: 'hierarchy',
        needs: 'tree',
        table,
        options: { where: rowTest(type, where), padding, fit: resolvedFit },
    });
}

const SIDES = ['top', 'right', 'bottom', 'left'];

/**
 * Warn on a `padding` that `paddingOf` (core/fit.js) cannot read as given. The
 * value passes on unchanged, so the fallback stays: a negative side is 0, any
 * other bad side is the default.
 * @param {string} type @param {any} padding
 */
function checkPadding(type, padding) {
    if (padding === undefined) return;
    /** @param {any} v @param {string | null} side */
    const check = (v, side) => {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return;
        const using = typeof v === 'number' && v < 0 ? 0 : DEFAULT_PADDING;
        const given = side ? `{ ${side}: ${JSON.stringify(v)} }` : JSON.stringify(v);
        warn(
            'invalid-value', `layout:${type}:padding:${side || ''}:${JSON.stringify(v)}`,
            `layout.${type}({ padding: ${given} }) takes a number of px, 0 or more, or ` +
            `{ top, right, bottom, left } of those. Using ${using}${side ? ` for ${side}` : ''}.`, { at: 'padding' }
        );
    };
    if (padding && typeof padding === 'object' && !Array.isArray(padding)) {
        const stray = Object.keys(padding).filter((k) => !SIDES.includes(k));
        if (stray.length) {
            warn(
                'unknown-option', `layout:${type}:padding:${stray.join(',')}`,
                `layout.${type}({ padding }) names ${stray.map((k) => `"${k}"`).join(', ')}; its sides are ` +
                `top, right, bottom and left. A side not given is ${DEFAULT_PADDING}.`, { at: 'padding' }
            );
        }
        for (const side of SIDES) if (padding[side] !== undefined) check(padding[side], side);
        return;
    }
    check(padding, null);
}

/** Layouts that need a hierarchy: they work on its nodes. */
export const hierarchy = { contain };

/**
 * One of `allowed`, else the first, with a warning.
 * @param {string} type @param {string} key @param {any} value @param {string[]} allowed
 * @returns {string}
 */
function oneOf(type, key, value, allowed) {
    if (value === undefined) return allowed[0];
    if (allowed.includes(value)) return value;
    warn(
        'invalid-value', `layout:${type}:${key}`,
        `layout.${type}({ ${key}: ${JSON.stringify(value)} }): use ${allowed.map((v) => `"${v}"`).join(', ')}. Using "${allowed[0]}".`, { at: key }
    );
    return allowed[0];
}

/**
 * A layered drawing for flowcharts and causal maps: every link runs one way down
 * the ranks, nodes in a rank are ordered to cut crossings.
 * @param {import('../types').LayeredLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
function layered(options = {}) {
    const type = 'network.layered';
    const { direction, gap, rankGap, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'network',
        algorithm: 'layered',
        structure: 'network',
        needs: 'links',
        table,
        options: {
            direction: oneOf(type, 'direction', direction, DIRECTIONS),
            gap: pixels(type, 'gap', gap, 24),
            rankGap: pixels(type, 'rankGap', rankGap, 48),
            place: oneOf(type, 'place', place, PLACES),
            where: rowTest(type, where),
        },
    });
}

/**
 * A tidy tree for trees and mind maps: each parent centred on its children, one
 * line (or ring) per depth.
 * @param {import('../types').TreeLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
function tree(options = {}) {
    const type = 'network.tree';
    const { direction, gap, rankGap, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'network',
        algorithm: 'tree',
        structure: 'network',
        // Unnamed, it takes the tree table. Named, any links table: it draws the
        // tree in it and leaves out the links that break one.
        needs: 'tree',
        accepts: 'links',
        table,
        options: {
            direction: oneOf(type, 'direction', direction, [...DIRECTIONS, 'radial']),
            gap: pixels(type, 'gap', gap, 12),
            rankGap: pixels(type, 'rankGap', rankGap, 40),
            place: oneOf(type, 'place', place, PLACES),
            where: rowTest(type, where),
        },
    });
}

/**
 * A spread for concept maps and general networks: linked nodes about `length` px
 * apart, the rest by how many links lie between them (stress majorization).
 * @param {import('../types').ForceLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
function force(options = {}) {
    const type = 'network.force';
    const { length, gap, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'network',
        algorithm: 'force',
        structure: 'network',
        needs: 'links',
        table,
        options: {
            length: linkLength(type, length),
            gap: pixels(type, 'gap', gap, 8),
            place: oneOf(type, 'place', place, PLACES),
            where: rowTest(type, where),
        },
    });
}

/**
 * The force layout's `length`: px, more than 0 (a link of length 0 has no
 * direction to spread along), else 100.
 * @param {string} type @param {any} length
 * @returns {number}
 */
function linkLength(type, length) {
    if (length === undefined || (typeof length === 'number' && Number.isFinite(length) && length > 0)) return length ?? 100;
    warn(
        'invalid-value', `layout:${type}:length:${JSON.stringify(length)}`,
        `layout.${type}({ length: ${JSON.stringify(length)} }) takes a number of px, more than 0. Using 100.`, { at: 'length' }
    );
    return 100;
}

/** Layouts that need a network: they place its nodes by its links. */
export const network = { layered, tree, force };

/**
 * Line a hand layout up: centres within `snap` px share a row or column, nearly
 * even gaps become even, and an overlapping node takes a free cell.
 * @param {import('../types').TidyLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function tidy(options = {}) {
    const { snap, gap, where, in: scope, table } = layoutOptions('tidy', options);
    return makeLayout({
        type: 'tidy',
        pass: 'tidy',
        table,
        options: {
            snap: pixels('tidy', 'snap', snap, 16),
            gap: pixels('tidy', 'gap', gap, DEFAULT_GAP),
            where: rowTest('tidy', where),
            in: scopeOption('tidy', scope),
        },
    });
}

/**
 * Push overlapping rows apart so their boxes keep at least `gap` px clear.
 * Works on tables, networks and hierarchies.
 * @param {import('../types').DodgeLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function dodge(options = {}) {
    const { gap, where, in: scope, table } = layoutOptions('dodge', options);
    return makeLayout({
        type: 'dodge',
        pass: 'dodge',
        table,
        options: { gap: pixels('dodge', 'gap', gap, DEFAULT_GAP), where: rowTest('dodge', where), in: scopeOption('dodge', scope) },
    });
}

/**
 * A slot arrangement's descriptor: `arrange` names its slots in core/arrange.js.
 * @param {string} type @param {Record<string, any>} options @param {Record<string, any>} [extra]
 * @returns {import('../types').LayoutSpec}
 */
function slotted(type, options, extra = {}) {
    const { gap, in: scope, where, table } = options;
    return makeLayout({
        type,
        pass: 'slot',
        arrange: type,
        table,
        options: { gap: pixels(type, 'gap', gap, DEFAULT_GAP), in: scopeOption(type, scope), where: rowTest(type, where), ...extra },
    });
}

/**
 * Line items up left to right, wrapping when a fixed width limits them.
 * @param {import('../types').FlowLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function row(options = {}) {
    return slotted('row', layoutOptions('row', options));
}

/**
 * Stack items top to bottom, wrapping when a fixed height limits them.
 * @param {import('../types').FlowLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function column(options = {}) {
    return slotted('column', layoutOptions('column', options));
}

/**
 * Place items in equal cells, `columns` to a row.
 * @param {import('../types').GridLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function grid(options = {}) {
    const checked = layoutOptions('grid', options);
    const columns = checked.columns;
    // A whole number, 1 or more; unset (or null) fits as many as the width takes.
    if (columns != null && !(Number.isInteger(columns) && columns >= 1)) {
        // What core/arrange.js makes of it: whole columns, or as many as fit.
        const n = columns > 0 ? Math.floor(columns) : 0;
        warn(
            'invalid-value', `layout:grid:columns:${JSON.stringify(columns)}`,
            `layout.grid({ columns: ${JSON.stringify(columns)} }) takes a whole number, 1 or more. ` +
            (n ? `Using ${n}.` : 'Fitting as many columns as the width takes.'), { at: 'columns' }
        );
    }
    return slotted('grid', checked, { columns });
}

/**
 * Draw items together where they are, touching at `gap` px (circles when all
 * round, else boxes). `keep` is 'distance' (default) or 'angle'.
 * @param {import('../types').PackLayoutOptions} [options]
 * @returns {import('../types').LayoutSpec}
 */
export function pack(options = {}) {
    const checked = layoutOptions('pack', options);
    let keep = checked.keep;
    if (keep !== undefined && !KEEPS.includes(keep)) {
        warn(
            'invalid-value', 'layout:pack:keep',
            `layout.pack({ keep: ${JSON.stringify(keep)} }): use one of ${KEEPS.map((k) => `"${k}"`).join(', ')}. Packing by "distance".`, { at: 'keep' }
        );
        keep = 'distance';
    }
    return slotted('pack', checked, { keep });
}
