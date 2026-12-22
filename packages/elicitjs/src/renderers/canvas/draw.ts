// Paints FeatureNodes with canvas 2D calls: same node types, layers and style
// defaults as the D3 renderer. No interaction here.
import { markCenter } from '../../edit/shared.ts';
import { STYLE_FIELDS, LAYER_PAINT, lineGenerator, partitionScene, definedPoint, fillBox, imageLayout, imageTiles, warnUndrawn } from '../shared.ts';
import { warn } from '../../core/dev.ts';
import { textBox } from '../../core/measure.ts';
import { clamp, degToRad } from '../../core/util.ts';
import { filterPixels } from './filter.ts';
import type { FeatureNode, Theme } from '../../types.ts';

// The font for the current paint pass (the theme's, else the host page's), set by
// paintScene and read by text().
let activeFont: { family: string | null, size: number } | null = null;
/** The x-height of each font in this paint: a font may load between two. */
const xHeights: Map<string, number> = new Map();
// The renderer's image cache and repaint hook for the current paint pass, set by
// paintScene and read wherever a picture is drawn.
let activeImages: { cache: Map<string, any>, requestRepaint: () => void } | null = null;

// The most pictures one renderer keeps. A map panned far loads tile after tile;
// past this many, the least recently drawn is dropped. Well above what one frame draws.
export const IMAGE_CACHE_SIZE = 512;

/**
 * A loaded picture, or null while it loads. A miss starts the load and repaints
 * when it arrives; a failed load warns once. Each use moves the picture to the
 * back of the cache, and the front is dropped past IMAGE_CACHE_SIZE.
 */
function loadImage(href: string): HTMLImageElement | null {
    if (!activeImages || typeof Image === 'undefined') return null;
    const { cache, requestRepaint } = activeImages;
    let entry = cache.get(href);
    if (entry) {
        cache.delete(href);
    } else {
        const img = new Image();
        entry = { img, ready: false };
        const e = entry;
        // A picture dropped while it loaded asks for no repaint.
        img.onload = () => { e.ready = true; if (cache.get(href) === e) requestRepaint(); };
        img.onerror = () => warn('load-failed', 'image:load', `could not load the image "${href}" (later failures are not reported).`);
        img.src = href;
    }
    cache.set(href, entry);
    for (const old of cache.keys()) {
        if (cache.size <= IMAGE_CACHE_SIZE) break;
        cache.delete(old);
    }
    return entry.ready ? entry.img : null;
}

/**
 * Paint a node's `fillImage` inside its shape (the current path, or `shape`), in
 * place of its fill: clears `s.fill` so only the stroke paints after. An effect's
 * fill wins over the picture.
 * @param s resolved style
 */
function paintFillImage(ctx: CanvasRenderingContext2D, node: FeatureNode, s: Record<string, any>, shape?: Path2D) {
    const pic = node.fillImage;
    if (!pic || (node.effectStyle && node.effectStyle.fill != null)) return;
    s.fill = 'none';
    const box = fillBox(node);
    if (!box || !(box.width > 0 && box.height > 0)) return;
    const img = loadImage(pic.href);
    if (!img) return;
    ctx.save();
    shape ? ctx.clip(shape) : ctx.clip();
    ctx.globalAlpha = (s.opacity != null ? s.opacity : 1) * (s.fillOpacity != null ? s.fillOpacity : 1);
    const at = imageLayout(pic, box, img.naturalWidth, img.naturalHeight);
    for (const t of imageTiles(at, box)) ctx.drawImage(img, t.x, t.y, at.width, at.height);
    ctx.restore();
}

// SVG text-anchor -> canvas textAlign. `middle` is the only rename.
const ALIGN: Record<string, CanvasTextAlign> = { start: 'start', middle: 'center', end: 'end', left: 'left', right: 'right', center: 'center' };
// SVG dominant-baseline -> canvas textBaseline. Unset falls back to alphabetic.
// Canvas 'middle' is the em box's centre, SVG's `central`. SVG's `middle` sits
// half the x-height above the alphabetic baseline; text() places that itself.
const BASELINE: Record<string, CanvasTextBaseline> = {
    middle: 'alphabetic', central: 'middle', hanging: 'hanging',
    'text-before-edge': 'top', 'text-after-edge': 'bottom',
    alphabetic: 'alphabetic', ideographic: 'ideographic'
};

