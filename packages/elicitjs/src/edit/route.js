// @ts-check
// route.js — collects a feature's edits (channel-placed and mark-level) and
// resolves their channel names to { name, field, scale }.

import { warn, joinPath } from '../core/dev.js';
import { scaleFor } from '../core/scales.js';

/**
 * Looks like an Edit descriptor (gesture + apply) rather than a ChannelSpec.
 * @param {any} v
 * @returns {boolean}
 */
function looksLikeEdit(v) {
    return !!(v && typeof v === 'object' && typeof v.apply === 'function' && v.gesture);
}

// External events carry either an author name or the exact chart-local placement.
/** @param {import('../types').Edit} edit @param {any} address */
export function addressedEdit(edit, address) {
    return address != null && (edit === address || edit.name === address);
}

/**
 * @param {any} feature
 * @returns {import('../types').Edit[]}
 */
export function collectEdits(feature) {
    /** @type {import('../types').Edit[]} */
    const edits = [];
    const channels = feature.channels || {};
    const fid = feature.id || feature.type || '?';
    for (const [name, chSpec] of Object.entries(channels)) {
        if (chSpec && chSpec.edit) {
            // A derived channel (`{ fn }`) is read-only; drop its edit.
            if (typeof chSpec.fn === 'function' && chSpec.field == null) continue;
            const e = chSpec.edit;
            if (!e || typeof e !== 'object' || typeof e.apply !== 'function') {
                warn(
                    'invalid-value', `collect:${fid}:ch:${name}`,
                    `mark "${fid}" has an invalid edit on channels.${name}. Pass an edit from edit.* (e.g. edit.move()).`,
                    { path: joinPath(feature.specPath, `channels.${name}.edit`) }
                );
                continue;
            }
            // Inject the placement channel when the edit didn't name its own.
            edits.push(e.channels ? e : { ...e, channels: [name] });
        }
    }
    // Flatten nested arrays (e.g. edit.scale.categories()) and skip falsy entries
    // from conditional expressions (`cond && edit.remove()`), matching elementEdits/viewFeature.
    const rawEdits = feature.edits == null ? [] : [feature.edits].flat(Infinity);
    for (const e of rawEdits) {
        if (!e) continue;
        if (typeof e !== 'object' || typeof e.apply !== 'function') {
            warn(
                'invalid-value', `collect:${fid}:edits:${typeof e}`,
                `mark "${fid}" has a non-edit entry in \`edits\`, which is ignored. Pass edits from edit.*.`,
                { path: joinPath(feature.specPath, 'edits') }
            );
            continue;
        }
        // A `spans` edit with no channels takes the mark's span pair.
        if (!e.channels && /** @type {any} */ (e).spans) {
            const pair = channels.x1 && channels.x2 ? ['x1', 'x2']
                : channels.y1 && channels.y2 ? ['y1', 'y2'] : null;
            edits.push(pair ? { ...e, channels: pair } : e);
            continue;
        }
        // A `slot` edit with no channels takes the position channels the mark
        // encodes; the edit narrows them to the category ones when it runs.
        if (!e.channels && /** @type {any} */ (e).slot) {
            const named = SLOT_CHANNELS.filter((c) => channels[c] && channels[c].field != null);
            edits.push(named.length ? { ...e, channels: named, slotted: true } : e);
            continue;
        }
        edits.push(e);
    }
    return edits;
}

/** The position channels a `slot` edit can read. */
const SLOT_CHANNELS = ['x', 'y', 'xOffset', 'yOffset'];

// A creator declares `cardinality`; read as a capability, never a list of type names.
const CREATES = new Set(['append', 'appendMany', 'toggle']);

/**
 * Does this edit mint rows in the dataset?
 * @param {import('../types').Edit} e
 * @returns {boolean}
 */
export function isDatasetCreator(e) {
    return e.target !== 'domain' && CREATES.has(/** @type {string} */ (e.cardinality));
}

/**
 * The trend fields a click-minted row would lack. A trend draws a row only when its
 * intercept and slope columns hold values, and the pointer converts into neither, so
 * only the creator's `defaults` or a schema default can fill them.
 * @param {any} feature
 * @param {import('../types').Edit} edit
 * @param {Record<string, any> | undefined} fields the written table's schema fields
 * @returns {string[]}
 */
export function trendUnseeded(feature, edit, fields) {
    if (!feature.supportsTrend || !isDatasetCreator(edit) || edit.pick === 'direct' || edit.table != null) return [];
    const channels = feature.channels || {};
    const defaults = /** @type {any} */ (edit).defaults || {};
    return ['intercept', 'slope']
        .map((name) => channels[name] && channels[name].field)
        .filter((f) => f != null && defaults[f] == null && !(fields && fields[f] && fields[f].default != null));
}

