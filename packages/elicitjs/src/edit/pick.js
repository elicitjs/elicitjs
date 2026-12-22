// @ts-check
// pick.js — target selection and hit geometry for edits: nearest-mark
// searches, containment hit tests, and pick thresholds.
//
// Geometry tests run in the mark's unrotated frame (`unrotate` about `markCenter`).

import { markCenter, grabsNode } from './shared.js';
import { textBox } from '../core/measure.js';
import { clamp, degToRad } from '../core/util.js';

/**
 * Distance from pointer to a mark, per mark type:
 *   circle -> euclidean distance to the centre.
 *   ellipse -> distance to the centre.
 *   rect   -> with a `bandAxis` (a bar), distance to its band interval along that
 *             axis, so any point in the column selects the bar; else distance to
 *             the box on both axes.
 *   line   -> point-to-segment distance.
 *   path   -> 0 inside a filled polygon, else distance to the polyline.
 * @param {any} mark
 * @param {number} px
 * @param {number} py
 * @returns {number}
 */
export function distanceToMark(mark, px, py) {
    const p = unrotate(mark, px, py);
    if (mark.type === 'circle') {
        return Math.hypot(p.x - mark.cx, p.y - mark.cy);
    }
    if (mark.type === 'ellipse') {
        // Centre distance ranks candidates; containsPoint does the elliptical test.
        return Math.hypot(p.x - mark.cx, p.y - mark.cy);
    }
    if (mark.type === 'rect') {
        if (mark.bandAxis === 'y') {
            const top = mark.y;
            const bottom = mark.y + mark.height;
            if (p.y < top) return top - p.y;
            if (p.y > bottom) return p.y - bottom;
            return 0;
        }
        if (mark.bandAxis === 'x') {
            const left = mark.x;
            const right = mark.x + mark.width;
            if (p.x < left) return left - p.x;
            if (p.x > right) return p.x - right;
            return 0;
        }
        const dx = Math.max(mark.x - p.x, 0, p.x - (mark.x + mark.width));
        const dy = Math.max(mark.y - p.y, 0, p.y - (mark.y + mark.height));
        return Math.hypot(dx, dy);
    }
    if (mark.type === 'line') {
        return segDist(p.x, p.y, mark.x1, mark.y1, mark.x2, mark.y2);
    }
    // A pie/donut slice: 0 inside, else to its nearest side.
    if (mark.sector) return sectorDistance(mark.sector, px, py);
    if (mark.type === 'path') {
        if (!mark.points && mark.d) return drawnDistance(mark, p.x, p.y);
        // A filled shape: inside its outline polygon is distance 0.
        if (mark.polygon && pointInPolygon(mark.points || [], p.x, p.y)) return 0;
        // Min distance over the polyline's segments. Paths bake rotation into points.
        const pts = mark.points || [];
        let best = Infinity;
        for (let i = 1; i < pts.length; i++) {
            const d = segDist(p.x, p.y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
            if (d < best) best = d;
        }
        // A closed path has one more side, from its last point back to its first.
        if (mark.closed && pts.length > 2) {
            const a = pts[pts.length - 1], b = pts[0];
            best = Math.min(best, segDist(p.x, p.y, a[0], a[1], b[0], b[1]));
        }
        return best;
    }
    return Infinity;
}

/** The most path strings kept sampled: a dragged mark writes a new one each frame. */
const SAMPLED_PATHS = 200;
/** @type {Map<string, [number, number][][]>} */
const sampledPaths = new Map();

/**
 * A path string as polylines, one for each `M`, about 3 px a step. The browser
 * measures it, so outside one there are none.
 * @param {string} d
 * @returns {[number, number][][]}
 */
function sampledPath(d) {
    const kept = sampledPaths.get(d);
    if (kept) return kept;
    /** @type {[number, number][][]} */
    const runs = [];
    // A relative `m` starts where the last piece ended, so such a path stays whole.
    for (const piece of /m/.test(d) ? [d] : d.split(/(?=M)/)) {
        const el = typeof document === 'undefined' ? null : /** @type {any} */ (document.createElementNS('http://www.w3.org/2000/svg', 'path'));
        if (!el || typeof el.getTotalLength !== 'function') break;
        el.setAttribute('d', piece);
        const length = el.getTotalLength();
        if (!(length > 0)) continue;
        const steps = Math.min(400, Math.max(8, Math.ceil(length / 3)));
        runs.push(Array.from({ length: steps + 1 }, (_, i) => {
            const at = el.getPointAtLength(length * i / steps);
            return /** @type {[number, number]} */ ([at.x, at.y]);
        }));
    }
    if (sampledPaths.size >= SAMPLED_PATHS) sampledPaths.delete(/** @type {string} */ (sampledPaths.keys().next().value));
    sampledPaths.set(d, runs);
    return runs;
}

/**
 * Distance to a path that states only its string `d` (a mark of the author's own),
 * where the pointer can take it: 0 inside a filled one, as the browser hits it.
 * @param {any} mark @param {number} px @param {number} py
 * @returns {number}
 */
function drawnDistance(mark, px, py) {
    if (!mark.editable && !mark.hoverable) return Infinity;
    const runs = sampledPath(mark.d);
    if (mark.fill && mark.fill !== 'none' && runs.filter((run) => pointInPolygon(run, px, py)).length % 2) return 0;
    let best = Infinity;
    for (const run of runs) {
        for (let i = 1; i < run.length; i++) {
            best = Math.min(best, segDist(px, py, run[i - 1][0], run[i - 1][1], run[i][0], run[i][1]));
        }
    }
    return best;
}

/**
 * Distance from a point to an annular sector `{ cx, cy, r0, r1, a0, a1 }` (degrees,
 * y up, as `plot/arc.js` stamps it): 0 inside.
 * @param {any} s @param {number} px @param {number} py
 * @returns {number}
 */
function sectorDistance(s, px, py) {
    const { cx, cy, r0, r1, a0, a1 } = s;
    const inner = Math.max(0, r0 || 0);
    const d = Math.hypot(px - cx, py - cy);
    const sweep = a1 - a0;
    const dir = Math.sign(sweep) || 1;
    const theta = Math.atan2(-(py - cy), px - cx) * 180 / Math.PI;
    const from = ((((theta - a0) * dir) % 360) + 360) % 360;
    if (from <= Math.abs(sweep)) return Math.max(0, inner - d, d - r1);
    // Outside the angle: the nearer of the two straight sides.
    const side = (/** @type {number} */ a) => {
        const rad = degToRad(a);
        const cos = Math.cos(rad), sin = Math.sin(rad);
        return segDist(px, py, cx + inner * cos, cy - inner * sin, cx + r1 * cos, cy - r1 * sin);
    };
    return Math.min(side(a0), side(a1));
}

/**
 * The pointer in a rotated node's own frame: undo `node.angle` about `markCenter`,
 * the same pivot the renderers rotate about.
 * @param {any} mark @param {number} px @param {number} py
 * @returns {{ x: number, y: number }}
 */
function unrotate(mark, px, py) {
    if (!mark.angle) return { x: px, y: py };
    const c = markCenter(mark);
    if (!c) return { x: px, y: py };
    // The renderer draws with rotate(-angle); undoing it rotates by +angle.
    const rad = degToRad(-mark.angle);
    const dx = px - c.cx;
    const dy = py - c.cy;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return { x: c.cx + dx * cos + dy * sin, y: c.cy - dx * sin + dy * cos };
}

/**
 * Is a point inside a polygon (ray casting, even-odd)?
 * @param {[number, number][]} pts
 * @param {number} px @param {number} py
 * @returns {boolean}
 */
export function pointInPolygon(pts, px, py) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

/**
 * Distance from a point to the segment (ax,ay)-(bx,by).
 * @param {number} px @param {number} py
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @returns {number}
 */
function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * May a proximity search take this node? Only a node that carries a row, and
 * not a locked one (spec.lock). `series` restricts it to one line's nodes.
 * @param {any} mark @param {any} [series]
 * @returns {boolean}
 */
function targetable(mark, series) {
    return !!mark && mark.index != null && !mark.locked
        && (series === undefined || mark.series === series);
}

/**
 * The datum index of the nearest mark within `threshold`, or null. `series`
 * restricts the search to one line's handles.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {any} [series] restrict to marks with this `series` key
 * @returns {number | null}
 */
export function nearestMark(marks, px, py, threshold, series) {
    const node = nearestNode(marks, px, py, threshold, series);
    return node ? node.index : null;
}

/**
 * The `series` key of the line closest to the pointer within `threshold`, or null.
 * Measured to the line's path, falling back to handle centres for a one-point series.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {{ includeLocked?: boolean }} [options] `includeLocked`: also consider
 *   locked lines (for append-only edits like anchor).
 * @returns {any | null}
 */
export function nearestSeries(marks, px, py, threshold, options = {}) {
    let bestSeries = null;
    let bestDist = Infinity;
    (marks || []).forEach((mark) => {
        if (mark.series === undefined) return;
        if (mark.locked && !options.includeLocked) return;
        // Prefer the drawn line (path); fall back to a handle's centre.
        let d;
        if (mark.type === 'path') d = distanceToMark(mark, px, py);
        else if (mark.cx != null) d = Math.hypot(px - mark.cx, py - mark.cy);
        else return;
        if (d < bestDist) { bestDist = d; bestSeries = mark.series; }
    });
    return bestSeries != null && bestDist <= threshold ? bestSeries : null;
}

/**
 * The nearest datum-bearing node within `threshold`, for callers that need the
 * node's tags (e.g. which edge a handle belongs to), not just its row.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {any} [series] restrict to marks with this `series` key
 * @returns {any | null}
 */
export function nearestNode(marks, px, py, threshold, series) {
    let best = null;
    let bestDist = Infinity;
    (marks || []).forEach((mark) => {
        // Not a line's path, which carries no row.
        if (!targetable(mark, series)) return;
        const d = distanceToMark(mark, px, py);
        if (d < bestDist) { bestDist = d; best = mark; }
    });
    return best != null && bestDist <= threshold ? best : null;
}

/**
 * The node a proximity pick lands on, among the nodes at least one of `edits`
 * grabs. The node under the pointer wins, topmost first, as a direct press would
 * take it. Else the nearest within `threshold`; a tie (two bars in one column,
 * both at distance 0) goes to the one nearer in 2D, then to the topmost.
 * @param {any[]} marks the mark's nodes, in paint order
 * @param {number} px @param {number} py
 * @param {number} threshold
 * @param {any[]} edits
 * @param {any} [series] restrict to marks with this `series` key
 * @returns {any | null}
 */
export function nearestTarget(marks, px, py, threshold, edits, series) {
    // Under a raised plane the nodes take no pointer, so `pointerEvents` is not read.
    const list = (marks || []).filter((m) => targetable(m, series)
        && !m.ghost && !m.guide && !m.background
        && edits.some((e) => grabsNode(e, m)));
    for (let i = list.length - 1; i >= 0; i--) {
        if (containsPoint(list[i], px, py)) return list[i];
    }
    let best = null;
    let bestDist = Infinity;
    let bestFlat = Infinity;
    for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i];
        const d = distanceToMark(m, px, py);
        if (d > threshold || d > bestDist) continue;
        const flat = m.type === 'rect' ? rectDistance(m, px, py) : d;
        if (d < bestDist || flat < bestFlat) { best = m; bestDist = d; bestFlat = flat; }
    }
    return best;
}

