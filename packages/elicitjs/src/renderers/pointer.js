// @ts-check
// Pointer input for a renderer that draws to one element (a canvas): one state
// machine that hit-tests scene nodes (pick.js) and emits the same renderer
// events as the D3 renderer:
//   click / dblclick           — plane (no node) or a mark (with node, on a still press)
//   dragstart / drag / dragend — with node for a direct-pick drag, without for plane
//   hover / hoverout           — plane, plane-on-top only
// Nothing here is canvas-specific, so another single-element renderer can bind it.
// The keyboard and the text editor are the renderer's: `hooks` hands it the presses
// that move the focus and the double clicks that type.
import { hitTestTouch, clipVisible, typableAt, TOUCH_REACH, PORT_MOUSE_REACH } from '../edit/pick.js';
import { typableOf } from './editor.js';
import { frameThrottle, MODIFIER_KEYS, CLICK_DISTANCE, PLANE_DRAG_THRESHOLD, tapDistance, wheelDelta, cursorBeneath, cursorOf, heldCursor, handleKeyOf as keyOf } from './shared.js';

/**
 * Attach the pointer state machine to a surface, once. Per-render inputs are read
 * live from `getCtx()`, so listeners survive re-renders without rebinding.
 * @param {HTMLElement} surface the element the renderer draws to
 * @param {() => any} getCtx returns the latest render context stashed by the renderer
 * @param {{ press?: (node: any | null) => void, type?: (event: any, node: any) => void }} [hooks]
 *   `press`: a press landed on this mark, or on none. `type`: a double click opens the
 *   text editor on this node, and is not reported as a gesture.
 * @returns {{ refresh: () => void, unbind: () => void, adopt: (el: HTMLElement) => void }}
 *   `refresh` re-reads the cursor after a render; `unbind` removes every listener;
 *   `adopt` listens on another element too, one that takes presses past the surface's edge.
 */
