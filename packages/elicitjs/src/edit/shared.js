// @ts-check
// shared.js — the kit every edit factory builds on: the descriptor normalizer
// (makeEdit) plus datum, series and inversion helpers.

import { visualForChannel, pointerForChannel, axisOf, screenAxisOf, offsetParentOf } from '../core/encoding.js';
import { rangeExtent, isDiscrete, slotOf } from '../core/scales.js';
import { schemaDefaults, keyFieldOf } from '../core/schema.js';
import { warn } from '../core/dev.js';
import { numOf, seriesKeyOf, clamp } from '../core/util.js';

export { numOf, seriesKeyOf };
import { trackFraction, lengthAtWalk } from '../plot/trackGeometry.js';
import { EDIT_UNIVERSAL_OPTIONS, EDIT_OPTIONS } from '../vocabulary.js';

/**
 * Option keys the edit's vocabulary doesn't know, stamped on the descriptor so
 * `warnUnknownEditOptions` can check them against the driver's `options`.
 * A symbol so it survives spread but not JSON.stringify.
 */
export const UNVERIFIED = Symbol('elicit.unverifiedOptions');

/**
 * @param {any} v
 * @returns {any[]}
 */
const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/**
 * Combine an edit's own structural guard with an author-supplied `when`; both
 * must pass. Lets an edit that only works on certain nodes (e.g. `edit.stack.edge`
 * on a boundary handle) still accept the caller's options.
 * @param {(ctx: any) => boolean} guard the edit's own structural precondition
 * @param {((ctx: any) => boolean) | null | undefined} userWhen
 * @returns {(ctx: any) => boolean}
 */
export const andWhen = (guard, userWhen) =>
    (ctx) => guard(ctx) && (typeof userWhen === 'function' ? !!userWhen(ctx) : true);

/**
 * The picks the built-in drivers answer to, plus `direct`. A pick outside this
 * list names an author's driver, which no factory can vet; `warnUnclaimedPick`
 * reports one that no driver claims. `test/edit-picks.test.js` holds it equal to
 * the driver registry.
 */
export const BUILTIN_PICKS = [
    'direct', 'plane', 'nearest', 'sweep', 'draw', 'brush', 'brushRect', 'brushSelect', 'duplicate', 'probe',
    'axisDrag', 'slide', 'move', 'moveSeries', 'connect', 'nest', 'sets', 'pan',
];

/**
 * The picks an edit takes, by what it needs from the gesture.
 *   row:   writes the row the gesture names; a driver that finds the row works.
 *   paint: also writes each row a sweep crosses.
 *   place: places at the pointer and names no row.
 */
export const PICKS = {
    row: ['direct', 'nearest', 'probe'],
    paint: ['direct', 'nearest', 'sweep', 'probe'],
    place: ['plane', 'probe'],
};

/** The gestures of an edit that takes one step per gesture (a click edit). A drag
 *  would run it on every tick. */
export const STEP_GESTURES = ['click', 'dblclick', 'commit'];

/** The gestures of a drag edit: 'drag' (pointer), or 'commit' (external control only). */
export const DRAG_GESTURES = ['drag', 'commit'];

/** The gestures of a wheel edit: 'wheel' (pointer), or 'commit' (external control only). */
export const WHEEL_GESTURES = ['wheel', 'commit'];

/** The gestures of a cell-filling edit: 'drag', 'click', or 'commit'. */
export const FILL_GESTURES = ['drag', 'click', 'commit'];

/** The gestures of a payload-carrying commit edit: 'commit' only. */
export const COMMIT_GESTURES = ['commit'];

/** Internal symbol a preset uses to hand its own `type` / `scope` to a base factory. */
export const PRESET = Symbol('elicit.preset');

/** Descriptor fields owned by built-in factories, not author options. `edit.custom`
 *  takes them so an author can build a new edit kind; built-in factories strip and
 *  warn on them so an author can't accidentally break an edit's identity or target. */
const PROTECTED_EDIT_KEYS = [
    'type', 'scope', 'target', 'cardinality', 'inverts', 'viewport', 'magnifies',
    'grabs', 'targets', 'apply', 'slot', 'accepts', 'describeParameters',
];

/**
 * Whether an `apply()` return value is a composable multi-table write
 * `{ rows, tables }`: primary table rows plus sibling table replacements,
 * validated atomically against the combined overlay in `computeEdit`.
 * @param {any} result
 * @returns {result is { rows: any[], tables: Record<string, any[]> }}
 */
export function isMultiTableResult(result) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return false;
    if (!Array.isArray(result.rows) || !result.tables || typeof result.tables !== 'object' || Array.isArray(result.tables)) return false;
    return Object.keys(result).every((k) => k === 'rows' || k === 'tables');
}

/**
 * `move` and its presets take one argument: a channel, a list of channels, or the
 * options. Report a second one, which would otherwise be dropped.
 * @param {string} type the factory's dotted type
 * @param {unknown} extra
 */
export function warnExtraArgument(type, extra) {
    if (extra === undefined) return;
    warn(
        'ignored-option', `extra-argument:${type}`,
        `edit.${type}() takes one argument, so the second is ignored. ` +
        `Put the channels in the options: edit.${type}({ channels: ['x'], … }).`
    );
}

/**
 * Normalize and vet the options bag handed to a built-in edit factory: null/undefined
 * becomes `{}`, a non-object warns and becomes `{}`, and protected descriptor keys
 * owned by the factory warn and are stripped. Preserves `[PRESET]` for presets.
 * @param {any} options
 * @param {string} type the factory's dotted type (`'move'`, `'line.draw'`, …)
 * @returns {Record<string, any>}
 */