/**
 * Is `b` the same handle as `a`, one frame later? Same row, tag and shape kind.
 * @param {any} a @param {any} b
 * @returns {boolean}
 */
export function sameHandle(a, b) {
    return !!a && !!b && a.index === b.index && a.type === b.type
        && (a.channel ?? null) === (b.channel ?? null) && (a.side ?? null) === (b.side ?? null)
        && !!a.edge === !!b.edge;
}

/**
 * True 2D distance from a point to a rect (0 inside), in its unrotated frame.
 * @param {any} mark @param {number} px @param {number} py
 * @returns {number}
 */
function rectDistance(mark, px, py) {
    const p = unrotate(mark, px, py);
    const dx = Math.max(mark.x - p.x, 0, p.x - (mark.x + mark.width));
    const dy = Math.max(mark.y - p.y, 0, p.y - (mark.y + mark.height));
    return Math.hypot(dx, dy);
}

/**
 * The datum index of the nearest mark measured along one axis only (the sweep
 * target). Any datum-bearing node with a `markCenter` is eligible.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {number} threshold
 * @param {'x' | 'y'} axis
 * @param {any} [series] restrict to marks with this `series` key (series-locked sweep)
 * @param {(mark: any) => boolean} [accept] a further filter (e.g. one edge's handles)
 * @returns {number | null}
 */
