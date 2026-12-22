// scale.ts — edits that reshape the domain of the scale an axis or legend draws
// (scope 'scale'). They carry `target: 'domain'` and return
// { domains, data?, tables?, resize? } for the engine's domain commit.

import { makeEdit, acceptPick, editOptions, checkOneOf } from './shared.ts';
import { warn } from '../core/dev.ts';
import { axisOf } from '../core/encoding.ts';
import { DEFAULT_MARGINS } from '../core/scene.ts';
import type { Datum, DomainEditResult, Edit, EditContext, FeatureNode } from '../types.ts';

/**
 * The (table, field) pairs a domain edit writes, from `scale.fieldRefs`. A pinned
 * `field` still matches every table that has it.
 * @param fallbackTable the element's own table, for a scale with no refs
 */
function targetRefs(
    scale: any,
    field: string | undefined,
    fallbackTable: string,
): { table: string, field: string }[] {
    const refs = (scale && scale.fieldRefs) || [];
    if (field) {
        const hits = refs.filter((r: { table: string, field: string }) => r.field === field);
        return hits.length ? hits : [{ table: fallbackTable, field }];
    }
    if (refs.length) return refs;
    return ((scale && scale.fields) || []).map((f: string) => ({ table: fallbackTable, field: f }));
}

/**
 * Split a flat list of (table, field) writes into the DomainEditResult shape: the
 * edit's OWN table flat, every other table under `tables`.
 */
function splitByTable(
    refs: { table: string, field: string }[],
    domainFor: (ref: { table: string, field: string }) => any[],
    rowsFor: (ref: { table: string, field: string }, rows: Datum[]) => any[] | null,
    ownTable: string,
    tables: Record<string, any[]>,
): DomainEditResult {
    const out: any = { domains: {} };
    const others: Record<string, any> = {};
    // Group by table so each table's rows are threaded through every field.
    const byTable: Record<string, string[]> = {};
    for (const r of refs) (byTable[r.table] || (byTable[r.table] = [])).push(r.field);

    for (const [table, fields] of Object.entries(byTable)) {
        const domains: Record<string, any[]> = {};
        let rows = tables[table] || [];
        let touched = false;
        for (const field of fields) {
            domains[field] = domainFor({ table, field });
            const next = rowsFor({ table, field }, rows);
            if (next) { rows = next; touched = true; }
        }
        if (table === ownTable) {
            out.domains = domains;
            if (touched) out.data = rows;
        } else {
            others[table] = touched ? { domains, data: rows } : { domains };
        }
    }
    if (Object.keys(others).length) out.tables = others;
    return out;
}

/**
 * Grow-mode resize: change the chart size by `delta` steps so bands keep their
 * pixel size. Undefined for a non-positional channel, a scale with no step, or an
 * axis that would collapse.
 * @param delta signed count change
 */
function stepResize(ctx: EditContext, delta: number): { width?: number, height?: number } | undefined {
    const ch = ctx.channels[0];
    const axis = ch && axisOf(ch.name);
    if (!axis) return undefined;
    const scale = (ch && ch.scale) as any;
    const step = scale && typeof scale.step === 'function' ? scale.step() : null;
    if (!step) return undefined;
    const m = ctx.margins || DEFAULT_MARGINS;
    if (axis === 'y') {
        const inner = (ctx.height || 0) + delta * step;
        return inner > step ? { height: inner + m.top + m.bottom } : undefined;
    }
    const inner = (ctx.width || 0) + delta * step;
    return inner > step ? { width: inner + m.left + m.right } : undefined;
}

/**
 * Stamp which part of `categories` an edit is. Set after `makeEdit`, so it is a
 * descriptor field, not an option.
 */
const withAction = (action: 'add' | 'rename' | 'remove', edit: Edit): Edit => ({ ...edit, action });

/**
 * edit.scale.categories — edit a categorical scale's domain through the element's
 * affordance nodes. Returns three direct-pick edits of type 'scale.categories',
 * told apart by `action` and each guarded by node kind:
 *   'add'    (commit on the "+" node)      — append the typed name to the domain
 *   'rename' (commit on a label / swatch)  — relabel the category and matching rows
 *   'remove' (click on a "×" node)         — drop the category and delete matching rows
 * Rename and remove write every field on the scale, in every table it spans.
 *
 * `mode`: 'rescale' (default) keeps the chart size; 'grow' keeps band size and
 * resizes the chart by a step per category (positional scales only).
 * Other options, `when` among them, are forwarded to all three edits.
 */