let filters: boolean | undefined;

/**
 * Does this browser's 2D context take a CSS `filter`? Asked once. Without it
 * (Safari), `filterPixels` does the work.
 */
function nativeFilter(): boolean {
    if (filters === undefined) filters = canFilter() && 'filter' in CanvasRenderingContext2D.prototype;
    return filters;
}

/** Is there a 2D context to filter with? */
export function canFilter(): boolean {
    return typeof CanvasRenderingContext2D !== 'undefined';
}

/**
 * Resolve a node's style: `node.effectStyle` wins, then the node's own value, then
 * the caller's default, else null. An effect's `filter` is applied by
 * `paintMarks`, and its `cursor` by renderers/pointer.ts.
 */
function styleOf(node: FeatureNode, defaults: Record<string, any>): Record<string, any> {
    const s: Record<string, any> = {};
    const eff = node.effectStyle;
    for (const { field } of STYLE_FIELDS) {
        const def = field in defaults ? defaults[field] : null;
        s[field] = eff && eff[field] != null
            ? eff[field]
            : (node[field] != null ? node[field] : def);
    }
    return s;
}

/** @param dash strokeDasharray as a string ("4 4" / "4,4"), array, or null */
function setDash(ctx: CanvasRenderingContext2D, dash: any) {
    if (dash == null || dash === 'none') { ctx.setLineDash([]); return; }
    if (Array.isArray(dash)) { ctx.setLineDash(dash); return; }
    ctx.setLineDash(String(dash).split(/[\s,]+/).map(Number).filter((n) => !Number.isNaN(n)));
}

// SVG's default stroke-miterlimit. The 2D context's own is 10, which lets a
// sharp corner (a text halo's) spike far past the stroke.
const MITER_LIMIT = 4;

/**
 * The stroke's corners and their miter limit, as SVG draws them.
 * @param s resolved style
 */
function setJoin(ctx: CanvasRenderingContext2D, s: Record<string, any>) {
    ctx.lineJoin = s.strokeLinejoin || 'miter';
    ctx.miterLimit = MITER_LIMIT;
}

/**
 * Fill then stroke a path. Opacities are approximated with globalAlpha.
 * @param s resolved style
 * @param path optional Path2D (else the ctx's current path)
 */
