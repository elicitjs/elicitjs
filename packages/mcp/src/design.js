// design.js — how a card asks, checked beside the library's own warnings.
//
// The library warns when a spec is wrong. These checks are about a spec that
// draws but asks badly. Seeds that break the card's own rule, or a card too
// wide for a chat, or a choice widget with nothing to choose, are things to
// fix: the card is not drawn until they are. No words on the card is a note:
// the card draws.

/** Wider than this, a chart scrolls sideways in many chat cards. */
export const CARD_WIDTH = 600;

/** The widgets whose lists default to empty, and the lists. */
const EMPTY_LISTS = { likert: ['options'], multipleChoice: ['options'], matrix: ['questions', 'options'] };
const EXAMPLE = {
    options: '"options": ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]',
    questions: '"questions": ["The first statement", "The second statement"]',
};

const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

/** The fields an edit writes, from the controls `listControls` reports. */
function writtenFields(controls) {
    return [...new Set(controls.map((k) => k.field).filter(Boolean))];
}

/**
 * @param {{ json?: any, spec: any, chart: any, controls: { field?: string }[], card?: boolean }} c
 *   `json` is the spec as written (absent for code), `spec` as compiled. `card`
 *   adds what only matters in a chat card (its width).
 * @returns {{ fix: string[], notes: string[] }}
 */
export function designNotes({ json, spec, chart, controls, card = false }) {
    const fix = [];
    const notes = [];
    const widget = json && json.widget;

    // A choice widget with nothing to choose: the lists default to empty, so it
    // draws only its question.
    if (widget && typeof widget === 'object') {
        for (const key of EMPTY_LISTS[widget.type] || []) {
            if (!Array.isArray(widget[key]) || !widget[key].length) {
                fix.push(`The ${widget.type} widget has no "${key}", so it draws only its question. List them: ${EXAMPLE[key]}.`);
            }
        }
    }
    if (!controls.length) return { fix, notes };

    // Words on the card: what is asked, and how to answer it.
    if (json && !widget) {
        const missing = [!json.title && '`title` (the question)', !json.caption && '`caption` (what to do: drag, click, draw)'].filter(Boolean);
        if (missing.length) notes.push(`The card has no ${missing.join(' or ')}. The person sees the card on its own after the chat scrolls: put the words on it.`);
    }
    // A widget draws its `question`, and that is '' unless it is given.
    if (widget && typeof widget === 'object' && !widget.question && !json.title) {
        notes.push(`The ${widget.type} widget has no "question", so the card asks nothing. The person sees the card on its own after the chat scrolls: put the question on it.`);
    }

    // A sum rule the seeds don't meet: the first drag jumps the other values.
    let rows = null;
    try { rows = chart.getData(); } catch { /* no data */ }
    if (Array.isArray(rows)) {
        const written = writtenFields(controls);
        for (const c of spec.constraints || []) {
            if (!c || typeof c !== 'object' || c.type !== 'maintainSum') continue;
            const total = c.options && c.options.total;
            const field = c.field || (c.options && c.options.field) || (written.length === 1 ? written[0] : null);
            if (typeof total !== 'number' || !field) continue;
            const sum = rows.reduce((s, r) => s + (Number(r[field]) || 0), 0);
            // 'cap' (the default) holds the sum at or under the total, so a card may start below it:
            // bars at zero with points left to give. The other strategies keep the sum at the total.
            const cap = !c.options.strategy || c.options.strategy === 'cap';
            if (cap ? sum > total && !close(sum, total) : !close(sum, total)) {
                fix.push(cap
                    ? `The starting "${field}" values add up to ${+sum.toFixed(6)}, over the ${total} that maintainSum allows: the first drag will be refused or cut. Seed values that add up to ${total} or less.`
                    : `The starting "${field}" values add up to ${+sum.toFixed(6)}, but maintainSum keeps ${total}: the first drag will jump the other values. Seed values that add up to ${total}.`);
            }
        }
    }

    // A chart wider than the card scrolls sideways, which fights a drag.
    const width = Number(spec.width);
    if (card && width > CARD_WIDTH) {
        fix.push(`The card is ${width} px wide. A chat card is often 400 to 700 px wide, and a wider chart scrolls sideways under a drag. Keep "width" at ${CARD_WIDTH} or less.`);
    }
    return { fix, notes };
}