export function editOptions(options, type) {
    if (options == null) return {};
    if (typeof options !== 'object' || Array.isArray(options)) {
        warnInvalid(`edit.${type}`, 'options', options, 'an options object', 'Using defaults.');
        return {};
    }
    const preset = options[PRESET];
    const callType = (preset && preset.type) || type;
    let cleaned = null;
    for (const key of PROTECTED_EDIT_KEYS) {
        if (!Object.prototype.hasOwnProperty.call(options, key) || options[key] === undefined) continue;
        if (!cleaned) cleaned = { ...options };
        delete cleaned[key];
        warn(
            'ignored-option', `protected:${callType}:${key}`,
            `edit.${callType}() owns \`${key}\`, so { ${key} } is ignored. ` +
            'Use edit.custom() to declare your own descriptor fields.', { at: key }
        );
    }
    const out = cleaned || options;
    if (preset && !out[PRESET]) out[PRESET] = preset;
    return out;
}

/**
 * Validate a positive numeric option; undefined passes silently.
 * @param {string} call @param {string} key @param {any} value @param {string} then
 * @returns {boolean}
 */
export function checkPositive(call, key, value, then) {
    if (value === undefined || (typeof value === 'number' && Number.isFinite(value) && value > 0)) return true;
    warnInvalid(call, key, value, 'a positive number', then);
    return false;
}

/**
 * Validate a non-negative numeric option; undefined passes silently.
 * @param {string} call @param {string} key @param {any} value @param {string} then
 * @returns {boolean}
 */
export function checkNonNegative(call, key, value, then) {
    if (value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0)) return true;
    warnInvalid(call, key, value, 'a non-negative number', then);
    return false;
}

/**
 * Drop a `pick` the edit cannot honour, and warn. The edit then keeps its own
 * default. A pick that names an author's driver passes, unless `bound`: an edit
 * that needs one driver's lifecycle (a brush's zone, a connect's drop) takes no
 * other driver at all.
 * @param {any} options
 * @param {string} type the edit's type
 * @param {string[]} accepted the picks it takes
 * @param {string} [why] what the edit needs, for the message
 * @param {boolean} [bound] drop any pick outside `accepted`, an author's driver too
 * @returns {any} the options, without `pick` when it was dropped
 */
export function acceptPick(options, type, accepted, why = '', bound = false) {
    const given = options && options.pick;
    if (given == null || accepted.includes(given) || (!bound && !BUILTIN_PICKS.includes(given))) return options || {};
    const { pick: _dropped, ...rest } = options;
    warn(
        'ignored-option', `pick:${type}:${given}`,
        `edit.${type}() takes pick ${listOf(accepted)}${why ? `: ${why}` : ''}. ` +
        `{ pick: "${given}" } is ignored.`, { at: 'pick' }
    );
    return rest;
}

/**
 * Drop a `gesture` the edit cannot honour, and warn. The edit keeps its own.
 * @param {any} options
 * @param {string} type the edit's type
 * @param {string[]} accepted the gestures it takes
 * @param {string} [why] what goes wrong with another, for the message
 * @returns {any} the options, without `gesture` when it was dropped
 */
export function acceptGesture(options, type, accepted, why = '') {
    const given = options && options.gesture;
    if (given == null || accepted.includes(given)) return options || {};
    const { gesture: _dropped, ...rest } = options;
    warn(
        'ignored-option', `gesture:${type}:${given}`,
        `edit.${type}() takes gesture ${listOf(accepted)}${why ? `: ${why}` : ''}. ` +
        `{ gesture: "${given}" } is ignored.`, { at: 'gesture' }
    );
    return rest;
}

/**
 * Warn `invalid-value` for an option given a value it does not take. The factory
 * keeps whatever it did with the value; `then` says what that is.
 * @param {string} call the factory as written: `edit.slide`
 * @param {string} key the option
 * @param {any} value what was given
 * @param {string} takes what the option takes: `"x" or "y"`, `a positive number`
 * @param {string} then what is done instead: `Using "x".`
 * @returns {void}
 */
export function warnInvalid(call, key, value, takes, then) {
    warn(
        'invalid-value', `${call}:${key}:${String(value)}`,
        `${call}({ ${key} }) is ${takes}, got ${shown(value)}. ${then}`, { at: key }
    );
}

/**
 * Whether `value` is one of `allowed`; undefined is, since the default applies.
 * Anything else warns (`warnInvalid`).
 * @param {string} call @param {string} key @param {any} value
 * @param {any[]} allowed @param {string} then
 * @returns {boolean}
 */
export function checkOneOf(call, key, value, allowed, then) {
    if (value === undefined || allowed.includes(value)) return true;
    warnInvalid(call, key, value, listOf(allowed), then);
    return false;
}

/** A value as the message shows it. @param {any} v @returns {string} */
const shown = (v) => (typeof v === 'function' ? 'a function' : JSON.stringify(v) ?? String(v));

/** @param {string[]} names @returns {string} */
const listOf = (names) => names.length === 1
    ? `"${names[0]}" only`
    : `${names.slice(0, -1).map((n) => `"${n}"`).join(', ')} or "${names[names.length - 1]}"`;

/**
 * Does this edit act on this node? An edit with no `grabs` acts on every node.
 * @param {any} edit @param {any} node
 * @returns {boolean}
 */
export function grabsNode(edit, node) {
    return !!node && (typeof edit.grabs !== 'function' || !!edit.grabs(node));
}

/**
 * The node an edit acts on for a row: of the row's nodes, the one it `grabs` (a
 * stack's boundary, an area's y2 handle), a node tagged for it first. `ref`
 * narrows it to one handle (`{ channel?, side? }`).
 * @param {any[] | null | undefined} nodes the mark's built nodes
 * @param {any} edit
 * @param {number | null | undefined} row
 * @param {{ channel?: any, side?: any } | null} [ref]
 * @returns {any | null}
 */
