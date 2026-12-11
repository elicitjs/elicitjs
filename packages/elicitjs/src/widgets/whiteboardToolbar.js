// @ts-check
// whiteboardToolbar.js: the whiteboard's toolbar, a `ui.custom` part pinned under
// the board. Buttons add a sticky, a box or text; swatches choose the colour new
// notes take and recolour the selected ones; a bin removes the selected notes;
// "Tidy up" lets the layout place every note again. Private to the whiteboard.

import * as ui from '../ui/index.js';

/** Icons on the 16 x 16 grid the `ui` layer draws in. */
const ICONS = {
    sticky: 'M3 3h10v6.5L9.5 13H3z M9.5 13V9.5H13',
    box: 'M4.5 3.5h7a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z',
    text: 'M3.5 4h9M8 4v9M6 13h4',
    tidy: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
};
const svg = (/** @type {string} */ d) => `<svg viewBox="0 0 16 16"><path d="${d}"/></svg>`;
/** The ink on a swatch's check, dark on every pastel. */
const INK = '#1f2937';
/** The least space between a new note and any other, in px. */
const CLEAR = 12;
/** Room under the plot the bar sits in, from its foot, in px. */
const FOOT = 6;

/**
 * @typedef {{
 *   state: { color: string },
 *   palette: Record<string, string>,
 *   table: string,
 *   body: string,
 *   sizes: Record<string, { width: number, height: number }>,
 *   add: Record<string, string>,
 *   remove: string,
 *   tidy: string,
 * }} ToolbarOptions
 */

/**
 * The toolbar part, and `add(kind, at?)`, which the menu uses too.
 * @param {import('../types').Chart} chart
 * @param {ToolbarOptions} o
 */
