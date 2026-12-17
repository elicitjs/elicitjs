// @ts-check
// readback.js — semantic diffs and agent readback summaries for elicited rows.
//
// Plain functions with no DOM, usable in MCP cards, React/web apps, and Node.

/** The most rows the readback sends whole. */
export const ROWS_LIMIT = 50;

/** @param {any} v @returns {string} */
const fmt = (v) => (v instanceof Date ? v.toISOString() : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : JSON.stringify(v));

/** Rows as a map of table name -> rows, whether the dataset has one table or several.
 *  @param {any} data @returns {Record<string, any[]>} */
function tables(data) {
    return Array.isArray(data) ? { data } : (data && typeof data === 'object' ? data : {});
}

/**
 * The key column of each table, from a schema as `getSchema()` returns it: a field
 * map (one table, named `data`), or `{ structure, tables }` whose entries are a
 * field map or `{ role, fields }`.
 * @param {any} schema
 * @returns {Record<string, string>} table name -> key field
 */
export function keyFields(schema) {
    /** @type {Record<string, string>} */
    const out = {};
    /** @param {any} fields */
    const keyOf = (fields) => Object.keys(fields || {}).find((f) => fields[f] && fields[f].key === true);
    if (!schema || typeof schema !== 'object') return out;
    if (schema.tables && typeof schema.tables === 'object') {
        for (const [name, t] of Object.entries(schema.tables)) {
            const k = keyOf(t && t.fields && typeof t.fields === 'object' ? t.fields : t);
            if (k) out[name] = k;
        }
    } else {
        const k = keyOf(schema);
        if (k) out.data = k;
    }
    return out;
}

/** @param {Record<string, any>} a @param {Record<string, any>} b @returns {string[]} */
function cellChanges(a, b) {
    /** @type {string[]} */
    const cells = [];
    for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
        if (fmt(a && a[k]) !== fmt(b && b[k])) cells.push(`${k} ${fmt(a && a[k])} → ${fmt(b && b[k])}`);
    }
    return cells;
}

/**
 * How `now` differs from `start`: changed cells, added rows and removed rows, per table.
 * A table with a key column is matched by key, so removing one row reads as one
 * removal, not as every later row shifting. A table without one is matched by
 * position when its length is unchanged, and by content when rows came or went.
 * @param {any} start
 * @param {any} now
 * @param {Record<string, string>} [keys] table name -> key field (see keyFields)
 * @returns {string[]} one line per change
 */
export function changes(start, now, keys = {}) {
    /** @type {string[]} */
    const out = [];
    const a = tables(start);
    const b = tables(now);
    const many = Object.keys(b).length > 1;
    for (const name of Object.keys(b)) {
        const before = Array.isArray(a[name]) ? a[name] : [];
        const after = Array.isArray(b[name]) ? b[name] : [];
        const key = keys[name];
        if (key) {
            /** @param {any} id */
            const where = (id) => `${many ? name : 'row'} ${fmt(id)}`;
            const old = new Map(before.map((r) => [fmt(r[key]), r]));
            /** @type {Set<string>} */
            const seen = new Set();
            for (const r of after) {
                const id = fmt(r[key]);
                seen.add(id);
                const prev = old.get(id);
                if (!prev) out.push(`${where(r[key])} added: ${JSON.stringify(r)}`);
                else {
                    const cells = cellChanges(prev, r);
                    if (cells.length) out.push(`${where(r[key])}: ${cells.join(', ')}`);
                }
            }
            for (const r of before) if (!seen.has(fmt(r[key]))) out.push(`${where(r[key])} removed: ${JSON.stringify(r)}`);
            continue;
        }
        /** @param {number} i */
        const where = (i) => (many ? `${name}[${i}]` : `row ${i}`);
        if (before.length === after.length) {
            for (let i = 0; i < before.length; i++) {
                const cells = cellChanges(before[i], after[i]);
                if (cells.length) out.push(`${where(i)}: ${cells.join(', ')}`);
            }
            continue;
        }
        // Rows came or went: match identical rows, report the rest.
        /** @type {Array<string | null>} */
        const left = before.map((r) => JSON.stringify(r));
        /** @type {Array<[number, string]>} */
        const added = [];
        for (let i = 0; i < after.length; i++) {
            const s = JSON.stringify(after[i]);
            const at = left.indexOf(s);
            if (at >= 0) left[at] = null;
            else added.push([i, s]);
        }
        for (const [i, s] of added) out.push(`${where(i)} added: ${s}`);
        for (let i = 0; i < left.length; i++) if (left[i]) out.push(`${where(i)} removed: ${left[i]}`);
    }
    return out;
}