export function nodeForRow(nodes, edit, row, ref = null) {
    if (row == null || !nodes) return null;
    const own = nodes.filter((n) => n && !n.ghost && n.index === row
        && (!ref || ref.channel == null || n.channel === ref.channel)
        && (!ref || ref.side == null || n.side === ref.side));
    if (!edit || typeof edit.grabs !== 'function') return own[0] || null;
    return own.find((n) => n.channel != null && edit.grabs(n))
        || own.find((n) => edit.grabs(n)) || null;
}

/**
 * Normalize an edit spec into the canonical Edit descriptor the engine routes to.
 *
 * Unknown keys pass through onto the descriptor, which is how a driver reads its
 * per-edit options (`edgeInset`, `resize`, …). Canonical keys always win over a
 * raw spread value.
 * @param {any} spec
 * @returns {import('../types').Edit}
 */
export function makeEdit(spec) {
    const { channel, channels, accepts, describeParameters, [PRESET]: _preset, ...rest } = spec || {};
    const apply = typeof spec?.apply === 'function' ? spec.apply : (() => {
        warnInvalid(`edit.${spec?.type || 'custom'}`, 'apply', spec?.apply, 'a function', 'It does nothing.');
        return () => undefined;
    })();
    // Keys the vocabulary does not know. A type with no entry is not checked.
    const allow = EDIT_OPTIONS[spec?.type];
    const unverified = allow
        ? Object.keys(rest).filter((k) => !EDIT_UNIVERSAL_OPTIONS.includes(k) && !allow.includes(k))
        : [];
    return {
        ...rest,
        ...(unverified.length ? { [UNVERIFIED]: unverified } : {}),
        type: spec?.type,
        // Handle for `chart.control(name)`; unnamed placements use chart.edits().
        name: spec?.name || null,
        gesture: spec?.gesture || 'drag',
        // The singular `channel` wins, so it overrides a factory's `channels` default.
        channels: channel ? [channel] : (channels || null),
        when: spec?.when || null,
        // Structural precondition owned by the edit factory (separate from author `when`).
        ...(typeof accepts === 'function' ? { accepts } : {}),
        // Live parameter metadata surfaced by chart.edits() (e.g. sets.toggle / union / intersect).
        ...(typeof describeParameters === 'function' ? { describeParameters } : {}),
        pick: spec?.pick || 'direct',
        threshold: spec?.threshold != null ? spec.threshold : 0,
        // Required mark capability (e.g. 'line'), checked by warnScopeMismatch.
        scope: spec?.scope || null,
        // Path-authoring target: 'nearest' extends the closest line, 'new' starts one.
        into: spec?.into || null,
        constrain: asList(spec?.constrain),
        guide: spec?.guide || null,
        // Active only when equal to the engine's current stage; null is always active.
        stage: spec?.stage != null ? spec.stage : null,
        // probe-pick only: whether a settling click advances the stage.
        advance: spec?.advance !== false,
        // Write target: absent -> the dataset; 'domain' -> the schema; 'selection'.
        target: spec?.target || undefined,
        // How the edit changes the dataset's shape, so the engine can resolve the
        // row a constraint repairs around:
        //   'append' -> minted one row; the active row is the last.
        //   'delete' -> dropped a row; no active row.
        //   'appendMany' / 'toggle' -> no single active row.
        //   null     -> the row at `index` is active.
        cardinality: spec?.cardinality || null,
        // Whether the edit inverts a pointer through the scale (checked by the
        // dead-drag guard). 'domain' stays a string: slide never inverts a pixel.
        inverts: spec?.inverts === 'domain' ? 'domain' : !!spec?.inverts,
        // Moves a positional domain as a window (zoom, pan); turns on clipping.
        viewport: !!spec?.viewport,
        // CSS cursor over this edit's marks; null lets the engine pick (edit/cursor.js).
        cursor: spec?.cursor || null,
        apply
    };
}

/**
 * Restrict an edit to one tagged handle of a multi-handle feature (an area's
 * y1/y2 edges): it `grabs` only an untagged node or one tagged `name`, and its
 * apply does nothing on another. `when` stays the author's.
 * @param {any} edit
 * @param {string} name the `channel` tag this edit owns
 * @returns {any}
 */
export function claimEdge(edit, name) {
    const inner = edit.apply;
    return {
        ...edit,
        grabs: (/** @type {any} */ node) => node.channel == null || node.channel === name,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const ch = ctx.node && ctx.node.channel;
            if (ch != null && ch !== name) return undefined;
            return inner(ctx);
        }
    };
}

/**
 * A series key not already in the data, for a new line.
 *
 * With a declared domain, the first unused category (`nextCategory`, honouring
 * `open`); a closed, exhausted domain returns undefined and warns. Without one,
 * the smallest unused non-negative integer.
 * @param {any[]} data
 * @param {string | null} seriesField
 * @param {Record<string, any> | null} [schema] the table's field schema
 * @returns {any} the key, or undefined when a closed domain is exhausted
 */
export function nextSeriesKey(data, seriesField, schema) {
    if (!seriesField) return 0;
    const fs = schema && schema[seriesField];
    if (fs && Array.isArray(fs.domain) && fs.domain.length) {
        const key = nextCategory(data, seriesField, fs.domain, { open: !!fs.open, label: seriesField });
        if (key === undefined) {
            warn(
                'write-refused', `series:exhausted:${seriesField}`,
                `every declared category of "${seriesField}" already has a line, and the domain is ` +
                `closed, so no new series can be started. Declare more categories, or ` +
                `\`open: true\` on the field.`
            );
        }
        return key;
    }
    const existing = new Set((data || []).map((d) => seriesKeyOf(d[seriesField])));
    let n = 0;
    while (existing.has(n)) n++;
    return n;
}

