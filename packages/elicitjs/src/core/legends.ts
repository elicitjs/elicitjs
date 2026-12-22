// legends.ts — builds legends from the encodings marks declare, and reserves their
// space: each side's band is added to the author margins, and each legend's
// `_place` is stamped with where its band landed.

import { legend } from '../plot/legend.ts';
import { tickCountOf } from '../plot/axis.ts';
import { elementEdits } from '../plot/mark.ts';
import { warn, joinPath } from './dev.ts';
import { frameSpecOf, LEGENDABLE_CHANNELS } from './encoding.ts';
import { scaleFor } from './scales.ts';
import { flattenFeatures } from './axes.ts';
import type { ScaleMap } from '../types.ts';
import type { Feature } from './engine/types.ts';

export type Sides = { top: number, right: number, bottom: number, left: number };

/**
 * Every encoding a legend could be a key for: one entry per (channel, field) a
 * data mark declares, in first-seen order, with its table and the channel's legend
 * request. Skips channels with no global scale (constant, `frame`, `scale: null`, raw).
 * @param features the user's marks and elements (unflattened)
 */
function encodingsOf(features: Feature[]): { channel: string, field: string, table: any, tableRole: any, spec: any, feature: any }[] {
    const flat = flattenFeatures(features);
    const out: any[] = [];
    for (const f of flat) {
        if (f.views === 'scale' || !f.channels) continue;
        const raw = new Set(f.rawChannels || []);
        for (const [channel, spec] of Object.entries(f.channels)) {
            const chSpec = spec as any;
            if (!chSpec || chSpec.field == null) continue;
            if (chSpec.scale === null || raw.has(channel) || frameSpecOf(chSpec)) continue;
            const prior = out.find((e) => e.channel === channel && e.field === chSpec.field);
            if (prior) {
                // Prefer a mark that names no table (the primary one), so an
                // editable legend writes the chart's default rows.
                if (prior.table != null && f.table == null) {
                    prior.table = f.table; prior.tableRole = f.tableRole; prior.feature = f;
                }
                // Two marks stating one encoding share its legend; a later mark's
                // `legend` options merge in.
                if (chSpec.legend && typeof chSpec.legend === 'object') {
                    const base = prior.spec.legend && typeof prior.spec.legend === 'object' ? prior.spec.legend : {};
                    prior.spec = { ...prior.spec, legend: { ...base, ...chSpec.legend } };
                } else if (chSpec.legend != null && prior.spec.legend == null) {
                    prior.spec = { ...prior.spec, legend: chSpec.legend };
                }
                continue;
            }
            out.push({
                channel, field: chSpec.field,
                table: f.table, tableRole: f.tableRole,
                spec: chSpec, feature: f,
            });
        }
    }
    return out;
}

/**
 * Build the chart's legends from the encodings its marks declare. A legend is
 * requested by, most specific first: a composed element, the channel
 * (`fill: { field, legend: {…} }`), or `legends: true`. An element wins for its
 * encoding and takes the channel's options and edits. `legend: false | null` on
 * the channel suppresses. A legend-scoped edit is stripped from the channel so the
 * mark's own nodes stay inert. See .claude/rules/elements-and-legends.md.
 *
 * @param features the user's marks and elements (unflattened)
 * @param legendsOpt the `legends` spec key
 * @returns the legend features to append
 */