export function bindPointerEvents(surface, getCtx, hooks = {}) {
    /** @type {any} */
    let gesture = null;      // { mode, node?, sx, sy, dragging, moved, pointerType, pointerId }
    // While a gesture is open it belongs to one pointer; a second finger is ignored.
    /** @param {any} e */
    const foreign = (e) => !!gesture && e.pointerId !== gesture.pointerId;
    // A finger's reach in scene px, from the last press (0 for a mouse). The click
    // and dblclick that trail a tap carry it too.
    let reach = 0;
    // The hovered mark, by its row and handle; pointerover/out fire only when it changes.
    /** @type {string | null} */
    let hoverKey = null;
    // The mark hovered before a redraw changed it under a still pointer (see `rehover`).
    /** @type {string | null | undefined} */
    let rehoveredFrom;
    // Renders so far, so a move can tell whether its event drew.
    let renders = 0;
    // The pointer last seen can hover: a finger cannot.
    let hovers = false;
    let suppressClick = false; // swallow the native click that trails a drag / mark-click
    // That click comes in the same turn as the release, or never (a finger drag),
    // so the flag must not outlive it and swallow a later tap.
    const suppressNextClick = () => {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
    };
    // Where the pointer last was over the surface, in inner scene space.
    /** @type {{ x: number, y: number } | null} */
    let at = null;

    /** @type {[string, any, any][]} */
    const bound = [];
    /** @param {string} type @param {(e: any) => void} fn @param {any} [opts] */
    const on = (type, fn, opts) => {
        surface.addEventListener(type, fn, opts);
        bound.push([type, fn, opts]);
    };
    // Elements beyond the surface's edge that take the pointer for it.
    /** @type {Set<any>} */
    const pads = new Set();
    /** @param {HTMLElement} el */
    const adopt = (el) => {
        if (pads.has(el)) return;
        pads.add(el);
        el.style.touchAction = 'none';
        for (const [type, fn, opts] of bound) el.addEventListener(type, fn, opts);
    };
    // A press on a pad that lands on no mark is the page's, never the plane's.
    /** @param {any} e @param {any} node */
    const offMarks = (e, node) => !node && pads.has(e.target);
    /** @param {string} cursor */
    const setCursor = (cursor) => {
        surface.style.cursor = cursor;
        for (const el of pads) el.style.cursor = cursor;
    };

    // Re-report the hover when a modifier key changes under a still pointer, so
    // `when`-gated edits re-arbitrate: the raised plane's, a `gated` mark's, or
    // the lowered plane's when `planeGated`. Bound only while one is under it.
    /** @type {{ x: number, y: number } | null} */
    let modifierHover = null;
    /** @param {KeyboardEvent} e */
    const onModifier = (e) => {
        if (!MODIFIER_KEYS.has(e.key) || gesture || !modifierHover) return;
        const ctx = getCtx();
        const { x, y } = modifierHover;
        if (ctx.planeOnTop) { ctx.onEvent({ type: 'hover', x, y, rawEvent: e }); return; }
        const node = pick(ctx, x, y, true);
        if (node && node.gated) ctx.onEvent({ type: 'pointerover', node, x, y, rawEvent: e });
        else if (!node && ctx.planeGated) ctx.onEvent({ type: 'hover', x, y, rawEvent: e });
    };
    /** @param {number} x @param {number} y */
    const watchModifiers = (x, y) => {
        if (!modifierHover && typeof window !== 'undefined') {
            window.addEventListener('keydown', onModifier);
            window.addEventListener('keyup', onModifier);
        }
        modifierHover = { x, y };
    };
    const unwatchModifiers = () => {
        if (modifierHover && typeof window !== 'undefined') {
            window.removeEventListener('keydown', onModifier);
            window.removeEventListener('keyup', onModifier);
        }
        modifierHover = null;
    };

    // Last observed surface scale (shown width / scene width), updated by toInner.
    let surfaceScale = 1;
    // The editable mark under (x, y); marks clipped out of view are not hit.
    /** @param {any} ctx @param {number} x @param {number} y @param {boolean} [hover] also a `hoverable` node @param {number} [r] a finger's reach */
    const pick = (ctx, x, y, hover = false, r = 0) =>
        hitTestTouch(clipVisible(ctx.scene.children, x, y, ctx.clip || null), x, y, r, hover, PORT_MOUSE_REACH / Math.min(1, surfaceScale));
    // TOUCH_REACH screen px in scene px, for a touch press; else 0.
    /** @param {PointerEvent} e @returns {number} */
    const reachOf = (e) => {
        if (e.pointerType !== 'touch') return 0;
        return TOUCH_REACH / surfaceScale;
    };

    surface.style.touchAction = 'none';
    surface.style.userSelect = 'none';

    /** @param {MouseEvent} e @returns {[number, number]} pointer in inner scene space */
    const toInner = (e) => {
        const ctx = getCtx();
        const rect = surface.getBoundingClientRect();
        // Undo CSS stretching in 'scale' mode.
        const sx = rect.width ? ctx.width / rect.width : 1;
        const sy = rect.height ? ctx.height / rect.height : 1;
        surfaceScale = rect.width && ctx.width ? rect.width / ctx.width : 1;
        return [
            (e.clientX - rect.left) * sx - ctx.margins.left,
            (e.clientY - rect.top) * sy - ctx.margins.top
        ];
    };

    // The cursor for the frame just drawn. An effect's cursor only exists on the
    // nodes of that frame, so the renderer calls this after every render.
    const refresh = () => {
        const ctx = getCtx();
        if (!ctx) return;
        renders++;
        if (ctx.planeOnTop) { setCursor(ctx.planeCursor || 'pointer'); return; }
        if (gesture && gesture.mode === 'direct') {
            const cursor = heldCursor(ctx.scene.children, gesture.node);
            if (cursor) setCursor(cursor);
            return;
        }
        if (!at) return;
        const node = pick(ctx, at.x, at.y, true);
        showCursor(ctx, node, at);
        if (hovers && keyOf(node) !== hoverKey) rehover();
    };
    /** @param {any} ctx @param {any} node what `pick` found there @param {{ x: number, y: number }} at */
    const showCursor = (ctx, node, at) => {
        // A node that only answers hover shows what a press through it reaches.
        if (node && !node.editable && !(node.effectStyle && node.effectStyle.cursor != null)) {
            setCursor(cursorBeneath(ctx.scene.children, ctx.clip, at.x, at.y, ctx.planeCursor));
            return;
        }
        // Empty space shows what a click there does (create → crosshair).
        setCursor(node ? cursorOf(node) : (ctx.planeCursor || 'default'));
    };

    /**
     * Report the hovered mark as state (pointerover/out), never to an edit.
     * @param {any} ctx @param {any} node @param {number} x @param {number} y @param {any} rawEvent
     */
    const reportHover = (ctx, node, x, y, rawEvent) => {
        const key = keyOf(node);
        if (key === hoverKey) return;
        hoverKey = key;
        ctx.onEvent(node ? { type: 'pointerover', node, x, y, rawEvent } : { type: 'pointerout', rawEvent });
    };

    // A redraw can put another mark under a still pointer: a port that shows on hover,
    // a card that eased away. The DOM reports that by itself; here, once per frame.
    // Two marks that trade places on each other's hover stop after one round.
    const rehover = frameThrottle(() => {
        const ctx = getCtx();
        if (!ctx || !at || gesture || ctx.planeOnTop) return;
        const node = pick(ctx, at.x, at.y, true);
        const key = keyOf(node);
        if (key === hoverKey || key === rehoveredFrom) return;
        rehoveredFrom = hoverKey;
        reportHover(ctx, node, at.x, at.y, undefined);
    });

    /**
     * Close the open gesture. `released` is false for an abandoned stroke
     * (pointercancel, or a move with no button held), which is never a click.
     * @param {PointerEvent} e @param {number} x @param {number} y @param {boolean} [released]
     */
    const endGesture = (e, x, y, released = true) => {
        const ctx = getCtx();
        if (gesture) {
            if (gesture.mode === 'direct') {
                ctx.onEvent({ type: 'dragend', x, y, node: gesture.node, rawEvent: e });
                // A still press is a mark click; the trailing native plane click is suppressed.
                if (released && !gesture.moved) ctx.onEvent({ type: 'click', x, y, node: gesture.node, rawEvent: e });
                if (released) suppressNextClick();
            } else if (gesture.dragging) {
                ctx.onEvent({ type: 'dragend', x, y, rawEvent: e });
                if (released) suppressNextClick();
            }
            // A plane tap that never dragged falls through to the native plane click.
        }
        gesture = null;
        // Released off the surface: `pointerleave` doesn't fire while captured, so end hover here.
        const r = surface.getBoundingClientRect();
        const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (outside) {
            at = null;
            if (ctx.planeOnTop) ctx.onEvent({ type: 'hoverout', rawEvent: e });
            else if (hoverKey !== null) { hoverKey = null; ctx.onEvent({ type: 'pointerout', rawEvent: e }); }
        } else if (hovers) {
            // The cursor was the grabbed mark's; now it is the one under the pointer.
            at = { x, y };
            const now = getCtx();
            if (now && !now.planeOnTop) showCursor(now, pick(now, x, y, true), at);
            rehover();
        }
    };

    on('pointerdown', (e) => {
        // Only the primary button starts a gesture; a right-press is the page's.
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (foreign(e)) return;
        const ctx = getCtx();
        const [x, y] = toInner(e);
        reach = reachOf(e);
        // A finger has no hover, so a press shows what pointer guides read.
        if (ctx.tracksPointer) track(e, x, y);
        const { pointerType, pointerId } = e;

        if (ctx.planeOnTop) {
            // Plane modes: the driver picks its own target from the coordinates.
            if (offMarks(e, null)) return;
            gesture = { mode: 'plane', sx: x, sy: y, dragging: false, pointerType, pointerId };
            if (hooks.press) hooks.press(null);
        } else {
            const node = pick(ctx, x, y, false, reach);
            if (node) {
                // dragstart on press, so the undo transaction brackets the whole stroke.
                gesture = { mode: 'direct', node, sx: x, sy: y, moved: false, pointerType, pointerId };
                ctx.onEvent({ type: 'dragstart', x, y, node, rawEvent: e });
                if (hooks.press) hooks.press(node);
            } else {
                // Empty space: let the native click fire a plane click.
                gesture = null;
                if (hooks.press) hooks.press(null);
                return; // no capture, so the browser still fires click/dblclick
            }
        }
        e.preventDefault();
        try { surface.setPointerCapture(e.pointerId); } catch { /* not fatal */ }
    });

    // Pointer position for `tracksPointer` guides, once per frame. A frame that
    // lands after the renderer let go of its context does nothing.
    const track = frameThrottle((/** @type {any} */ e, /** @type {number} */ x, /** @type {number} */ y) => {
        const ctx = getCtx();
        if (ctx) ctx.onEvent({ type: 'pointermove', x, y, rawEvent: e });
    });

    on('pointermove', (e) => {
        if (foreign(e)) return;
        const ctx = getCtx();
        const [x, y] = toInner(e);
        at = { x, y };
        hovers = e.pointerType !== 'touch';
        rehoveredFrom = undefined;
        if (ctx.tracksPointer) track(e, x, y);

        // No button held with a gesture open: the release was lost, so end the
        // gesture as abandoned (never a click).
        if (gesture && e.pointerType === 'mouse' && e.buttons === 0) { endGesture(e, x, y, false); return; }

        if (!gesture) {
            if (ctx.planeOnTop) {
                // The plane owns the pointer; `hover` feeds proximity / probe drivers.
                watchModifiers(x, y);
                ctx.onEvent({ type: 'hover', x, y, rawEvent: e });
            } else {
                const node = pick(ctx, x, y, true);
                const before = renders;
                reportHover(ctx, node, x, y, e);
                // Empty space under a gated plane edit: hover asks its `when`.
                if (!node && ctx.planeGated) ctx.onEvent({ type: 'hover', x, y, rawEvent: e });
                if ((node && node.gated) || (!node && ctx.planeGated)) watchModifiers(x, y);
                else unwatchModifiers();
                // A render has set the cursor already.
                if (renders === before) showCursor(getCtx(), node, { x, y });
                return;
            }
            refresh();
            return;
        }

        if (gesture.mode === 'direct') {
            if (Math.hypot(x - gesture.sx, y - gesture.sy) > tapDistance(gesture.pointerType, CLICK_DISTANCE)) gesture.moved = true;
            // What a drag passes over is hovered too, so a link's drop shows on its node.
            if (hovers) reportHover(ctx, pick(ctx, x, y, true), x, y, e);
            ctx.onEvent({ type: 'drag', x, y, node: gesture.node, rawEvent: e });
        } else {
            if (!gesture.dragging && Math.hypot(x - gesture.sx, y - gesture.sy) > tapDistance(gesture.pointerType, PLANE_DRAG_THRESHOLD)) {
                gesture.dragging = true;
                ctx.onEvent({ type: 'dragstart', x: gesture.sx, y: gesture.sy, reach, rawEvent: e });
            }
            if (gesture.dragging) ctx.onEvent({ type: 'drag', x, y, rawEvent: e });
        }
    });

    on('pointerup', (e) => {
        if (foreign(e)) return;
        const [x, y] = toInner(e);
        endGesture(e, x, y);
    });

    // A cancelled pointer never delivers pointerup; end the stroke.
    on('pointercancel', (e) => {
        if (foreign(e)) return;
        const [x, y] = toInner(e);
        endGesture(e, x, y, false);
    });

    on('pointerleave', (e) => {
        if (foreign(e)) return;
        // Over the edge onto a pad, or back: still on the chart.
        if (e.relatedTarget && (e.relatedTarget === surface || pads.has(e.relatedTarget))) return;
        unwatchModifiers();
        const ctx = getCtx();
        if (ctx.tracksPointer) { track.cancel(); ctx.onEvent({ type: 'pointerleave', rawEvent: e }); }
        if (!gesture) {
            at = null;
            if (ctx.planeOnTop) ctx.onEvent({ type: 'hoverout', rawEvent: e });
            else if (hoverKey !== null) { hoverKey = null; ctx.onEvent({ type: 'pointerout', rawEvent: e }); }
        }
    });

    // The wheel gesture, only when an active edit listens (then page scroll is prevented).
    on('wheel', (e) => {
        const ctx = getCtx();
        if (!ctx.hasWheel) return;
        e.preventDefault();
        const [x, y] = toInner(e);
        ctx.onEvent({ type: 'wheel', x, y, ...wheelDelta(e), rawEvent: e });
    }, { passive: false });

    on('click', (e) => {
        // A click on what the surface holds (a canvas's keyboard stops) is not the pointer's.
        if (e.target !== surface && !pads.has(e.target)) return;
        if (suppressClick) { suppressClick = false; return; }
        const ctx = getCtx();
        const [x, y] = toInner(e);
        if (offMarks(e, null)) return;
        ctx.onEvent({ type: 'click', x, y, reach, rawEvent: e });
    });

    on('dblclick', (e) => {
        const ctx = getCtx();
        const [x, y] = toInner(e);
        // A typable mark under the pointer opens the editor, under a raised plane too.
        if (hooks.type) {
            const typed = ctx.planeOnTop
                ? typableAt(ctx.scene.children, x, y)
                : typableOf(ctx.scene.children, pick(ctx, x, y, true, reach));
            if (typed) { hooks.type(e, typed); return; }
        }
        // Carry the mark under the pointer, if any; dblclick edits can sit on a node.
        const node = ctx.planeOnTop ? null : pick(ctx, x, y, false, reach);
        if (offMarks(e, node)) return;
        ctx.onEvent({ type: 'dblclick', x, y, reach, ...(node ? { node } : {}), rawEvent: e });
    });

    const unbind = () => {
        for (const [type, fn, opts] of bound) for (const el of [surface, ...pads]) el.removeEventListener(type, fn, opts);
        bound.length = 0;
        pads.clear();
        track.cancel();
        rehover.cancel();
        unwatchModifiers();
        gesture = null;
        at = null;
    };

    return { refresh, unbind, adopt };
}
