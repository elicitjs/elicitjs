// @ts-check
// guides.annotate: a short annotation about the chart (what to do, or what a piece
// means) set beside the plot on one side, or inside it, with a line to the piece
// it is about.
//
//   elicit.guides.annotate('Drag a bar to your estimate', { at: { mark: 'bars', index: 2 } })
//   elicit.guides.annotate('Last year', { at: { x: 2024, y: 31 }, side: 'inside' })
//
// An annotation beside the plot reserves a band of the chart's margin on its side
// (`reserve`, read by the layout pass), outside the axes and legends, so the
// plot shrinks and nothing is covered. An edit's `guide: { annotate }` makes one
// pointed at the edit's own mark (edit/guide.js).
import { labelSurface } from '../core/theme.js';
import { GUIDE_OPTIONS } from '../vocabulary.js';
import { warnUnknownGuideOptions, resolveGuideOptions, placeable } from './shared.js';
import { measureBlock, textBox } from '../core/measure.js';
import { fillBox } from '../renderers/shared.js';
import { warn } from '../core/dev.js';

const SIDES = ['top', 'right', 'bottom', 'left', 'inside'];
const LINES = ['elbow', 'straight', false];
const SHOWS = ['always', 'until-used', 'hover'];

/** Between the annotation's text and its band's inner edge, px. */
const GAP = 12;
/** Past the text on the band's outer side, px. */
const OUTER = 4;
/** How far an inside annotation sits from what it points at, px. */
const REACH = 26;
/** Where an annotation wraps when `width` is unset: beside the plot, and above or below it. */
const WIDTH_BESIDE = 140;
const WIDTH_ACROSS = 240;

/** Read when the guide is made: what the annotation is and the room it takes. */
const KEEP = ['text', 'side', 'line', 'show', 'yield', 'width', 'fontSize'];

let made = 0;

/**
 * The verb for an edit's gesture, the text of `guide: { annotate: true }`.
 * @param {string | undefined} gesture
 * @returns {string | null}
 */
export function gestureText(gesture) {
    switch (gesture || 'drag') {
        case 'drag': return 'Drag';
        case 'click': return 'Click';
        case 'dblclick': return 'Double-click';
        case 'wheel': return 'Scroll';
        case 'hover': return 'Hover';
        default: return null;
    }
}

/**
 * The annotation's tokens: the theme's `guide.annotate`, its text in the axis label ink
 * and its line in the axis ink when they are unset, so a dark theme needs none.
 * @param {any} theme
 */
function tokens(theme) {
    const t = (theme && theme.guide && theme.guide.annotate) || {};
    const axis = (theme && theme.axis) || {};
    return {
        fill: t.fill || axis.labelFill || '#374151',
        stroke: t.stroke || axis.stroke || '#6b7280',
        fontSize: t.fontSize != null ? t.fontSize : 12,
        fontWeight: t.fontWeight != null ? t.fontWeight : 500,
        dot: t.dot != null ? t.dot : 2.5,
    };
}

/**
 * The guide `guides.annotate` makes, and an edit's `guide: { annotate }`.
 * @param {any} text
 * @param {any} options
 * @param {{ owner?: { featureId: string, edit: any } }} [from] an edit's annotation: the
 *   edit whose use hides an `until-used` annotation, and whose mark `at` defaults to
 * @returns {import('../types').Guide}
 */
