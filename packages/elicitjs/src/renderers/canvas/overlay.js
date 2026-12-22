// @ts-check
// A layer of HTML in front of a canvas, in the scene's own pixels: the text editor
// and what is drawn past the chart's edge live in it. It takes no room and no
// pointer of its own.

export class CanvasOverlay {
    /** @param {HTMLCanvasElement} canvas @param {() => any} getCtx the latest render context */
    constructor(canvas, getCtx) {
        this._canvas = canvas;
        this._getCtx = getCtx;
        /** @type {HTMLElement | null} in the flow after the canvas, so it scrolls with it */
        this._anchor = null;
        /** @type {HTMLElement | null} the layer: its (0, 0) is the canvas's corner */
        this._plane = null;
    }

    /**
     * Put an element in the layer, over the canvas.
     * @template {HTMLElement} T
     * @param {T} el
     * @param {boolean} [beneath] under what is there already
     * @returns {T}
     */
    add(el, beneath = false) {
        if (!this._plane) {
            const doc = this._canvas.ownerDocument;
            this._anchor = doc.createElement('div');
            this._anchor.className = 'canvas-overlay';
            this._anchor.style.cssText = 'position:relative;width:0;height:0;pointer-events:none';
            this._plane = doc.createElement('div');
            this._plane.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
            this._anchor.appendChild(this._plane);
            this._canvas.after(this._anchor);
        }
        el.style.position = 'absolute';
        if (beneath) this._plane.prepend(el); else this._plane.appendChild(el);
        this.align();
        return el;
    }

    /** Take an element out, and the layer with its last one. @param {HTMLElement} el */
    drop(el) {
        el.remove();
        if (this._plane && !this._plane.firstChild) this.remove();
    }

    remove() {
        if (this._anchor) this._anchor.remove();
        this._anchor = this._plane = null;
    }

    /** Lay the layer over the canvas as it is shown now. Does nothing while it is empty. */
    align() {
        const ctx = this._getCtx();
        if (!this._anchor || !this._plane || !ctx) return;
        const shown = this._canvas.getBoundingClientRect();
        const from = this._anchor.getBoundingClientRect();
        const laid = this._canvas.offsetWidth;
        // An ancestor's transform stretches client rects, not the layer's own pixels.
        const k = laid && shown.width ? shown.width / laid : 1;
        // 'scale' mode stretches the canvas; the layer follows.
        const stretch = laid && ctx.width ? laid / ctx.width : 1;
        const s = this._plane.style;
        s.left = `${(shown.left - from.left) / k}px`;
        s.top = `${(shown.top - from.top) / k}px`;
        s.transform = Math.abs(stretch - 1) > 1e-3 ? `scale(${stretch})` : '';
    }

    /**
     * Scroll the page the little it takes to show a box of the chart.
     * @param {{ x: number, y: number, width: number, height: number }} box in chart px, margins included
     */
    reveal(box) {
        const mark = this.add(this._canvas.ownerDocument.createElement('div'));
        Object.assign(mark.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
        if (mark.scrollIntoView) mark.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        this.drop(mark);
    }
}
