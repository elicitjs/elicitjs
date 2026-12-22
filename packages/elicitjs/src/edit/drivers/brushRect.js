// @ts-check
// brushRect driver — edge / corner / body editing of a box: a rect's x1/x2 and
// y1/y2, or a geoRect's west/east and south/north. Classifies the grab once at
// dragstart and locks it in the session, with the pointer and the row as they
// stood; at dragend re-runs the edit with `zone: 'canonicalize'`. Reads the edit's
// `resize` and `move` options; a disabled resize zone falls back to `body`.

import { edgeInsetOf, rectAt } from '../pick.js';
import { brushDrag, brushRelease } from './brush.js';
import { encodeEdge } from '../../plot/mark.js';
import { axisOf, screenAxisOf } from '../../core/encoding.js';

/**
 * Which field currently sits at the low- and high-pixel edge of one screen axis's
 * span. Resolved from pixels, since x1 may hold the larger value after a crossover.
 * @param {any} feature
 * @param {import('../../types').ScaleMap} scales
 * @param {any} datum
 * @param {string[]} names the edit's channels
 * @param {'x' | 'y'} axis
 * @returns {{ loField: string, hiField: string, lo: number, hi: number } | null}
 */
function edgeFields(feature, scales, datum, names, axis) {
    const ch = feature.channels || {};
    const [n1, n2] = names.filter((n) => screenAxisOf(n) === axis);
    const s1 = ch[n1];
    const s2 = ch[n2];
    if (!s1 || !s2 || !s1.field || !s2.field || !datum) return null;
    const p1 = encodeEdge(scales, ch, n1, datum);
    const p2 = encodeEdge(scales, ch, n2, datum);
    if (p1 == null || p2 == null) return null;
    const loField = p1 <= p2 ? s1.field : s2.field;
    const hiField = p1 <= p2 ? s2.field : s1.field;
    return { loField, hiField, lo: Math.min(p1, p2), hi: Math.max(p1, p2) };
}

/**
 * Classify a grab against the rect node's bounds, honouring resize/move. Returns
 * the zone and the field(s) it locks (1 for an edge, 2 for a corner, none for body).
 * @param {any} feature
 * @param {import('../../types').ScaleMap} scales
 * @param {any} datum
 * @param {any} node the rect's scene node
 * @param {string[]} names the edit's channels
 * @param {number} px @param {number} py
 * @param {number} edgeInset
 * @param {'both' | 'x' | 'y' | 'none'} resize
 * @param {boolean} move
 * @param {'left' | 'right' | null} cut the side of the node on the antimeridian, if any
 * @returns {{ zone: 'corner' | 'edgeX' | 'edgeY' | 'body', fields: string[], falling?: boolean } | null}
 */
function classifyZone2D(feature, scales, datum, node, names, px, py, edgeInset, resize, move, cut) {
    const left = node.x, right = node.x + node.width;
    const top = node.y, bottom = node.y + node.height;

    const allowX = (resize === 'both' || resize === 'x');
    const allowY = (resize === 'both' || resize === 'y');
    const xf = allowX ? edgeFields(feature, scales, datum, names, 'x') : null;
    const yf = allowY ? edgeFields(feature, scales, datum, names, 'y') : null;

    /** @type {string | null} */
    let xEdge = null;
    let onLeft = false;
    if (xf) {
        const dl = Math.abs(px - left), dr = Math.abs(px - right);
        onLeft = dl <= dr;
        /** @type {string | null} */
        let field = onLeft ? xf.loField : xf.hiField;
        // A piece of a cut box: the side on the cut is no edge, and the other
        // side is the edge drawn there.
        if (cut) {
            const side = onLeft ? left : right;
            field = cut === (onLeft ? 'left' : 'right') ? null
                : Math.abs(side - xf.lo) <= Math.abs(side - xf.hi) ? xf.loField : xf.hiField;
        }
        if (field && Math.min(dl, dr) <= edgeInset) xEdge = field;
    }
    /** @type {string | null} */
    let yEdge = null;
    let onTop = false;
    if (yf) {
        const dt = Math.abs(py - top), db = Math.abs(py - bottom);
        onTop = dt <= db;
        if (Math.min(dt, db) <= edgeInset) yEdge = onTop ? yf.loField : yf.hiField;
    }

    // `falling`: the top-left or bottom-right corner, whose diagonal falls to the right.
    if (xEdge && yEdge) return { zone: 'corner', fields: [xEdge, yEdge], falling: onLeft === onTop };
    if (xEdge) return { zone: 'edgeX', fields: [xEdge] };
    if (yEdge) return { zone: 'edgeY', fields: [yEdge] };
    if (move) return { zone: 'body', fields: [] };
    return null;
}