export function nearestMarkOnAxis(marks, px, py, threshold, axis, series, accept) {
    let best = null;
    let bestDist = Infinity;
    (marks || []).forEach((mark) => {
        if (!targetable(mark, series)) return;
        if (accept && !accept(mark)) return;
        const c = markCenter(mark);
        if (!c) return;
        const center = axis === 'x' ? c.cx : c.cy;
        if (center == null) return;
        const d = Math.abs((axis === 'x' ? px : py) - center);
        if (d < bestDist) { bestDist = d; best = mark.index; }
    });
    return best != null && bestDist <= threshold ? best : null;
}

/**
 * The topmost rect node whose bounds (grown by `inset`) contain the pointer, by
 * datum index, or null. The last match wins: it is drawn on top. A locked rect is
 * passed over, so a free one beneath it can still be grabbed.
 * @param {any[]} marks
 * @param {number} px @param {number} py
 * @param {number} inset
 * @returns {number | null}
 */
export function rectAt(marks, px, py, inset) {
    /** @type {number | null} */
    let hit = null;
    for (const m of marks || []) {
        if (!targetable(m) || m.type !== 'rect') continue;
        if (m.x == null || m.y == null || m.width == null || m.height == null) continue;
        if (px >= m.x - inset && px <= m.x + m.width + inset
            && py >= m.y - inset && py <= m.y + m.height + inset) hit = m.index;
    }
    return hit;
}

