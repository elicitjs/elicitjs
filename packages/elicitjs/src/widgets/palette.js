// @ts-check
// palette.js: the shared design language and theme-aware colour palette for
// diagram widgets. A colour is data: a categorical field whose fill, stroke and
// ink adapt automatically to light and dark surfaces so every label stays
// legible in any theme.

import { color as parseColor } from 'd3';

/** Light-mode tints: soft fills, crisp borders, and high-contrast ink. */
export const TINTS = {
    blue:   { fill: '#DBEAFE', stroke: '#60A5FA', accent: '#2563EB', ink: '#1E3A5F', muted: '#3B6696' },
    green:  { fill: '#DCFCE7', stroke: '#4ADE80', accent: '#16A34A', ink: '#14432A', muted: '#2E6B47' },
    yellow: { fill: '#FEF3C7', stroke: '#FBBF24', accent: '#CA8A04', ink: '#4D3808', muted: '#7A5C18' },
    orange: { fill: '#FFEDD5', stroke: '#FB923C', accent: '#EA580C', ink: '#5C240B', muted: '#8C431E' },
    pink:   { fill: '#FCE7F3', stroke: '#F472B6', accent: '#DB2777', ink: '#5B1839', muted: '#8A335C' },
    violet: { fill: '#EDE9FE', stroke: '#A78BFA', accent: '#7C3AED', ink: '#3B1E6E', muted: '#604294' },
    grey:   { fill: '#F1F5F9', stroke: '#94A3B8', accent: '#64748B', ink: '#1E293B', muted: '#475569' },
};

/** Dark-mode tints: deep muted surfaces, crisp accent borders, and light ink. */
export const DARK_TINTS = {
    blue:   { fill: '#172A45', stroke: '#3B82F6', accent: '#60A5FA', ink: '#E2EEFF', muted: '#93B8E8' },
    green:  { fill: '#122D24', stroke: '#22C55E', accent: '#4ADE80', ink: '#DCFCE7', muted: '#86CCA0' },
    yellow: { fill: '#2D2612', stroke: '#EAB308', accent: '#FACC15', ink: '#FEF3C7', muted: '#D4B86A' },
    orange: { fill: '#301F14', stroke: '#F97316', accent: '#FB923C', ink: '#FFEDD5', muted: '#DCA072' },
    pink:   { fill: '#311828', stroke: '#EC4899', accent: '#F472B6', ink: '#FCE7F3', muted: '#D88DB4' },
    violet: { fill: '#231C3A', stroke: '#8B5CF6', accent: '#A78BFA', ink: '#EDE9FE', muted: '#B5A2E8' },
    grey:   { fill: '#1E293B', stroke: '#64748B', accent: '#94A3B8', ink: '#E2E8F0', muted: '#94A3B8' },
};

/** Every name a `color` takes, 'none' first. */
export const COLORS = ['none', ...Object.keys(TINTS)];

/** Ink on a light tint. */
export const INK = '#1f2937';

/** Shared geometry & stroke weights for the overarching diagram design language. */
export const DIAGRAM = {
    cardRadius: 8,
    compactRadius: 6,
    groupRadius: 12,
    borderWidth: 1.25,
    hairlineWidth: 1,
    connectorWidth: 1.35,
    labelRadius: 5,
    labelPadding: 4,
};

/**
 * Whether a CSS colour is dark (relative WCAG luminance below 0.35).
 * @param {any} value
 * @returns {boolean}
 */
export function isDarkColor(value) {
    const c = typeof value === 'string' ? parseColor(value) : null;
    if (!c) return false;
    const { r, g, b } = c.rgb();
    const lin = (/** @type {number} */ v) => {
        const u = v / 255;
        return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.35;
}

/**
 * The tint table for a widget theme: dark tints on dark surfaces, light tints otherwise.
 * @param {import('../types').WidgetTokens | null | undefined} [t]
 */
export function tintsFor(t) {
    return t && isDarkColor(t.surface) ? DARK_TINTS : TINTS;
}

/**
 * A given colour name, or 'none'.
 * @param {any} c
 * @returns {string}
 */
export function colorName(c) {
    return COLORS.includes(c) ? c : 'none';
}

/**
 * One colour's full paint (`fill`, `stroke`, `accent`, `ink`, `muted`) for a
 * widget theme, falling back to `base` when the colour is `'none'`.
 * @param {any} color
 * @param {{ fill: string, stroke: string, accent?: string, ink?: string, muted?: string }} base
 * @param {import('../types').WidgetTokens} [t]
 */
export function paintFor(color, base, t) {
    const table = tintsFor(t);
    const tint = table[/** @type {keyof typeof TINTS} */ (color)];
    if (tint) return tint;
    return {
        fill: base.fill,
        stroke: base.stroke,
        accent: base.accent ?? (t ? t.accent : base.stroke),
        ink: base.ink ?? (t ? t.question : INK),
        muted: base.muted ?? (t ? t.label : INK),
    };
}

/**
 * Swatch colour for a menu item representing `color` in theme `t`.
 * @param {string} color
 * @param {import('../types').WidgetTokens} [t]
 */
export function swatchOf(color, t) {
    const table = tintsFor(t);
    const tint = table[/** @type {keyof typeof TINTS} */ (color)];
    return tint ? (t && isDarkColor(t.surface) ? tint.accent : tint.fill) : undefined;
}

/**
 * The fill and stroke channels of a node coloured by its `color` field: 'none'
 * takes `base`, the theme's box.
 * @param {{ fill: string, stroke: string }} base
 * @param {import('../types').WidgetTokens} [t]
 */
export function colorChannels(base, t) {
    const table = tintsFor(t);
    const tint = (/** @type {'fill' | 'stroke'} */ k) => COLORS.map((c) => (c === 'none' ? base[k] : table[/** @type {keyof typeof TINTS} */ (c)][k]));
    return {
        fill: { field: 'color', scale: { range: tint('fill') } },
        stroke: { field: 'color', scale: { range: tint('stroke') } },
    };
}

/**
 * The same paint as a function of the row, for a second mark that must not
 * share the first's colour scale (a container drawn in another base colour).
 * @param {{ fill: string, stroke: string }} base
 * @param {import('../types').WidgetTokens} [t]
 */
export function colorPaint(base, t) {
    const table = tintsFor(t);
    const of = (/** @type {'fill' | 'stroke'} */ k) => (/** @type {any} */ d) => {
        const tint = table[/** @type {keyof typeof TINTS} */ (d && d.color)];
        return tint ? tint[k] : base[k];
    };
    return {
        fill: { fn: of('fill'), scale: null },
        stroke: { fn: of('stroke'), scale: null },
    };
}

/**
 * Text fill channel that guarantees readable contrast on both themed `'none'`
 * surfaces and any named colour tint, in light and dark mode alike.
 * @param {string} baseInk
 * @param {import('../types').WidgetTokens} [t]
 * @param {'ink' | 'muted'} [role]
 */
export function inkChannel(baseInk, t, role = 'ink') {
    const table = tintsFor(t);
    return {
        fn: (/** @type {any} */ d) => {
            const tint = table[/** @type {keyof typeof TINTS} */ (d && d.color)];
            return tint ? tint[role] : baseInk;
        },
        scale: null,
    };
}
