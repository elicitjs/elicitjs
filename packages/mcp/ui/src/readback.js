// readback.js — what the card tells the model after the person changes the chart.
//
// Plain functions with no DOM, so the tests can run them.

/** The most rows the readback sends whole. */
export const ROWS_LIMIT = 50;

const fmt = (v) => (v instanceof Date ? v.toISOString() : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : JSON.stringify(v));

/** Rows as a list, whether the dataset has one table or several. */
function tables(data) {
    return Array.isArray(data) ? { data } : data || {};
}

/**
 * The key column of each table, from a schema as `getSchema()` returns it: a field
 * map (one table, named `data`), or `{ structure, tables }` whose entries are a
 * field map or `{ role, fields }`.
 * @returns {Record<string, string>} table name -> key field
 */
export function keyFields(schema) {
    const out = {};
    const keyOf = (fields) => Object.keys(fields || {}).find((f) => fields[f] && fields[f].key === true);
    if (!schema) return out;
    if (schema.tables) {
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

function cellChanges(a, b) {
    const cells = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (fmt(a[k]) !== fmt(b[k])) cells.push(`${k} ${fmt(a[k])} → ${fmt(b[k])}`);
    }
    return cells;
}

/**
 * How `now` differs from `start`: changed cells, added rows and removed rows, per table.
 * A table with a key column is matched by key, so removing one row reads as one
 * removal, not as every later row shifting. A table without one is matched by
 * position when its length is unchanged, and by content when rows came or went.
 * @param {any} start @param {any} now
 * @param {Record<string, string>} [keys] table name -> key field (see keyFields)
 * @returns {string[]} one line per change
 */
export function changes(start, now, keys = {}) {
    const out = [];
    const a = tables(start), b = tables(now);
    const many = Object.keys(b).length > 1;
    for (const name of Object.keys(b)) {
        const before = a[name] || [], after = b[name] || [];
        const key = keys[name];
        if (key) {
            const where = (id) => `${many ? name : 'row'} ${fmt(id)}`;
            const old = new Map(before.map((r) => [fmt(r[key]), r]));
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
        const where = (i) => (many ? `${name}[${i}]` : `row ${i}`);
        if (before.length === after.length) {
            for (let i = 0; i < before.length; i++) {
                const cells = cellChanges(before[i], after[i]);
                if (cells.length) out.push(`${where(i)}: ${cells.join(', ')}`);
            }
            continue;
        }
        // Rows came or went: match identical rows, report the rest.
        const left = before.map((r) => JSON.stringify(r));
        const added = [];
        for (const [i, r] of after.entries()) {
            const s = JSON.stringify(r);
            const at = left.indexOf(s);
            if (at >= 0) left[at] = null;
            else added.push([i, s]);
        }
        for (const [i, s] of added) out.push(`${where(i)} added: ${s}`);
        for (const [i, s] of left.entries()) if (s) out.push(`${where(i)} removed: ${s}`);
    }
    return out;
}

/**
 * The text the model reads, and the structured rows beside it.
 * @param {{ start: any, now: any, keys?: Record<string, string>, stage?: number, stageLabel?: string | null, title?: string }} s
 */
export function readback({ start, now, keys, stage, stageLabel, title }) {
    const list = changes(start, now, keys);
    const lines = [
        `The person is answering ${title ? `"${title}"` : 'the ElicitJS card'} on screen.`,
        list.length ? `Changes from the starting rows (${list.length}):` : 'They have not changed anything yet.',
        ...list.slice(0, 40).map((c) => `- ${c}`),
    ];
    if (list.length > 40) lines.push(`- … and ${list.length - 40} more.`);
    if (stage != null) lines.push(`Stage: ${stage}${stageLabel ? ` (${stageLabel})` : ''}.`);
    lines.push('These rows are their answer so far. Use them as it stands; to change it, call ask_with_visual again with a new spec.');
    // All the rows go along only while they are few; past that the changes carry the answer.
    const count = Object.values(tables(now)).reduce((n, rows) => n + rows.length, 0);
    const small = count <= ROWS_LIMIT;
    return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: { ...(small ? { rows: now } : { rowCount: count }), changed: list.length, ...(stage != null ? { stage } : {}) },
    };
}
