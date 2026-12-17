// @ts-check
// addBar.js: a board's "Add" buttons, a `ui.custom` part pinned under the plot.
// A click or a tap adds a node at a free spot near the middle of the board,
// selects it and opens its name for typing. Private to the board widgets; the
// whiteboard's toolbar shares `freeSpot`.

import * as ui from '../ui/index.js';

/** Room under the plot the bar sits in, in px. Boards that show the bar take it as their bottom margin. */
export const ADD_BAR = 48;
/** The least space between a new node and any other, in px. */
const CLEAR = 12;
/** Room under the plot the bar sits in, from its foot, in px. */
const FOOT = 6;

/**
 * The free spot nearest the middle of the plot for a box this size, in inner
 * pixels, clear of every box given; the middle when there is none.
 * @param {import('../types').Chart} chart
 * @param {import('../types').Box[]} boxes
 * @param {{ width: number, height: number }} size
 * @returns {import('../types').Point}
 */
export function freeSpot(chart, boxes, size) {
    const m = chart.metrics();
    const hw = size.width / 2, hh = size.height / 2;
    const clear = (/** @type {import('../types').Point} */ p) => boxes.every((b) => p.x + hw + CLEAR <= b.x || b.x + b.width + CLEAR <= p.x - hw
        || p.y + hh + CLEAR <= b.y || b.y + b.height + CLEAR <= p.y - hh);
    const mid = { x: m.innerWidth / 2, y: m.innerHeight / 2 };
    /** @type {import('../types').Point[]} */
    const spots = [];
    for (let x = hw; x <= m.innerWidth - hw; x += 16) {
        for (let y = hh; y <= m.innerHeight - hh; y += 16) spots.push({ x, y });
    }
    spots.sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
    return spots.find(clear) || mid;
}

/**
 * The largest piece drawn for each row of a table: the row's box.
 * @param {import('../types').Chart} chart @param {string} table
 * @returns {Map<number, import('../types').SceneView>}
 */
function bodies(chart, table) {
    /** @type {Map<number, import('../types').SceneView>} */
    const out = new Map();
    const area = (/** @type {import('../types').SceneView} */ v) => (v.box ? v.box.width * v.box.height : 0);
    for (const v of chart.scene({ table })) {
        if (v.index == null || v.channel != null || !v.box) continue;
        const was = out.get(v.index);
        if (!was || area(v) > area(was)) out.set(v.index, v);
    }
    return out;
}

/**
 * Open the inline editor on a row's box, as a double-click on the box does.
 * Nothing happens when the box is not on screen.
 * @param {import('../types').Chart} chart @param {string} table @param {number} index
 */
function rename(chart, table, index) {
    if (chart.destroyed) return;
    const body = bodies(chart, table).get(index);
    if (!body || !body.center) return;
    const at = chart.toClient(body.center);
    const host = chart.dom();
    const doc = host.ownerDocument;
    // The box itself, under whatever sits on it there (a port's touch target).
    const stack = typeof doc.elementsFromPoint === 'function' ? doc.elementsFromPoint(at.x, at.y) : [];
    const el = stack.find((e) => host.contains(e) && e.tagName.toLowerCase() === body.type);
    if (!el) return;
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, view: doc.defaultView }));
}

/**
 * The bar: one button for each item, each with its label written out.
 * @param {import('../types').Chart} chart
 * @param {{ table: string, label: string, size: { width: number, height: number },
 *   items: { label: string, edit: string }[] }} o
 *   `table`: the nodes table the buttons add to; `size`: a new node's size, used
 *   until the board has a node to measure
 * @returns {import('../types').UiPart}
 */
export function addBar(chart, o) {
    const { table, items } = o;
    const rows = () => {
        const data = /** @type {any} */ (chart.getData());
        return (data && data[table]) || [];
    };

    /**
     * Add a node with `edit` at a free spot, as one undo step, then select it and
     * open its name.
     * @param {string} edit
     */
    const add = (edit) => {
        const drawn = [...bodies(chart, table).values()];
        const boxes = drawn.map((v) => /** @type {import('../types').Box} */ (v.box));
        // A new node takes the size of the widest one there.
        const size = boxes.length
            ? { width: Math.max(...boxes.map((b) => b.width)), height: Math.max(...boxes.map((b) => b.height)) }
            : o.size;
        const p = freeSpot(chart, boxes, size);
        const before = rows().length;
        const end = chart.transaction();
        try {
            chart.control(edit).emit({ type: 'commit', x: p.x, y: p.y });
        } finally { end(); }
        if (rows().length !== before + 1) return;
        chart.select(before);
        rename(chart, table, before);
    };

    return ui.custom((ctx) => {
        const doc = ctx.layer.ownerDocument;
        const bar = doc.createElement('div');
        bar.className = 'elicit-ui-group';
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', o.label);
        bar.dataset.addBar = '';
        bar.style.cssText = 'pointer-events:auto;align-items:center';
        for (const item of items) {
            const b = ctx.button({ icon: 'plus', label: item.label, onClick: () => add(item.edit) });
            b.dataset.add = item.edit;
            // A pill with its words, so the button says what it adds.
            b.style.cssText = 'width:auto;border-radius:999px;padding:0 10px 0 6px;display:flex;align-items:center;gap:4px;font:inherit;white-space:nowrap';
            const icon = /** @type {HTMLElement | null} */ (b.firstElementChild);
            if (icon) icon.style.cssText = 'width:14px;height:14px';
            b.appendChild(doc.createTextNode(item.label));
            bar.appendChild(b);
        }
        // Pinned under the middle of the plot.
        return ctx.place(bar, () => {
            const m = chart.metrics();
            return { x: m.innerWidth / 2, y: m.innerHeight + m.margins.bottom - FOOT };
        }, { at: 'top', offset: 0 });
    });
}