export function categories(options: any = {}): Edit[] {
    // An element's edit is direct: it acts on the "+", label or "×" pressed.
    const { field, mode = 'rescale', gesture, ...rest } = acceptPick(editOptions(options, 'scale.categories'), 'scale.categories', ['direct'],
        'it acts on the element node you press', true);
    if (gesture !== undefined) {
        warn(
            'ignored-option', `gesture:scale.categories:${gesture}`,
            `edit.scale.categories() owns its gestures ("commit" for add/rename, "click" for remove). ` +
            `{ gesture: "${gesture}" } is ignored.`, { at: 'gesture' }
        );
    }
    checkOneOf('edit.scale.categories', 'mode', mode, ['rescale', 'grow'], 'Using "rescale".');
    const grow = mode === 'grow';

    const refsOf = (ctx: EditContext): { table: string, field: string }[] => targetRefs(
        ctx.channels[0] && ctx.channels[0].scale,
        field,
        (ctx as any).table || 'data'
    );
    const domainOf = (ctx: EditContext): any[] => {
        const ch = ctx.channels[0];
        return (ch && ch.scale && typeof ch.scale.domain === 'function') ? [...ch.scale.domain()] : [];
    };
    const tablesOf = (ctx: EditContext): Record<string, any[]> => (ctx as any).tables || { [(ctx as any).table]: ctx.data };

    const add = withAction('add', makeEdit({
        ...rest,
        type: 'scale.categories',
        gesture: 'commit',
        pick: 'direct',
        scope: 'scale',
        target: 'domain',
        grabs: (node: FeatureNode) => !!node.addCategory,
        apply: (ctx: EditContext) => {
            if (!ctx.node || !ctx.node.addCategory) return undefined;
            const name = ctx.value != null ? String(ctx.value).trim() : '';
            if (!name) return undefined;
            const domain = domainOf(ctx);
            if (domain.includes(name)) return undefined; // no duplicate categories
            const refs = refsOf(ctx);
            if (!refs.length) return undefined;
            // Adding a category creates no rows, so no table's data changes.
            const result = splitByTable(
                refs, () => [...domain, name], () => null,
                (ctx as any).table, tablesOf(ctx)
            );
            if (grow) { const r = stepResize(ctx, +1); if (r) result.resize = r; }
            return result;
        }
    }));

    const rename = withAction('rename', makeEdit({
        ...rest,
        type: 'scale.categories',
        gesture: 'commit',
        pick: 'direct',
        scope: 'scale',
        target: 'domain',
        grabs: (node: FeatureNode) => node.category != null,
        apply: (ctx: EditContext) => {
            const from = ctx.node && ctx.node.category;
            const to = ctx.value != null ? String(ctx.value).trim() : '';
            if (from == null || !to || to === from) return undefined;
            const domain = domainOf(ctx);
            if (domain.includes(to)) return undefined; // would collide with a sibling
            const refs = refsOf(ctx);
            if (!refs.length) return undefined;
            const renamed = domain.map((c) => (c === from ? to : c));
            return splitByTable(
                refs,
                () => renamed,
                // Relabel matching rows for this field.
                ({ field: f }, rows) => rows.map((d: Datum) => (d[f] === from ? { ...d, [f]: to } : d)),
                (ctx as any).table, tablesOf(ctx)
            );
        }
    }));

    const remove = withAction('remove', makeEdit({
        ...rest,
        type: 'scale.categories',
        gesture: 'click',
        pick: 'direct',
        scope: 'scale',
        target: 'domain',
        grabs: (node: FeatureNode) => node.removeCategory != null,
        apply: (ctx: EditContext) => {
            const cat = ctx.node && ctx.node.removeCategory;
            if (cat == null) return undefined;
            const domain = domainOf(ctx);
            if (!domain.includes(cat)) return undefined;
            const refs = refsOf(ctx);
            if (!refs.length) return undefined;
            const kept = domain.filter((c: any) => c !== cat);
            const result = splitByTable(
                refs,
                () => kept,
                // Delete rows in the removed category.
                ({ field: f }, rows) => rows.filter((d: Datum) => d[f] !== cat),
                (ctx as any).table, tablesOf(ctx)
            );
            if (grow) { const r = stepResize(ctx, -1); if (r) result.resize = r; }
            return result;
        }
    }));

    return [add, rename, remove];
}
