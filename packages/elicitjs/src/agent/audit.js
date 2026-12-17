// @ts-check
// audit.js — pre-flight elicitation quality checks: how well a spec asks.
//
// Works both statically on a JSON spec (no DOM required) and on a mounted chart
// (with compiled spec, rows and controls). Used by `validateSpec` and `elicitjs-mcp`.

import { normalizeSchema } from '../core/schema.js';
import { isDiscreteMeasure } from '../core/encoding.js';

/** Wider than this, a chart scrolls sideways in many chat cards. */
export const CARD_WIDTH = 600;

/** Choice widgets whose lists default to empty, and the lists they need.
 *  @type {Record<string, string[]>} */
const EMPTY_LISTS = {
    likert: ['options'],
    multipleChoice: ['options'],
    matrix: ['questions', 'options'],
};

/** @type {Record<string, string>} */
const LIST_EXAMPLE = {
    options: '"options": ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]',
    questions: '"questions": ["The first statement", "The second statement"]',
};

/** @param {number} a @param {number} b */
const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

/**
 * Flatten nested mark arrays (as `compile` and the engine allow).
 * @param {any} list
 * @param {any[]} [out]
 * @returns {any[]}
 */
function flattenMarks(list, out = []) {
    if (!Array.isArray(list)) return out;
    for (const m of list) {
        if (Array.isArray(m)) flattenMarks(m, out);
        else if (m && typeof m === 'object') out.push(m);
    }
    return out;
}

/**
 * Extract editable fields statically from a JSON or compiled spec when `controls`
 * were not supplied by a mounted chart.
 * @param {any} spec
 * @returns {Array<{ field?: string, type?: string, markIndex?: number, channel?: string, when?: any, gesture?: string }>}
 */
function staticEdits(spec) {
    /** @type {Array<{ field?: string, type?: string, markIndex?: number, channel?: string, when?: any, gesture?: string }>} */
    const out = [];
    if (!spec || typeof spec !== 'object') return out;
    const walk = (/** @type {any} */ m, /** @type {number} */ idx) => {
        if (!m || typeof m !== 'object') return;
        for (const [ch, c] of Object.entries(m.channels || {})) {
            if (c && typeof c === 'object' && c.edit) {
                const e = c.edit;
                out.push({
                    field: typeof c.field === 'string' ? c.field : undefined,
                    type: typeof e === 'string' ? e : e.type,
                    markIndex: idx,
                    channel: ch,
                    when: typeof e === 'object' ? e.when : undefined,
                    gesture: typeof e === 'object' ? e.gesture : undefined,
                });
            }
        }
        for (const e of Array.isArray(m.edits) ? m.edits : []) {
            if (!e) continue;
            const chs = Array.isArray(e.channels) ? e.channels : e.channel ? [e.channel] : [];
            if (chs.length) {
                for (const ch of chs) {
                    const c = m.channels && m.channels[ch];
                    const field = typeof c === 'string' ? c : c && typeof c === 'object' ? c.field : undefined;
                    out.push({
                        field: typeof field === 'string' ? field : undefined,
                        type: typeof e === 'string' ? e : e.type,
                        markIndex: idx,
                        channel: ch,
                        when: typeof e === 'object' ? e.when : undefined,
                        gesture: typeof e === 'object' ? e.gesture : undefined,
                    });
                }
            } else {
                out.push({
                    type: typeof e === 'string' ? e : e.type,
                    markIndex: idx,
                    when: typeof e === 'object' ? e.when : undefined,
                    gesture: typeof e === 'object' ? e.gesture : undefined,
                });
            }
        }
        if (Array.isArray(m.parts)) {
            for (const p of m.parts) walk(p, idx);
        }
    };
    const chartSources = Array.isArray(spec.charts) ? spec.charts : [spec];
    for (const cs of chartSources) {
        if (!cs || typeof cs !== 'object') continue;
        flattenMarks(cs.marks).forEach((m, i) => walk(m, i));
        for (const el of Array.isArray(cs.elements) ? cs.elements : []) {
            if (!el || typeof el !== 'object') continue;
            for (const e of [el.edit, ...(Array.isArray(el.edits) ? el.edits : [])].filter(Boolean)) {
                out.push({
                    field: typeof el.field === 'string' ? el.field : undefined,
                    type: typeof e === 'string' ? e : e.type,
                    when: typeof e === 'object' ? e.when : undefined,
                    gesture: typeof e === 'object' ? e.gesture : undefined,
                });
            }
        }
    }
    return out;
}

