// @ts-check
// The keyboard and the screen reader on a canvas. Each focusable node has a hidden
// element inside the <canvas> (its fallback content): the browser gives it a Tab
// stop, a role and a name, and lays nothing out. The canvas paints where the focus is.
import { DEFAULT_EFFECTS, focusNodes } from '../../core/effects.js';
import { focusAttrs, keyGesture } from '../shared.js';
import { sceneOrder, writeAttr } from '../d3-renderer/dom.js';
import { focusBox } from './draw.js';

/** The same mark from one frame to the next. @param {any} n */
const keyOf = (n) => `${n.featureId}:${n.index}:${n.type}:${n.channel ?? ''}:${n.side ?? ''}:${n.category ?? ''}`;

/** A node's paint layer, for the Tab order: marks, chrome, then what sits on top. @param {any} n @param {boolean} clip */
const layerOf = (n, clip) => (n.atop ? 2 : 0) + (clip && n.unclipped ? 1 : 0);

export class CanvasFocus {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {() => any} getCtx the latest render context, or null
     * @param {{ repaint: () => void, reveal: (box: { x: number, y: number, width: number, height: number }) => void }} on
     */
    constructor(canvas, getCtx, on) {
        this._canvas = canvas;
        this._getCtx = getCtx;
        this._on = on;
        /** @type {Map<string, any>} the stops by `keyOf`; each carries its node as `__data__` */
        this._stops = new Map();
        /** @type {any} the focused stop */
        this._focused = null;
        // Does the focus show? A press focuses a mark too, unseen, until a key is used.
        this._visible = false;
        // Stops are being reordered, which blurs and refocuses one: not the user's doing.
        this._moving = false;
        // A press is what gives the focus now.
        this._pressing = false;
        /** @type {MediaQueryList | null} */
        this._forced = null;

        this._onIn = (/** @type {any} */ e) => {
            if (this._moving || e.target === canvas) return;
            this._show(e.target, !this._pressing && e.target.matches(':focus-visible'));
            if (this._visible) this._reveal();
        };
        this._onOut = () => { if (!this._moving) this._show(null, false); };
        this._onKey = (/** @type {any} */ e) => {
            const node = e.target.__data__;
            const ctx = getCtx();
            const gesture = ctx && node ? keyGesture(e, node) : null;
            if (gesture) ctx.onEvent(gesture);
            if (this._focused) this._show(this._focused, this._focused.matches(':focus-visible'));
        };
        // A screen reader's "press" is a click on the stop itself.
        this._onClick = (/** @type {any} */ e) => {
            const node = e.target.__data__;
            const ctx = getCtx();
            if (e.target === canvas || !node || !ctx || !node.clickable) return;
            const gesture = keyGesture({ key: 'Enter', preventDefault() {} }, node);
            if (gesture) ctx.onEvent({ ...gesture, rawEvent: e });
        };
        this._onForced = () => this._on.repaint();
        canvas.addEventListener('focusin', this._onIn);
        canvas.addEventListener('focusout', this._onOut);
        canvas.addEventListener('keydown', this._onKey);
        canvas.addEventListener('click', this._onClick);
    }