/** The most rows named one by one as still at their starting values. */
const UNCHANGED_LIMIT = 12;

/**
 * The rows of a one-table dataset that still hold their starting values: the
 * values the person has not moved, which are a seed, not an answer. Rows are
 * matched by key, or by position while none came or went. When `touched` (from
 * `chart.getTouched()`) is supplied, any row explicitly modified by the person
 * is excluded even if its final value equals the seed.
 * Several tables (a diagram) report nothing: an untouched node is not a missing answer.
 * @param {any} start
 * @param {any} now
 * @param {Record<string, string>} [keys]
 * @param {Array<{ table: string, index: number, key?: any, actor?: string }>} [touched]
 * @returns {string[] | null} row names, or null when this can't be told
 */
export function unchanged(start, now, keys = {}, touched) {
    if (!Array.isArray(start) || !Array.isArray(now)) return null;
    const key = keys.data;
    /** @param {any} a @param {any} b */
    const same = (a, b) => !cellChanges(a, b).length;
    /** @type {Set<string>} */
    const touchedKeys = new Set();
    /** @type {Set<number>} */
    const touchedIndices = new Set();
    if (Array.isArray(touched)) {
        for (const t of touched) {
            if (!t || (t.actor && t.actor !== 'person')) continue;
            if (t.key !== undefined) touchedKeys.add(fmt(t.key));
            if (typeof t.index === 'number') touchedIndices.add(t.index);
        }
    }
    if (key) {
        const old = new Map(start.map((r) => [fmt(r[key]), r]));
        return now
            .filter((r) => {
                const k = fmt(r[key]);
                return !touchedKeys.has(k) && old.has(k) && same(old.get(k), r);
            })
            .map((r) => `row ${fmt(r[key])}`);
    }
    if (start.length !== now.length) return null;
    return now.flatMap((r, i) => (!touchedIndices.has(i) && same(start[i], r) ? [`row ${i}`] : []));
}

/** The most rows the Submit message names one by one. */
const ANSWER_LIMIT = 12;

/**
 * @typedef {{
 *   now: any,
 *   keys?: Record<string, string>,
 *   fields?: string[],
 *   title?: string | null,
 *   chartId?: string | null,
 * }} AnswerTextOptions
 */

/**
 * The message Submit sends as the person: their answer in a line they would
 * write. Names each row's value while the card is one small table and the
 * fields its edits write are known; otherwise says only that they answered.
 * The chart's id goes with it, so the model can read the chart itself.
 * @param {AnswerTextOptions} s
 * @returns {string}
 */
export function answerText({ now, keys = {}, fields = [], title, chartId = null }) {
    const on = `${title ? ` to "${title}"` : ' on the chart'}${chartId ? ` (chart ${chartId})` : ''}`;
    const rows = Array.isArray(now) ? now : null;
    const known = fields.length
        ? fields
        : [...new Set((rows || []).flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))].filter((f) => f !== keys.data);
    const written = known.filter((f) => rows && rows.some((r) => r && f in r));
    if (!rows || !rows.length || rows.length > ANSWER_LIMIT || !written.length) return `I've submitted my answer${on}.`;
    /** @param {any} v */
    const value = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : Array.isArray(v) ? v.join(', ') : String(v));
    /** @param {Record<string, any>} r */
    const labelOf = (r) => {
        if (keys.data && r[keys.data] != null) return String(r[keys.data]);
        const k = Object.keys(r).find((f) => !written.includes(f) && typeof r[f] === 'string');
        return k ? r[k] : null;
    };
    const parts = rows.map((r) => {
        const vals = written.filter((f) => r[f] != null).map((f) => (written.length > 1 ? `${f} ${value(r[f])}` : value(r[f])));
        const label = labelOf(r);
        const v = written.length > 1 ? `(${vals.join(', ')})` : (vals[0] ?? '–');
        return label != null && rows.length > 1 ? `${label} ${v}` : v;
    });
    return `My answer${on}: ${parts.join('; ')}.`;
}