/**
 * The fields written by controls, deduplicated.
 * @param {Array<{ field?: string }>} controls
 * @returns {string[]}
 */
function writtenFields(controls) {
    /** @type {Set<string>} */
    const set = new Set();
    for (const k of controls) {
        if (k && typeof k.field === 'string' && k.field) set.add(k.field);
    }
    return [...set];
}

/**
 * Normalize a constraint descriptor (compiled or raw JSON) into `{ type, options, field, table }`.
 * @param {any} c
 * @returns {{ type: string, options: Record<string, any>, field?: any, table?: string } | null}
 */
function constraintInfo(c) {
    if (!c || typeof c !== 'object' || typeof c.type !== 'string') return null;
    const opts = c.options && typeof c.options === 'object' ? c.options : c;
    return {
        type: c.type,
        options: opts,
        field: c.field !== undefined ? c.field : opts.field,
        table: typeof c.table === 'string' ? c.table : typeof opts.table === 'string' ? opts.table : undefined,
    };
}

/**
 * Resolve rows for a table from an array or table-map dataset.
 * @param {any} data
 * @param {string | undefined} table
 * @param {string} [primary]
 * @returns {any[] | null}
 */
function rowsForTable(data, table, primary = 'data') {
    if (Array.isArray(data)) return !table || table === primary || table === 'data' ? data : null;
    if (data && typeof data === 'object') {
        const key = table || primary;
        if (Array.isArray(data[key])) return data[key];
    }
    return null;
}

/**
 * @typedef {{
 *   json?: any,
 *   spec?: any,
 *   chart?: any,
 *   data?: any,
 *   controls?: Array<{ field?: string, type?: string, name?: string }>,
 *   card?: boolean,
 *   maxWidth?: number,
 * }} AuditInput
 *
 * @typedef {{ fix: string[], notes: string[] }} AuditResult
 */

/**
 * Pre-flight elicitation quality audit.
 * Reports hard problems in `fix` (seeds breaking rules, oversized chat card,
 * empty choice lists, colliding drag edits) and soft UX guidance in `notes`
 * (missing question/caption, off-grid snap seeds, overlapping points).
 *
 * @param {AuditInput} input
 * @returns {AuditResult}
 */