function paint(ctx: CanvasRenderingContext2D, s: Record<string, any>, path?: Path2D) {
    const op = s.opacity != null ? s.opacity : 1;
    if (s.fill && s.fill !== 'none') {
        ctx.globalAlpha = op * (s.fillOpacity != null ? s.fillOpacity : 1);
        ctx.fillStyle = s.fill;
        path ? ctx.fill(path) : ctx.fill();
    }
    // A zero width draws nothing; the context would ignore it and keep the last width.
    if (s.stroke && s.stroke !== 'none' && s.strokeWidth !== 0) {
        ctx.globalAlpha = op * (s.strokeOpacity != null ? s.strokeOpacity : 1);
        ctx.strokeStyle = s.stroke;
        ctx.lineWidth = s.strokeWidth != null ? s.strokeWidth : 1;
        ctx.lineCap = s.strokeLinecap || 'butt';
        setJoin(ctx, s);
        setDash(ctx, s.strokeDasharray);
        path ? ctx.stroke(path) : ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.setLineDash([]);
}

/**
 * Run `draw` rotated by the node's `angle` (math degrees, CCW) about markCenter,
 * the same pivot the SVG renderer uses.
 */
function withAngle(ctx: CanvasRenderingContext2D, node: FeatureNode, draw: () => void) {
    if (node.angle != null && node.angle !== 0) {
        const c = markCenter(node);
        if (c) {
            ctx.save();
            ctx.translate(c.cx, c.cy);
            ctx.rotate(degToRad(-node.angle));
            ctx.translate(-c.cx, -c.cy);
            draw();
            ctx.restore();
            return;
        }
    }
    draw();
}

function circle(ctx: CanvasRenderingContext2D, node: any, defaults: Record<string,any>) {
    withAngle(ctx, node, () => {
        const r = Math.max(0, node.r != null ? node.r : 5);
        ctx.beginPath();
        ctx.arc(node.cx, node.cy, r, 0, 2 * Math.PI);
        const s = styleOf(node, defaults);
        paintFillImage(ctx, node, s);
        paint(ctx, s);
    });
}

function ellipse(ctx: CanvasRenderingContext2D, node: any, defaults: Record<string,any>) {
    withAngle(ctx, node, () => {
        const rx = Math.max(0, node.rx != null ? node.rx : 5);
        const ry = Math.max(0, node.ry != null ? node.ry : 5);
        ctx.beginPath();
        ctx.ellipse(node.cx, node.cy, rx, ry, 0, 0, 2 * Math.PI);
        const s = styleOf(node, defaults);
        paintFillImage(ctx, node, s);
        paint(ctx, s);
    });
}

/** A node's gradient fill as a canvas gradient over its box. */
function gradientOf(
    ctx: CanvasRenderingContext2D,
    node: FeatureNode,
    box: { x: number, y: number, width: number, height: number },
): CanvasGradient | null {
    const spec = node.fillGradient;
    if (!spec || !spec.stops) return null;
    const horizontal = spec.direction === 'horizontal';
    const g = horizontal
        ? ctx.createLinearGradient(box.x, box.y, box.x + box.width, box.y)
        : ctx.createLinearGradient(box.x, box.y + box.height, box.x, box.y);
    for (const [offset, color] of spec.stops) g.addColorStop(clamp(offset, 0, 1), color);
    return g;
}

/**
 * Trace a rect with elliptical corners, as SVG's `rx`/`ry` do: each radius is
 * capped at half its side, and one given alone sets both.
 */
function roundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    rx: number | null | undefined,
    ry: number | null | undefined,
) {
    const cx = Math.min(Math.max(0, rx != null ? rx : (ry || 0)), w / 2);
    const cy = Math.min(Math.max(0, ry != null ? ry : (rx || 0)), h / 2);
    if (!(cx > 0 && cy > 0)) { ctx.rect(x, y, w, h); return; }
    const q = Math.PI / 2;
    ctx.moveTo(x + cx, y);
    ctx.lineTo(x + w - cx, y);
    ctx.ellipse(x + w - cx, y + cy, cx, cy, 0, -q, 0);
    ctx.lineTo(x + w, y + h - cy);
    ctx.ellipse(x + w - cx, y + h - cy, cx, cy, 0, 0, q);
    ctx.lineTo(x + cx, y + h);
    ctx.ellipse(x + cx, y + h - cy, cx, cy, 0, q, 2 * q);
    ctx.lineTo(x, y + cy);
    ctx.ellipse(x + cx, y + cy, cx, cy, 0, 2 * q, 3 * q);
    ctx.closePath();
}

function rect(ctx: CanvasRenderingContext2D, node: any, defaults: Record<string,any>) {
    withAngle(ctx, node, () => {
        const h = Math.max(0, node.height);
        ctx.beginPath();
        roundedRect(ctx, node.x, node.y, node.width, h, node.rx, node.ry);
        const s = styleOf(node, defaults);
        const g = gradientOf(ctx, node, { x: node.x, y: node.y, width: node.width, height: h });
        if (g && !(node.effectStyle && node.effectStyle.fill != null)) s.fill = g;
        paintFillImage(ctx, node, s);
        paint(ctx, s);
    });
}

function line(ctx: CanvasRenderingContext2D, node: any, defaults: Record<string,any>) {
    withAngle(ctx, node, () => {
        ctx.beginPath();
        ctx.moveTo(node.x1, node.y1);
        ctx.lineTo(node.x2, node.y2);
        paint(ctx, styleOf(node, defaults));
    });
}

