// @ts-check
import { drawsRows } from '../util.js';
import { isRefType, refTargetOf } from '../schema.js';

/**
 * Group drawn pieces by their reported row before describing any actions.
 * A glyph, its handles and its labels share one entry. Never enumerate the
 * dataset to discover rows or columns a chart may deliberately withhold.
 * @param {Parameters<typeof import('./view.js').createView>[1]} deps
 * @param {{feature:any, node:any}[]} pieces
 * @param {(feature:any, nodes:any[], row:number, index:number) => import('../../types').EditInfo[]} describe
 * @param {import('../../types').EditInfo[]} declared
 * @returns {import('../../types').ChartSemantics}
 */
export function semanticView(deps, pieces, describe, declared) {
    const { schemaSpec, spec, stages, tableOf, reportedIndexOf, selectionIn, isLockedIn } = deps;
    const meta = spec.accessibility;
    const label = meta?.label || spec.title || '';
    const diagnostics = new Set(label ? [] : ['Supply a question, title or accessibility.label.']);
    /** @type {Map<string, Map<number, Map<any, any[]>>>} */
    const tables = new Map();
    for (const { feature, node } of pieces) {
        if (!drawsRows(feature) || feature.table == null || !Number.isInteger(node.index)) continue;
        const table = feature.table;
        const rows = tables.get(table) ?? new Map();
        const parts = rows.get(node.index) ?? new Map();
        const nodes = parts.get(feature) ?? [];
        nodes.push(node);
        parts.set(feature, nodes);
        rows.set(node.index, parts);
        tables.set(table, rows);
    }
    /** @type {import('../../types').ChartSemantics['groups']} */
    const groups = [];
    for (const [table, rows] of tables) {
        const { fields, key } = schemaSpec.tables[table];
        const options = meta?.tables?.[table];
        const selected = selectionIn(table);
        const locked = isLockedIn(table);
        /** @type {import('../../types').SemanticItem[]} */
        const items = [];
        /** @type {Map<string, {field:string,min:number,max:number,total:number}>} */
        const totals = new Map();
        const links = schemaSpec.links.find(link => link.table === table);
        for (const [row, parts] of rows) {
            const index = reportedIndexOf(table, row);
            if (index == null) continue;
            const datum = tableOf(parts.keys().next().value)[row];
            if (!datum) continue;
            /** @type {Set<string>} */
            const columns = new Set();
            /** @type {import('../../types').EditInfo[]} */
            const actions = [];
            let isLocked = !!locked?.(datum, row);
            let textField;
            for (const [feature, nodes] of parts) {
                for (const [name, channel] of Object.entries(/** @type {Record<string,any>} */ (feature.channels || {}))) {
                    if (channel?.field == null) continue;
                    columns.add(channel.field);
                    if (name === 'label' || name === 'text') textField = channel.field;
                }
                if (nodes.some(n => n.locked)) isLocked = true;
                actions.push(...describe(feature, nodes, row, index).filter(a => a.operation !== 'perform'));
            }
            if (links?.source) columns.add(links.source);
            if (links?.target) columns.add(links.target);
            const names = Array.isArray(options?.fields) ? [...new Set(options.fields)] : [...columns];
            /** @type {import('../../types').SemanticValue[]} */
            const values = [];
            for (const field of names) {
                if (!Object.hasOwn(datum, field)) {
                    if (options?.fields && !Object.hasOwn(fields, field)) diagnostics.add('Unknown field ' + table + '.' + field);
                    continue;
                }
                const def = fields[field];
                const value = datum[field];
                const unit = def?.unit ?? null;
                const ref = def && isRefType(def.type) && refTargetOf(schemaSpec, def);
                const formatted = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
                values.push({ field, label: def?.label || field, value: structuredClone(value), unit,
                    formattedValue: unit && formatted ? formatted + ' ' + unit : formatted,
                    ...(ref ? { references: ref } : {}) });
                if (def?.type === 'quantitative' && Number.isFinite(value)) {
                    const stats = totals.get(field) ?? { field, min: value, max: value, total: 0 };
                    stats.min = Math.min(stats.min, value);
                    stats.max = Math.max(stats.max, value);
                    stats.total += value;
                    totals.set(field, stats);
                }
            }
            const category = values.find(v => ['categorical', 'ordinal'].includes(fields[v.field]?.type));
            const labelField = options?.labelField ?? category?.field ?? (names.includes(textField) ? textField : null);
            const name = labelField && Object.hasOwn(datum, labelField) ? datum[labelField] : null;
            if (name == null && (rows.size > 1 || !label)) diagnostics.add('Supply a labelField for ' + table + '.');
            const identity = key && datum[key] != null ? ['key', datum[key]] : ['index', index];
            items.push({
                id: JSON.stringify([table, ...identity]), index,
                label: name == null ? (rows.size === 1 && label || 'Row ' + (index + 1)) : String(name),
                selected: selected.has(row), locked: isLocked, values, actions,
            });
        }
        const order = options?.orderBy;
        const sortValue = (/** @type {import('../../types').SemanticItem} */ item) =>
            item.values.find(v => v.field === order)?.value;
        items.sort((a, b) => {
            if (order) {
                const x = sortValue(a), y = sortValue(b);
                if (x < y) return -1;
                if (x > y) return 1;
            }
            return a.index - b.index;
        });
        if (items.length) groups.push({ table, label: options?.label || table, items, summary: [...totals.values()] });
    }
    return {
        actions: declared.filter(a => a.operation === 'perform' && a.available),
        label, description: meta?.description ?? spec.subtitle ?? spec.caption ?? '',
        stage: stages.getStage(), stageLabel: stages.api.getStageLabel(), groups, diagnostics: [...diagnostics],
    };
}