/**
 * The series of the last row that is not locked, which a freehand stroke may
 * continue. Undefined when every row is locked, so the caller mints a new key.
 * @param {any[]} data
 * @param {string | null} seriesField
 * @param {((row: any, i: number) => boolean) | null | undefined} locked
 * @returns {any}
 */
export function lastFreeSeries(data, seriesField, locked) {
    for (let i = (data || []).length - 1; i >= 0; i--) {
        if (locked && locked(data[i], i)) continue;
        return seriesField ? data[i][seriesField] : 0;
    }
    return undefined;
}

/**
 * A category for a row an edit is minting: the first declared category no row uses.
 * When they run out:
 *   closed (default) — return undefined so the caller refuses.
 *   open — mint a placeholder name that collides with nothing, to rename later.
 *
 * @param {any[]} data
 * @param {string | null | undefined} field
 * @param {any[]} domain the field's declared/resolved domain
 * @param {{ open?: boolean, label?: string | ((n: number) => string) }} [options]
 *   `label` is the placeholder stem, or a function of the placeholder's number
 * @returns {any} the category, or undefined when a closed domain is exhausted
 */
export function nextCategory(data, field, domain, { open = false, label = 'Category' } = {}) {
    if (!field) return undefined;
    const used = new Set((data || []).map((d) => d[field]));
    for (const c of domain || []) if (!used.has(c)) return c;
    if (!open) return undefined;
    /** @param {number} n */
    const name = (n) => (typeof label === 'function' ? label(n) : `${label} ${n}`);
    // Number after the declared ones, skipping names already taken.
    let n = (domain || []).length + 1;
    while (used.has(name(n)) || (domain || []).includes(name(n))) n++;
    return name(n);
}

// Re-exported for creators. Imported too, since `export … from` creates no local binding.
export { schemaDefaults };

/**
 * Mint one new datum, the core every creator builds on. Layers, later wins:
 *   1. `schemaDefaults(ctx.schema)` — every declared field at its default.
 *   2. `defaults` — the creator's non-positional seed and any extent a rect needs.
 *   3. `seed` — values already resolved (a box's four sides, a series key). Counts as placed.
 *   4. the inverted pointer, per positional channel.
 *   5. the identity key, when the table declares one (`nextCategory` placeholder).
 * Returns undefined when nothing could be placed, or when a closed key vocabulary
 * is exhausted.
 * @param {import('../types').EditContext} ctx
 * @param {{ defaults?: Record<string, any>, seed?: Record<string, any>, label?: string }} [opts]
 * @returns {Record<string, any> | undefined}
 */
export function mintDatum(ctx, { defaults = {}, seed = {}, label } = {}) {
    const datum = { ...schemaDefaults(ctx.schema), ...defaults, ...seed };
    let placed = Object.keys(seed).length > 0;
    for (const ch of ctx.channels) {
        const value = invertChannel(ch, ctx.pointer);
        if (value === undefined) continue;
        datum[ch.field] = value;
        placed = true;
    }
    if (!placed) return undefined;

    return withKey(datum, ctx.schema, ctx.data, label);
}

/**
 * A new row with its table's identity key filled (`nextCategory` placeholder), when
 * the table declares one and the row has none. Every edit that creates a row ends
 * here. Undefined when a closed key vocabulary is exhausted.
 * @param {Record<string, any>} datum
 * @param {Record<string, import('../types').FieldSchema> | undefined} schema
 * @param {any[]} data the rows the key must not collide with
 * @param {string} [label] the placeholder stem
 * @returns {Record<string, any> | undefined}
 */
export function withKey(datum, schema, data, label) {
    const key = keyFieldOf(schema);
    if (!key || datum[key] != null) return datum;
    const spec = /** @type {import('../types').FieldSchema} */ ((schema && schema[key]) || {});
    const id = nextCategory(data, key, spec.domain || [], {
        // A key is open unless it says `open: false`.
        open: spec.open !== false,
        label: label || 'Item',
    });
    if (id === undefined) return undefined;   // closed vocabulary, exhausted
    return { ...datum, [key]: id };
}

/**
 * The scene node an edit is acting on: `ctx.node`, which every driver that finds
 * a row passes too, else the row's node the edit grabs (a gesture sent with a row
 * and no node).
 * @param {import('../types').EditContext} ctx
 * @returns {any | null}
 */
export function resolveMarkNode(ctx) {
    if (ctx.node) return ctx.node;
    return nodeForRow(ctx.marks, /** @type {any} */ (ctx).edit, ctx.index);
}

/**
 * Centre of a scene node: circles / needles carry cx/cy; rects carry
 * x/y/width/height; paths may stamp cx/cy for angular edits about a pivot; a text
 * mark carries a bare x/y anchor.
 * @param {any} node
 * @returns {{ cx: number, cy: number } | null}
 */
export function markCenter(node) {
    if (!node) return null;
    if (node.cx != null && node.cy != null) return { cx: node.cx, cy: node.cy };
    if (node.x != null && node.width != null) {
        return { cx: node.x + node.width / 2, cy: node.y + (node.height || 0) / 2 };
    }
    // A line segment (tick / rule): midpoint of the two endpoints.
    if (node.x1 != null && node.y1 != null && node.x2 != null && node.y2 != null) {
        return { cx: (node.x1 + node.x2) / 2, cy: (node.y1 + node.y2) / 2 };
    }
    // A bare x/y node (text): its anchor IS its position.
    if (node.x != null && node.y != null) return { cx: node.x, cy: node.y };
    return null;
}