export function annotateGuide(text, options, from = {}) {
    const id = ++made;
    const { side = 'right', line = 'elbow', show = 'always', yield: yields = true, fontSize: ownSize } = options;
    let width = options.width;
    if (!SIDES.includes(side)) {
        warn('invalid-value', `guides.annotate:side:${side}`, `guides.annotate({ side }) takes ${SIDES.map((s) => `'${s}'`).join(', ')}, not ${JSON.stringify(side)}. It is drawn on the right.`, { at: 'side' });
    }
    if (!LINES.includes(line)) {
        warn('invalid-value', `guides.annotate:line:${line}`, `guides.annotate({ line }) takes 'elbow', 'straight' or false, not ${JSON.stringify(line)}. It draws an elbow.`, { at: 'line' });
    }
    if (!SHOWS.includes(show)) {
        warn('invalid-value', `guides.annotate:show:${show}`, `guides.annotate({ show }) takes ${SHOWS.map((s) => `'${s}'`).join(', ')}, not ${JSON.stringify(show)}. It is always shown.`, { at: 'show' });
    }
    if (width != null && !(typeof width === 'number' && width > 0)) {
        warn('invalid-value', `guides.annotate:width:${width}`, `guides.annotate({ width }) is a number of px above 0, not ${JSON.stringify(width)}.`, { at: 'width' });
        width = undefined;
    }
    const where = SIDES.includes(side) ? side : 'right';
    const across = where === 'top' || where === 'bottom';
    const wrapAt = width != null ? width : (across ? WIDTH_ACROSS : WIDTH_BESIDE);
    const shown = SHOWS.includes(show) ? show : 'always';
    const owner = from.owner || null;

    // The wrapped text, measured once per theme and font: the theme's, else the page's.
    /** @type {{ theme: any, fontFamily: string | undefined, block: ReturnType<typeof measureBlock>, t: ReturnType<typeof tokens> } | null} */
    let memo = null;
    /** @param {any} theme @param {string | null} [hostFamily] */
    const blockFor = (theme, hostFamily) => {
        const fontFamily = (theme && theme.font && theme.font.family) || hostFamily || undefined;
        if (memo && memo.theme === theme && memo.fontFamily === fontFamily) return memo;
        const t = tokens(theme);
        const size = ownSize != null ? ownSize : t.fontSize;
        const block = measureBlock(String(text), {
            maxWidth: wrapAt, fontSize: size, fontFamily, fontWeight: t.fontWeight, lineHeight: Math.round(size * 1.3),
        });
        memo = { theme, fontFamily, block, t: { ...t, fontSize: size } };
        return memo;
    };

    /** @type {any} */
    const guide = {
        views: 'state',
        type: 'annotate',
        // A `hover` annotation reads the pointer; a yielding one reads `ui.acting`,
        // which the engine draws again for when it changes.
        tracksPointer: shown === 'hover',
        yields: !!yields,
        /**
         * The band this annotation needs beside the plot, on its side: none inside it.
         * @param {any} theme
         * @param {string | null} [hostFamily]
         * @returns {{ side: string, size: number } | null}
         */
        reserve: (theme, hostFamily) => {
            if (where === 'inside' || text == null || text === '') return null;
            const { block } = blockFor(theme, hostFamily);
            // A little spare: a web font may load after the text was measured.
            return { side: where, size: GAP + (across ? block.height : block.width * 1.06) + OUTER };
        },
        build: (/** @type {any} */ _rows, /** @type {any} */ _scales, /** @type {number} */ W, /** @type {number} */ H, /** @type {any} */ ctx) => {
            if (text == null || text === '') return [];
            const ui = ctx.ui || {};
            const { at, fill, stroke } = resolveGuideOptions(options, ctx, KEEP);
            const { block, t } = blockFor(ctx.theme, ctx.hostFamily);
            const ink = fill || t.fill, lineInk = stroke || t.stroke;

            // How visible it is: gone once used or while the pointer is away,
            // faded while the pointer is on something it can act on.
            const anchor = typeof at === 'function' ? at(ctx) : at;
            const target = anchorOf(anchor, owner, ctx, W, H, where);
            const used = usedFor(owner, anchor, ctx);
            const hidden = !target || (shown === 'until-used' && used) || (shown === 'hover' && !ui.pointer);
            const goal = hidden || (yields && ui.acting) ? 0 : 1;
            const opacity = eased(ctx.motion, id, goal);
            if (!target || opacity <= 0) return [];

            const m = ctx.margins || { top: 0, right: 0, bottom: 0, left: 0 };
            const band = (ctx.annotationBands && ctx.annotationBands[where]) || { from: 0, size: 0 };
            // The block's ink: its lines, the last one only as tall as the text.
            const w = block.width * 1.06, h = (block.lines.length - 1) * block.lineHeight + t.fontSize;
            const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));

            /** @type {any[]} */
            const nodes = [];
            const paint = { pointerEvents: 'none', guide: true, unclipped: true };
            let tx, ty, anchorText, lx, ly;
            let p = facing(target, where);
            if (where === 'right' || where === 'left') {
                const edge = where === 'right' ? W + band.from : -band.from;
                p = { x: where === 'right' ? Math.min(p.x, edge) : Math.max(p.x, edge), y: p.y };
                tx = where === 'right' ? edge + GAP : edge - GAP;
                anchorText = where === 'right' ? 'start' : 'end';
                ty = clamp(p.y - h / 2, -m.top, H + m.bottom - h);
                lx = where === 'right' ? tx - 4 : tx + 4;
                ly = ty + h / 2;
            } else if (where === 'top' || where === 'bottom') {
                const edge = where === 'bottom' ? H + band.from : -band.from;
                p = { x: p.x, y: where === 'bottom' ? Math.min(p.y, edge) : Math.max(p.y, edge) };
                const cx = clamp(p.x, -m.left + w / 2, W + m.right - w / 2);
                tx = cx;
                anchorText = 'middle';
                ty = where === 'bottom' ? edge + GAP : edge - GAP - h;
                lx = cx;
                ly = where === 'bottom' ? ty - 3 : ty + h + 3;
            } else {
                // Inside: towards the middle of the plot from what it points at, on a backing.
                const right = target.cx < W / 2, below = target.cy < H / 2;
                const q = facing(target, right ? 'right' : 'left');
                p = { x: q.x, y: target.cy };
                // With no line it sits right beside the point.
                const pad = 4, reach = line === false ? 2 : REACH;
                const bx = clamp(right ? p.x + reach : p.x - reach - w - pad * 2, 0, Math.max(0, W - w - pad * 2));
                const by = clamp(below ? p.y + reach * 0.6 : p.y - reach * 0.6 - h - pad * 2, 0, Math.max(0, H - h - pad * 2));
                nodes.push({
                    type: 'rect', x: bx, y: by, width: w + pad * 2, height: h + pad * 2, rx: 3,
                    fill: labelSurface(ctx.theme), opacity: 0.88 * opacity, ...paint,
                });
                tx = bx + pad;
                ty = by + pad;
                anchorText = 'start';
                lx = right ? bx : bx + w + pad * 2;
                ly = by + (h + pad * 2) / 2;
            }

            if (line !== false) {
                const d = line === 'straight'
                    ? `M${lx},${ly} L${p.x},${p.y}`
                    : where === 'top' || where === 'bottom'
                        ? `M${lx},${ly} L${lx},${(ly + p.y) / 2} L${p.x},${(ly + p.y) / 2} L${p.x},${p.y}`
                        : `M${lx},${ly} L${(lx + p.x) / 2},${ly} L${(lx + p.x) / 2},${p.y} L${p.x},${p.y}`;
                nodes.push({ type: 'path', d, fill: 'none', stroke: lineInk, strokeWidth: 1, opacity: opacity, ...paint });
                if (t.dot > 0) nodes.push({ type: 'circle', cx: p.x, cy: p.y, r: t.dot, fill: ink, opacity, ...paint });
            }
            nodes.push({
                // `y` is the first line's baseline.
                type: 'text', x: tx, y: ty + t.fontSize * 0.8, text: block.lines.join('\n'), lines: block.lines,
                lineHeight: block.lineHeight, lineAnchor: 'top', textAnchor: anchorText,
                fill: ink, fontSize: t.fontSize, fontWeight: t.fontWeight, opacity, ...paint,
            });
            return nodes;
        },
    };
    return guide;
}

