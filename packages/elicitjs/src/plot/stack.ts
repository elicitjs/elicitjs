// stack.ts — the shared layout for marks that divide a group of rows into a
// whole: a stacked bar's segments, a pie's slices.
//   groupByPosition   which rows form one group
//   stackFieldOf      the field that names each part (the `stack` channel)
//   stackOrder        that field's category order
//   orderMembers      a group's rows in stack order
//   stackLayout       shares and cumulative bounds, in data units
//   stackDescriptor   what to stamp on a node so an edit can invert it
// No pixels here: each mark encodes the bounds through its own scale.

import { categoryOf } from './mark.ts';
import { fieldsOf } from '../core/schema.ts';
import { isDiscreteMeasure } from '../core/encoding.ts';
import { warn } from '../core/dev.ts';
import type { Datum, FieldSchema } from '../types.ts';

/**
 * The field that names each part of a whole: the `stack` channel's field, or null.
 * `stack` is a raw channel, so marks list it in `Mark.rawChannels`.
 */
export function stackFieldOf(channels: Record<string, any> = {}): string | null {
    return (channels.stack && channels.stack.field) || null;
}

/**
 * The stack field's schema entry, from the build context (the mark's own table),
 * else the primary table's fields on the scale map.
 * @param ctx build()'s fifth argument
 */
export function stackFieldSchema(field: string | null, scales: any, ctx?: any): FieldSchema | undefined {
    if (!field) return undefined;
    const fields = ctx && ctx.schema ? fieldsOf(ctx.schema, ctx.table) : scales && scales.schema;
    return fields ? fields[field] : undefined;
}

/**
 * Warn when the `stack` channel can't name the parts: no field, or a field
 * that isn't categorical or ordinal.
 * @param mark the mark's name, for the message
 */
export function checkStackChannel(
    mark: string,
    channels: Record<string, any>,
    fieldSchema: FieldSchema | undefined,
) {
    if (!channels.stack) return;
    const field = stackFieldOf(channels);
    if (!field) {
        warn('channel-form', `${mark}:stack:field`,
            `${mark}(): the \`stack\` channel needs a field, e.g. stack: { field: 'party' }. ` +
            `It names each part of the stack, so a constant or a function has nothing to name.`, { at: 'channels.stack' });
        return;
    }
    const type = fieldSchema && fieldSchema.type;
    if (type && !isDiscreteMeasure(type)) {
        warn('scale-mismatch', `${mark}:stack:type:${field}`,
            `${mark}(): the \`stack\` field "${field}" is ${type}. A stack's parts are categories, ` +
            `so declare schema.${field} as categorical or ordinal.`, { at: 'channels.stack' });
    }
}

/**
 * The stack field's category order: its declared schema domain, then the other
 * values in first-seen order across the data (the order an open domain takes).
 */
export function stackOrder(data: Datum[], field: string, fieldSchema: FieldSchema | undefined): any[] {
    const declared = fieldSchema && Array.isArray(fieldSchema.domain) ? fieldSchema.domain : [];
    const seen = new Set(declared);
    for (const d of data) if (d) seen.add(d[field]);
    return [...seen];
}

/**
 * A group's members sorted by their stack value's place in `order`, so a part sits
 * at the same place in every group. Ties keep data order; a value outside `order`
 * sorts last (`stackOrder` lists every value in the data). With no field, data order.
 * @param members global row indices, in data order
 */
export function orderMembers(members: number[], data: Datum[], field: string | null, order: any[]): number[] {
    if (!field) return members;
    const rank = new Map(order.map((v, i) => [v, i]));
    const at = (gi: number) => {
        const r = rank.get(data[gi] && data[gi][field]);
        return r === undefined ? order.length : r;
    };
    return [...members].sort((a, b) => at(a) - at(b));
}

/**
 * Which rows form one group. The positional channels in `keys` that carry a field
 * partition the dataset; with none bound, every row is one group. Keys resolve
 * through `categoryOf`, so `{ fn }` and `{ datum }` channels group the way they
 * draw. Each group keeps its rows' global indices in first-seen order.
 *
 * @param data the chart's dataset
 * @param channels the mark's channel map
 * @param keys positional channels that may group (e.g. ['x'] or ['x','y'])
 * @param fallbackKeys each channel's xKey/yKey fallback
 * @returns groups, in first-seen order
 */
export function groupByPosition(
    data: Datum[],
    channels: Record<string, any>,
    keys: string[],
    fallbackKeys: Record<string, string | undefined> = {},
): { key: string, rep: any, members: number[] }[] {
    // Only a field-bound channel groups; a constant is the same for every row.
    const grouping = keys.filter((c) => channels && channels[c] && channels[c].field != null);

    const groups: Map<string, { key: string, rep: any, members: number[] }> = new Map();
    data.forEach((d, i) => {
        // NUL joins a multi-channel key. Write it as the escape, never a raw byte:
        // a raw NUL makes git treat the file as binary.
        const k = grouping.length
            ? grouping.map((c) => String(categoryOf(channels, c, d, fallbackKeys[c], i, data))).join('\u0000')
            : '__all__';
        let g = groups.get(k);
        if (!g) { g = { key: k, rep: d, members: [] }; groups.set(k, g); }
        g.members.push(i);
    });
    return [...groups.values()];
}

/**
 * One group's shares and cumulative bounds, in the magnitude field's data units.
 * `bounds[local]` is `[lo, hi]`: the running total before and after this row.
 * Non-finite and negative magnitudes count as 0.
 *
 * @param members global row indices, in stack order
 * @param data the chart's dataset
 * @param field the magnitude column
 */
export function stackLayout(
    members: number[],
    data: Datum[],
    field: string | undefined,
): { mags: number[], total: number, bounds: [number, number][] } {
    const mags = members.map((gi) => {
        const row = data[gi];
        const v = field != null && row ? Number(row[field]) : NaN;
        return Number.isFinite(v) && v > 0 ? v : 0;
    });
    const bounds: [number, number][] = [];
    let cursor = 0;
    for (const m of mags) {
        bounds.push([cursor, cursor + m]);
        cursor += m;
    }
    return { mags, total: cursor, bounds };
}

/**
 * What a mark stamps on a segment node or boundary handle so `edit.stack.*` can
 * invert the layout. Pure data, no closures or scales: edits re-derive magnitudes
 * from the live dataset each tick and read only `members`/`geometry` from it.
 *
 * `geometry` says how a pointer becomes a position along the stack:
 *   { kind: 'linear',  axis }                            value axis, through its scale
 *   { kind: 'angular', cx, cy, spanStart, spanEnd, pad } around a ring
 */
export function stackDescriptor({ members, local, field, geometry }: { members: number[], local?: number, field: string | undefined, geometry: any }): { members: number[], local: number | undefined, field: string | undefined, geometry: any } {
    return { members, local, field, geometry };
}
