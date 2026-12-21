// @ts-check
// Where an overlay element sits: an anchor (a drawn piece or a point, in inner
// chart pixels) and a placement around it, turned into the layer's own pixels.

/** Unit direction and the CSS translate that puts the element outside that side. */
const SIDES = /** @type {Record<string, { dx: number, dy: number, tx: string, ty: string }>} */ ({
    center: { dx: 0, dy: 0, tx: '-50%', ty: '-50%' },
    top: { dx: 0, dy: -1, tx: '-50%', ty: '-100%' },
    right: { dx: 1, dy: 0, tx: '0', ty: '-50%' },
    bottom: { dx: 0, dy: 1, tx: '-50%', ty: '0' },
    left: { dx: -1, dy: 0, tx: '-100%', ty: '-50%' },
    'top-left': { dx: -1, dy: -1, tx: '-100%', ty: '-100%' },
    'top-right': { dx: 1, dy: -1, tx: '0', ty: '-100%' },
    'bottom-left': { dx: -1, dy: 1, tx: '-100%', ty: '0' },
    'bottom-right': { dx: 1, dy: 1, tx: '0', ty: '0' },
});

export const PLACEMENTS = Object.keys(SIDES);

/**
 * Turn the offset (dx, dy) by `deg`, counter-clockwise on screen like a node's `angle`.
 * @param {number} dx @param {number} dy @param {number} deg
 * @returns {import('../types').Point}
 */
export function turnOffset(dx, dy, deg) {
    if (!deg) return { x: dx, y: dy };
    const a = deg * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** @param {any} a @returns {a is import('../types').SceneView} */
const isView = (a) => !!a && typeof a === 'object' && 'mark' in a && 'type' in a;

/**
 * The point of an anchor a placement names, in inner pixels: a side or corner of
 * a view's box (turned with the view), or the point itself.
 * @param {import('../types').SceneView | import('../types').Point} anchor
 * @param {string} at
 * @returns {import('../types').Point | null}
 */
export function anchorPoint(anchor, at) {
    const side = SIDES[at] || SIDES.center;
    if (!isView(anchor)) return anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y) ? { x: anchor.x, y: anchor.y } : null;
    const c = anchor.center;
    const b = anchor.box;
    if (!c) return null;
    if (!b || (side.dx === 0 && side.dy === 0)) return { x: c.x, y: c.y };
    // The point on the box, measured from the box's own centre, then turned.
    const bx = b.x + b.width / 2, by = b.y + b.height / 2;
    const t = turnOffset(bx + side.dx * b.width / 2 - c.x, by + side.dy * b.height / 2 - c.y, anchor.angle);
    return { x: c.x + t.x, y: c.y + t.y };
}

/**
 * How far CSS (a `transform: scale()` or `zoom` on an ancestor) stretches the chart's
 * container: its box on the page over its layout size. Client rects are stretched, the
 * layer's own pixels are not. Layout rounding (under a pixel) is not a scale.
 * @param {HTMLElement} host
 * @param {{ width: number, height: number }} rect  the container's box on the page
 * @returns {{ x: number, y: number }}
 */
export function hostScale(host, rect) {
    /** @param {number} shown @param {number} laid */
    const axis = (shown, laid) => (laid > 0 && shown > 0 && Math.abs(shown - laid) > 1 ? shown / laid : 1);
    return { x: axis(rect.width, host.offsetWidth), y: axis(rect.height, host.offsetHeight) };
}

/**
 * Position `el` in the layer. Returns whether it has somewhere to be.
 * @param {import('../types').Chart} chart
 * @param {HTMLElement} el
 * @param {import('../types').SceneView | import('../types').Point | null} anchor
 * @param {import('../types').Placement} [placement]
 * @param {{ host: DOMRect, k: { x: number, y: number } } | null} [frame]
 * @returns {boolean}
 */
export function position(chart, el, anchor, placement = {}, frame = null) {
    const at = placement.at || 'center';
    const side = SIDES[at] || SIDES.center;
    const p = anchor ? anchorPoint(anchor, at) : null;
    if (!p) { if (!el.hidden) el.hidden = true; return false; }
    // Inner pixels -> the page -> the layer (which fills the chart's container), whose
    // pixels are the container's own, not the page's when an ancestor scales it.
    const page = chart.toClient(p);
    let host;
    let k;
    if (frame) {
        host = frame.host;
        k = frame.k;
    } else {
        const hostEl = chart.dom();
        host = hostEl.getBoundingClientRect();
        k = hostScale(hostEl, host);
    }
    const scaled = k.x !== 1 || k.y !== 1;
    const offset = placement.offset || 0;
    const dx = placement.dx || 0;
    const dy = placement.dy || 0;
    // To a hundredth of a pixel: a scale's arithmetic leaves noise past that.
    const round = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    // Offsets and overlay size stay in screen pixels under an ancestor scale/zoom.
    const x = round((page.x - host.left + side.dx * offset + dx) / k.x);
    const y = round((page.y - host.top + side.dy * offset + dy) / k.y);
    const origin = scaled ? '0 0' : '';
    const transform = scaled
        ? `translate(${x}px, ${y}px) scale(${round(1 / k.x)}, ${round(1 / k.y)}) translate(${side.tx}, ${side.ty})`
        : `translate(${x}px, ${y}px) translate(${side.tx}, ${side.ty})`;
    if (el.hidden) el.hidden = false;
    if (el.style.transformOrigin !== origin) el.style.transformOrigin = origin;
    if (el.style.transform !== transform) el.style.transform = transform;
    return true;
}

/**
 * How far a point is from a view's box, 0 inside it. With no box, from its centre.
 * @param {import('../types').SceneView} view
 * @param {import('../types').Point} point
 * @returns {number}
 */
export function distanceToView(view, point) {
    const b = view.box;
    if (!b) return view.center ? Math.hypot(point.x - view.center.x, point.y - view.center.y) : Infinity;
    // A turned view: measure in its own frame.
    if (view.angle && view.center) {
        const c = view.center;
        const t = turnOffset(point.x - c.x, point.y - c.y, -view.angle);
        point = { x: c.x + t.x, y: c.y + t.y };
    }
    const dx = Math.max(b.x - point.x, 0, point.x - (b.x + b.width));
    const dy = Math.max(b.y - point.y, 0, point.y - (b.y + b.height));
    return Math.hypot(dx, dy);
}

/**
 * The view nearest a point, within `reach`.
 * @param {import('../types').SceneView[]} views
 * @param {import('../types').Point} point
 * @param {number} reach
 * @returns {import('../types').SceneView | null}
 */
export function nearestView(views, point, reach) {
    /** @type {import('../types').SceneView | null} */
    let best = null;
    let bestD = Infinity;
    for (const v of views) {
        const d = distanceToView(v, point);
        if (d <= reach && d < bestD) { best = v; bestD = d; }
    }
    return best;
}