/**
 * CSS cursor for a classified brushRect zone.
 * @param {{ zone: 'corner' | 'edgeX' | 'edgeY' | 'body', falling?: boolean } | null} z
 * @returns {string}
 */
function cursorForZone(z) {
    if (!z) return 'default';
    if (z.zone === 'corner') return z.falling ? 'nwse-resize' : 'nesw-resize';
    if (z.zone === 'edgeX') return 'ew-resize';
    if (z.zone === 'edgeY') return 'ns-resize';
    if (z.zone === 'body') return 'move';
    return 'default';
}

/** @type {import('./index.js').Driver} */
export const brushRectDriver = {
    name: 'brushRect',
    options: ['edgeInset', 'resize', 'move'],
    sessionKeys: ['px', 'py', 'hoverIndex', 'activeIndex', 'zone', 'fields', 'grab', 'start', 'cursor', 'brushRectEdit'],
    // Writes hoverIndex/activeIndex (no threshold, so no catchment ring is drawn).
    selects: true,
    onEvent({ feature, event, edits, marks, data, scales, session, runEdit }) {
        if (!edits.length) return false;
        let changed = false;

        /** @param {any} edit @param {number} px @param {number} py */
        const classifyFor = (edit, px, py) => {
            const edgeInset = edgeInsetOf(edit);
            const resize = /** @type {any} */ (edit).resize || 'both';
            const move = /** @type {any} */ (edit).move !== false;
            const names = edit.channels || [];
            // A box in longitude may be cut in two at the antimeridian.
            const lonBox = names.some((/** @type {string} */ n) => axisOf(n) === 'lon');
            const hit = rectAt(marks, px, py, edgeInset);
            // The rect is the hit target; a geoRect also draws a ring for the same row,
            // and one rect for each piece of a box cut at the antimeridian.
            const pieces = hit != null ? marks.filter((m) => m.index === hit && m.type === 'rect') : [];
            const node = pieces.find((m) => px >= m.x - edgeInset && px <= m.x + m.width + edgeInset
                && py >= m.y - edgeInset && py <= m.y + m.height + edgeInset) || pieces[0];
            // A piece's side that faces away from the other pieces lies on the cut.
            /** @type {'left' | 'right' | null} */
            let cut = null;
            if (node && pieces.length > 1 && lonBox) {
                const others = pieces.filter((m) => m !== node);
                const mid = others.reduce((sum, m) => sum + m.x + m.width / 2, 0) / others.length;
                cut = mid > node.x + node.width / 2 ? 'left' : 'right';
            }
            const zone = (hit != null && node)
                ? classifyZone2D(feature, scales, data[hit], node, names, px, py, edgeInset, resize, move, cut)
                : null;
            return { hit, zone, edit };
        };

        /** @param {number} px @param {number} py */
        const classifyAt = (px, py) => {
            let fallback = null;
            for (const edit of edits) {
                const res = classifyFor(edit, px, py);
                if (res.zone) return res;
                if (!fallback) fallback = res;
            }
            return fallback || { hit: null, zone: null, edit: edits[0] };
        };

        if (event.type === 'hover') {
            const { hit, zone } = classifyAt(event.x, event.y);
            session.set({
                px: event.x, py: event.y,
                hoverIndex: hit,
                cursor: cursorForZone(zone)
            });
            changed = true;
        } else if (event.type === 'hoverout') {
            session.clear();
            changed = true;
        } else if (event.type === 'dragstart') {
            const { hit, zone, edit } = classifyAt(event.x, event.y);
            session.set({
                px: event.x, py: event.y,
                hoverIndex: hit, activeIndex: hit,
                zone: zone ? zone.zone : null,
                fields: zone ? zone.fields : null,
                // Where the grab took hold and the row as it stood: a body drag of a
                // box on a paired axis moves it by the pointer's travel from here.
                grab: { x: event.x, y: event.y },
                start: hit != null && data[hit] ? { ...data[hit] } : null,
                cursor: cursorForZone(zone),
                brushRectEdit: edit,
            });
            changed = true;
        } else if (event.type === 'drag') {
            const info = session.get();
            brushDrag(session, event, (info && info.brushRectEdit) || edits[0], runEdit);
            changed = true;
        } else if (event.type === 'dragend') {
            const cur = session.get();
            const info = brushRelease(session, (cur && cur.brushRectEdit) || edits[0], runEdit);
            if (info) { info.cursor = 'default'; info.grab = null; info.start = null; info.brushRectEdit = null; }
            changed = true;
        }
        return changed;
    }
};
