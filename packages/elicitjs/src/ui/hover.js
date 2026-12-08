// @ts-check
// A group of icon buttons that shows for one target at a time and stays put while
// the pointer travels to it. Shared by `ui.actions` and `ui.network`.
import { keyboardFocus } from './dom.js';

// How long the group outlives the pointer leaving its target, in ms.
const LINGER = 350;
// Slack around the group and the path to it, in CSS px.
const SLACK = 10;

/**
 * @template T
 * @param {import('../types').UiContext} ctx
 * @param {{
 *   find: (point: import('../types').Point, event: Event) => T | null,
 *   same: (a: T, b: T) => boolean,
 *   build: (target: T, add: (el: HTMLElement) => void, onClear: (off: () => void) => void) => void,
 *   anchor: (target: T) => import('../types').SceneView | import('../types').Point | null,
 *   placement: (target: T) => import('../types').Placement,
 *   light?: (target: T, on: boolean) => void,
 *   resting?: () => T | null,
 * }} config
 *   `find` names what the pointer is at; `build` adds its buttons; `anchor` and
 *   `placement` say where they sit; `light` marks the target in the chart;
 *   `resting` names the target to show when nothing is hovered (the selected row).
 * @returns {{ show: (target: T | null) => void, busy: (on: boolean) => void, active: () => T | null, dispose: () => void }}
 */
export function hoverGroup(ctx, config) {
    const { chart } = ctx;
    const doc = ctx.layer.ownerDocument;
    const group = doc.createElement('div');
    group.className = 'elicit-ui-group';
    group.hidden = true;

    /** @type {T | null} */
    let active = null;
    // Is `active` there because the pointer is at it (else it is the resting target)?
    let hovering = false;
    /** @type {T | null} the target lit in the chart: only a hovered one */
    let lit = null;
    let busy = false;
    let disposed = false;
    // Inside `show`: unlighting a target renders the chart, which must not show again.
    let showing = false;
    /** @type {any} */
    let timer = null;
    /** @type {(() => void)[]} */
    let offs = [];

    const wait = () => { if (timer != null) { clearTimeout(timer); timer = null; } };
    const clear = () => { offs.splice(0).forEach((off) => off()); group.replaceChildren(); };
    const resting = () => (config.resting ? config.resting() : null);
    // Light the hovered target, and nothing else.
    const syncLight = () => {
        const want = hovering ? active : null;
        if (lit === want) return;
        const was = lit;
        lit = want;
        if (was != null && config.light) config.light(was, false);
        if (want != null && config.light) config.light(want, true);
    };
    // Keyboard focus on one of the buttons holds the group where it is.
    const pinned = () => group.contains(doc.activeElement) && keyboardFocus(doc.activeElement);

    // `target` is what the pointer is at; null falls back to the resting target.
    /** @param {T | null} target */
    const show = (target) => {
        wait();
        hovering = target != null;
        const next = target != null ? target : resting();
        if (next != null && active != null && config.same(next, active)) { syncLight(); return; }
        if (next == null && active == null) return;
        showing = true;
        try {
            const was = lit;
            lit = null;
            if (was != null && config.light) config.light(was, false);
            // A fading layer keeps the old buttons until the next target, so they fade out.
            if (next == null && ctx.layer.hasAttribute('data-motion')) offs.splice(0).forEach((off) => off());
            else clear();
            active = next;
            if (next != null) {
                config.build(next, (el) => group.appendChild(el), (off) => offs.push(off));
                if (!group.childElementCount) active = null;
            }
            group.hidden = active == null;
            syncLight();
        } finally { showing = false; }
        ctx.refresh();
    };

    const offPlace = ctx.place(group, () => (active != null ? config.anchor(active) : null),
        () => (active != null ? config.placement(active) : {}));

    // Is the pointer on the group, or on its way there from the anchor?
    /** @param {any} e */
    const onTheWay = (e) => {
        if (active == null || group.hidden) return false;
        const r = group.getBoundingClientRect();
        // Not laid out (no layout engine): there is no path to keep.
        if (!r.width && !r.height) return false;
        const a = config.anchor(active);
        const p = a && 'center' in a ? a.center : a;
        const from = p ? chart.toClient(/** @type {any} */ (p)) : { x: r.left, y: r.top };
        const x0 = Math.min(r.left, from.x) - SLACK, x1 = Math.max(r.right, from.x) + SLACK;
        const y0 = Math.min(r.top, from.y) - SLACK, y1 = Math.max(r.bottom, from.y) + SLACK;
        return e.clientX >= x0 && e.clientX <= x1 && e.clientY >= y0 && e.clientY <= y1;
    };

    const offPointer = ctx.onPointer((e) => {
        if (busy) return;
        const target = /** @type {any} */ (e.event.target);
        const onGroup = !!target && !!target.closest && target.closest('.elicit-ui-group') === group;
        // Keyboard focus holds the group. Only note when the pointer leaves its target,
        // so the group goes once focus leaves too.
        if (pinned()) {
            if (!hovering || (e.type !== 'leave' && e.type !== 'move') || onGroup) return;
            const at = e.type === 'move' && e.point ? config.find(e.point, e.event) : null;
            if (at == null || active == null || !config.same(at, active)) { hovering = false; syncLight(); }
            return;
        }
        if (e.type === 'leave' || !e.point) { show(null); return; }
        if (e.type !== 'move') return;
        // On the buttons, pressed or not: stay.
        if (onGroup) { wait(); return; }
        // A drag on the chart itself: stay out of its way.
        if (/** @type {any} */ (e.event).buttons) { show(null); return; }
        const found = config.find(e.point, e.event);
        if (found != null && active != null && hovering && config.same(found, active)) { wait(); return; }
        // Heading for the buttons: neither hide nor jump to what lies under the path.
        if (hovering && onTheWay(e.event)) { wait(); return; }
        if (found != null) { show(found); return; }
        // Off the target: give the pointer a moment to come back or reach the buttons.
        if (hovering && timer == null) timer = setTimeout(() => { timer = null; if (!busy) show(null); }, LINGER);
    });

    // The resting target follows the selection and the rows, unless the pointer
    // or the keyboard holds the group.
    const rest = () => { if (!disposed && !showing && !busy && !hovering && !pinned()) show(null); };
    const offRest = config.resting ? [chart.on('select', rest), ctx.onRender(rest)] : [];

    // On the buttons: stay, and keep the target marked.
    const onEnter = () => { wait(); if (hovering && active != null && config.light) { config.light(active, true); lit = active; } };
    group.addEventListener('pointerenter', onEnter);
    // Focus leaving the buttons: once it has moved, show what is hovered or selected.
    /** @type {any} */
    let later = null;
    const onFocusOut = (/** @type {FocusEvent} */ e) => {
        if (e.relatedTarget && group.contains(/** @type {Node} */ (e.relatedTarget))) return;
        clearTimeout(later);
        later = setTimeout(() => { if (!group.contains(doc.activeElement)) rest(); }, 0);
    };
    group.addEventListener('focusout', onFocusOut);

    return {
        show,
        // A stroke or a menu in flight: hold everything as it is.
        busy(on) { busy = on; if (on) wait(); },
        active: () => active,
        dispose() {
            disposed = true;
            wait();
            clearTimeout(later);
            const was = lit;
            lit = null;
            if (was != null && config.light) config.light(was, false);
            group.removeEventListener('pointerenter', onEnter);
            group.removeEventListener('focusout', onFocusOut);
            offPointer();
            offRest.forEach((off) => off());
            offPlace();
            clear();
            group.remove();
        },
    };
}