/**
 * @typedef {{
 *   start: any,
 *   now: any,
 *   keys?: Record<string, string>,
 *   touched?: Array<{ table: string, index: number, key?: any, fields?: string[], actor?: string }>,
 *   stage?: number | null,
 *   stageLabel?: string | null,
 *   title?: string | null,
 *   specId?: string | null,
 *   chartId?: string | null,
 *   synced?: boolean,
 *   library?: string | null,
 *   submitted?: boolean,
 * }} ReadbackOptions
 *
 * @typedef {{
 *   content: Array<{ type: 'text', text: string }>,
 *   structuredContent: Record<string, any>,
 * }} ReadbackPayload
 */

/**
 * The text the model reads, and the structured rows beside it.
 * @param {ReadbackOptions} s
 * @returns {ReadbackPayload}
 */
export function readback({ start, now, keys, touched, stage, stageLabel, title, specId, chartId = null, synced = true, library, submitted = false }) {
    const list = changes(start, now, keys);
    const ids = [chartId && `chart ${chartId}`, specId && `specId ${specId}`].filter(Boolean).join(', ');
    const card = `${title ? `"${title}"` : 'the ElicitJS card'}${ids ? ` (${ids})` : ''}`;
    const lines = [
        submitted ? `The person pressed Submit on ${card}: this is their answer.` : `The person is answering ${card} on screen.`,
        list.length ? `Changes from the starting rows (${list.length}):` : submitted ? 'They kept the starting rows as they were.' : 'They have not changed anything yet.',
        ...list.slice(0, 40).map((c) => `- ${c}`),
    ];
    if (list.length > 40) lines.push(`- … and ${list.length - 40} more.`);
    const still = (list.length || (Array.isArray(touched) && touched.length)) ? unchanged(start, now, keys, touched) : null;
    if (still && still.length) {
        const named = still.length <= UNCHANGED_LIMIT ? `: ${still.join(', ')}` : '';
        lines.push(`Still at their starting values (${still.length} of ${now.length} rows)${named}. ${submitted ? 'They submitted these as your seed had them.' : 'A value they have not moved is your seed, not their answer.'}`);
    }
    if (stage != null) lines.push(`Stage: ${stage}${stageLabel ? ` (${stageLabel})` : ''}.`);
    lines.push(chartId && synced
        ? `These rows are their answer${submitted ? '' : ' so far'}. read_chart("${chartId}") gives the chart as it is now, and update_chart changes it.`
        : chartId
            ? `These rows are their answer${submitted ? '' : ' so far'}, newer than what read_chart("${chartId}") returns: this card can't reach the server here. Answer from these rows, and write them with update_chart before you change the chart.`
            : `These rows are their answer${submitted ? '' : ' so far'}. Another ask_with_visual call draws a new card from its spec, so write these rows into it (its data, or a widget's value) to keep what they did.`);
    const count = Object.values(tables(now)).reduce((n, rows) => n + (Array.isArray(rows) ? rows.length : 0), 0);
    const small = count <= ROWS_LIMIT;
    return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: {
            ...(small ? { rows: now } : { rowCount: count }),
            changed: list.length,
            ...(still ? { unchanged: still.length } : {}),
            ...(stage != null ? { stage } : {}),
            ...(submitted ? { submitted: true } : {}),
            ...(specId ? { specId } : {}),
            ...(chartId ? { chartId } : {}),
            ...(library ? { library } : {}),
        },
    };
}