/**
 * Are two cell values the same? A Date by its time, an array or object by its
 * contents.
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
export function sameValue(a, b) {
    if (Object.is(a, b)) return true;
    if (a instanceof Date || b instanceof Date) {
        return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
    }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
}

/**
 * Do two tables hold the same rows, in the same order?
 * @param {any[]} a
 * @param {any[]} b
 * @returns {boolean}
 */
export function sameRows(a, b) {
    return a === b || (a.length === b.length && a.every((d, i) => sameValue(d, b[i])));
}

// One keyboard step on a continuous axis, as a fraction of its pixel range.
const NUDGE_FRACTION = 0.01;
const NUDGE_FRACTION_COARSE = 0.1;

/**
 * The pixel one keyboard step along `scale` moves the pointer to, so an arrow key
 * drives the same edit a drag does. On a discrete axis a step is the next
 * category; on a continuous one it is a fraction of the range.
 * @param {any} scale the axis scale (may be null / non-invertible)
 * @param {number} at current pixel position on that axis
 * @param {-1 | 0 | 1} dir step direction in pixel space
 * @param {boolean} [coarse] a bigger step (Shift)
 * @returns {number} the new pixel position (unchanged when it can't step)
 */
export function nudgeTarget(scale, at, dir, coarse = false) {
    if (!scale || !dir || !scale.invertible) return at;

    if (scale.kind === 'band' || scale.kind === 'point') {
        const domain = scale.domain();
        if (domain.length < 2) return at;
        const current = scale.invertValue(at);
        const i = domain.indexOf(current);
        if (i < 0) return at;
        // Ask the scale which way its categories run in pixels.
        const ascends = scale.encode(domain[domain.length - 1]) > scale.encode(domain[0]);
        const next = i + (ascends ? dir : -dir);
        if (next < 0 || next >= domain.length) return at;
        return scale.encode(domain[next]);
    }

    const [r0, r1] = rangeExtent(scale);
    const step = (r1 - r0) * (coarse ? NUDGE_FRACTION_COARSE : NUDGE_FRACTION);
    // A step may leave a zoomed window, and a row outside it is not pulled to the edge.
    const [lo, hi] = reachExtent(scale);
    return clamp(at + dir * step, lo, hi);
}

/**
 * The pixels a value can be put at, [lo, hi]: the scale's range, widened under a
 * zoom to where the values' `limit` (the declared domain) falls.
 * @param {any} scale
 * @returns {[number, number]}
 */
export function reachExtent(scale) {
    let [lo, hi] = rangeExtent(scale);
    const d = scale.domain();
    // An open end has no pixel: it reaches past the range on its side.
    const rising = (scale.encode(d[d.length - 1]) - scale.encode(d[0])) * (Number(d[d.length - 1]) - Number(d[0])) >= 0;
    for (const v of scale.limit || []) {
        const n = Number(v);
        const px = Number.isFinite(n) ? scale.encode(v) : (n > 0) === rising ? Infinity : -Infinity;
        if (typeof px !== 'number' || Number.isNaN(px)) continue;
        lo = Math.min(lo, px);
        hi = Math.max(hi, px);
    }
    return [lo, hi];
}

/**
 * How far one keyboard step moves the pointer along an axis, for an edit that
 * reads the pointer's travel (a relative drag, a slide's track). The next
 * category on a discrete axis; else a fraction of the axis, not clamped to it,
 * since the pointer may leave the plot. `extent` is the axis length in px, used
 * when the axis has no scale.
 * @param {any} scale the axis scale (may be null / non-invertible)
 * @param {number} at current pixel position on that axis
 * @param {-1 | 0 | 1} dir step direction in pixel space
 * @param {boolean} coarse a bigger step (Shift)
 * @param {number} extent the axis length in px
 * @returns {number} the signed travel in px
 */
export function nudgeTravel(scale, at, dir, coarse, extent) {
    if (!dir) return 0;
    if (scale && scale.invertible && (scale.kind === 'band' || scale.kind === 'point')) {
        return nudgeTarget(scale, at, dir, coarse) - at;
    }
    let length = extent;
    if (scale && scale.invertible) {
        const [lo, hi] = rangeExtent(scale);
        length = hi - lo;
    }
    return dir * length * (coarse ? NUDGE_FRACTION_COARSE : NUDGE_FRACTION);
}

/**
 * The value a fraction `t` (0 to 1) of the way from `lo` to `hi`, of the type the
 * field stores: a Date on a temporal scale, one of the categories on a band or point
 * scale (the nth of the domain), else a number. Domain-linear on purpose: it reads
 * no pixel range, so it works on a colour ramp that cannot invert.
 * @param {any} scale the channel's scale, if any
 * @param {any} lo
 * @param {any} hi
 * @param {number} t
 * @returns {any}
 */
export function lerpOnScale(scale, lo, hi, t) {
    if (isDiscrete(scale)) {
        const domain = scale.domain();
        return domain[Math.round(t * (domain.length - 1))];
    }
    const v = numOf(lo) + t * (numOf(hi) - numOf(lo));
    return scale && scale.temporal ? new Date(v) : v;
}

/**
 * Map a pixel on a track [pxAt0 → pxAt1] linearly to a value in [loVal → hiVal],
 * clamped to the track. Used by `slide`. Domain-linear on purpose: the track is a
 * UI segment, not the scale's pixel range.
 * @param {number} px current pixel position on the track
 * @param {number} pxAt0 the pixel where the value is `loVal`
 * @param {number} pxAt1 the pixel where the value is `hiVal`
 * @param {any} loVal domain value at `pxAt0`
 * @param {any} hiVal domain value at `pxAt1`
 * @param {any} [scale] the channel's scale: it decides the value's type (see `lerpOnScale`)
 * @returns {any} the value, or undefined for a zero-length track
 */
