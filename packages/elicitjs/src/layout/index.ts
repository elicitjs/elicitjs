// layout/ — chart-level spatial settling processes (`spec.layout`).
// Each reads the marks' rendered boxes (`nodeBox`, glyph extents) and writes
// settled positions/sizes back into the dataset through the channels' scales.
// The root layouts work on any table. A layout that needs a structure is scoped:
// `layout.network.*` places a network's nodes, `layout.hierarchy.*` a hierarchy's.

import { makeLayout, layoutOptions, defineLayout, scopeOption, rowTest, pixels } from './define.ts';
import { KEEPS } from '../core/arrange.ts';
import { checkPadding } from '../core/fit.ts';
import { DIRECTIONS, PLACES } from '../core/graph/index.ts';
import { warn } from '../core/dev.ts';
import type {
    ContainLayoutOptions, DodgeLayoutOptions, FlowLayoutOptions, ForceLayoutOptions, GridLayoutOptions,
    HubLayoutOptions, LayeredLayoutOptions, LayoutSpec, PackLayoutOptions, SearchLayoutOptions, SetsArrangeLayoutOptions,
    SetsContainLayoutOptions, TidyLayoutOptions, TreeLayoutOptions,
} from '../types.ts';

export { defineLayout as custom };

const VALID_FIT = [true, false, 'x', 'y'];

/** The gap `dodge` and slot arrangements keep when none is stated, in px. */
const DEFAULT_GAP = 8;

/**
 * Container enclosure geometry: inner `padding` and optional auto-sizing (`fit`)
 * for the containers `where` picks. Which rows may hold others is not its call:
 * that is `constraints.contain` or a mark's `contains`.
 */
function contain(options: ContainLayoutOptions = {}): LayoutSpec {
    const type = 'hierarchy.contain';
    const { where, padding, fit = false, table } = layoutOptions(type, options);
    let resolvedFit = fit;
    if (!VALID_FIT.includes(fit as any)) {
        warn(
            'invalid-value', 'layout:hierarchy.contain:fit',
            `layout.hierarchy.contain({ fit: ${JSON.stringify(fit)} }): use true, false, "x" or "y". Ignoring.`, { at: 'fit' }
        );
        resolvedFit = false;
    }
    checkPadding(padding, { key: `layout:${type}`, said: (p) => `layout.${type}({ ${p} })`, at: 'padding' });
    return makeLayout({
        type,
        pass: 'contain',
        structure: 'hierarchy',
        needs: 'tree',
        table,
        options: { where: rowTest(type, where), padding, fit: resolvedFit },
    });
}

/** Layouts that need a hierarchy: they work on its nodes. */
export const hierarchy = { contain };

/**
 * Set container enclosure geometry: inner `padding` and auto-sizing (`fit`,
 * default `true`) for sets `where` picks. Which rows may act as sets is decided
 * by `constraints.sets({ set })`, never the layout.
 */
function setsContain(options: SetsContainLayoutOptions = {}): LayoutSpec {
    const type = 'sets.contain';
    const { where, padding, fit = true, table } = layoutOptions(type, options);
    let resolvedFit = fit;
    if (!VALID_FIT.includes(fit as any)) {
        warn(
            'invalid-value', 'layout:sets.contain:fit',
            `layout.sets.contain({ fit: ${JSON.stringify(fit)} }): use true, false, "x" or "y". Ignoring.`, { at: 'fit' }
        );
        resolvedFit = true;
    }
    checkPadding(padding, { key: `layout:${type}`, said: (p) => `layout.${type}({ ${p} })`, at: 'padding' });
    return makeLayout({
        type,
        pass: 'setsContain',
        structure: 'sets',
        needs: 'sets',
        table,
        options: { where: rowTest(type, where), padding, fit: resolvedFit },
    });
}

/**
 * Auto-layout for sets: clusters members sharing sets, pushes non-members clear
 * of set containers they do not belong to, and dodges overlapping items.
 */
function setsArrange(options: SetsArrangeLayoutOptions = {}): LayoutSpec {
    const type = 'sets.arrange';
    const { gap, margin, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'setsArrange',
        structure: 'sets',
        needs: 'sets',
        table,
        options: {
            gap: pixels(type, 'gap', gap, DEFAULT_GAP),
            margin: pixels(type, 'margin', margin, 12),
            place: oneOf(type, 'place', place, ['all', 'new']),
            where: rowTest(type, where),
        },
    });
}

/** Layouts that need a sets table: they place and fit its containers and members. */
export const sets = { contain: setsContain, arrange: setsArrange };