function path(ctx: CanvasRenderingContext2D, node: FeatureNode, defaults: Record<string,any>) {
    let p;
    if (node.d) {
        p = new Path2D(node.d);
    } else {
        // The d3 line generator draws into a Path2D, so curves match the SVG renderer.
        p = new Path2D();
        lineGenerator(node.curve, node.closed).context(p as any)(node.points || []);
    }
    const s = styleOf(node, defaults);
    const box = node.fillGradient ? fillBox(node) : null;
    const g = box ? gradientOf(ctx, node, box) : null;
    if (g && !(node.effectStyle && node.effectStyle.fill != null)) s.fill = g;
    paintFillImage(ctx, node, s, p);
    paint(ctx, s, p);
}

/**
 * The x-height of the context's current font: the ink above the baseline of an
 * "x". About half the size where the browser cannot measure ink.
 */
function xHeight(ctx: CanvasRenderingContext2D, size: number): number {
    const known = xHeights.get(ctx.font);
    if (known != null) return known;
    const ink = typeof ctx.measureText === 'function' ? ctx.measureText('x') : null;
    const ascent = ink && ink.actualBoundingBoxAscent;
    const h = typeof ascent === 'number' && ascent > 0 ? ascent : size * 0.5;
    xHeights.set(ctx.font, h);
    return h;
}

/** @param defaults its `textAnchor` is the default anchor */
function text(ctx: CanvasRenderingContext2D, node: any, defaults: Record<string,any>) {
    if (node.text == null) return;
    withAngle(ctx, node, () => {
        const s = styleOf(node, defaults);
        // The node's family, the theme's, the host page's, then the browser's.
        const family = node.fontFamily || (activeFont && activeFont.family) || 'sans-serif';
        const size = node.fontSize != null ? node.fontSize : ((activeFont && activeFont.size) || 10);
        ctx.font = `${node.fontStyle ? node.fontStyle + ' ' : ''}${node.fontWeight != null ? node.fontWeight + ' ' : ''}${size}px ${family}`;
        ctx.textAlign = ALIGN[node.textAnchor || defaults.textAnchor] || 'start';
        ctx.textBaseline = BASELINE[node.dominantBaseline] || 'alphabetic';

        // A wrapped label paints its `lines`; otherwise one line of `text`.
        const lines = Array.isArray(node.lines) ? node.lines : [String(node.text)];
        // An unset size steps as 12px, the size text is measured at (core/measure.ts).
        const step = node.lineHeight != null
            ? node.lineHeight
            : Math.round((node.fontSize != null ? node.fontSize : 12) * 1.35);
        // `lineAnchor` places the block about y: top hangs, bottom stacks, else centred.
        // SVG `middle`: the alphabetic baseline half the x-height below y.
        const y = node.dominantBaseline === 'middle' ? node.y + xHeight(ctx, size) / 2 : node.y;
        const first = node.lineAnchor === 'top' ? y
            : node.lineAnchor === 'bottom' ? y - (lines.length - 1) * step
                : y - ((lines.length - 1) * step) / 2;

        const op = s.opacity != null ? s.opacity : 1;
        // Stroke first: a stroke on text is a halo behind the glyphs.
        if (s.stroke && s.stroke !== 'none' && s.strokeWidth !== 0) {
            ctx.globalAlpha = op * (s.strokeOpacity != null ? s.strokeOpacity : 1);
            ctx.strokeStyle = s.stroke;
            ctx.lineWidth = s.strokeWidth != null ? s.strokeWidth : 1;
            setJoin(ctx, s);
            lines.forEach((l: any, i: number) =>
                ctx.strokeText(String(l), node.x, first + i * step));
            ctx.lineJoin = 'miter';
        }
        if (s.fill && s.fill !== 'none') {
            ctx.globalAlpha = op * (s.fillOpacity != null ? s.fillOpacity : 1);
            ctx.fillStyle = s.fill;
            lines.forEach((l: any, i: number) =>
                ctx.fillText(String(l), node.x, first + i * step));
        }
        ctx.globalAlpha = 1;
    });
}

/** Draw a background raster tile, skipped until it has loaded. */
function image(ctx: CanvasRenderingContext2D, node: any) {
    if (!node.href) return;
    const img = loadImage(node.href);
    if (!img) return;
    withAngle(ctx, node, () => {
        const prev = ctx.globalAlpha;
        if (node.opacity != null) ctx.globalAlpha = node.opacity;
        ctx.drawImage(img, node.x, node.y, node.width, node.height);
        ctx.globalAlpha = prev;
    });
}

