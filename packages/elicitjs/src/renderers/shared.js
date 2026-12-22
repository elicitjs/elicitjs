// @ts-check
// Paint vocabulary shared by the SVG and canvas renderers.
// Curves and path generators live in core/curves.js; re-exported for one import.
export { CURVES, resolveCurve, lineGenerator, areaGenerator, definedPoint } from '../core/curves.js';
import { warn, warningsEnabled } from '../core/dev.js';
import { requestFrame } from '../core/util.js';
import { hitTestTouch, clipVisible } from '../edit/pick.js';
import { markCenter } from '../edit/shared.js';

// Style channels every mark may set, with their SVG attribute. The canvas
// renderer maps `field` to a 2D-context property. A new style channel is one row here.
/** @type {{ field: string, svgAttr: string }[]} */
export const STYLE_FIELDS = [
    { field: 'fill', svgAttr: 'fill' },
    { field: 'stroke', svgAttr: 'stroke' },
    { field: 'strokeWidth', svgAttr: 'stroke-width' },
    { field: 'strokeDasharray', svgAttr: 'stroke-dasharray' },
    { field: 'strokeLinecap', svgAttr: 'stroke-linecap' },
    { field: 'strokeLinejoin', svgAttr: 'stroke-linejoin' },
    { field: 'opacity', svgAttr: 'opacity' },
    { field: 'fillOpacity', svgAttr: 'fill-opacity' },
    { field: 'strokeOpacity', svgAttr: 'stroke-opacity' }
];

/**
 * The box a node's `fillImage` is placed in: its own box, unrotated. A path
 * uses its outline `points`; one without them has no box (null).
 * @param {any} node
 * @returns {{ x: number, y: number, width: number, height: number } | null}
 */