// How far outside a mark's outline still counts as on it, in px.
export const HIT_TOLERANCE = 4;

// Minimum grabbable rect thickness, in px, so a zero-height bar stays grabbable.
// Floors only the hit box, never the drawn geometry. The SVG renderer uses it too.
export const MIN_GRAB = 12;

// A finger takes a small mark within this many screen px of its centre or edge:
// half the ~44px touch target that platforms recommend. Renderers turn it into
// scene px (`reach`) for a touch press only.
export const TOUCH_REACH = 22;

// Minimum screen-px hit radius for port dots under mouse pointers, so ports stay
// clickable when the chart is scaled down.
export const PORT_MOUSE_REACH = 8;

/**
 * A rect node's hit box: its drawn box, each dimension grown symmetrically to at
 * least `min`.
 * @param {any} mark
 * @param {number} [min]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function rectHitBox(mark, min = MIN_GRAB) {
    const w = mark.width || 0;
    const h = mark.height || 0;
    const gw = Math.max(w, min);
    const gh = Math.max(h, min);
    return {
        x: mark.x - (gw - w) / 2,
        y: mark.y - (gh - h) / 2,
        w: gw,
        h: gh
    };
}

/**
 * The topmost editable mark containing the pointer, or null. The geometric
 * hit test for renderers without DOM hit-testing (canvas). Walks the scene
 * back to front: the mark under the pointer wins, as in the DOM, and one the
 * pointer only comes near (`HIT_TOLERANCE`) is the fallback. Skips nodes that are not `editable` (or `hoverable` on
 * hover), locked, guides, backgrounds, or `pointerEvents: 'none'`.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {boolean} [hover] also accept a `hoverable` node (what a hover reports, not what a press grabs)
 * @returns {any | null} the hit node object (not its index), or null
 */
export function hitTest(marks, px, py, hover = false) {
    const list = marks || [];
    // The first mark within the tolerance, in case the pointer is on none exactly.
    /** @type {any} */
    let near = null;
    for (let i = list.length - 1; i >= 0; i--) {
        const mark = list[i];
        if (!pickable(mark, hover) || !containsPoint(mark, px, py)) continue;
        if (containsPoint(mark, px, py, 0)) return mark;
        if (!near) near = mark;
    }
    return near;
}

/**
 * Can the pointer take this node at all?
 * @param {any} mark @param {boolean} hover
 * @returns {boolean}
 */
function pickable(mark, hover) {
    if (!mark || !(mark.editable || (hover && mark.hoverable))) return false;
    // A locked row still answers hover when its chart's hover is row-wide.
    if ((mark.locked && !(hover && mark.hoverable)) || mark.guide || mark.background) return false;
    return mark.pointerEvents !== 'none';
}

/**
 * `hitTest` for a finger (or scaled-down port dot under a mouse). The mark under
 * the pointer wins; else the nearest small mark whose target (`reach`, or
 * `portReach` for ports, in scene px) holds the pointer. The target of an `atop`
 * mark covers the marks below its layer. The SVG renderer draws the same targets
 * as invisible shapes (`_drawTouchTargets`), each beneath its own layer's marks.
 * @param {any[]} marks
 * @param {number} px @param {number} py
 * @param {number} reach
 * @param {boolean} [hover]
 * @param {number} [portReach]
 * @returns {any | null}
 */