/**
 * Paint one node with its layer's defaults (a `LAYER_PAINT` row). A type the
 * layer does not list is not drawn.
 */
function drawNode(ctx: CanvasRenderingContext2D, n: FeatureNode, paint: Record<string, Record<string, any>>) {
    switch (n.type) {
        case 'path':
            if (paint.path) path(ctx, n, paint.path);
            break;
        case 'rect':
            if (paint.rect) rect(ctx, n, paint.rect);
            break;
        case 'circle':
            if (paint.circle) circle(ctx, n, paint.circle);
            break;
        case 'ellipse':
            if (paint.ellipse) ellipse(ctx, n, paint.ellipse);
            break;
        case 'line':
            if (paint.line) line(ctx, n, paint.line);
            break;
        case 'text':
            if (paint.text) text(ctx, n, paint.text);
            break;
        default:
            break;
    }
}

/** Curves that never leave the box of their points. */
const TIGHT_CURVE = /^(linear|step|monotone|basis)/;

/**
 * Points whose box holds a path string: its ends and control points, and an arc's
 * ends with its diameter around them. Null for a command it does not read.
 */
function pathExtent(d: string): [number, number][] | null {
    // `e` only in an exponent; relative and shorthand commands are not read.
    if (/[^MLHVCQAZ\d\s.,eE+-]/.test(d)) return null;
    const out: [number, number][] = [];
    let x = 0, y = 0;
    for (const [, cmd, rest] of d.matchAll(/([MLHVCQAZ])([^MLHVCQAZ]*)/g)) {
        const v = (rest.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || []).map(Number);
        if (cmd === 'A') {
            // Flags may be written with no space between them; then the count is off.
            if (v.length % 7) return null;
            for (let k = 0; k < v.length; k += 7) {
                const r = 2 * Math.max(v[k], v[k + 1], Math.hypot(v[k + 5] - x, v[k + 6] - y) / 2);
                [x, y] = [v[k + 5], v[k + 6]];
                out.push([x - r, y - r], [x + r, y + r]);
            }
        } else if (cmd === 'H') for (const n of v) out.push([x = n, y]);
        else if (cmd === 'V') for (const n of v) out.push([x, y = n]);
        else {
            if (v.length % 2) return null;
            for (let k = 0; k < v.length; k += 2) out.push([x = v[k], y = v[k + 1]]);
        }
    }
    return out;
}

/**
 * A box that surely holds what a node paints, or null when only the browser knows
 * (a path string `pathExtent` cannot read, a curve that overshoots).
 * @returns x0, y0, x1, y1
 */
export function paintedBox(n: any): [number, number, number, number] | null {
    let b: [number, number, number, number];
    if (n.type === 'rect') b = [n.x, n.y, n.x + n.width, n.y + Math.max(0, n.height)];
    else if (n.type === 'circle' || n.type === 'ellipse') {
        const rx = (n.type === 'circle' ? n.r : n.rx) ?? 5;
        const ry = (n.type === 'circle' ? n.r : n.ry) ?? 5;
        b = [n.cx - rx, n.cy - ry, n.cx + rx, n.cy + ry];
    } else if (n.type === 'line') b = [Math.min(n.x1, n.x2), Math.min(n.y1, n.y2), Math.max(n.x1, n.x2), Math.max(n.y1, n.y2)];
    else if (n.type === 'text') {
        // Either side of its anchor, with room for a font measured a little off.
        const box = textBox(n);
        const w = box.width * 1.3 + box.height;
        const h = box.height + 2 * (n.fontSize || 12);
        b = [n.x - w, n.y - h, n.x + w, n.y + h];
    } else if (n.type === 'path') {
        const pts = n.d ? pathExtent(n.d) : TIGHT_CURVE.test(n.curve || 'linear') ? n.points : null;
        if (!pts) return null;
        b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const p of pts) {
            if (!definedPoint(p)) continue;
            b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]);
            b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
        }
    } else return null;
    if (n.angle) {
        // Turned about its centre: the square its corners sweep.
        const c = markCenter(n);
        if (!c) return null;
        const r = Math.hypot(Math.max(c.cx - b[0], b[2] - c.cx), Math.max(c.cy - b[1], b[3] - c.cy));
        b = [c.cx - r, c.cy - r, c.cx + r, c.cy + r];
    }
    // A mitred corner reaches up to twice the stroke's width (the miter limit is 4).
    const own = Number(n.effectStyle && n.effectStyle.strokeWidth);
    const pad = 2 * Math.max(Number(n.strokeWidth) || 1, own || 0) + 2;
    b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
    return b.every(Number.isFinite) ? b : null;
}