export function toolbar(chart, o) {
    const { state, palette, table, body, sizes } = o;
    const rows = () => {
        const data = /** @type {any} */ (chart.getData());
        return (data && data[table]) || [];
    };
    // The selected notes, by row.
    const selected = () => /** @type {number[]} */ (chart.getSelectionAll().filter((r) => typeof r === 'number'));

    // The free spot nearest the middle of the board for a note this size.
    /** @param {{ width: number, height: number }} size @returns {import('../types').Point} */
    const freeSpot = (size) => {
        const m = chart.metrics();
        const hw = size.width / 2, hh = size.height / 2;
        const boxes = chart.scene({ mark: body }).filter((v) => v.box && v.index != null).map((v) => /** @type {import('../types').Box} */ (v.box));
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
    };

    /**
     * Add a note of `kind` at `at` (inner pixels), else at a free spot, in the
     * current colour, as one undo step. The new note is selected.
     * @param {string} kind @param {import('../types').Point} [at]
     * @returns {number | null} its row, or null when the add was refused
     */
    const add = (kind, at) => {
        const name = o.add[kind];
        if (!name) return null;
        const p = at || freeSpot(sizes[kind] || sizes.sticky);
        const before = rows().length;
        let added = null;
        const end = chart.transaction();
        try {
            chart.control(name).emit({ type: 'commit', x: p.x, y: p.y });
            if (rows().length === before + 1) {
                added = before;
                chart.set('color', state.color, { index: before, table });
            }
        } finally { end(); }
        if (added != null) chart.select(added);
        return added;
    };

    const part = ui.custom((ctx) => {
        const doc = ctx.layer.ownerDocument;
        const bar = doc.createElement('div');
        bar.className = 'elicit-ui-group';
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', 'Whiteboard');
        bar.dataset.whiteboard = 'toolbar';
        // The layer's own tokens, so the bar reads as a menu does.
        bar.style.cssText = 'pointer-events:auto;align-items:center;padding:4px 6px;'
            + 'background:var(--elicit-ui-surface);border:1px solid var(--elicit-ui-border);'
            + 'border-radius:var(--elicit-ui-radius);box-shadow:0 1px 3px var(--elicit-ui-shadow)';
        const rule = () => {
            const el = doc.createElement('span');
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = 'width:1px;height:16px;margin:0 2px;background:var(--elicit-ui-border)';
            return el;
        };

        const adders = [
            ctx.button({ icon: svg(ICONS.sticky), label: 'Add a sticky', onClick: () => add('sticky') }),
            ctx.button({ icon: svg(ICONS.box), label: 'Add a box', onClick: () => add('box') }),
            ctx.button({ icon: svg(ICONS.text), label: 'Add text', onClick: () => add('text') }),
        ];
        adders.forEach((b, i) => { b.dataset.add = ['sticky', 'box', 'text'][i]; });

        // A swatch sets the colour new notes take and recolours the selected notes.
        const swatches = Object.keys(palette).map((name) => {
            const b = ctx.button({
                label: name[0].toUpperCase() + name.slice(1),
                onClick: () => {
                    state.color = name;
                    const picked = selected();
                    if (picked.length) {
                        const end = chart.transaction();
                        try { for (const i of picked) chart.set('color', name, { index: i, table }); } finally { end(); }
                    }
                    update();
                },
            });
            b.dataset.color = name;
            b.style.background = palette[name];
            b.style.color = INK;
            const check = ctx.icon('check');
            b.appendChild(check);
            return b;
        });

        const removeButton = ctx.button({
            icon: 'trash', label: 'Remove the selected notes', tone: 'danger',
            onClick: () => {
                const picked = selected().sort((a, b) => b - a);
                if (!picked.length) return;
                const end = chart.transaction();
                try { for (const i of picked) chart.control(o.remove, i).fire(); } finally { end(); }
                chart.select(null);
            },
        });
        removeButton.dataset.remove = '';

        // Let the layout place every note again, as one undo step.
        const tidyButton = ctx.button({
            icon: svg(ICONS.tidy), label: 'Tidy up',
            onClick: () => { if (rows().length) chart.control(o.tidy, 0).fire(); },
        });
        tidyButton.dataset.tidy = '';

        bar.append(...adders, rule(), ...swatches, rule(), removeButton, tidyButton);

        // The current colour is checked; the bin shows while notes are selected.
        const update = () => {
            if (chart.destroyed) return;
            for (const s of swatches) {
                const on = s.dataset.color === state.color;
                s.setAttribute('aria-pressed', String(on));
                s.style.boxShadow = on ? '0 0 0 2px var(--elicit-ui-accent)' : '';
                const check = /** @type {HTMLElement} */ (s.firstElementChild);
                if (check) check.style.visibility = on ? 'visible' : 'hidden';
            }
            removeButton.hidden = selected().length === 0;
        };
        // Selecting a note shows its colour as the current one.
        const onSelect = () => {
            const first = selected()[0];
            const row = first != null ? rows()[first] : null;
            if (row && palette[row.color]) state.color = row.color;
            update();
        };
        update();

        // Pinned under the middle of the plot.
        const unplace = ctx.place(bar, () => {
            const m = chart.metrics();
            return { x: m.innerWidth / 2, y: m.innerHeight + m.margins.bottom - FOOT };
        }, { at: 'top', offset: 0 });
        const offSelect = chart.on('select', onSelect);
        const offRender = ctx.onRender(update);

        // A click on the empty board clears the selection.
        const host = chart.dom();
        const onClick = (/** @type {Event} */ e) => {
            const ev = /** @type {MouseEvent} */ (e);
            if (ctx.layer.contains(/** @type {Node} */ (ev.target)) || ev.button !== 0) return;
            if (!chart.hit(chart.toInner({ x: ev.clientX, y: ev.clientY }), { reach: 4 })) chart.select(null);
        };
        host.addEventListener('click', onClick);

        return () => {
            host.removeEventListener('click', onClick);
            offSelect();
            offRender();
            unplace();
        };
    });
    return { part, add };
}