/**
 * A creator that can never mint a row its mark draws: on a chart element, which
 * edits a domain, or on a trend whose intercept and slope nothing seeds. The engine
 * leaves it out of `activeEdits`, and `warnCreateOnNonMark` reports it.
 * @param {any} feature
 * @param {import('../types').Edit} edit
 * @param {Record<string, any> | undefined} fields the written table's schema fields
 * @returns {boolean}
 */
export function creatorNeverFires(feature, edit, fields) {
    if (!isDatasetCreator(edit)) return false;
    return feature.views === 'scale' || trendUnseeded(feature, edit, fields).length > 0;
}

/**
 * Warn about a misplaced edit (a channel key named `edit`, or a channel value that
 * is an Edit), or an edit on a channel with no field to write.
 * @param {any} feature
 * @param {(f: any) => string} [label] how to name the mark in the message
 */
export function warnMisplacedEdits(feature, label) {
    const channels = feature.channels || {};
    const name_ = label ? label(feature) : `"${feature.id || '?'}"`;
    const fid = feature.id || feature.type || '?';
    for (const [name, chSpec] of Object.entries(channels)) {
        const key = `${fid}:${name}`;
        if (name === 'edit' || looksLikeEdit(chSpec)) {
            warn(
                'channel-form', key,
                `mark ${name_} has a misplaced edit under channels.${name}. ` +
                `Attach edits on a channel (y: { field, edit: move() }) or at mark level ` +
                `(edits: [move({ channels: ['x','y'] })]). A bare channels.edit key is ignored.`, { path: joinPath(feature.specPath, `channels.${name}`) }
            );
        } else if (chSpec && chSpec.edit && typeof chSpec.fn === 'function' && chSpec.field == null) {
            warn(
                'channel-form', key,
                `mark ${name_} puts an edit on the derived channel "${name}" ({ fn }). ` +
                `A derived channel is read-only — it recomputes from the committed rows on every ` +
                `render, so the edit is ignored. Attach the edit to the source field's channel ` +
                `(e.g. x: { field: "x", edit: move() }); the fn re-derives automatically after each commit.`, { path: joinPath(feature.specPath, `channels.${name}.edit`) }
            );
        } else if (chSpec && chSpec.edit && chSpec.field == null && typeof chSpec.fn !== 'function') {
            // A constant channel names no field, so its edit has no column to write.
            warn(
                'channel-form', `${key}:nofield`,
                `mark ${name_} puts an edit on channel "${name}", which has no field ` +
                `(it is a constant: ${chSpec.value !== undefined ? '{ value }' : '{ datum }'}). ` +
                `An edit writes back to a COLUMN, so give the channel a field ` +
                `(${name}: { field: "…", edit: … }) — otherwise there is nothing to elicit.`, { path: joinPath(feature.specPath, `channels.${name}.edit`) }
            );
        }
    }
}

/**
 * Turn an edit's channel names into the { name, field, scale } triples its
 * `apply` iterates.
 *
 * A channel with no field is dropped; otherwise an edit would write a column
 * named "undefined" into the elicited data.
 *
 * A chart element (`views: 'scale'`) has no channel map, so its field falls back
 * to `owner.field`, then `scale.fields[0]`. Data marks never take this fallback:
 * on a shared axis it would write another mark's column.
 * @param {string[] | null} names
 * @param {any} markChannels
 * @param {import('../types').ScaleMap} scales
 * @param {any} [owner] the feature these channels belong to; read for `views`
 *   and its pinned `field`
 * @returns {import('../types').ResolvedChannel[]}
 */
export function resolveChannels(names, markChannels, scales, owner = undefined) {
    const viewsScale = !!(owner && owner.views === 'scale');
    const pinned = owner && owner.field != null ? owner.field : undefined;
    // A feature with no channel map also takes the fallback.
    const mapless = viewsScale || !markChannels || Object.keys(markChannels).length === 0;
    /** @type {import('../types').ResolvedChannel[]} */
    const out = [];
    for (const name of names || []) {
        // Resolve the field first: a scale is keyed by (channel, field).
        const spec = markChannels && markChannels[name];
        let field = spec && spec.field;
        if (field == null && mapless) {
            if (pinned != null) field = pinned;
            else {
                const alias = /** @type {any} */ (scales[name]);
                const fields = alias && alias.fields;
                field = fields && fields[0];
            }
        }
        if (field == null) continue;
        const scale = scaleFor(scales, name, field);
        out.push({ name, field, scale });
    }
    return out;
}