export function linearInvert(px, pxAt0, pxAt1, loVal, hiVal, scale) {
    if (pxAt1 === pxAt0) return undefined;
    let t = (px - pxAt0) / (pxAt1 - pxAt0);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return lerpOnScale(scale, loVal, hiVal, t);
}

/**
 * A longitude channel: its paired scale's partner is latitude.
 * @param {any} ch
 * @returns {boolean}
 */
export const isLon = (ch) => !!(ch && ch.scale && ch.scale.paired === 'lat');

/**
 * A box [a, b] on a longitude domain that spans the whole globe, shifted by whole
 * turns so its west end lies in [lo, lo + 360). It may cross the antimeridian,
 * written with east past 180 (west 170, east 190), as a geoRect draws it.
 * Null when the channel is not a longitude or the domain is narrower: clamp then.
 * @param {any} ch @param {number} a @param {number} b @param {number} lo @param {number} hi
 * @returns {[number, number] | null}
 */
export function aroundGlobe(ch, a, b, lo, hi) {
    if (!isLon(ch) || !(hi - lo >= 360)) return null;
    const by = -360 * Math.floor((Math.min(a, b) - lo) / 360);
    return [a + by, b + by];
}

/**
 * The domain extremes [lo, hi] of a resolved channel, from its scale's
 * `domainConfig`. Under a zoom they are the declared domain's (`limit`), in the
 * order the drawn domain runs. Falls back to [0, 1].
 * @param {import('../types').ResolvedChannel | { scale?: any } | null | undefined} ch
 * @returns {[number, number]}
 */
export function channelDomain(ch) {
    const dom = ch && ch.scale && ch.scale.domainConfig;
    if (!Array.isArray(dom) || !dom.length) return [0, 1];
    const first = dom[0], last = dom[dom.length - 1];
    const limit = /** @type {any} */ (ch).scale.limit;
    if (!limit) return [first, last];
    // An open end of the limit is not a number: keep the drawn end there.
    const lo = Math.min(...limit.map(Number)), hi = Math.max(...limit.map(Number));
    const down = Number(first) > Number(last);
    const low = Number.isFinite(lo) ? lo : (down ? last : first);
    const high = Number.isFinite(hi) ? hi : (down ? first : last);
    return down ? [high, low] : [low, high];
}

/**
 * The discrete values a channel steps through (what `cycle` advances along): the
 * scale's domain, else the field's schema domain. Channels with `scale: null` or
 * raw channels have no scale, so the schema fallback is the normal path for them.
 * @param {import('../types').ResolvedChannel | null | undefined} ch
 * @param {Record<string, any> | undefined} [schema] the target table's field map
 * @returns {any[] | null}
 */
export function discreteDomain(ch, schema) {
    const fromScale = ch && ch.scale && typeof ch.scale.domain === 'function'
        ? ch.scale.domain()
        : null;
    if (Array.isArray(fromScale) && fromScale.length) return fromScale;
    const spec = ch && ch.field != null && schema ? schema[ch.field] : null;
    const declared = spec && spec.domain;
    return Array.isArray(declared) && declared.length ? declared : null;
}

/**
 * Invert the pointer through one channel's scale. Pass `center` for radial
 * channels (`size`, `angle`) that need a pivot.
 * @param {import('../types').ResolvedChannel} ch
 * @param {{ x: number, y: number }} pointer
 * @param {{ cx: number, cy: number } | null} [center]
 * @returns {any}
 */
export function invertChannel(ch, pointer, center = null) {
    if (!ch || !ch.scale || !ch.scale.invertible) return undefined;
    // A paired scale (lon, lat) reads its value off the whole pointer.
    if (ch.scale.paired && ch.scale.invertPointer) return ch.scale.invertPointer(pointer);
    const visual = visualForChannel(ch.name, pointer, center);
    if (visual === undefined) return undefined;
    return ch.scale.invertValue(visual);
}

/**
 * The pointer at which an edit's channels read `value`: each value encoded
 * through its channel's scale and placed where the edit would invert it. The
 * inverse of `invertChannel`, for external control and the keyboard.
 *
 * `value` is a scalar, or a `{ channel | field: v }` map for several channels.
 * An axis no channel covers keeps `at.x` / `at.y`. `encoded` is false when no
 * channel could carry a value; `bad` names a channel whose scale has no pixel
 * for its value.
 * @param {import('../types').ResolvedChannel[]} channels the edit's resolved channels
 * @param {any} value
 * @param {{ x: number, y: number, center: { cx: number, cy: number } | null, datum?: any }} at
 *   the pointer to start from, the mark's centre (a radial channel's pivot) and
 *   the row (a paired channel's other value)
 * @returns {{ x: number, y: number, encoded: boolean, bad: { channel: any, value: any } | null }}
 */