    /** Give each focusable node of the frame its stop, in paint order. */
    sync() {
        const { scene, clip } = this._getCtx();
        /** @type {any[]} */
        let nodes = [];
        let layers = 0;
        for (const n of scene.children || []) {
            if (!n || !n.focusable || n.background || n.guide || n.effect) continue;
            nodes.push(n);
            layers |= 1 << layerOf(n, !!clip);
        }
        if (!nodes.length && !this._stops.size) return;
        // More than one layer: each after the one it is painted over.
        if (layers & (layers - 1)) {
            nodes = [0, 1, 2, 3].flatMap((l) => nodes.filter((n) => layerOf(n, !!clip) === l));
        }
        const doc = this._canvas.ownerDocument;
        /** @type {Map<string, any>} */
        const stops = new Map();
        for (const n of nodes) {
            let key = keyOf(n);
            while (stops.has(key)) key += "'";
            let el = this._stops.get(key);
            if (!el) {
                el = doc.createElement('div');
                this._canvas.appendChild(el);
            }
            el.__data__ = n;
            const { tabindex, role, label } = focusAttrs(n);
            writeAttr(el, 'tabindex', tabindex);
            writeAttr(el, 'role', role);
            writeAttr(el, 'aria-label', label);
            stops.set(key, el);
        }
        for (const [key, el] of this._stops) {
            if (stops.get(key) === el) continue;
            if (el === this._focused) { this._focused = null; this._visible = false; }
            this._moving = true;
            el.remove();
            this._moving = false;
        }
        this._stops = stops;
        const active = this._focused;
        this._moving = true;
        if (sceneOrder(Array.from(this._canvas.children), nodes) && active && doc.activeElement !== active) {
            active.focus({ preventScroll: true });
        }
        this._moving = false;
    }

    /**
     * A press focuses the mark it lands on, as a press on an SVG mark does, and
     * takes the focus from any other.
     * @param {any} node the pressed node, or null for empty space
     */
    press(node) {
        const el = node && node.focusable ? this._stops.get(keyOf(node)) : null;
        if (!el) {
            if (this._focused) this._focused.blur();
            return;
        }
        this._pressing = true;
        if (el === this._focused) this._show(el, false);
        else el.focus({ preventScroll: true });
        this._pressing = false;
    }

    /** @param {any} el @param {boolean} visible */
    _show(el, visible) {
        if (el === this._focused && visible === this._visible) return;
        const drew = this._visible;
        this._focused = el;
        this._visible = visible;
        if (visible && !this._forced && typeof matchMedia === 'function') {
            this._forced = matchMedia('(forced-colors: active)');
            this._forced?.addEventListener?.('change', this._onForced);
        }
        if (drew || visible) this._on.repaint();
    }

    /** The focused node while its focus shows, else null. */
    _shown() {
        const ctx = this._getCtx();
        if (!ctx || !this._focused || !this._visible || ctx.focusOutline === false) return null;
        return this._focused.__data__ || null;
    }

    /**
     * The hover outline traced around the focused node, to paint over the marks.
     * @returns {any[]}
     */
    trace() {
        const node = this._shown();
        if (!node || (this._forced && this._forced.matches)) return [];
        const effects = this._getCtx().effects || DEFAULT_EFFECTS;
        return focusNodes(node, effects.hovered)
            .map((/** @type {any} */ n) => ({ ...n, effect: true, inPlace: false, unclipped: true }));
    }

    /**
     * With no outline to trace, or in forced colours, the browser's own focus ring
     * around the focused node.
     * @param {CanvasRenderingContext2D} ctx in scene space
     * @param {boolean} traced
     */
    ring(ctx, traced) {
        const node = traced ? null : this._shown();
        const box = node && focusBox(node);
        if (!box || typeof ctx.drawFocusIfNeeded !== 'function') return;
        ctx.beginPath();
        ctx.rect(box.x, box.y, box.width, box.height);
        ctx.drawFocusIfNeeded(this._focused);
    }

    /** Bring the focused node into view: its stop has no place for the browser to scroll to. */
    _reveal() {
        const ctx = this._getCtx();
        const node = this._focused && this._focused.__data__;
        const box = ctx && node && focusBox(node);
        if (box) this._on.reveal({ ...box, x: box.x + ctx.margins.left, y: box.y + ctx.margins.top });
    }

    destroy() {
        const canvas = this._canvas;
        canvas.removeEventListener('focusin', this._onIn);
        canvas.removeEventListener('focusout', this._onOut);
        canvas.removeEventListener('keydown', this._onKey);
        canvas.removeEventListener('click', this._onClick);
        this._forced?.removeEventListener?.('change', this._onForced);
        for (const el of this._stops.values()) el.remove();
        this._stops.clear();
        this._focused = null;
    }
}
