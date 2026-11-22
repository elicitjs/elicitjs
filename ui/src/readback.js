// readback.js — what the card tells the model after the person changes the chart.
//
// Plain functions with no DOM, so the tests can run them.

const fmt = (v) => (v instanceof Date ? v.toISOString() : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : JSON.stringify(v));

/** Rows as a list, whether the dataset has one table or several. */
function tables(data) {
    return Array.isArray(data) ? { data } : data || {};
}

/**
 * How `now` differs from `start`: changed cells, added rows and removed rows, per table.
 * @returns {string[]} one line per change
 */
export function changes(start, now) {
    const out = [];
    const a = tables(start), b = tables(now);
    const many = Object.keys(b).length > 1;
    for (const name of Object.keys(b)) {
        const before = a[name] || [], after = b[name] || [];
        const where = (i) => (many ? `${name}[${i}]` : `row ${i}`);
        for (let i = 0; i < Math.min(before.length, after.length); i++) {
            const cells = [];
            for (const k of new Set([...Object.keys(before[i]), ...Object.keys(after[i])])) {
                if (fmt(before[i][k]) !== fmt(after[i][k])) cells.push(`${k} ${fmt(before[i][k])} → ${fmt(after[i][k])}`);
            }
            if (cells.length) out.push(`${where(i)}: ${cells.join(', ')}`);
        }
        for (let i = before.length; i < after.length; i++) out.push(`${where(i)} added: ${JSON.stringify(after[i])}`);
        for (let i = after.length; i < before.length; i++) out.push(`${where(i)} removed: ${JSON.stringify(before[i])}`);
    }
    return out;
}

/**
 * The text the model reads, and the structured rows beside it.
 * @param {{ start: any, now: any, stage?: number, stageLabel?: string | null, title?: string }} s
 */
export function readback({ start, now, stage, stageLabel, title }) {
    const list = changes(start, now);
    const lines = [
        `The person is answering the ElicitJS chart${title ? ` "${title}"` : ''} on screen.`,
        list.length ? `Changes from the starting rows (${list.length}):` : 'They have not changed anything yet.',
        ...list.slice(0, 40).map((c) => `- ${c}`),
    ];
    if (list.length > 40) lines.push(`- … and ${list.length - 40} more; the rows are in structuredContent.`);
    if (stage != null) lines.push(`Stage: ${stage}${stageLabel ? ` (${stageLabel})` : ''}.`);
    lines.push('These rows are their answer so far. Use them as it stands; to change the chart, call show again with a new spec.');
    return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: { rows: now, changed: list.length, ...(stage != null ? { stage } : {}) },
    };
}