export function fillBox(node) {
    if (node.type === 'rect') return { x: node.x, y: node.y, width: Math.max(0, node.width), height: Math.max(0, node.height) };
    if (node.type === 'circle') {
        const r = Math.max(0, node.r != null ? node.r : 5);
        return { x: node.cx - r, y: node.cy - r, width: 2 * r, height: 2 * r };
    }
    if (node.type === 'ellipse') {
        const rx = Math.max(0, node.rx != null ? node.rx : 5);
        const ry = Math.max(0, node.ry != null ? node.ry : 5);
        return { x: node.cx - rx, y: node.cy - ry, width: 2 * rx, height: 2 * ry };
    }
    if (node.type === 'path') {
        const pts = (node.points || []).filter((/** @type {any} */ p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
        if (!pts.length) return null;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
        return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    }
    return null;
}

/**
 * Where a picture of `iw × ih` px lands in `box`, as CSS lays out an <img> or a
 * background image: one tile sized by `fit`, placed by `position`, and whether it
 * repeats on each axis. Every fit but 'fill' needs the picture's own size.
 * @param {import('../types').FillImage} pic
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {number} iw @param {number} ih
 * @returns {{ x: number, y: number, width: number, height: number, repeatX: boolean, repeatY: boolean }}
 */
export function imageLayout(pic, box, iw, ih) {
    let width = box.width, height = box.height;
    if (pic.fit !== 'fill' && iw > 0 && ih > 0) {
        const contain = Math.min(box.width / iw, box.height / ih);
        const k = pic.fit === 'cover' ? Math.max(box.width / iw, box.height / ih)
            : pic.fit === 'none' ? 1
                : pic.fit === 'scale-down' ? Math.min(1, contain)
                    : contain;
        width = iw * k;
        height = ih * k;
    }
    const [fx, fy] = pic.position || [0.5, 0.5];
    return {
        x: box.x + (box.width - width) * fx,
        y: box.y + (box.height - height) * fy,
        width,
        height,
        repeatX: pic.repeat === 'repeat' || pic.repeat === 'repeat-x',
        repeatY: pic.repeat === 'repeat' || pic.repeat === 'repeat-y',
    };
}

/**
 * Every tile of a layout that meets the box: the one tile, or its repeats.
 * A tile under 1px repeats nowhere.
 * @param {ReturnType<typeof imageLayout>} at
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @returns {{ x: number, y: number }[]}
 */
export function imageTiles(at, box) {
    /** @param {boolean} repeat @param {number} start @param {number} step @param {number} lo @param {number} hi */
    const along = (repeat, start, step, lo, hi) => {
        if (!repeat || !(step >= 1)) return [start];
        const out = [];
        for (let v = start - Math.ceil((start - lo) / step) * step; v < hi; v += step) out.push(v);
        return out;
    };
    const xs = along(at.repeatX, at.x, at.width, box.x, box.x + box.width);
    const ys = along(at.repeatY, at.y, at.height, box.y, box.y + box.height);
    return ys.flatMap((y) => xs.map((x) => ({ x, y })));
}

/**
 * Partition scene nodes into paint layers. Within a layer, array order is
 * z-order; the engine has already settled it (`paintOrder` in core/scene.js).
 *
 * Paint stack (bottom → top):
 *   background → guideRegions → guideRegionsChrome → marks → chrome →
 *   guideFront → guideFrontChrome → effects → effectsChrome → top → topChrome
 *
 * Guide rects sit behind marks unless `front`; other guide nodes go above.
 * An `atop` mark (a port dot, a link's end handle) paints in `top`, above the
 * effect overlays, so a hovered node's outline never covers it. An `inPlace`
 * effect (a glyph part's outline) goes with the marks, in scene order.
 * Under `clip`, marks, guides and effects are clipped; their `unclipped` nodes
 * go to the `…Chrome` layer beside them, painted without the clip.
 *
 * @param {any[]} children `scene.children`
 * @param {{ clip?: boolean }} [opts]
 * @returns {{
 *   background: any[],
 *   guideRegions: any[],
 *   guideRegionsChrome: any[],
 *   marks: any[],
 *   chrome: any[],
 *   guideFront: any[],
 *   guideFrontChrome: any[],
 *   effects: any[],
 *   effectsChrome: any[],
 *   top: any[],
 *   topChrome: any[]
 * }}
 */
export function partitionScene(children, opts = {}) {
    const clip = !!opts.clip;
    /** @type {any[]} */
    const background = [];
    /** @type {any[]} */
    const guideRegions = [];
    /** @type {any[]} */
    const marks = [];
    /** @type {any[]} */
    const guideFront = [];
    /** @type {any[]} */
    const guideRegionsChrome = [];
    /** @type {any[]} */
    const guideFrontChrome = [];
    /** @type {any[]} */
    const effects = [];
    /** @type {any[]} */
    const chrome = [];
    /** @type {any[]} */
    const effectsChrome = [];
    /** @type {any[]} */
    const top = [];
    /** @type {any[]} */
    const topChrome = [];

    for (const n of children || []) {
        if (!n) continue;
        // Effects win over guide: a select outline is also tagged `guide`. An
        // `inPlace` one (a glyph part's) paints in the mark layer, after its part.
        if (n.effect && !n.inPlace) {
            (clip && n.unclipped ? effectsChrome : effects).push(n);
            continue;
        }
        if (n.background) {
            background.push(n);
            continue;
        }
        if (n.guide && !n.inPlace) {
            // A guide rect is a band behind the marks unless it is `front` (a tip's box).
            const free = clip && n.unclipped;
            if (n.type === 'rect' && !n.front) (free ? guideRegionsChrome : guideRegions).push(n);
            else (free ? guideFrontChrome : guideFront).push(n);
            continue;
        }
        if (n.atop) (clip && n.unclipped ? topChrome : top).push(n);
        else (clip && n.unclipped ? chrome : marks).push(n);
    }
    return { background, guideRegions, guideRegionsChrome, marks, chrome, guideFront, guideFrontChrome, effects, effectsChrome, top, topChrome };
}

// What a node leaves unset is painted with its layer's default for its type,
// in both renderers and in looks/rough.js. A text's `textAnchor` is its default
// anchor. A layer draws only the types it lists here (background images aside).
// Guide regions are guide rects.
const BARE = { fill: 'none', stroke: 'none', strokeWidth: 1, opacity: 1 };
const PATH = { fill: 'none', stroke: 'black', strokeWidth: 1, opacity: 1 };
/** @type {Record<'background' | 'marks' | 'guide' | 'effect', Record<string, Record<string, any>>>} */
export const LAYER_PAINT = {
    background: {
        rect: BARE,
        circle: BARE,
        line: { stroke: '#6b7280', strokeWidth: 1, opacity: 1 },
        text: { fill: '#374151', opacity: 1, textAnchor: 'middle' },
        path: PATH,
    },
    marks: {
        path: PATH,
        rect: { fill: 'black' },
        circle: { fill: 'black' },
        ellipse: { fill: 'black' },
        line: { stroke: 'black', strokeWidth: 1, opacity: 1 },
        text: { fill: 'black', opacity: 1, textAnchor: 'middle' },
    },
    guide: {
        rect: BARE,
        line: { stroke: 'black', strokeWidth: 1, opacity: 1 },
        circle: BARE,
        path: PATH,
        text: { fill: 'black', opacity: 1, textAnchor: 'start' },
    },
    effect: { circle: BARE, rect: BARE, ellipse: BARE, line: BARE, path: BARE },
};

// The node types each paint layer draws, in both renderers.
const MARK_TYPES = Object.keys(LAYER_PAINT.marks);
const GUIDE_TYPES = Object.keys(LAYER_PAINT.guide);
const EFFECT_TYPES = Object.keys(LAYER_PAINT.effect);
/** @type {Record<string, { types: string[], name: string }>} */
const LAYER_TYPES = {
    background: { types: ['image', ...Object.keys(LAYER_PAINT.background)], name: 'the background (`background: true`)' },
    marks: { types: MARK_TYPES, name: 'the mark layer' },
    chrome: { types: MARK_TYPES, name: 'the mark layer' },
    top: { types: MARK_TYPES, name: 'the mark layer' },
    topChrome: { types: MARK_TYPES, name: 'the mark layer' },
    guideFront: { types: GUIDE_TYPES, name: 'a guide' },
    guideFrontChrome: { types: GUIDE_TYPES, name: 'a guide' },
    effects: { types: EFFECT_TYPES, name: 'the effect layer' },
    effectsChrome: { types: EFFECT_TYPES, name: 'the effect layer' },
};

/**
 * Warn about each node a layer has no drawing for, so it is not dropped in silence.
 * @param {ReturnType<typeof partitionScene>} layers
 * @returns {void}
 */
export function warnUndrawn(layers) {
    if (!warningsEnabled()) return;
    for (const [layer, { types, name }] of Object.entries(LAYER_TYPES)) {
        for (const n of /** @type {any} */ (layers)[layer] || []) {
            if (types.includes(n.type)) continue;
            warn(
                'authoring', `render:type:${layer}:${n.type}`,
                `a node of type "${n.type}" in ${name} is not drawn: that layer draws ${types.join(', ')}.`
            );
        }
    }
}

/**
 * Throttle a handler to one call per animation frame, keeping the last arguments.
 * `cancel()` drops a pending call.
 * @template {(...args: any[]) => void} F
 * @param {F} fn
 * @returns {F & { cancel: () => void }}
 */
export function frameThrottle(fn) {
    /** @type {any[] | null} */
    let pending = null;
    let scheduled = false;
    const throttled = /** @type {any} */ ((/** @type {any[]} */ ...args) => {
        pending = args;
        if (scheduled) return;
        scheduled = true;
        requestFrame(() => {
            scheduled = false;
            const a = pending;
            pending = null;
            if (a) fn(...a);
        });
    });
    throttled.cancel = () => { pending = null; };
    return throttled;
}

/**
 * Modifier keys a `when` predicate reads. A change re-reports the plane hover
 * so the engine re-arbitrates without a pointer move.
 */
export const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Control', 'Meta']);

// Gesture thresholds in px, the same in every renderer.
// A press on a mark that moves no further than this is still a click.
export const CLICK_DISTANCE = 4;
// A press on the plane becomes a drag once it has moved further than this.
export const PLANE_DRAG_THRESHOLD = 3;
// A finger wobbles more than a mouse: a touch press is a tap until it moves this far.
export const TOUCH_TAP_DISTANCE = 10;

/**
 * How far a press may move and still be a tap (mark click) or not yet a drag
 * (plane), by what pressed.
 * @param {string | undefined} pointerType
 * @param {number} mouse the threshold for a mouse or pen
 * @returns {number}
 */
export function tapDistance(pointerType, mouse) {
    return pointerType === 'touch' ? Math.max(mouse, TOUCH_TAP_DISTANCE) : mouse;
}

/**
 * Does this device have a touch screen? The SVG renderer draws touch targets
 * then. `any-pointer`, so a laptop with a touch screen counts.
 * @returns {boolean}
 */
export function hasTouch() {
    return typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;
}

/**
 * A wheel event's deltas in px, whatever unit the browser reports them in.
 * @param {any} event
 * @returns {{ deltaX: number, deltaY: number }}
 */
export function wheelDelta(event) {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    return { deltaX: (event.deltaX || 0) * unit, deltaY: (event.deltaY || 0) * unit };
}

/**
 * The cursor over a node that only answers hover (a label lit by a row-wide
 * hover). A press there reaches the editable node beneath it, else the plane
 * (dispatch routes it so), and the cursor shows what the press reaches.
 * @param {any[]} children the scene's nodes
 * @param {{ x: number, y: number, width: number, height: number } | null} clip
 * @param {number} x scene px
 * @param {number} y scene px
 * @param {string | null} [planeCursor]
 * @returns {string}
 */
export function cursorBeneath(children, clip, x, y, planeCursor = null) {
    const node = hitTestTouch(clipVisible(children, x, y, clip || null), x, y, 0, false);
    if (!node) return planeCursor || 'default';
    if (node.effectStyle && node.effectStyle.cursor != null) return node.effectStyle.cursor;
    return node.cursor || 'move';
}

/**
 * The cursor a node asks for: an effect's, else its own when editable.
 * @param {any} node
 * @returns {string}
 */
export function cursorOf(node) {
    if (node.effectStyle && node.effectStyle.cursor != null) return node.effectStyle.cursor;
    return node.editable ? (node.cursor || 'move') : 'default';
}

/** The same mark or handle from one frame to the next. @param {any} n @returns {string | null} */
export const handleKeyOf = (n) => (n ? `${n.featureId}:${n.index}:${n.channel ?? ''}:${n.side ?? ''}` : null);

/**
 * The cursor through a drag: that of the held node as this frame drew it, wherever
 * the pointer has gone. Null when the frame did not draw it.
 * @param {any[]} children the scene's nodes
 * @param {any} held the node the drag took
 * @returns {string | null}
 */
export function heldCursor(children, held) {
    const key = handleKeyOf(held);
    const live = (children || []).find((n) => n && n.editable && handleKeyOf(n) === key);
    return live ? cursorOf(live) : null;
}

/** Each arrow key's step, [dx, dy] in pixel space: up is negative y. @type {Record<string, [-1 | 0 | 1, -1 | 0 | 1]>} */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * The gesture a key press on a focused node makes, or null. An arrow key is a
 * `nudge`: one step, not a pixel delta, which the engine sizes from the scale.
 * Enter and Space press the node as a button: a `click` at its centre. A key it
 * takes no longer scrolls the page. Only `focusable` nodes answer.
 * @param {any} event the keydown
 * @param {any} node
 * @returns {any | null}
 */
export function keyGesture(event, node) {
    if (!node || !node.focusable) return null;
    if (event.key === 'Enter' || event.key === ' ') {
        // A held key repeats; one press is one click.
        if (!node.clickable || event.repeat) return null;
        event.preventDefault();
        const c = markCenter(node);
        return c ? { type: 'click', x: c.cx, y: c.cy, node, rawEvent: event } : null;
    }
    const step = ARROWS[event.key];
    if (!step) return null;
    event.preventDefault();
    return { type: 'nudge', node, dx: step[0], dy: step[1], coarse: !!event.shiftKey, rawEvent: event };
}

/**
 * How a node shows to the keyboard and to a screen reader.
 * @param {any} node
 * @returns {{ tabindex: 0 | null, role: string | null, label: string | null }}
 */
export function focusAttrs(node) {
    return {
        tabindex: node.focusable ? 0 : null,
        role: node.clickable ? 'button' : node.focusable ? 'group' : null,
        label: node.ariaLabel ?? null,
    };
}