/** One of `allowed`, else the first, with a warning. */
function oneOf(type: string, key: string, value: any, allowed: string[]): string {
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
 */
function layered(options: LayeredLayoutOptions = {}): LayoutSpec {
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
 * The layouts found by search (`core/graph/readable.ts`), for a diagram whose links cross
 * in ranks. Each tries thousands of drawings and keeps the best of its kind: `flow` runs
 * every link one way, `untangled` crosses fewest, `compact` is smallest. `readable` draws
 * those and `hub`, and keeps the one that is easiest to read.
 */
const bySearch = (algorithm: 'readable' | 'flow' | 'untangled' | 'compact') => (options: SearchLayoutOptions = {}): LayoutSpec => {
    const type = `network.${algorithm}`;
    const { direction, gap, rankGap, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'network',
        algorithm,
        structure: 'network',
        needs: 'links',
        table,
        options: {
            direction: oneOf(type, 'direction', direction, DIRECTIONS),
            gap: pixels(type, 'gap', gap, 40),
            rankGap: pixels(type, 'rankGap', rankGap, 56),
            place: oneOf(type, 'place', place, PLACES),
            where: rowTest(type, where),
        },
    });
};

/** The node with the most links in the middle and its neighbours round it, found by search. It has no direction. */
function hub(options: HubLayoutOptions = {}): LayoutSpec {
    const type = 'network.hub';
    const { gap, place, where, table } = layoutOptions(type, options);
    return makeLayout({
        type,
        pass: 'network',
        algorithm: 'hub',
        structure: 'network',
        needs: 'links',
        table,
        options: {
            gap: pixels(type, 'gap', gap, 40),
            place: oneOf(type, 'place', place, PLACES),
            where: rowTest(type, where),
        },
    });
}

/**
 * A tidy tree for trees and mind maps: each parent centred on its children, one
 * line (or ring) per depth.
 */
function tree(options: TreeLayoutOptions = {}): LayoutSpec {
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
 */
function force(options: ForceLayoutOptions = {}): LayoutSpec {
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
 */
function linkLength(type: string, length: any): number {
    if (length === undefined || (typeof length === 'number' && Number.isFinite(length) && length > 0)) return length ?? 100;
    warn(
        'invalid-value', `layout:${type}:length:${JSON.stringify(length)}`,
        `layout.${type}({ length: ${JSON.stringify(length)} }) takes a number of px, more than 0. Using 100.`, { at: 'length' }
    );
    return 100;
}

/** Layouts that need a network: they place its nodes by its links. */
export const network = {
    layered,
    readable: bySearch('readable'),
    flow: bySearch('flow'),
    untangled: bySearch('untangled'),
    compact: bySearch('compact'),
    hub,
    tree,
    force,
};

/**
 * Line a hand layout up: centres within `snap` px share a row or column, nearly
 * even gaps become even, and an overlapping node takes a free cell.
 */
export function tidy(options: TidyLayoutOptions = {}): LayoutSpec {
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
 */
export function dodge(options: DodgeLayoutOptions = {}): LayoutSpec {
    const { gap, where, in: scope, table } = layoutOptions('dodge', options);
    return makeLayout({
        type: 'dodge',
        pass: 'dodge',
        table,
        options: { gap: pixels('dodge', 'gap', gap, DEFAULT_GAP), where: rowTest('dodge', where), in: scopeOption('dodge', scope) },
    });
}

/** A slot arrangement's descriptor: `arrange` names its slots in core/arrange.ts. */
function slotted(type: string, options: Record<string, any>, extra: Record<string, any> = {}): LayoutSpec {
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
 * Line items up left to right, wrapping when a fixed width limits them. With
 * `stretch`, each takes the container's inner height and the line never wraps.
 */
export function row(options: FlowLayoutOptions = {}): LayoutSpec {
    const checked = layoutOptions('row', options);
    return slotted('row', checked, { stretch: flag('row', 'stretch', checked.stretch) });
}

/**
 * Stack items top to bottom, wrapping when a fixed height limits them. With
 * `stretch`, each takes the container's inner width and the column never wraps.
 */
export function column(options: FlowLayoutOptions = {}): LayoutSpec {
    const checked = layoutOptions('column', options);
    return slotted('column', checked, { stretch: flag('column', 'stretch', checked.stretch) });
}

/** A boolean option, false when unset; anything else warns and is false. */
function flag(type: string, key: string, value: any): boolean {
    if (value === undefined || typeof value === 'boolean') return !!value;
    warn('invalid-value', `layout:${type}:${key}`, `layout.${type}({ ${key}: ${JSON.stringify(value)} }) takes true or false. Using false.`, { at: key });
    return false;
}

/** Place items in equal cells, `columns` to a row. */
export function grid(options: GridLayoutOptions = {}): LayoutSpec {
    const checked = layoutOptions('grid', options);
    const columns = checked.columns;
    // A whole number, 1 or more; unset (or null) fits as many as the width takes.
    if (columns != null && !(Number.isInteger(columns) && columns >= 1)) {
        // What core/arrange.ts makes of it: whole columns, or as many as fit.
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
 */
export function pack(options: PackLayoutOptions = {}): LayoutSpec {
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
