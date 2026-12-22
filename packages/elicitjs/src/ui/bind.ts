// How a part finds what it drives: a named edit the spec declares, or for a
// value in an existing cell, the column behind a mark's channel.
import { warn } from '../core/dev.ts';
import type { Chart, EditInfo, UiValue } from '../types.ts';

/** A glyph's id from one of its parts' ("note/body" -> "note"). */
export const rootOf = (mark: string): string => String(mark).split('/')[0];

/**
 * The declared edit a part should drive. By `name` when the author gives one
 * (a missing one warns); otherwise the first edit `where` accepts. An edit found
 * that way with no name warns too: only a named edit can be driven.
 * @param part the part asking, for the message
 */
export function findEdit(
    chart: Chart,
    part: string,
    want: { name?: string | null, where?: (e: EditInfo) => boolean },
): EditInfo | null {
    const all = chart.edits();
    if (want.name != null) {
        const named = all.find((e) => e.name === want.name);
        if (!named) {
            const names = all.map((e) => e.name).filter(Boolean);
            warn('unknown-name', `ui:edit:none:${want.name}`, `ui.${part}: no edit is named "${want.name}", so nothing drives this action. Named edits: ${names.length ? names.map((n) => `"${n}"`).join(', ') : 'none'}.`);
        }
        return named || null;
    }
    const found = want.where ? all.find(want.where) : null;
    if (!found) return null;
    if (found.name == null) {
        warn('missing-option', `ui:edit:unnamed:${found.type}:${found.mark}`, `ui.${part}: the ${found.type} edit on mark "${found.mark}" has no name, so the UI can't drive it. Name it in the spec, e.g. { name: "${found.type.split('.').pop()}" }.`);
        return null;
    }
    return found;
}

/** A table's rows as `getData()` reports them. */
export function rowsIn(chart: Chart, table: string | null): any[] {
    const data = chart.getData() as any;
    if (Array.isArray(data)) return data;
    return (table != null && data && data[table]) || [];
}

/**
 * The value behind a mark's channel, for a menu or a handle: its column, the
 * values it takes, and a `write` that uses a declared value edit on that channel
 * when the spec has one and `chart.set` when it has none. Either way the
 * dataset's constraints, lock and undo run.
 */
export function valueOf(chart: Chart, part: string, where: { mark?: string, channel: string }): UiValue | null {
    const { mark, channel } = where;
    const scale = chart.scale(channel, mark != null ? { mark } : {});
    if (!scale || scale.field == null) {
        warn('edit-never-fires', `ui:channel:${mark || ''}:${channel}`, `ui.${part}: ${mark != null ? `mark "${mark}"` : 'no mark'} binds no field on its "${channel}" channel, so there is no value to write.`);
        return null;
    }
    const field = scale.field;
    const table = scale.table;
    // A declared value edit on the channel: a named commit that neither adds nor removes rows.
    const declared = chart.edits(mark != null ? { mark } : {}).find((e) => e.name != null && e.gesture === 'commit'
        && !e.cardinality && e.channels.includes(channel)) || null;
    const paints = channel === 'fill' || channel === 'stroke';
    const live = () => chart.scale(channel, mark != null ? { mark } : {}) || scale;
    return {
        channel, field, table,
        // Read when asked: a zoom, a pan or a resize changes the scale a part holds.
        get scale() { return live(); },
        edit: declared ? declared.name : null,
        values: scale.kind && scale.kind !== 'continuous' ? scale.domain : null,
        swatch: (value) => { const s = live(); return paints && s.encode ? String(s.encode(value)) : null; },
        read: (index) => { const row = rowsIn(chart, table)[index]; return row ? row[field] : undefined; },
        write(index, value) {
            if (declared && declared.name != null) chart.control(declared.name, index).set(value);
            else chart.set(field, value, { index, ...(table != null ? { table } : {}) });
        },
    };
}