export function auditSpec({ json, spec, chart, data, controls, card = false, maxWidth = CARD_WIDTH }) {
    /** @type {string[]} */
    const fix = [];
    /** @type {string[]} */
    const notes = [];

    const source = spec || json;
    const widget = json && typeof json === 'object' ? json.widget : undefined;

    // 1. Choice widgets with empty lists draw only a title.
    if (widget && typeof widget === 'object' && typeof widget.type === 'string') {
        for (const key of EMPTY_LISTS[widget.type] || []) {
            if (!Array.isArray(widget[key]) || !widget[key].length) {
                fix.push(`The ${widget.type} widget has no "${key}", so it draws only its question. List them: ${LIST_EXAMPLE[key]}.`);
            }
        }
    }

    const activeControls = Array.isArray(controls)
        ? controls
        : widget
            ? [{ field: '__widget__' }]
            : staticEdits(source);

    const hasEdits = activeControls.length > 0;

    // If a mounted chart explicitly gave `controls: []` (a display-only chart with no edits),
    // skip edit/seed/wording rules just like `design.js` did.
    if (!hasEdits && !widget) {
        return { fix, notes };
    }

    // 2. Words on the card: what is asked, and how to answer it.
    if (json && typeof json === 'object' && !widget) {
        const hasTitle = json.title || (Array.isArray(json.charts) && json.charts.some((/** @type {any} */ c) => c && c.title));
        const hasCaption = json.caption || (Array.isArray(json.charts) && json.charts.some((/** @type {any} */ c) => c && c.caption));
        const missing = [
            !hasTitle && '`title` (the question)',
            !hasCaption && '`caption` (what to do: drag, click, draw)',
        ].filter(Boolean);
        if (missing.length) {
            notes.push(`The card has no ${missing.join(' or ')}. The person sees the card on its own after the chat scrolls: put the words on it.`);
        }
    }
    if (widget && typeof widget === 'object' && !widget.question && !(json && json.title)) {
        notes.push(`The ${widget.type} widget has no "question", so the card asks nothing. The person sees the card on its own after the chat scrolls: put the question on it.`);
    }

    // 3. Gather rows and normalized schema.
    let rows = data;
    if (rows === undefined && chart && typeof chart.getData === 'function') {
        try { rows = chart.getData(); } catch { /* no data */ }
    }
    if (rows === undefined && source && typeof source === 'object') {
        rows = source.data;
    }

    let canonicalSchema = null;
    const rawSchema = source && typeof source === 'object' ? source.schema : undefined;
    if (rawSchema && typeof rawSchema === 'object') {
        try { canonicalSchema = normalizeSchema(rawSchema); } catch { /* invalid schema reported elsewhere */ }
    }
    const primaryTable = (canonicalSchema && canonicalSchema.primary) || 'data';

    // 4. Constraint checks on starting rows.
    const written = writtenFields(activeControls.filter((k) => k.field !== '__widget__'));
    const constraintsList = source && Array.isArray(source.constraints) ? source.constraints : [];

    for (const raw of constraintsList) {
        const c = constraintInfo(raw);
        if (!c) continue;
        const tableRows = rowsForTable(rows, c.table, primaryTable);
        if (!Array.isArray(tableRows) || !tableRows.length) continue;

        if (c.type === 'maintainSum') {
            const total = c.options.total;
            const field = typeof c.field === 'string' ? c.field : (written.length === 1 ? written[0] : null);
            if (typeof total !== 'number' || !field) continue;
            const sum = tableRows.reduce((s, r) => s + (Number(r && r[field]) || 0), 0);
            const cap = !c.options.strategy || c.options.strategy === 'cap';
            if (cap ? sum > total && !close(sum, total) : !close(sum, total)) {
                fix.push(cap
                    ? `The starting "${field}" values add up to ${+sum.toFixed(6)}, over the ${total} that maintainSum allows: the first drag will be refused or cut. Seed values that add up to ${total} or less.`
                    : `The starting "${field}" values add up to ${+sum.toFixed(6)}, but maintainSum keeps ${total}: the first drag will jump the other values. Seed values that add up to ${total}.`);
            }
        } else if (c.type === 'clamp') {
            const fields = Array.isArray(c.field) ? c.field : typeof c.field === 'string' ? [c.field] : written;
            const min = typeof c.options.min === 'number' ? c.options.min : null;
            const max = typeof c.options.max === 'number' ? c.options.max : null;
            for (const f of fields) {
                const bad = [];
                for (let i = 0; i < tableRows.length; i++) {
                    const v = tableRows[i] && tableRows[i][f];
                    if (typeof v !== 'number' || Number.isNaN(v)) continue;
                    if ((min !== null && v < min && !close(v, min)) || (max !== null && v > max && !close(v, max))) {
                        bad.push(`${v} (row ${i})`);
                    }
                }
                if (bad.length) {
                    const range = `[${min ?? '-∞'}, ${max ?? '∞'}]`;
                    notes.push(`Starting "${f}" values outside clamp ${range}: ${bad.slice(0, 4).join(', ')}${bad.length > 4 ? ` (+${bad.length - 4} more)` : ''}.`);
                }
            }
        } else if (c.type === 'ordering') {
            const fields = Array.isArray(c.field) ? c.field : [];
            if (fields.length >= 2) {
                /** @type {number[]} */
                const badRows = [];
                for (let i = 0; i < tableRows.length; i++) {
                    const r = tableRows[i];
                    if (!r || typeof r !== 'object') continue;
                    for (let j = 0; j < fields.length - 1; j++) {
                        const a = r[fields[j]];
                        const b = r[fields[j + 1]];
                        if (typeof a === 'number' && typeof b === 'number' && a > b && !close(a, b)) {
                            badRows.push(i);
                            break;
                        }
                    }
                }
                if (badRows.length) {
                    notes.push(`Starting rows break ordering(${fields.join(' <= ')}): row${badRows.length > 1 ? 's' : ''} ${badRows.slice(0, 5).join(', ')}.`);
                }
            }
        } else if (c.type === 'monotonic') {
            const field = typeof c.field === 'string' ? c.field : (written.length === 1 ? written[0] : null);
            const along = typeof c.options.along === 'string' ? c.options.along : null;
            const dir = c.options.direction === 'down' ? 'down' : 'up';
            if (field && along) {
                const seriesKey = typeof c.options.series === 'string' ? c.options.series : null;
                /** @type {Map<string, any[]>} */
                const groups = new Map();
                for (const r of tableRows) {
                    if (!r || typeof r !== 'object') continue;
                    const g = seriesKey ? String(r[seriesKey] ?? '') : '';
                    const list = groups.get(g) || [];
                    list.push(r);
                    groups.set(g, list);
                }
                let broken = false;
                for (const list of groups.values()) {
                    const sorted = list.slice().sort((a, b) => Number(a[along]) - Number(b[along]));
                    for (let i = 0; i < sorted.length - 1; i++) {
                        const a = sorted[i][field];
                        const b = sorted[i + 1][field];
                        if (typeof a !== 'number' || typeof b !== 'number') continue;
                        if (dir === 'up' ? (a > b && !close(a, b)) : (a < b && !close(a, b))) {
                            broken = true;
                            break;
                        }
                    }
                    if (broken) break;
                }
                if (broken) {
                    notes.push(`Starting "${field}" values are not monotonic ${dir} along "${along}".`);
                }
            }
        } else if (c.type === 'snap') {
            const step = c.options.step;
            const origin = typeof c.options.origin === 'number' ? c.options.origin : 0;
            const fields = Array.isArray(c.field) ? c.field : typeof c.field === 'string' ? [c.field] : written;
            if (typeof step === 'number' && step > 0) {
                for (const f of fields) {
                    const off = tableRows.filter((r) => {
                        const v = r && r[f];
                        if (typeof v !== 'number' || Number.isNaN(v)) return false;
                        const k = Math.round((v - origin) / step);
                        return !close(v, origin + k * step);
                    }).length;
                    if (off > 0) {
                        notes.push(`${off} starting "${f}" value${off > 1 ? 's are' : ' is'} off the snap step (${step}); the first drag will jump to the nearest step.`);
                    }
                }
            }
        }
    }

    // 5. Static schema-domain checks when not using a mounted chart (mounted chart fires [elicit] out-of-domain warnings).
    if (!chart && canonicalSchema && rows != null) {
        for (const [tableName, tableDef] of Object.entries(canonicalSchema.tables || {})) {
            const tableRows = rowsForTable(rows, tableName, primaryTable);
            if (!Array.isArray(tableRows) || !tableRows.length) continue;
            const fields = (tableDef && tableDef.fields) || {};
            for (const [field, fdef] of Object.entries(fields)) {
                if (!fdef || !Array.isArray(fdef.domain) || !fdef.domain.length) continue;
                if (fdef.type === 'quantitative' && fdef.domain.length === 2) {
                    const [d0, d1] = fdef.domain;
                    const lo = typeof d0 === 'number' && typeof d1 === 'number' ? Math.min(d0, d1) : typeof d0 === 'number' ? d0 : null;
                    const hi = typeof d0 === 'number' && typeof d1 === 'number' ? Math.max(d0, d1) : typeof d1 === 'number' ? d1 : null;
                    const out = [];
                    for (let i = 0; i < tableRows.length; i++) {
                        const v = tableRows[i] && tableRows[i][field];
                        if (typeof v !== 'number' || Number.isNaN(v)) continue;
                        if ((lo !== null && v < lo && !close(v, lo)) || (hi !== null && v > hi && !close(v, hi))) {
                            out.push(`${v} (row ${i})`);
                        }
                    }
                    if (out.length) {
                        notes.push(`Starting "${field}" values fall outside schema domain [${d0}, ${d1}]: ${out.slice(0, 4).join(', ')}.`);
                    }
                } else if (isDiscreteMeasure(fdef.type) && !fdef.open) {
                    const allowed = new Set(fdef.domain);
                    const bad = new Set();
                    for (const r of tableRows) {
                        const v = r && r[field];
                        if (v != null && !allowed.has(v)) bad.add(JSON.stringify(v));
                    }
                    if (bad.size) {
                        notes.push(`Starting "${field}" values not in schema domain: ${[...bad].slice(0, 4).join(', ')} (add them to domain or set open: true).`);
                    }
                }
            }
        }
    }

    // 6. Overlapping initial handles for draggable point marks with no layout.
    if (!widget && source && typeof source === 'object') {
        const chartList = Array.isArray(source.charts) ? source.charts : [source];
        const pointMarks = new Set(['point']);
        for (const cs of chartList) {
            if (!cs || typeof cs !== 'object' || (Array.isArray(cs.layout) && cs.layout.length)) continue;
            const marks = flattenMarks(cs.marks);
            for (const m of marks) {
                if (!m || !pointMarks.has(m.type) || !m.channels) continue;
                const xCh = m.channels.x;
                const yCh = m.channels.y;
                const xf = typeof xCh === 'string' ? xCh : xCh && xCh.field;
                const yf = typeof yCh === 'string' ? yCh : yCh && yCh.field;
                if (typeof xf !== 'string' || typeof yf !== 'string') continue;
                const tableRows = rowsForTable(rows, m.table, primaryTable);
                if (!Array.isArray(tableRows) || tableRows.length < 2) continue;
                /** @type {Set<string>} */
                const coords = new Set();
                let dupes = 0;
                for (const r of tableRows) {
                    if (!r || r[xf] == null || r[yf] == null) continue;
                    const key = `${r[xf]}\0${r[yf]}`;
                    if (coords.has(key)) dupes += 1;
                    else coords.add(key);
                }
                if (dupes > 0) {
                    notes.push(`${dupes} point row${dupes > 1 ? 's share' : ' shares'} identical starting (${xf}, ${yf}) coordinates, so handles stack on top of each other. Spread the seeds or add a layout (such as dodge).`);
                }
            }
        }
    }

    // 7. Chat card width check.
    if (card && source && typeof source === 'object') {
        const checkWidth = (/** @type {any} */ w, /** @type {string} */ label) => {
            const width = Number(w);
            if (Number.isFinite(width) && width > maxWidth) {
                fix.push(`${label} is ${width} px wide. A chat card is often 400 to 700 px wide, and a wider chart scrolls sideways under a drag. Keep "width" at ${maxWidth} or less.`);
            }
        };
        if (Array.isArray(source.charts)) {
            source.charts.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
                if (c && typeof c === 'object') checkWidth(c.width, c.id ? `Chart "${c.id}"` : `Chart charts[${i}]`);
            });
        } else {
            checkWidth(source.width, 'The card');
        }
    }

    return { fix, notes };
}