export function hitTestTouch(marks, px, py, reach, hover = false, portReach = 0) {
    const exact = hitTest(marks, px, py, hover);
    if (!(reach > 0 || portReach > 0) || (exact && exact.atop)) return exact;
    const list = marks || [];
    /** @type {any} */
    let best = null;
    let bestGap = Infinity;
    for (let i = list.length - 1; i >= 0; i--) {
        const mark = list[i];
        // Over a mark, only the targets of the layer above it (ports, end handles).
        if ((exact && !(mark && mark.atop)) || !pickable(mark, hover)) continue;
        const r = mark.portRole ? Math.max(reach, portReach) : reach;
        if (!(r > 0)) continue;
        const gap = touchGap(mark, px, py, r);
        if (gap < bestGap) { best = mark; bestGap = gap; }
    }
    return best || exact;
}

/**
 * How far the pointer is from a mark's drawn edge, when it lies inside the mark's
 * touch target; Infinity when it doesn't. Text and sectors get no target: they
 * are large enough to touch.
 * @param {any} mark @param {number} px @param {number} py @param {number} reach
 * @returns {number}
 */
function touchGap(mark, px, py, reach) {
    const p = unrotate(mark, px, py);
    if (mark.type === 'circle' || mark.type === 'ellipse') {
        const r = mark.type === 'circle'
            ? (mark.r != null ? mark.r : 5)
            : Math.max(mark.rx != null ? mark.rx : 5, mark.ry != null ? mark.ry : 5);
        const d = Math.hypot(p.x - mark.cx, p.y - mark.cy);
        return d <= Math.max(r, reach) ? Math.max(0, d - r) : Infinity;
    }
    if (mark.type === 'rect' && !mark.sector) {
        const box = rectHitBox(mark, 2 * reach);
        if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) return Infinity;
        const dx = Math.max(mark.x - p.x, 0, p.x - (mark.x + (mark.width || 0)));
        const dy = Math.max(mark.y - p.y, 0, p.y - (mark.y + (mark.height || 0)));
        return Math.hypot(dx, dy);
    }
    if (mark.type === 'line' || mark.type === 'path') {
        const half = mark.polygon ? 0 : (mark.strokeWidth || 1) / 2;
        const d = distanceToMark(mark, px, py) - half;
        return d <= reach ? Math.max(0, d) : Infinity;
    }
    return Infinity;
}

/**
 * The nodes a pointer can reach under the clip rect (from `clipRect`): all of
 * them inside it, only `unclipped` ones outside. With no clip, every node.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @param {{ x?: number, y?: number, width: number, height: number } | null | undefined} clip
 * @returns {any[]}
 */
export function clipVisible(marks, px, py, clip) {
    const x0 = clip ? clip.x || 0 : 0;
    const y0 = clip ? clip.y || 0 : 0;
    if (!clip || (px >= x0 && py >= y0 && px <= x0 + clip.width && py <= y0 + clip.height)) return marks || [];
    return (marks || []).filter((m) => m && m.unclipped);
}

/**
 * The topmost datum-bearing node under the pointer, editable or not (for tooltips
 * and readouts). Skips guides, backgrounds, effect overlays, invisible `hit`
 * overlays, and nodes that carry no row.
 * @param {any[]} marks
 * @param {number} px
 * @param {number} py
 * @returns {any | null}
 */
export function hitTestAny(marks, px, py) {
    const list = marks || [];
    for (let i = list.length - 1; i >= 0; i--) {
        const mark = list[i];
        if (!mark || mark.guide || mark.background || mark.effect || mark.hit) continue;
        if (mark.index == null && mark.data == null && !Array.isArray(mark.pointRows)) continue;
        if (containsPoint(mark, px, py)) return mark;
    }
    return null;
}

/**
 * The topmost node a double click types into under a raised plane, which takes the
 * marks' own pointer events: `editText` nodes by their drawn shape, or null. Not a
 * path: typing there opens over its label, and a press on a line is the plane's.
 * @param {any[]} marks @param {number} px @param {number} py
 * @returns {any | null}
 */
