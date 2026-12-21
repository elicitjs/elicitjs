// @ts-check
import { button as makeButton, menu as openMenu } from './dom.js';
import { iconElement } from './icons.js';
import { position, hostScale, PLACEMENTS } from './place.js';
import { guarded, warnUnknownNested, UI_NESTED } from './guard.js';
import { warn } from '../core/dev.js';
import { watchPointer, dragOn, capturePress } from './pointer.js';

/**
 * What a part's `mount(ctx)` is handed: the chart, the layer, and helpers that
 * clean up after themselves when the layer detaches.
 *
 * @param {import('../types').Chart} chart
 * @param {HTMLElement} layer
 * @returns {{ ctx: import('../types').UiContext, dispose: () => void }}
 */
export function createContext(chart, layer) {
    const doc = layer.ownerDocument;
    /** @type {Set<() => void>} */
    const cleanups = new Set();
    /** @param {() => void} off @returns {() => void} */
    const track = (off) => {
        const once = () => { if (cleanups.delete(once)) off(); };
        cleanups.add(once);
        return once;
    };

    /** @type {{ close: () => void } | null} */
    let menuOpen = null;
    // Every live placement, so `refresh` and `render` run them in one batched pass.
    /** @type {Set<(frame: { host: DOMRect, k: { x: number, y: number } } | null) => void>} */
    const placements = new Set();
    const runPlacements = () => {
        if (!placements.size) return;
        const hostEl = chart.dom();
        const host = hostEl.getBoundingClientRect();
        const frame = { host, k: hostScale(hostEl, host) };
        for (const update of [...placements]) update(frame);
    };
    track(chart.on('render', runPlacements));

    /** @type {import('../types').UiContext} */
    const ctx = {
        chart,
        layer,
        // Keep `el` at an anchor: a point, a view, or a function read on every
        // render. A view is looked up again each frame, so it follows its row.
        // `placement` may be a function too, read with the anchor.
        place(el, anchor, placement) {
            if (el.parentNode !== layer) layer.appendChild(el);
            const read = () => {
                if (typeof anchor === 'function') return anchor();
                if (anchor && typeof anchor === 'object' && 'mark' in anchor) {
                    const v = /** @type {import('../types').SceneView} */ (anchor);
                    if (v.index == null) return v;
                    return chart.scene({
                        mark: v.mark, index: v.index,
                        ...(v.channel != null ? { channel: v.channel } : {}),
                        ...(v.side != null ? { side: v.side } : {}),
                    }).find((s) => s.type === v.type) || null;
                }
                return anchor;
            };
            // A placement is checked once: the first one that states anything.
            let checked = false;
            const placed = () => {
                const p = typeof placement === 'function' ? placement() : placement;
                if (!checked && p && typeof p === 'object') {
                    for (const _ in p) { checked = true; break; }
                    if (checked) checkPlacement(p);
                }
                return p;
            };
            // A throwing anchor or placement hides the element, like an anchor that is gone.
            /** @param {{ host: DOMRect, k: { x: number, y: number } } | null} [frame] */
            const update = (frame = null) => {
                const done = guarded('a ctx.place anchor or placement', () => position(chart, el, read(), placed(), frame));
                if (done === undefined) el.hidden = true;
            };
            update();
            placements.add(update);
            return track(() => { placements.delete(update); el.remove(); });
        },
        // Re-run every placement now: after a part changes what it is anchored to.
        refresh() { runPlacements(); },
        button: (options) => {
            warnUnknownNested('ctx.button', 'ctx.button', options, UI_NESTED.button);
            return makeButton(doc, options);
        },
        icon: (icon) => iconElement(doc, icon),
        // One menu at a time. `at` is in inner chart pixels.
        menu(items, at) {
            if (Array.isArray(items)) for (const item of items) warnUnknownNested('ctx.menu item', 'Menu item', item, UI_NESTED.menuItem);
            if (menuOpen) menuOpen.close();
            const page = chart.toClient(at);
            const host = layer.getBoundingClientRect();
            const m = openMenu(layer, items, { x: page.x - host.left, y: page.y - host.top }, {
                onClose: () => { if (menuOpen === handle) menuOpen = null; },
            });
            const handle = { close: m.close, element: m.element };
            menuOpen = handle;
            return handle;
        },
        onRender: (cb) => track(chart.on('render', () => { guarded('a ctx.onRender callback', cb); })),
        onPointer: (cb) => track(watchPointer(chart, cb)),
        drag: (el, handlers) => {
            warnUnknownNested('ctx.drag handlers', 'Drag handler', handlers, UI_NESTED.drag);
            return track(dragOn(chart, el, handlers));
        },
        capture: (handlers) => {
            warnUnknownNested('ctx.capture handlers', 'Capture handler', handlers, UI_NESTED.capture);
            return track(capturePress(chart, handlers));
        },
    };

    const dispose = () => {
        if (menuOpen) menuOpen.close();
        for (const off of [...cleanups]) off();
    };
    return { ctx, dispose };
}

/**
 * Warn about a placement key `position` does not read, or an `at` it does not know
 * (it sits at the centre).
 * @param {any} p
 */
function checkPlacement(p) {
    warnUnknownNested('ctx.place placement', 'Placement', p, UI_NESTED.placement);
    if (p.at !== undefined && !PLACEMENTS.includes(p.at)) {
        warn('invalid-value', `ui:place:at:${JSON.stringify(p.at)}`,
            `ctx.place(el, anchor, { at }) is one of ${PLACEMENTS.map((v) => `"${v}"`).join(', ')}, got ${JSON.stringify(p.at)}. Using "center".`);
    }
}
