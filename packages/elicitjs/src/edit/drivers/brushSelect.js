// @ts-check
// brushSelect driver — drags a 2D marquee rectangle (`rect`), 1D band (`x` or `y`),
// or freehand polygon (`lasso`) over the plot and selects every mark inside.
// Works on scene nodes in pixel space, so it operates uniformly across any
// positional scale (continuous, log, time, band, point, geo, layouts).

import { pointInPolygon } from '../pick.js';
import { markCenter } from '../shared.js';
import { textBox } from '../../core/measure.js';
import { clamp } from '../../core/util.js';

// Minimum spacing between consecutive lasso vertices, in px.
const LASSO_STEP = 4;
const DEFAULT_BRUSH_COLOR = '#2563eb';

/**
 * Does segment (ax, ay)-(bx, by) intersect the axis-aligned box [x0, x1] x [y0, y1]?
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @returns {boolean}
 */
function segmentInBox(ax, ay, bx, by, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const edges = [
        [-dx, ax - x0], [dx, x1 - ax],
        [-dy, ay - y0], [dy, y1 - ay],
    ];
    for (const [p, q] of edges) {
        if (p === 0) { if (q < 0) return false; continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return t0 <= t1;
}

/**
 * Do two segments (a)-(b) and (c)-(d) intersect?
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @param {number} cx @param {number} cy @param {number} dx @param {number} dy
 * @returns {boolean}
 */
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
    const o = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ qx, /** @type {number} */ qy, /** @type {number} */ rx, /** @type {number} */ ry) =>
        (qy - py) * (rx - qx) - (qx - px) * (ry - qy);
    const d1 = o(ax, ay, bx, by, cx, cy);
    const d2 = o(ax, ay, bx, by, dx, dy);
    const d3 = o(cx, cy, dx, dy, ax, ay);
    const d4 = o(cx, cy, dx, dy, bx, by);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))
        && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Does segment (ax, ay)-(bx, by) intersect any edge of closed polygon `pts`?
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @param {[number, number][]} pts
 * @returns {boolean}
 */
function segmentInPolygon(ax, ay, bx, by, pts) {
    if (pointInPolygon(pts, ax, ay) || pointInPolygon(pts, bx, by)) return true;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if (segmentsCross(ax, ay, bx, by, pts[j][0], pts[j][1], pts[i][0], pts[i][1])) return true;
    }
    return false;
}

/**
 * Does a scene node intersect the box [x0, x1] x [y0, y1]?
 * @param {any} m
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @returns {boolean}
 */
function nodeInBox(m, x0, y0, x1, y1) {
    if (m.type === 'circle') {
        const cx = m.cx, cy = m.cy, r = m.r != null ? m.r : 0;
        const nearX = clamp(cx, x0, x1);
        const nearY = clamp(cy, y0, y1);
        return Math.hypot(cx - nearX, cy - nearY) <= r;
    }
    if (m.type === 'ellipse') {
        const rx = m.rx != null ? m.rx : 0, ry = m.ry != null ? m.ry : 0;
        return m.cx + rx >= x0 && m.cx - rx <= x1 && m.cy + ry >= y0 && m.cy - ry <= y1;
    }
    if (m.type === 'rect') {
        const w = m.width || 0, h = m.height || 0;
        return m.x + w >= x0 && m.x <= x1 && m.y + h >= y0 && m.y <= y1;
    }
    if (m.type === 'line') {
        return segmentInBox(m.x1, m.y1, m.x2, m.y2, x0, y0, x1, y1);
    }
    if (m.type === 'text') {
        const b = textBox(m);
        return b.x + b.width >= x0 && b.x <= x1 && b.y + b.height >= y0 && b.y <= y1;
    }
    if (m.type === 'path' && Array.isArray(m.points) && m.points.length) {
        const pts = m.points;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (!p) continue;
            if (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1) return true;
            if (i > 0 && pts[i - 1] && segmentInBox(pts[i - 1][0], pts[i - 1][1], p[0], p[1], x0, y0, x1, y1)) return true;
        }
        if (m.closed && pts.length > 2 && pts[0] && pts[pts.length - 1]
            && segmentInBox(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], x0, y0, x1, y1)) return true;
        if (m.polygon && pointInPolygon(pts, (x0 + x1) / 2, (y0 + y1) / 2)) return true;
    }
    const c = markCenter(m);
    return !!c && c.cx >= x0 && c.cx <= x1 && c.cy >= y0 && c.cy <= y1;
}

