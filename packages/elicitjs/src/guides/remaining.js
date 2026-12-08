// @ts-check
import { GUIDE_OPTIONS } from '../vocabulary.js';
// guides.remaining: how much of a budget is still unallocated.
//
//   guides.remaining({ field: 'y', total: 100 })
//   guides.remaining({ field: 'tokens', total: 20, unit: 'token' })
//
// With no `total`, the target is read from the chart's `maintainSum` constraint.

import { resolveGuideOptions, warnUnknownGuideOptions, guideLabelSize } from './shared.js';
import { resolveFormat } from '../core/format.js';
import { warn } from '../core/dev.js';
import { collectEdits, resolveChannels } from '../edit/route.js';

/**
 * The `maintainSum` constraint a guide reads its total from: the first with a
 * numeric `total` that names `field`, or names none. With no `field`, the first.
 * @param {any[]} constraints
 * @param {string | undefined} field
 * @returns {any | null}
 */
function sumConstraint(constraints, field) {
    for (const c of constraints || []) {
        // A constraint descriptor carries `type`, `options` and `field`.
        const spec = /** @type {any} */ (c);
        if (!spec || spec.type !== 'maintainSum') continue;
        if (spec.field != null && field != null && spec.field !== field) continue;
        if (typeof (spec.options && spec.options.total) === 'number') return spec;
    }
    return null;
}

/**
 * The quantitative columns the chart's edits write: what a `maintainSum` with
 * no `field` sums.
 * @param {any} ctx
 * @returns {string[]}
 */
function editedColumns(ctx) {
    const schema = (ctx && ctx.scales && ctx.scales.schema) || {};
    /** @type {string[]} */
    const out = [];
    for (const f of (ctx && ctx.features) || []) {
        if (!f || (f.views && f.views !== 'data')) continue;
        for (const e of collectEdits(f)) {
            for (const ch of resolveChannels(e.channels, f.channels || {}, ctx.scales || {}, f)) {
                const type = schema[ch.field] && schema[ch.field].type;
                if (type === 'quantitative' && !out.includes(ch.field)) out.push(ch.field);
            }
        }
    }
    return out;
}

// `format` and `label` are functions of the number, not of the chart context.
const KEEP = ['format', 'label'];

/**
 * A read-only statement of what is left to allocate. Each option may be a
 * literal or a function of the chart context, except `format` and `label`,
 * which are functions of the number.
 *   field    the column being allocated (default: the `maintainSum` constraint's
 *            field, else the one column the edits write, else 'y')
 *   total    the target sum; omitted, it is read from a `maintainSum` constraint
 *   unit     singular noun for the countable phrasing ('token' -> "3 tokens left")
 *   format   a d3 specifier or a formatter for the number
 *   anchor   'top-right' (default) | 'top-left' | 'bottom-right' | 'bottom-left'
 *   label    override the whole string: (remaining, used, total) => string
 * @param {{ field?: any, total?: any, unit?: any, format?: any, anchor?: any,
 *   label?: any, fill?: any, fontSize?: any }} [options]
 * @returns {import('../types').Guide}
 */
export function remaining(options = {}) {
    warnUnknownGuideOptions('remaining', options, GUIDE_OPTIONS.remaining);
    return {
        views: 'state',
        type: 'remaining',
        build: (rows, _scales, width, height, ctx) => {
            const t = ctx?.theme?.guide?.rule || {};
            // `format` and `label` take the number, not the context.
            const { format, label } = options;
            const {
                field: fieldOpt,
                total,
                unit,
                anchor = 'top-right',
                fill = t.stroke || '#64748b',
                fontSize = guideLabelSize(ctx?.theme),
            } = resolveGuideOptions(options, ctx, KEEP);

            const data = rows || [];
            const rule = sumConstraint(ctx?.constraints || [], fieldOpt);
            const target = typeof total === 'number' ? total : (rule ? rule.options.total : null);
            if (target == null) {
                warn('missing-option', 'remaining:total', 'guides.remaining() found no total, so it draws nothing. Pass ' +
                    '`total`, or declare constraints.maintainSum({ total }) on the dataset' +
                    (fieldOpt != null ? ` for "${fieldOpt}".` : '.'), { at: 'total' });
                return [];
            }

            // The column: stated, else the constraint's, else the one the edits write.
            let field = fieldOpt;
            if (field == null && rule && rule.field != null) field = rule.field;
            if (field == null) {
                const edited = editedColumns(ctx);
                field = edited.length === 1 ? edited[0] : 'y';
            }
            const column = ctx?.scales?.schema?.[field];
            const numeric = (column && column.type === 'quantitative')
                || !data.length || data.some((d) => d && typeof d[field] === 'number');
            if (!numeric) {
                warn('unknown-column', `remaining:field:${field}`, `guides.remaining(): "${field}" is not a numeric column of the ` +
                    'chart\'s rows, so there is nothing to sum and it draws nothing. Name the column: ' +
                    'guides.remaining({ field: "…" }).', { at: 'field' });
                return [];
            }

            // Context rows are not part of the answer, so not of the sum.
            const used = data.reduce((sum, d) => {
                if (ctx?.isContext && ctx.isContext(d)) return sum;
                const v = d && d[field];
                return sum + (typeof v === 'number' && Number.isFinite(v) ? v : 0);
            }, 0);
            const left = target - used;

            // `format` is a function or a d3-format specifier; the default rounds
            // to two decimals.
            const fmt = format != null
                ? resolveFormat(format)
                : (/** @type {number} */ v) => {
                    const rounded = Math.round(v * 100) / 100;
                    return String(rounded);
                };

            let text;
            if (typeof label === 'function') {
                text = String(label(left, used, target));
            } else if (unit) {
                // `unit` is a noun, or a [singular, plural] pair for an irregular plural.
                const shown = fmt(left);
                const one = shown === '1' || shown === '1.0' || Math.abs(left - 1) < 1e-9;
                const [singular, plural] = Array.isArray(unit)
                    ? [unit[0], unit[1] != null ? unit[1] : unit[0]]
                    : [unit, /^[%°]|^[^a-zA-Z]+$/.test(String(unit)) ? unit : `${unit}s`];
                text = `${shown} ${one ? singular : plural} left`;
            } else {
                text = `${fmt(left)} of ${fmt(target)} left`;
            }

            const right = anchor.endsWith('right');
            const top = anchor.startsWith('top');
            return [{
                type: 'text',
                x: right ? width - 4 : 4,
                y: top ? 12 : height - 6,
                text,
                fill,
                fontSize,
                textAnchor: right ? 'end' : 'start',
                // The engine also tags guide nodes pointer-transparent; this keeps
                // the node correct on its own.
                pointerEvents: 'none',
                guide: true,
            }];
        },
    };
}