export function pointerForValue(channels, value, at) {
    const { center, datum } = at;
    let { x, y } = at;
    let encoded = false;
    /** @type {{ channel: any, value: any } | null} */
    let bad = null;
    const valueFor = (/** @type {any} */ ch) => {
        if (value != null && typeof value === 'object' && !(value instanceof Date)) {
            if (ch.name in value) return value[ch.name];
            if (ch.field != null && ch.field in value) return value[ch.field];
            return undefined;
        }
        return value; // scalar applies to the sole channel
    };
    // A paired axis (lon, lat) has no pixel alone: gather both values, taking
    // one the caller left out from the row, and place them together below.
    /** @type {Record<string, { scale: any, value: any, given: boolean }>} */
    const paired = {};
    for (const ch of channels) {
        const scale = /** @type {any} */ (ch.scale);
        if (!scale || !scale.invertible) continue;
        const v = valueFor(ch);
        if (scale.paired) {
            const axis = /** @type {string} */ (axisOf(ch.name));
            if (!paired[axis] || v !== undefined) {
                paired[axis] = { scale, value: v !== undefined ? v : (datum ? datum[ch.field] : undefined), given: v !== undefined };
            }
            continue;
        }
        if (v === undefined) continue;
        const visual = v === null ? NaN : scale.encode(v);
        const p = pointerForChannel(ch.name, visual, center);
        if (!p) continue;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { bad = { channel: ch, value: v }; continue; }
        // A positional channel sets its own coordinate; a pivot channel
        // (radius, bearing) sets both.
        const a = axisOf(ch.name);
        if (a !== 'y') x = p.x;
        if (a !== 'x') y = p.y;
        encoded = true;
    }
    const sides = Object.values(paired);
    if (sides.length === 2 && sides.some((p) => p.given)) {
        const [a, b] = sides;
        const pa = a.scale.encode(a.value, undefined, b.value);
        const pb = b.scale.encode(b.value, undefined, a.value);
        if (pa !== undefined && pb !== undefined) {
            // Each scale answers its own screen coordinate of the pair.
            const lonFirst = a.scale.paired === 'lat';
            x = lonFirst ? pa : pb;
            y = lonFirst ? pb : pa;
            encoded = true;
        }
    }
    return { x, y, encoded, bad };
}

/**
 * Where a row sits on screen for a set of positional channels: each one's pixel
 * along its screen axis. A paired channel (lon, lat) is placed with its partner
 * among `channels`. Null when a channel cannot be placed; an axis no channel
 * covers is 0.
 * @param {import('../types').ResolvedChannel[]} channels
 * @param {any} row
 * @returns {{ x: number, y: number } | null}
 */
export function rowPixel(channels, row) {
    const at = { x: 0, y: 0 };
    for (const ch of channels) {
        const axis = screenAxisOf(ch.name);
        if (!axis || !ch.scale || !row) continue;
        const scale = /** @type {any} */ (ch.scale);
        let px;
        if (scale.paired) {
            const other = channels.find((o) => axisOf(o.name) === scale.paired);
            px = other ? scale.encode(row[ch.field], undefined, row[other.field]) : undefined;
        } else {
            px = scale.encode(row[ch.field]);
        }
        if (typeof px !== 'number' || Number.isNaN(px)) return null;
        at[axis] = px;
    }
    return at;
}

/**
 * The value of a track's `length` channel under the pointer: the fraction of the
 * route there (followed from the row's current value), through the scale.
 * The node is the track's, which stamps `track` (`plot/track.js`).
 * @param {import('../types').ResolvedChannel} ch
 * @param {any} node
 * @param {any} datum
 * @param {{ x: number, y: number }} pointer
 * @returns {any}
 */
export function invertAlongTrack(ch, node, datum, pointer) {
    if (!ch || !ch.scale || !ch.scale.invertible) return undefined;
    const track = node && node.track;
    if (!track) {
        warn(
            'edit-never-fires', `length:notrack:${ch.field}`,
            `An edit on the \`length\` channel needs a route to read the pointer along, and this mark ` +
            `draws none. \`length\` is a track's channel: use plot.track, or slide() for a drag that ` +
            `adds to the value.`
        );
        return undefined;
    }
    const current = datum && datum[ch.field] != null ? ch.scale.encode(datum[ch.field]) : undefined;
    const f = trackFraction(track, pointer, typeof current === 'number' ? current : undefined, track.slack);
    return f === undefined ? undefined : ch.scale.invertValue(f);
}

/**
 * A relative `move` on a track's `length`: the value at the grab, plus how far
 * the grabbed point has walked along the route since (the `move` driver walks it).
 * @param {import('../types').ResolvedChannel} ch
 * @param {{ startValue: any, walk: import('../plot/trackGeometry.js').Walk, grabAt: number, at: number } | undefined} anchor
 * @returns {any}
 */
export function walkedAlongTrack(ch, anchor) {
    if (!ch || !ch.scale || !ch.scale.invertible || !anchor || !anchor.walk || !(anchor.walk.total > 0)) return undefined;
    const from = anchor.startValue != null ? ch.scale.encode(anchor.startValue) : 0;
    const walked = lengthAtWalk(anchor.walk, anchor.at) - lengthAtWalk(anchor.walk, anchor.grabAt);
    const f = (typeof from === 'number' && Number.isFinite(from) ? from : 0) + walked / anchor.walk.total;
    return ch.scale.invertValue(clamp(f, 0, 1));
}

/**
 * Recenter a mark's pixel span on the pointer and invert both endpoints to data.
 * Used by `moveSpan` and the body zone of `brushSpan` / `brushRect`.
 *
 * The span width comes from the datum (the node is the fallback) and stays rigid
 * at the range edges; a span wider than the range pins to it. Returns a ≤ b.
 * @param {any} node the mark's current scene node (rect: x/y/width/height)
 * @param {import('../types').ResolvedChannel} chA
 * @param {import('../types').ResolvedChannel} chB
 * @param {{ x: number, y: number }} pointer
 * @param {any} [datum] the row, for the span's data-space width
 * @returns {{ a: any, b: any } | undefined}
 */