export function legendsFromChannels(features: Feature[], legendsOpt: any): any[] {
    const flat = flattenFeatures(features);
    const encodings = encodingsOf(features);
    const onChannel = (ch: string) => encodings.filter((e) => e.channel === ch);

    // Bind each composed element with no `field` to its channel's sole encoding;
    // with several, warn and take the first.
    const elements = flat.filter((f) => f.isLegend);
    for (const el of elements) {
        if (el.field != null) continue;
        const here = onChannel(el.channel);
        if (!here.length) continue;      // no encoding at all: legend.build warns
        if (here.length > 1) {
            warn(
                'missing-option', `legend:ambiguous:${el.channel}`,
                `legend({ channel: "${el.channel}" }) — "${el.channel}" carries ` +
                `${here.length} encodings (${here.map((e) => `"${e.field}"`).join(', ')}), and a ` +
                `legend is a key for one. Name which: legend({ channel: "${el.channel}", ` +
                `field: "${here[0].field}" }). Using "${here[0].field}".`
            );
        }
        el.field = here[0].field;
        if (el.table == null) el.table = here[0].table;
        if (el.tableRole == null) el.tableRole = here[0].tableRole;
    }
    const explicitFor = (ch: string, field: string) =>
        elements.find((f) => f.channel === ch && f.field === field);

    const minted: any[] = [];
    for (const enc of encodings) {
        const { channel, field, spec } = enc;
        const asked = spec.legend;
        if (asked === false || asked === null) continue;   // suppressed at the channel

        // A legend-scoped edit on the channel is itself a request for a legend, so
        // it is resolved first.
        const list = [spec.edit].flat(Infinity).filter(
            (e) => e && typeof ((e as any).apply) === 'function'
        );
        const moving = list.filter((e) => (e as any).scope === 'legend');

        // Otherwise the chart-level key decides. `legends: true` takes every
        // legendable encoding; the object form takes the channels it names.
        let cfg;
        if (asked !== undefined) {
            cfg = asked === true ? {} : asked;
        } else if (moving.length) {
            cfg = {};
        } else {
            if (!legendsOpt) continue;
            const perChannel = legendsOpt === true ? undefined : legendsOpt[channel];
            if (perChannel === false) continue;
            if (legendsOpt !== true && perChannel === undefined) continue;
            // `legends: true` skips a channel with no legend form silently; naming
            // one explicitly warns below.
            if (!LEGENDABLE_CHANNELS.includes(channel)) continue;
            cfg = perChannel || {};
        }

        // An explicitly requested legend on a channel with no shape would draw a
        // misleading grey bar; say so instead of drawing one.
        if (!LEGENDABLE_CHANNELS.includes(channel)) {
            warn(
                'invalid-value', `legend:channel:${channel}`,
                `a legend was asked for on channel "${channel}", which has no legend form. ` +
                `Legendable channels are ${LEGENDABLE_CHANNELS.join(', ')}.` +
                (channel === 'x' || channel === 'y' ? ' An axis is the key for x/y.' : '')
            );
            continue;
        }
        // An array on `ticks` warns here, where its path is known.
        tickCountOf(cfg.ticks, 4, asked !== undefined
            ? joinPath(enc.feature && enc.feature.specPath, `channels.${channel}.legend.ticks`)
            : `legends.${channel}.ticks`);

        // Strip the edit from the channel, or the mark's nodes go pointer-active and
        // eat clicks the edit cannot apply.
        if (moving.length) {
            const staying = list.filter((e) => (e as any).scope !== 'legend');
            const next = { ...spec };
            if (staying.length) next.edit = staying.length === 1 ? staying[0] : staying;
            else delete next.edit;
            enc.feature.channels[channel] = next;
        }

        const existing = explicitFor(channel, field);
        if (existing) {
            // The element already draws this encoding: fill in only the options it
            // leaves unstated. Edits go through `elementEdits`, never the option
            // merge: `legend()` folds `edit`/`edits` at construction, so assigning
            // `existing.edit` now would be read by nothing.
            const fromChannel = [...moving, ...elementEdits(cfg, channel)];
            if (fromChannel.length) {
                existing.edits = [...(existing.edits || []), ...elementEdits({ edits: fromChannel }, channel)];
            }
            for (const [k, v] of Object.entries(cfg)) {
                if (k === 'edit' || k === 'edits') continue;
                if (existing[k] === undefined) existing[k] = v;
            }
            continue;
        }
        // Merge both spellings of an editable legend: `legend: { edit }` and a
        // legend-scoped edit on the channel.
        const { edit: _e, edits: _es, ...look } = cfg;
        const lg = legend({
            ...look, channel, field, table: enc.table,
            edits: [...elementEdits(cfg, channel), ...moving],
        });
        // Not an option; carried so the binding pass puts the legend on the mark's table.
        lg.tableRole = enc.tableRole;
        minted.push(lg);
    }
    return minted;
}

/**
 * Measure the legends in `features` against the resolved `scales` and return the
 * extra space each side needs. Each legend's `_place` is stamped with `offset`
 * (distance from the plot edge to the legend's near edge, past the author margin
 * and any earlier legend on that side) and `size` (its extent across the side).
 *
 * @param authorMargins the author's declared margins (outer padding / axis room)
 * @param gap pixels between the plot edge (and stacked legends) and a legend
 * @param dims the plot's inner size, so a
 *   horizontal legend can wrap its items into rows
 * @returns band size to add to each side
 */
export function reserveLegends(
    features: Feature[],
    scales: ScaleMap,
    authorMargins: Sides,
    gap: number = 8,
    dims: { width: number, height: number } | undefined = undefined,
): Sides {
    const bands: Sides = { top: 0, right: 0, bottom: 0, left: 0 };
    const legends = (features || []).filter((f) => f && f.isLegend && typeof f.measure === 'function');
    if (!legends.length) return bands;

    // Running near-edge offset per side: start past the author's margin (where an
    // axis lives) so a bottom legend clears the x-axis, a left legend the y-axis.
    const offset: Sides = {
        top: authorMargins.top + gap,
        right: authorMargins.right + gap,
        bottom: authorMargins.bottom + gap,
        left: authorMargins.left + gap,
    };
    const sideOf = (lg: any) => ((lg.anchor || 'right') as keyof Sides);
    const onSide = (lg: any) => sideOf(lg) === 'left' || sideOf(lg) === 'right';

    /** @param at the plot size it wraps at */
    const reserve = (lg: any, at: { width: number, height: number } | undefined) => {
        const side = sideOf(lg);
        // Found by (channel, field), the same lookup build() does, so the reserved
        // band matches the drawn legend.
        const scale = scaleFor(scales, lg.channel, lg.field);
        const box = scale ? lg.measure(scales, at) : null;
        if (!box) { lg._place.offset = 0; lg._place.size = 0; lg._place.wrap = 0; return; }
        // A side band is as wide as the legend; a top or bottom band as tall.
        const across = onSide(lg) ? box.width : box.height;
        lg._place.offset = offset[side];
        lg._place.size = across;
        // build() wraps at the width measure() did.
        lg._place.wrap = at ? at.width : 0;
        offset[side] += across + gap;
        bands[side] += across + gap;
    };

    // Side legends first: they narrow the plot a top or bottom legend wraps at.
    for (const lg of legends) if (onSide(lg)) reserve(lg, dims);
    const narrowed = dims ? { width: Math.max(0, dims.width - bands.left - bands.right), height: dims.height } : undefined;
    for (const lg of legends) if (!onSide(lg)) reserve(lg, narrowed);
    return bands;
}