/** The box a focus ring goes around: what the node paints, or its glyphs. */
export function focusBox(n: FeatureNode): { x: number, y: number, width: number, height: number } | null {
    if (n.type === 'text' && !n.angle) {
        const { x, y, width, height } = textBox(n);
        return { x: x - 2, y: y - 2, width: width + 4, height: height + 4 };
    }
    const b = paintedBox(n);
    if (b) return { x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] };
    const c = markCenter(n);
    return c ? { x: c.cx - 10, y: c.cy - 10, width: 20, height: 20 } : null;
}

let scratch: HTMLCanvasElement | null = null;

/**
 * Draw nodes through a CSS filter. They are painted on a spare canvas and that
 * image is drawn back filtered, so a fill and its stroke are filtered as one
 * shape, as an SVG element is. Only the part of the canvas they cover is filtered:
 * the cost follows the nodes, not the chart.
 */
function throughFilter(
    ctx: CanvasRenderingContext2D,
    filter: string,
    nodes: FeatureNode[],
    draw: (c: CanvasRenderingContext2D) => void,
) {
    const target = ctx.canvas;
    const m = ctx.getTransform();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    // A length in another unit, or a filter from elsewhere, may spread any distance.
    const measured = !/url\(|\d[a-z]/i.test(filter.replace(/#[\da-f]+|\d(deg|rad|grad|turn|px)/gi, ' '));
    for (const n of nodes) {
        const b = measured ? paintedBox(n) : null;
        if (!b) { x0 = y0 = -Infinity; x1 = y1 = Infinity; break; }
        x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]);
        x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    // How far a blur or a shadow spreads: three deviations and its offset at most.
    let spread = 0;
    for (const [, len] of filter.matchAll(/(-?\d*\.?\d+)px/g)) spread += 3 * Math.abs(Number(len));
    // Whole backing-store px inside the canvas.
    const left = Math.max(0, Math.floor((x0 - spread) * m.a + m.e));
    const top = Math.max(0, Math.floor((y0 - spread) * m.d + m.f));
    const w = Math.min(target.width, Math.ceil((x1 + spread) * m.a + m.e)) - left;
    const h = Math.min(target.height, Math.ceil((y1 + spread) * m.d + m.f)) - top;
    if (!(w > 0 && h > 0)) return; // all of it off the canvas

    if (!scratch) scratch = document.createElement('canvas');
    if (scratch.width < w || scratch.height < h) {
        scratch.width = Math.max(scratch.width, w);
        scratch.height = Math.max(scratch.height, h);
    }
    const layer = scratch.getContext('2d');
    if (!layer) { draw(ctx); return; }
    layer.setTransform(1, 0, 0, 1, 0, 0);
    layer.clearRect(0, 0, w, h);
    layer.setTransform(m.a, m.b, m.c, m.d, m.e - left, m.f - top);
    draw(layer);
    // The image is in backing-store px, so scale the filter's px lengths to match.
    const scaled = filter.replace(/(-?\d*\.?\d+)px/g, (_, n) => `${n * m.a}px`);
    if (!nativeFilter()) filterPixels(layer, scaled, w, h);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (nativeFilter()) ctx.filter = scaled;
    ctx.drawImage(scratch, 0, 0, w, h, left, top, w, h);
    ctx.restore();
}

/** @returns an effect's filter, where the context takes one */
function filterOf(n: FeatureNode): string | null {
    return (canFilter() && n.effectStyle && n.effectStyle.filter) || null;
}

/**
 * Paint mark nodes in scene order. A run of neighbours under one effect filter
 * goes through it together.
 */
function paintMarks(ctx: CanvasRenderingContext2D, nodes: FeatureNode[]) {
    // A glyph part's outline sits among the marks with the effect layer's defaults.
    const paintOf = (n: FeatureNode) => (n.effect ? LAYER_PAINT.effect : LAYER_PAINT.marks);
    for (let i = 0; i < nodes.length;) {
        const filter = filterOf(nodes[i]);
        let j = i + 1;
        while (j < nodes.length && filterOf(nodes[j]) === filter) j++;
        if (filter) throughFilter(ctx, filter, nodes.slice(i, j), (c) => { for (let k = i; k < j; k++) drawNode(c, nodes[k], paintOf(nodes[k])); });
        else for (let k = i; k < j; k++) drawNode(ctx, nodes[k], paintOf(nodes[k]));
        i = j;
    }
}

/**
 * Paint the whole scene in z-order: background, guide regions, marks, guide front,
 * effects. Within the mark layer, `scene.children` order is z-order.
 * `io.only` paints one band of that stack, so a look can shade the marks alone:
 * 'below' (background, guide regions), 'marks' (marks, chrome), 'above' (the rest).
 * @param children scene nodes
 */
export function paintScene(
    ctx: CanvasRenderingContext2D,
    children: FeatureNode[],
    io: { images: Map<string, any>, requestRepaint: () => void, only?: 'below' | 'marks' | 'above', theme?: Theme, fontFamily?: string | null, clip?: { x: number, y: number, width: number, height: number } | null, innerWidth?: number, innerHeight?: number },
) {
    const themeFont = (io && io.theme && io.theme.font) || null;
    xHeights.clear();
    activeFont = {
        family: (themeFont && themeFont.family) || (io && io.fontFamily) || null,
        size: (themeFont && themeFont.size) || 10,
    };
    activeImages = io && io.images ? { cache: io.images, requestRepaint: io.requestRepaint } : null;
    const parts = partitionScene(children, { clip: !!(io && io.clip) });
    warnUndrawn(parts);
    const { background, guideRegions, guideRegionsChrome, marks, chrome, guideFront, guideFrontChrome, effects, effectsChrome, top, topChrome } = parts;
    // The clip rect confines marks, guides and effects; `unclipped` nodes paint after, free of it.
    const clip = io && io.clip;
    const clipped = (paint: () => void) => {
        if (!clip) { paint(); return; }
        ctx.save();
        ctx.beginPath();
        ctx.rect(clip.x, clip.y, clip.width, clip.height);
        ctx.clip();
        paint();
        ctx.restore();
    };

    const only = (io && io.only) || null;

    if (!only || only === 'below') {
        // Background: tiles (floor), then everything else in scene order, as SVG does.
        background.filter((n) => n.type === 'image')
            .forEach((n) => image(ctx, n));
        // drawNode has no image case, so the tiles are not drawn twice.
        for (const n of background) drawNode(ctx, n, LAYER_PAINT.background);

        const region = (n: FeatureNode) => rect(ctx, n, LAYER_PAINT.guide.rect);
        clipped(() => guideRegions.forEach(region));
        guideRegionsChrome.forEach(region);
    }

    if (!only || only === 'marks') {
        // Marks (clipped), then unclipped chrome.
        clipped(() => paintMarks(ctx, marks));
        paintMarks(ctx, chrome);
    }

    if (!only || only === 'above') {
        // Rules, constraint ticks, guide labels — in scene order.
        clipped(() => guideFront.forEach((n) => drawNode(ctx, n, LAYER_PAINT.guide)));
        guideFrontChrome.forEach((n) => drawNode(ctx, n, LAYER_PAINT.guide));

        // Interaction overlays on top, clipped with their marks.
        clipped(() => effects.forEach((n) => drawNode(ctx, n, LAYER_PAINT.effect)));
        effectsChrome.forEach((n) => drawNode(ctx, n, LAYER_PAINT.effect));

        // What sits on a node's outline (ports, a link's end handles), above the overlays.
        clipped(() => paintMarks(ctx, top));
        paintMarks(ctx, topChrome);
    }
}