export function recenterSpan(node, chA, chB, pointer, datum) {
    if (!chA || !chB || !chA.scale || !chB.scale) return undefined;
    if (!chA.scale.invertible || !chB.scale.invertible) return undefined;
    const axis = axisOf(chA.name);
    if (!axis || axis !== axisOf(chB.name)) return undefined; // must share an axis

    const visual = axis === 'x' ? pointer.x : pointer.y;
    let span = null;
    if (datum && datum[chA.field] != null && datum[chB.field] != null
        && typeof chA.scale.encode === 'function' && typeof chB.scale.encode === 'function') {
        const pa = chA.scale.encode(datum[chA.field]);
        const pb = chB.scale.encode(datum[chB.field]);
        if (Number.isFinite(pa) && Number.isFinite(pb)) span = Math.abs(pa - pb);
    }
    if (span == null && node) span = axis === 'x' ? node.width : node.height;
    if (visual === undefined || span == null) return undefined;

    let p1 = visual - span / 2;
    let p2 = visual + span / 2;

    // Shift the whole span inside the range (under a zoom, inside the values'
    // limit); invertValue would clamp each end alone.
    const [rLo, rHi] = reachExtent(chA.scale);
    const rangeSpan = rHi - rLo;
    if (span >= rangeSpan) {
        p1 = rLo;
        p2 = rHi;
    } else {
        if (p1 < rLo) { p2 += rLo - p1; p1 = rLo; }
        if (p2 > rHi) { p1 -= p2 - rHi; p2 = rHi; }
    }

    const va = chA.scale.invertValue(p1);
    const vb = chB.scale.invertValue(p2);
    return numOf(va) <= numOf(vb) ? { a: va, b: vb } : { a: vb, b: va };
}

/**
 * Translate a row's positional channels by (dx, dy) pixels from `startRow`,
 * writing into a copy of `targetRow`. Works across continuous, discrete
 * (band/point), offset (xOffset/yOffset), span (x1/x2, y1/y2), and paired
 * geographic (lon/lat) scales.
 * @param {any} startRow the row as it stood at dragstart
 * @param {any} targetRow the row object to copy non-moved fields from
 * @param {import('../types').ResolvedChannel[]} channels
 * @param {number} dx @param {number} dy
 * @param {Record<string, any>} [markChannels]
 * @returns {{ row: any, moved: boolean }}
 */
export function translateRow(startRow, targetRow, channels, dx, dy, markChannels = {}) {
    const next = { ...targetRow };
    let moved = false;
    if (!startRow || !channels || !channels.length) return { row: next, moved };

    // Paired channels (lon, lat): shift in screen space as a pair.
    const hasPaired = channels.some((ch) => ch.scale && ch.scale.paired);
    const pairedAt = hasPaired ? rowPixel(channels, startRow) : null;
    const pairedPtr = pairedAt ? { x: pairedAt.x + dx, y: pairedAt.y + dy } : null;

    // Span pairs (x1/x2, y1/y2): keep each span's pixel width rigid against range edges.
    /** @type {Set<string>} */
    const handledSpans = new Set();
    for (const [loName, hiName, axis] of /** @type {const} */ ([['x1', 'x2', 'x'], ['y1', 'y2', 'y']])) {
        const chA = channels.find((c) => c.name === loName);
        const chB = channels.find((c) => c.name === hiName);
        if (!chA || !chB || !chA.scale || !chB.scale || !chA.scale.invertible || !chB.scale.invertible) continue;
        if (chA.scale.paired || chB.scale.paired) continue;
        const pa = chA.scale.encode(startRow[chA.field]);
        const pb = chB.scale.encode(startRow[chB.field]);
        if (typeof pa !== 'number' || Number.isNaN(pa) || typeof pb !== 'number' || Number.isNaN(pb)) continue;
        const rawDelta = axis === 'y' ? dy : dx;
        const [rLo, rHi] = reachExtent(chA.scale);
        const lo = Math.min(pa, pb), hi = Math.max(pa, pb);
        const clamped = hi - lo >= rHi - rLo ? 0 : clamp(rawDelta, rLo - lo, rHi - hi);
        next[chA.field] = chA.scale.invertValue(pa + clamped);
        next[chB.field] = chB.scale.invertValue(pb + clamped);
        handledSpans.add(loName);
        handledSpans.add(hiName);
        moved = true;
    }

    for (const ch of channels) {
        if (!ch || !ch.field || !ch.scale || !ch.scale.invertible) continue;
        if (handledSpans.has(ch.name) || ch.name === 'length') continue;
        if (ch.scale.paired) {
            if (!pairedPtr) continue;
            const v = invertChannel(ch, pairedPtr);
            if (v !== undefined) { next[ch.field] = v; moved = true; }
            continue;
        }
        const parent = offsetParentOf(ch.name);
        if (parent && /** @type {any} */ (ch.scale).parent) {
            const parentField = markChannels[parent] && markChannels[parent].field;
            const parentSlot = parentField != null ? slotOf(/** @type {any} */ (ch.scale).parent, startRow[parentField]) : null;
            const localPx = ch.scale.encode(startRow[ch.field]);
            if (!parentSlot || typeof localPx !== 'number' || Number.isNaN(localPx)) continue;
            const v = ch.scale.invertValue(parentSlot.start + localPx + (parent === 'y' ? dy : dx));
            if (v !== undefined) { next[ch.field] = v; moved = true; }
            continue;
        }
        const axis = axisOf(ch.name);
        if (axis !== 'x' && axis !== 'y') continue;
        if (startRow[ch.field] === undefined) continue;
        const from = ch.scale.encode(startRow[ch.field]);
        if (typeof from !== 'number' || Number.isNaN(from)) continue;
        const v = ch.scale.invertValue(from + (axis === 'y' ? dy : dx));
        if (v !== undefined) { next[ch.field] = v; moved = true; }
    }
    return { row: next, moved };
}