/**
 * Does a scene node intersect or lie inside the closed polygon `pts`?
 * @param {any} m
 * @param {[number, number][]} pts
 * @returns {boolean}
 */
function nodeInPolygon(m, pts) {
    if (pts.length < 3) return false;
    if (m.type === 'circle') {
        if (pointInPolygon(pts, m.cx, m.cy)) return true;
        const r = m.r != null ? m.r : 0;
        if (r > 0) {
            for (const [px, py] of pts) {
                if (Math.hypot(px - m.cx, py - m.cy) <= r) return true;
            }
        }
        return false;
    }
    if (m.type === 'rect') {
        const x = m.x, y = m.y, w = m.width || 0, h = m.height || 0;
        if (pointInPolygon(pts, x + w / 2, y + h / 2)) return true;
        if (pointInPolygon(pts, x, y) || pointInPolygon(pts, x + w, y)
            || pointInPolygon(pts, x, y + h) || pointInPolygon(pts, x + w, y + h)) return true;
        for (const [px, py] of pts) {
            if (px >= x && px <= x + w && py >= y && py <= y + h) return true;
        }
        return false;
    }
    if (m.type === 'line') {
        return segmentInPolygon(m.x1, m.y1, m.x2, m.y2, pts);
    }
    if (m.type === 'path' && Array.isArray(m.points) && m.points.length) {
        const mp = m.points;
        for (let i = 0; i < mp.length; i++) {
            if (!mp[i]) continue;
            if (pointInPolygon(pts, mp[i][0], mp[i][1])) return true;
            if (i > 0 && mp[i - 1] && segmentInPolygon(mp[i - 1][0], mp[i - 1][1], mp[i][0], mp[i][1], pts)) return true;
        }
        if (m.closed && mp.length > 2 && mp[0] && mp[mp.length - 1]
            && segmentInPolygon(mp[mp.length - 1][0], mp[mp.length - 1][1], mp[0][0], mp[0][1], pts)) return true;
    }
    const c = markCenter(m);
    return !!c && pointInPolygon(pts, c.cx, c.cy);
}

/**
 * The normalized box [x0, y0, x1, y1] for a non-lasso brush state.
 * @param {{ shape: string, start: { x: number, y: number }, end: { x: number, y: number } }} st
 * @param {number} width @param {number} height
 * @returns {{ x0: number, y0: number, x1: number, y1: number }}
 */
function brushBox(st, width, height) {
    const x0 = st.shape === 'y' ? 0 : Math.min(st.start.x, st.end.x);
    const x1 = st.shape === 'y' ? width : Math.max(st.start.x, st.end.x);
    const y0 = st.shape === 'x' ? 0 : Math.min(st.start.y, st.end.y);
    const y1 = st.shape === 'x' ? height : Math.max(st.start.y, st.end.y);
    return { x0, y0, x1, y1 };
}

/**
 * Every targetable row index whose mark intersects the current brush or lasso.
 * @param {any[]} marks
 * @param {any} st
 * @param {number} width @param {number} height
 * @returns {number[]}
 */
function marksInBrush(marks, st, width, height) {
    /** @type {Set<number>} */
    const found = new Set();
    const isLasso = st.shape === 'lasso';
    const box = isLasso ? null : brushBox(st, width, height);
    const pts = isLasso ? st.points : null;
    for (const m of marks || []) {
        if (!m || m.index == null || m.locked || m.ghost || m.guide || m.background || m.hit) continue;
        if (found.has(m.index)) continue;
        const hit = isLasso
            ? nodeInPolygon(m, pts)
            : nodeInBox(m, /** @type {any} */ (box).x0, /** @type {any} */ (box).y0, /** @type {any} */ (box).x1, /** @type {any} */ (box).y1);
        if (hit) found.add(m.index);
    }
    return [...found].sort((a, b) => a - b);
}

