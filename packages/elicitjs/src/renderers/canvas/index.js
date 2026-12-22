// @ts-check
// CanvasRenderer: the renderer contract (`render(context)`, events via
// `context.onEvent`) drawn on a canvas. Each render is a full clear-and-repaint.
// Beside the canvas: the marks' keyboard stops (focus.js), HTML laid over it
// (overlay.js), and what is drawn past its edge (spill.js).
import { paintScene, canFilter } from './draw.js';
import { shade, canShade } from './gl.js';
import { CanvasOverlay } from './overlay.js';
import { CanvasFocus } from './focus.js';
import { CanvasSpill } from './spill.js';
import { bindPointerEvents } from '../pointer.js';
import { TextEditor } from '../editor.js';

// Longest backing-store side, in device px, however far a 'scale' chart is stretched.
const MAX_SIDE = 8192;

export class CanvasRenderer {
    constructor() {
        /** @type {HTMLCanvasElement | null} */
        this._canvas = null;
        /** @type {CanvasRenderingContext2D | null} */
        this._2d = null;
        // Latest render context, read live by the event listeners.
        /** @type {any} */
        this._ctx = null;
        // href -> { img, ready }: raster tiles cached across renders.
        /** @type {Map<string, any>} */
        this._images = new Map();
        /** @type {ReturnType<typeof bindPointerEvents> | null} */
        this._pointer = null;
        // HTML in front of the canvas, the marks' keyboard stops, and what is drawn
        // past its edge. Made with the canvas.
        /** @type {CanvasOverlay | null} */
        this._overlay = null;
        /** @type {CanvasFocus | null} */
        this._focus = null;
        /** @type {CanvasSpill | null} */
        this._spill = null;
        /** @type {any[]} the text nodes under the open editor, not drawn */
        this._typed = [];
        this._drawing = false;
        this._editor = new TextEditor(this._editorHost());
        // 'scale' mode: the width the canvas is shown at, in CSS px, and its observer.
        this._shown = 0;
        /** @type {ResizeObserver | null} */
        this._sizes = null;
        // The device pixel ratio the backing store was sized for, and the media
        // query that reports when it changes.
        /** @type {{ at: number, query: MediaQueryList, listener: () => void } | null} */
        this._ratio = null;
        // The host page's font, used when the theme names none.
        /** @type {string | null} */
        this._hostFont = null;
        // A spare canvas the marks are painted on when a look shades them alone.
        /** @type {HTMLCanvasElement | null} */
        this._layer = null;
    }

    /**
     * All that SVG does, and shaders where the browser has WebGL. `filter` needs a
     * 2D context.
     * @returns {import('../../types').RendererSupports}
     */
    get supports() {
        return { keyboard: true, textEditor: true, filter: canFilter(), overflow: true, shaders: canShade() };
    }

    /**
     * @param {any} context
     */
    render(context) {
        const { container, width, height } = context;
        const responsive = context.responsive || 'fixed';

        this._ensure(container);
        this._ctx = context;

        // Chart backdrop (theme.background) as a CSS background under the pixels.
        const canvas = /** @type {HTMLCanvasElement} */ (this._canvas);
        canvas.style.background = (context.theme && context.theme.background) || '';

        if (responsive === 'scale') {
            // Stretch to the parent; pointer.js toInner maps the pointer back.
            canvas.style.width = '100%';
            canvas.style.height = 'auto';
        } else {
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
        }
        this._watchSize(responsive === 'scale');
        this._watchRatio(true);

        // A theme with no font family takes the host page's, as SVG text inherits it.
        const themed = context.theme && context.theme.font && context.theme.font.family;
        this._hostFont = themed || typeof getComputedStyle !== 'function'
            ? null
            : getComputedStyle(canvas).fontFamily || null;

        if (this._focus) this._focus.sync();
        // An open editor follows its box, and says which text not to draw.
        this._drawing = true;
        this._editor.refresh();
        this._drawing = false;
        this._repaint();
        if (this._pointer) this._pointer.refresh();
    }

