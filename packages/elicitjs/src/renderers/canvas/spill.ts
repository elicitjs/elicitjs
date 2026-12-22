// `overflow: 'visible'` on a canvas: what the scene draws past the chart's edge goes
// on a second canvas that lets the pointer through, and each mark out there gets a
// pad that takes the pointer for the chart.
import { paintedBox } from './draw.ts';
import type { CanvasOverlay } from './overlay.ts';
import type { FeatureNode, RenderContext } from '../../types.ts';

// The most the drawing may pass each edge, in px.
const MAX_SPILL = 1000;
// It grows in steps, so a mark dragged outwards does not resize it every frame.
const STEP = 64;

const boxOf = (n: any): [number, number, number, number] | null => (n.type === 'image' ? [n.x, n.y, n.x + n.width, n.y + n.height] : paintedBox(n));

export class CanvasSpill {
    declare _overlay: CanvasOverlay;
    declare _adopt: (el: HTMLElement) => void;
    declare _canvas: HTMLCanvasElement | null;
    declare _pads: HTMLElement[];

    /** @param adopt give an element the chart's pointer listeners */
    constructor(overlay: CanvasOverlay, adopt: (el: HTMLElement) => void) {
        this._overlay = overlay;
        this._adopt = adopt;
        this._canvas = null;
        this._pads = [];
    }

    /**
     * Draw what passes the chart's edge. With nothing out there it holds nothing.
     * @param context the render context
     * @param children the nodes to draw
     * @param paint
     *   draw a view of the chart, in chart px, on a canvas
     */
    draw(
        context: RenderContext,
        children: FeatureNode[],
        paint: (canvas: HTMLCanvasElement, view: { x: number, y: number, width: number, height: number }) => void,
    ) {
        const { width, height, margins, clip } = context;
        let left = 0, top = 0, right = 0, bottom = 0;
        const outside: number[][] = [];
        for (const n of children) {
            const b = n && boxOf(n);
            if (!b) continue;
            let [x0, y0, x1, y1] = b;
            if (clip && !n.unclipped && !n.background) {
                x0 = Math.max(x0, clip.x); y0 = Math.max(y0, clip.y);
                x1 = Math.min(x1, clip.x + clip.width); y1 = Math.min(y1, clip.y + clip.height);
                if (x0 >= x1 || y0 >= y1) continue;
            }
            x0 += margins.left; x1 += margins.left; y0 += margins.top; y1 += margins.top;
            if (x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= height) continue;
            left = Math.max(left, -x0); top = Math.max(top, -y0);
            right = Math.max(right, x1 - width); bottom = Math.max(bottom, y1 - height);
            // A raised plane covers the marks, and ends at the plot.
            const takes = (n.editable || n.hoverable) && !n.locked && !n.guide && !n.background && n.pointerEvents !== 'none';
            if (takes && !context.planeOnTop) outside.push([x0, y0, x1, y1]);
        }
        if (!(left || top || right || bottom)) { this.clear(); return; }

        const grown = (v: number) => Math.min(MAX_SPILL, Math.ceil(v / STEP) * STEP);
        const view = { x: -grown(left), y: -grown(top), width: 0, height: 0 };
        view.width = width + grown(right) - view.x;
        view.height = height + grown(bottom) - view.y;
        if (!this._canvas) {
            this._canvas = this._overlay.add(document.createElement('canvas'), true);
            this._canvas.setAttribute('aria-hidden', 'true');
        }
        const s = this._canvas.style;
        s.left = `${view.x}px`; s.top = `${view.y}px`;
        s.width = `${view.width}px`; s.height = `${view.height}px`;
        paint(this._canvas, view);
        // The chart's own canvas shows the rest.
        const ctx = this._canvas.getContext('2d');
        if (ctx) {
            const kx = this._canvas.width / view.width, ky = this._canvas.height / view.height;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(-view.x * kx, -view.y * ky, width * kx, height * ky);
        }

        outside.forEach(([x0, y0, x1, y1], i) => {
            let pad = this._pads[i];
            if (!pad) {
                pad = this._pads[i] = this._overlay.add(document.createElement('div'));
                pad.style.pointerEvents = 'auto';
                this._adopt(pad);
            }
            Object.assign(pad.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
        });
        for (const pad of this._pads.splice(outside.length)) this._overlay.drop(pad);
    }

    clear() {
        for (const pad of this._pads.splice(0)) this._overlay.drop(pad);
        if (this._canvas) this._overlay.drop(this._canvas);
        this._canvas = null;
    }
}