/**
 * Whether this gesture adds to the existing selection instead of replacing it.
 * @param {any} edit @param {any} event
 * @returns {boolean}
 */
function isAdditive(edit, event) {
    if (edit.exclusive === false) return true;
    const raw = (event && event.rawEvent) || {};
    return edit.multi !== false && !!(raw.shiftKey || raw.metaKey);
}

/** @type {import('./index.js').Driver} */
export const brushSelectDriver = {
    name: 'brushSelect',
    cursor: 'crosshair',
    options: ['shape', 'multi', 'exclusive', 'clear', 'live'],
    sessionKeys: ['brushSelect'],
    /**
     * Draw the live brush box or lasso polygon while a stroke is active.
     * @param {any} info the feature's driver session
     * @param {any} edit
     * @param {any} ctx guide context
     * @returns {import('../../types').FeatureNode[]}
     */
    guide(info, edit, ctx) {
        const st = info && info.brushSelect;
        if (!st || st.clear) return [];
        const raw = edit.guide && typeof edit.guide === 'object' ? edit.guide : {};
        const color = raw.color || (ctx.theme && ctx.theme.palette && ctx.theme.palette[0]) || DEFAULT_BRUSH_COLOR;
        const paint = {
            fill: color,
            fillOpacity: 0.12,
            stroke: color,
            strokeWidth: 1.5,
            strokeDasharray: '4 3',
            guide: true,
            effect: true,
            pointerEvents: 'none',
        };
        if (st.shape === 'lasso') {
            const pts = st.points || [];
            if (pts.length < 2) return [];
            const d = `${pts.map((/** @type {[number, number]} */ p, /** @type {number} */ i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join('')}Z`;
            return [{ type: 'path', d, points: pts, closed: true, polygon: true, ...paint }];
        }
        const { x0, y0, x1, y1 } = brushBox(st, ctx.width || 0, ctx.height || 0);
        return [{ type: 'rect', x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0), ...paint }];
    },
    onEvent({ event, edits, marks, tableMarks, multiTableBrush, width, height, selected, session, runEdit }) {
        const edit = edits[0];
        if (!edit) return false;
        const shape = /** @type {any} */ (edit).shape || 'rect';
        const live = /** @type {any} */ (edit).live !== false;
        const canClear = /** @type {any} */ (edit).clear !== false;
        const pool = tableMarks && tableMarks.length ? tableMarks : marks;

        if (event.type === 'dragstart') {
            const additive = isAdditive(edit, event);
            const base = additive ? [...(selected || [])] : [];
            session.set({
                brushSelect: {
                    shape,
                    start: { x: event.x, y: event.y },
                    end: { x: event.x, y: event.y },
                    points: [[event.x, event.y]],
                    base,
                    hits: [],
                    clear: false,
                    tableOnly: !!multiTableBrush,
                },
            });
            return true;
        }
        if (event.type === 'drag') {
            const st = (session.get() || {}).brushSelect;
            if (!st || st.clear) return false;
            st.end = { x: event.x, y: event.y };
            if (st.shape === 'lasso') {
                const last = st.points[st.points.length - 1];
                if (!last || Math.hypot(event.x - last[0], event.y - last[1]) >= LASSO_STEP) {
                    st.points.push([event.x, event.y]);
                }
            }
            st.hits = marksInBrush(pool, st, width || 0, height || 0);
            if (live) runEdit(edit, null);
            return true;
        }
        if (event.type === 'dragend') {
            const st = (session.get() || {}).brushSelect;
            if (!st || st.clear) return false;
            st.end = { x: event.x, y: event.y };
            if (st.shape === 'lasso') {
                const last = st.points[st.points.length - 1];
                if (!last || event.x !== last[0] || event.y !== last[1]) {
                    st.points.push([event.x, event.y]);
                }
            }
            st.hits = marksInBrush(pool, st, width || 0, height || 0);
            runEdit(edit, null);
            session.set({ brushSelect: null });
            return true;
        }
        if (event.type === 'click') {
            if (!canClear || isAdditive(edit, event)) return false;
            session.set({ brushSelect: { clear: true } });
            const changed = runEdit(edit, null);
            session.set({ brushSelect: null });
            return changed;
        }
        return false;
    },
};
