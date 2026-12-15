// @ts-check
// shared.js: helpers every guide uses.
//
// A guide option is a literal or a function of the chart context:
//
//   guides.rule({ y: 25 })                                   // literal
//   guides.rule({ y: ({ data }) => d3.mean(data, d => d.y),  // derived
//                 label: ({ data }) => `mean of ${data.length}` })
//
// The context is `build`'s 5th argument: { scales, data, constraints, features,
// featureNodes, ui, effects, theme, width, height, margins, annotationBands, rowIndexOf,
// motion, stage } (`guideCtx` in
// core/engine/render/guides.js). Guides never mutate it.

import { warn, warnUnknownKeys } from '../core/dev.js';
import { GUIDE_UNIVERSAL_OPTIONS } from '../vocabulary.js';
import { isDiscrete } from '../core/scales.js';

/**
 * A guide's options for this frame: each one given as a function is called with
 * the chart context. Guides call it in `build`, so it runs every frame of a drag:
 * with no function among the options it returns `options` itself, no copy.
 * @param {Record<string, any>} options
 * @param {any} ctx
 * @param {string[]} [keep] options left as given: a function there is the value
 *   itself (a formatter, a builder), not a function of the chart context
 * @returns {Record<string, any>}
 */
export function resolveGuideOptions(options, ctx, keep) {
    /** @type {Record<string, any> | null} */
    let out = null;
    for (const key in options) {
        const value = options[key];
        if (typeof value !== 'function' || (keep && keep.includes(key))) continue;
        if (!out) out = { ...options };
        out[key] = value(ctx);
    }
    return out || options;
}

/**
 * The size of a guide's label text when the guide's own `fontSize` is unset:
 * the theme's `font.labelSize`, else one px above its base font size.
 * @param {any} theme the resolved theme (`ctx.theme`)
 * @returns {number}
 */
export function guideLabelSize(theme) {
    const font = (theme && theme.font) || {};
    return font.labelSize ?? ((font.size || 10) + 1);
}

/**
 * Mistaken guide keys, with the correction to show. Most confuse a guide with a mark.
 * @type {Record<string, string>}
 */
const MISTAKEN_GUIDE_OPTIONS = {
    channels: 'a guide has no channel map — it views STATE, not columns. Its options take a literal or a function of the chart context: guides.rule({ y: ({ data }) => … }).',
    field: 'a guide names no field: it draws a statement about the chart, not a column. Read the rows in a function option instead: ({ data }) => …',
    edit: 'a guide is read-only by construction — it can never carry an edit. Put the edit on the MARK whose data the gesture should change.',
    edits: 'a guide is read-only by construction. Put edits on a mark.',
    table: 'a guide views chart STATE, so it has no table. It is handed the primary table\'s rows and may read any of them through the context.',
    data: 'a guide never owns data. It is handed the rows: guides.rule({ y: ({ data }) => … }).',
    constraints: 'invariants belong to the DATASET (spec.constraints), not to a guide. A guide can READ them: ({ constraints }) => …',
};

/**
 * Warn on guide options outside `allow`.
 * @param {string} guide the factory name, for the message
 * @param {any} options
 * @param {string[]} allow the guide's own option vocabulary
 * @param {Record<string, string>} [renamed] old option names, and what to write instead
 * @returns {void}
 */
export function warnUnknownGuideOptions(guide, options, allow, renamed) {
    warnUnknownKeys(options, {
        call: `guides.${guide}`, id: `guideopt:${guide}`, what: 'guide', subject: guide,
        mistaken: renamed ? { ...MISTAKEN_GUIDE_OPTIONS, ...renamed } : MISTAKEN_GUIDE_OPTIONS,
        known: [...GUIDE_UNIVERSAL_OPTIONS, ...allow],
    });
}

/**
 * A value as plain readout text: a Date as a local date, a number rounded to
 * `1 / scale`, anything else as a string.
 * @param {any} v
 * @param {number} scale 100 keeps two decimals
 * @returns {string}
 */
export function plainValue(v, scale) {
    if (v instanceof Date) return v.toLocaleDateString();
    if (typeof v === 'number') return String(Math.round(v * scale) / scale);
    return String(v);
}

/**
 * Whether a guide can place `value` on `scale`. A value outside a band or point
 * scale's domain has no slot: that is a misspelt category, so it warns. A missing
 * or non-finite value on any scale is a quiet miss (a mean of no rows).
 * @param {string} guide the factory name, for the message
 * @param {'x' | 'y'} axis
 * @param {any} scale
 * @param {any} value
 * @returns {boolean}
 */
export function placeable(guide, axis, scale, value) {
    if (value == null) return false;
    if (isDiscrete(scale)) {
        const known = scale.domain().some((/** @type {any} */ d) => d === value || String(d) === String(value));
        if (!known) {
            warn(
                'out-of-domain', `guides.${guide}:${axis}:${String(value)}`,
                `guides.${guide}({ ${axis}: … }): ${JSON.stringify(value)} is not in the ${axis} scale's domain ` +
                `(${scale.domain().map((/** @type {any} */ d) => JSON.stringify(d)).join(', ')}), so there is nowhere to draw it.`, { at: axis }
            );
        }
        return known;
    }
    return Number.isFinite(scale.encode(value));
}