/**
 * An annotation about the chart, beside the plot or inside it, with a line to what it is about.
 * @param {string} text
 * @param {import('../types').AnnotateGuideOptions} [options]
 * @returns {import('../types').Guide}
 */
export function annotate(text, options = {}) {
    warnUnknownGuideOptions('annotate', options, GUIDE_OPTIONS.annotate);
    if (text == null || text === '' || typeof text !== 'string') {
        warn('missing-option', 'guides.annotate:text', 'guides.annotate(text) needs the annotation\'s text as its first argument, a string. It draws nothing.', { at: 'text' });
    }
    const { at, side, line, show, yield: yields, width, fill, stroke, fontSize } = options;
    return annotateGuide(typeof text === 'string' ? text : '', { at, side, line, show, yield: yields, width, fill, stroke, fontSize });
}

/**
 * The opacity an annotation is drawn at this frame, eased toward `goal` on the chart's
 * clock (0 or 1). With no motion it is the goal.
 * @param {any} motion @param {number} id @param {number} goal
 */
function eased(motion, id, goal) {
    if (!motion) return goal;
    const drawn = motion.track(`guide:annotate:${id}`).step(new Map([['o', { w: goal * 100 }]]), { start: () => ({ w: goal * 100 }) });
    const v = drawn.get('o');
    return v ? Math.max(0, Math.min(1, v.w / 100)) : goal;
}

/**
 * Has the user used what the annotation is about? An edit's annotation: that edit. An annotation
 * at a mark: an edit of that mark. Any other: any edit of the chart.
 * @param {{ featureId: string, edit: any } | null} owner @param {any} anchor @param {any} ctx
 */
function usedFor(owner, anchor, ctx) {
    const used = ctx.ui && ctx.ui.used;
    if (!used || !used.size) return false;
    // The engine hands edits around as copies: one edit is one `apply`.
    if (owner) return [...(used.get(owner.featureId) || [])].some((e) => e === owner.edit || e.apply === owner.edit.apply);
    const mark = anchor && typeof anchor === 'object' ? anchor.mark : null;
    if (mark == null) return true;
    for (const fid of used.keys()) if (fid === mark || String(fid).startsWith(`${mark}/`)) return true;
    return false;
}

// Nodes that are the engine's own, not the drawing (as `chart.scene` leaves out).
const internal = (/** @type {any} */ n) => !n || n.ghost || n.guide || n.effect || n.background || n.hit || n.rough;