export function typableAt(marks, px, py) {
    const list = marks || [];
    for (let i = list.length - 1; i >= 0; i--) {
        const n = list[i];
        if (!n || !n.editText || n.locked || n.type === 'path' || n.background || n.guide) continue;
        if (containsPoint(n, px, py, 0)) return n;
    }
    return null;
}

/**
 * @param {any} mark @param {number} px @param {number} py
 * @param {number} [slack] how far outside the outline still counts; 0 tests the drawn shape
 * @returns {boolean}
 */
function containsPoint(mark, px, py, slack = HIT_TOLERANCE) {
    if (mark.type === 'circle') {
        const r = mark.r != null ? mark.r : 5;
        return distanceToMark(mark, px, py) <= r + slack;
    }
    if (mark.type === 'ellipse') {
        // Normalized elliptical test, with the tolerance added to each radius.
        const c = unrotate(mark, px, py);
        const rx = Math.max(1e-6, (mark.rx != null ? mark.rx : 5) + slack);
        const ry = Math.max(1e-6, (mark.ry != null ? mark.ry : 5) + slack);
        return Math.hypot((c.x - mark.cx) / rx, (c.y - mark.cy) / ry) <= 1;
    }
    if (mark.type === 'rect') {
        // Floor to MIN_GRAB, then add the tolerance; test in the unrotated frame.
        const box = rectHitBox(mark, slack ? MIN_GRAB : 0);
        const p = unrotate(mark, px, py);
        return p.x >= box.x - slack && p.x <= box.x + box.w + slack
            && p.y >= box.y - slack && p.y <= box.y + box.h + slack;
    }
    // An annular sector (pie/donut slice), stamped by the mark; it has no `points`.
    if (mark.sector) {
        const { cx, cy, r0, r1, a0, a1 } = mark.sector;
        const d = Math.hypot(px - cx, py - cy);
        if (d < Math.max(0, r0) - slack || d > r1 + slack) return false;
        // Measure the pointer's angle from a0 in the sweep's direction, so a slice
        // crossing ±180° stays one piece.
        const sweep = a1 - a0;
        const dir = Math.sign(sweep) || 1;
        const theta = Math.atan2(-(py - cy), px - cx) * 180 / Math.PI;
        const from = ((((theta - a0) * dir) % 360) + 360) % 360;
        return from <= Math.abs(sweep);
    }
    if (mark.type === 'path' && mark.polygon) {
        // A filled shape: anywhere inside its outline, or within the tolerance of it.
        return distanceToMark(mark, px, py) <= slack;
    }
    if (mark.type === 'line' || mark.type === 'path') {
        const half = (mark.strokeWidth || 1) / 2;
        // A `hit` line is drawn as wide as its mark answers: it takes no tolerance more.
        return distanceToMark(mark, px, py) <= half + (mark.hit ? 0 : slack);
    }
    if (mark.type === 'text') {
        // The measured box of its lines, in the unrotated frame (it turns about its anchor).
        const box = textBox(mark);
        const p = unrotate(mark, px, py);
        return p.x >= box.x - slack && p.x <= box.x + box.width + slack
            && p.y >= box.y - slack && p.y <= box.y + box.height + slack;
    }
    return false;
}

// Snap radius in px when an edit sets no positive `threshold`.
const DEFAULT_PICK_THRESHOLD = 40;

/**
 * An explicit positive threshold, else the fallback.
 * @param {number | undefined | null} value
 * @param {number} [fallback]
 * @returns {number}
 */
export function resolveThreshold(value, fallback = DEFAULT_PICK_THRESHOLD) {
    return value && value > 0 ? value : fallback;
}

/**
 * The snap radius for an edit: its `threshold`, else `fallback` (a driver may
 * pass a tighter default).
 * @param {import('../types').Edit | null | undefined} edit
 * @param {number} [fallback]
 * @returns {number}
 */
export function pickThreshold(edit, fallback = DEFAULT_PICK_THRESHOLD) {
    return resolveThreshold(edit ? edit.threshold : undefined, fallback);
}

// Default px width of a brush's edge zone.
const DEFAULT_EDGE_INSET = 8;

/**
 * @param {import('../types').Edit} edit
 * @returns {number}
 */
export function edgeInsetOf(edit) {
    const inset = /** @type {any} */ (edit).edgeInset;
    return inset && inset > 0 ? inset : DEFAULT_EDGE_INSET;
}