    /**
     * What the text editor needs of this renderer: it lives in the overlay, over
     * text that is left out of the drawing.
     * @returns {import('../editor.js').EditorHost}
     */
    _editorHost() {
        const font = () => (this._ctx && this._ctx.theme && this._ctx.theme.font) || {};
        return {
            container: () => (this._canvas && this._ctx ? this._canvas.parentNode : null),
            theme: () => this._ctx && this._ctx.theme,
            fontSize: () => font().size || 10,
            span: () => {
                const { margins, width } = this._ctx;
                return { x0: -margins.left, x1: width - margins.left };
            },
            nodes: () => (this._ctx ? this._ctx.scene.children : []),
            hide: (labels) => {
                this._typed = labels;
                if (!this._drawing) this._repaint();
            },
            type: (label) => ({
                fontFamily: (label && label.fontFamily) || font().family || this._hostFont,
                fontStyle: label && label.fontStyle,
                letterSpacing: 'normal',
            }),
            mount: (doc) => {
                const overlay = /** @type {CanvasOverlay} */ (this._overlay);
                const element = doc.createElement('div');
                element.className = 'text-editor';
                element.style.pointerEvents = 'auto';
                const root = doc.createElement('div');
                element.appendChild(root);
                overlay.add(element);
                return {
                    element,
                    root,
                    place: (box, turn) => {
                        const { margins } = this._ctx;
                        const s = element.style;
                        s.left = `${box.x + margins.left}px`;
                        s.top = `${box.y + margins.top}px`;
                        s.width = `${box.width}px`;
                        s.height = `${box.height}px`;
                        s.transformOrigin = turn ? `${turn.cx - box.x}px ${turn.cy - box.y}px` : '';
                        s.transform = turn ? `rotate(${-turn.angle}deg)` : '';
                    },
                    remove: () => overlay.drop(element),
                };
            },
            emit: (e) => { if (this._ctx) this._ctx.onEvent(e); },
        };
    }

    /** Let go of the canvas's listeners and all that lies around it. */
    _release() {
        // An open editor goes without a commit.
        this._editor.dispose();
        this._typed = [];
        if (this._pointer) this._pointer.unbind();
        if (this._focus) this._focus.destroy();
        if (this._spill) this._spill.clear();
        if (this._overlay) this._overlay.remove();
        this._pointer = this._focus = this._spill = this._overlay = null;
    }

    /**
     * Release what outlives a frame: listeners, the size observer, cached tiles.
     * The last frame stays on the canvas.
     */
    destroy() {
        // An open editor goes without a commit, and its text is drawn again.
        this._editor.dispose();
        this._ctx = null;
        this._release();
        this._watchSize(false);
        this._watchRatio(false);
        this._images.clear();
        this._layer = null;
    }

    /**
     * Create the <canvas> and bind its listeners, once per container. Mounting
     * into another container first removes the old canvas, its listeners and its
     * size observer.
     * @param {HTMLElement} container
     */
    _ensure(container) {
        const same = !!this._canvas && this._canvas.parentNode === container;
        if (same && this._pointer) return;
        this._release();
        if (!same) {
            this._watchSize(false);
            if (this._canvas && this._canvas.parentNode) this._canvas.parentNode.removeChild(this._canvas);
            const canvas = document.createElement('canvas');
            canvas.style.display = 'block';
            container.appendChild(canvas);
            this._canvas = canvas;
            this._2d = canvas.getContext('2d');
        }
        const canvas = /** @type {HTMLCanvasElement} */ (this._canvas);
        const getCtx = () => this._ctx;
        const overlay = this._overlay = new CanvasOverlay(canvas, getCtx);
        const focus = this._focus = new CanvasFocus(canvas, getCtx, {
            repaint: () => this._repaint(),
            reveal: (box) => overlay.reveal(box),
        });
        const pointer = this._pointer = bindPointerEvents(canvas, getCtx, {
            press: (node) => focus.press(node),
            type: (event, node) => this._editor.open(event, node),
        });
        this._spill = new CanvasSpill(overlay, (el) => pointer.adopt(el));
    }

    /**
     * Repaint when the device pixel ratio changes (a window dragged to another
     * screen, a browser zoom). A resolution query stops matching then; listen
     * again at the new ratio.
     * @param {boolean} on
     */
    _watchRatio(on) {
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        if (on && this._ratio && this._ratio.at === dpr) return;
        if (this._ratio) {
            const { query, listener } = this._ratio;
            if (query.removeEventListener) query.removeEventListener('change', listener);
            else if (query.removeListener) query.removeListener(listener);
            this._ratio = null;
        }
        if (!on || typeof matchMedia !== 'function') return;
        const query = matchMedia(`(resolution: ${dpr}dppx)`);
        if (!query) return;
        const listener = () => {
            this._watchRatio(true);
            this._repaint();
        };
        if (query.addEventListener) query.addEventListener('change', listener);
        else if (query.addListener) query.addListener(listener);
        this._ratio = { at: dpr, query, listener };
    }

    /**
     * In 'scale' mode the canvas is stretched with CSS, so follow the width it is
     * shown at and repaint at that size. Off in every other mode.
     * @param {boolean} on
     */
    _watchSize(on) {
        const canvas = this._canvas;
        if (!on || !canvas || typeof ResizeObserver === 'undefined') {
            if (this._sizes) this._sizes.disconnect();
            this._sizes = null;
            this._shown = 0;
            return;
        }
        if (this._sizes) return;
        this._shown = canvas.clientWidth || 0;
        this._sizes = new ResizeObserver(() => {
            const shown = canvas.clientWidth || 0;
            // Only a width change matters; the height follows from the aspect ratio.
            if (shown === this._shown) return;
            this._shown = shown;
            this._repaint();
        });
        this._sizes.observe(canvas);
    }