/** @param {any} node @returns {{ x: number, y: number, width: number, height: number } | null} */
function boxOf(node) {
    if (node.type === 'text') return textBox(node);
    if (node.type === 'line') {
        return {
            x: Math.min(node.x1, node.x2), y: Math.min(node.y1, node.y2),
            width: Math.abs(node.x2 - node.x1), height: Math.abs(node.y2 - node.y1),
        };
    }
    if (node.type === 'image' && node.width != null) return { x: node.x, y: node.y, width: node.width, height: node.height };
    const b = fillBox(node);
    return b && [b.x, b.y, b.width, b.height].every(Number.isFinite) ? b : null;
}

/**
 * @param {{ x: number, y: number, width: number, height: number }[]} boxes
 */
function union(boxes) {
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.width)), y1 = Math.max(...boxes.map((b) => b.y + b.height));
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * What an annotation points at, as a box in plot pixels (a point is a box of no size),
 * with its centre; null when there is nothing to point at this frame.
 *   omitted         the plot
 *   { mark }        the mark's piece nearest the annotation's side (inside: all of it)
 *   { mark, index } that row's pieces
 *   { x, y }        a point in data values; an omitted one is the plot's middle
 * @param {any} anchor @param {{ featureId: string } | null} owner @param {any} ctx
 * @param {number} W @param {number} H @param {string} side
 * @returns {{ x: number, y: number, width: number, height: number, cx: number, cy: number } | null}
 */
function anchorOf(anchor, owner, ctx, W, H, side) {
    /** @param {{ x: number, y: number, width: number, height: number } | null} b */
    const withCentre = (b) => (b ? { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 } : null);
    if (anchor == null) {
        if (owner) anchor = { mark: owner.featureId };
        else return withCentre({ x: 0, y: 0, width: W, height: H });
    }
    if (typeof anchor !== 'object') {
        warn('invalid-value', `guides.annotate:at:${typeof anchor}`, 'guides.annotate({ at }) is { mark, index }, { x, y } or a function of the chart context that returns one.', { at: 'at' });
        return null;
    }
    const mark = anchor.mark != null ? anchor.mark : (owner && anchor.x === undefined && anchor.y === undefined ? owner.featureId : null);
    if (mark != null) {
        const features = (ctx.features || []).filter((/** @type {any} */ f) => f.id === mark || String(f.id).startsWith(`${mark}/`));
        if (!features.length) {
            warn('unknown-name', `guides.annotate:mark:${mark}`, `guides.annotate({ at: { mark: ${JSON.stringify(mark)} } }): the chart has no mark with that id.`, { at: 'at.mark' });
            return null;
        }
        /** @type {Map<number | string, { x: number, y: number, width: number, height: number }[]>} */
        const pieces = new Map();
        for (const f of features) {
            const row = anchor.index != null && f.table != null && ctx.rowIndexOf ? ctx.rowIndexOf(f.table, anchor.index) : anchor.index;
            for (const node of (ctx.featureNodes && ctx.featureNodes[f.id]) || []) {
                if (internal(node)) continue;
                if (anchor.index != null && node.index !== row) continue;
                const b = boxOf(node);
                if (!b) continue;
                const key = node.index != null ? node.index : `${f.id}:${pieces.size}`;
                const list = pieces.get(key) || [];
                list.push(b);
                pieces.set(key, list);
            }
        }
        if (!pieces.size) return null;
        const rows = [...pieces.values()].map(union);
        if (anchor.index != null || side === 'inside') return withCentre(union(rows));
        // The piece nearest the annotation's side.
        /** @param {{ x: number, y: number, width: number, height: number }} b */
        const reach = (b) => (side === 'right' ? b.x + b.width : side === 'left' ? -b.x
            : side === 'bottom' ? b.y + b.height : -b.y);
        return withCentre(rows.reduce((best, b) => (reach(b) > reach(best) ? b : best)));
    }
    const { scales } = ctx;
    /** @param {'x' | 'y'} axis @param {number} middle */
    const along = (axis, middle) => {
        const v = anchor[axis];
        if (v === undefined) return middle;
        const scale = scales && scales[axis];
        if (!scale || !placeable('annotate', axis, scale, v)) return null;
        const px = scale.encode(v);
        return Number.isFinite(px) ? px : null;
    };
    const x = along('x', W / 2), y = along('y', H / 2);
    if (x == null || y == null) return null;
    return withCentre({ x, y, width: 0, height: 0 });
}

/**
 * The point of a box that faces `side`: the middle of that edge.
 * @param {{ x: number, y: number, width: number, height: number }} b @param {string} side
 */
function facing(b, side) {
    const mx = b.x + b.width / 2, my = b.y + b.height / 2;
    if (side === 'left') return { x: b.x, y: my };
    if (side === 'right') return { x: b.x + b.width, y: my };
    if (side === 'top') return { x: mx, y: b.y };
    if (side === 'bottom') return { x: mx, y: b.y + b.height };
    return { x: mx, y: my };
}