    /**
     * Paint the last render context; also called when a raster tile loads, the
     * shown size changes, or the focus or the text editor moves.
     */
    _repaint() {
        const context = this._ctx;
        const ctx = this._2d;
        const canvas = this._canvas;
        if (!context || !ctx || !canvas) return;
        const { scene, width, height } = context;
        // The text the editor covers is not drawn; the focused mark's outline is.
        const trace = this._focus ? this._focus.trace() : [];
        let children = scene.children;
        if (this._typed.length) children = children.filter((/** @type {any} */ n) => !this._typed.includes(n));
        if (trace.length) children = [...children, ...trace];

        this._paint(canvas, ctx, children, { x: 0, y: 0, width, height });
        if (this._focus) this._focus.ring(ctx, trace.length > 0);
        if (this._spill && context.overflow === 'visible') {
            this._spill.draw(context, children, (el, view) => {
                const c = el.getContext('2d');
                if (c) this._paint(el, c, children, view);
            });
        } else if (this._spill) this._spill.clear();
        if (this._overlay) this._overlay.align();
    }

    /**
     * Paint a view of the chart on a canvas, sized to it, looks included.
     * @param {HTMLCanvasElement} canvas
     * @param {CanvasRenderingContext2D} ctx
     * @param {any[]} children scene nodes
     * @param {{ x: number, y: number, width: number, height: number }} view in chart px
     */
    _paint(canvas, ctx, children, view) {
        const context = this._ctx;
        const { width, height, margins } = context;

        // Device pixels per chart px: the DPR, times the CSS stretch in 'scale' mode.
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        const stretch = this._shown && width ? this._shown / width : 1;
        const ratio = Math.min(dpr * stretch, MAX_SIDE / Math.max(view.width, view.height, 1));
        const bw = Math.max(1, Math.round(view.width * ratio));
        const bh = Math.max(1, Math.round(view.height * ratio));
        if (canvas.width !== bw || canvas.height !== bh) {
            canvas.width = bw;
            canvas.height = bh;
        }

        // Inner scene space: the pixel ratio, then the view's corner and the margins.
        /** @param {CanvasRenderingContext2D} c */
        const enter = (c) => {
            c.setTransform(bw / view.width, 0, 0, bh / view.height, 0, 0);
            c.clearRect(0, 0, view.width, view.height);
            c.translate(margins.left - view.x, margins.top - view.y);
        };
        const io = {
            images: this._images,
            theme: context.theme,
            fontFamily: this._hostFont,
            requestRepaint: () => this._repaint(),
            clip: context.clip || null,
            innerWidth: width - margins.left - margins.right,
            innerHeight: height - margins.top - margins.bottom,
        };
        /** Draw a device-px image over the frame. @param {CanvasImageSource} image @param {boolean} [replace] */
        const stamp = (image, replace = false) => {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            if (replace) ctx.clearRect(0, 0, bw, bh);
            ctx.drawImage(image, 0, 0);
            ctx.restore();
        };

        enter(ctx);
        const shaders = (context.looks || []).filter((/** @type {any} */ look) => look.kind === 'shader');
        const overMarks = shaders.filter((/** @type {any} */ look) => look.scope !== 'frame');
        const overFrame = shaders.filter((/** @type {any} */ look) => look.scope === 'frame');
        const frame = { pixelRatio: bw / view.width };

        const layer = overMarks.length ? this._layerFor(bw, bh) : null;
        if (layer) {
            // The marks alone go through their looks, between what sits below and above.
            paintScene(ctx, children, { ...io, only: 'below' });
            enter(layer);
            paintScene(layer, children, { ...io, only: 'marks' });
            stamp(shade(layer.canvas, overMarks, frame) || layer.canvas);
            paintScene(ctx, children, { ...io, only: 'above' });
        } else {
            paintScene(ctx, children, io);
        }
        if (overFrame.length) {
            const shaded = shade(canvas, overFrame, frame);
            if (shaded) stamp(shaded, true);
        }
    }

    /**
     * The spare canvas's context, sized to the frame.
     * @param {number} bw @param {number} bh
     * @returns {CanvasRenderingContext2D | null}
     */
    _layerFor(bw, bh) {
        if (!this._layer) this._layer = document.createElement('canvas');
        if (this._layer.width !== bw || this._layer.height !== bh) {
            this._layer.width = bw;
            this._layer.height = bh;
        }
        return this._layer.getContext('2d');
    }
}
