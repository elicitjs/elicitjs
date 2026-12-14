// @ts-check
// place.js: where a diagram widget's seed nodes go, before the chart is drawn.
// A diagram whose boxes hold other boxes (a composite state, a boundary) is laid
// out from the inside out: each container's children are ranked by their links
// (the layered drawing of `layout.network.layered`), the container takes their
// size plus its padding, and then its own siblings are ranked the same way. A
// link between two boxes in different containers counts as a link between the
// containers that hold them, at the level where they meet.
//
// The result is in plot pixels; `toData` turns it into the 0 to 100 columns a
// widget's `x` and `y` read (y up). Nodes added later are placed by the chart's
// own layout.

import { layered } from '../core/graph/layered.js';

/**
 * @typedef {{ id: string, w: number, h: number, parent?: string | null }} PlaceItem
 *   `w`, `h`: a leaf's size in px. A container's size comes from its children.
 * @typedef {{ source: string, target: string, label?: { w: number, h: number } | null }} PlaceEdge
 * @typedef {{ top: number, right: number, bottom: number, left: number }} Pad
 * @typedef {{ x: number, y: number, w: number, h: number }} Placed centre and size, in px
 */

/**
 * Place every item: containers from the inside out, then the top level.
 * @param {PlaceItem[]} items
 * @param {PlaceEdge[]} edges
 * @param {{ direction?: string, gap?: number, rankGap?: number, pad?: Pad, inner?: { gap?: number, rankGap?: number },
 *   minContainer?: { w: number, h: number } }} [options]
 *   `inner`: the gaps inside a container, when they differ from the top level's
 * @returns {{ at: Map<string, Placed>, width: number, height: number }} centres from the drawing's top left
 */
export function placeCompound(items, edges, options = {}) {
    const { direction = 'down', gap = 32, rankGap = 48, pad = { top: 30, right: 16, bottom: 16, left: 16 } } = options;
    const inner = { gap: options.inner?.gap ?? gap, rankGap: options.inner?.rankGap ?? rankGap };
    const minC = options.minContainer || { w: 120, h: 60 };
    const byId = new Map(items.map((d) => [d.id, d]));
    const parentOf = (/** @type {string} */ id) => {
        const p = byId.get(id)?.parent;
        return p != null && byId.has(p) ? p : null;
    };
    /** @type {Map<string | null, string[]>} */
    const kids = new Map();
    for (const d of items) {
        const p = parentOf(d.id);
        if (!kids.has(p)) kids.set(p, []);
        /** @type {string[]} */ (kids.get(p)).push(d.id);
    }
    /** The chain from an item up to the top, the item first. */
    const chain = (/** @type {string} */ id) => {
        const out = [id];
        let p = parentOf(id);
        while (p != null && !out.includes(p)) { out.push(p); p = parentOf(p); }
        return out;
    };

    /** Each item's size, and its children's centres relative to its own centre. */
    /** @type {Map<string, { w: number, h: number }>} */
    const size = new Map();
    /** @type {Map<string, { x: number, y: number }>} */
    const local = new Map();

    /**
     * Rank the children of `parent` and return the box they fill, from its top left.
     * @param {string | null} parent
     */
    const arrange = (parent) => {
        const ids = kids.get(parent) || [];
        for (const id of ids) if (kids.has(id)) arrange(id);
        for (const id of ids) {
            if (!size.has(id)) {
                const d = /** @type {PlaceItem} */ (byId.get(id));
                size.set(id, { w: d.w, h: d.h });
            }
        }
        const index = new Map(ids.map((id, k) => [id, k]));
        /** @type {[number, number][]} */
        const pairs = [];
        /** @type {({ w: number, h: number } | null)[]} */
        const labels = [];
        /** @type {Set<string>} */
        const seen = new Set();
        for (const e of edges) {
            // The two ends, lifted to the children of `parent` that hold them.
            const a = chain(e.source), b = chain(e.target);
            const s = a.find((id) => index.has(id) && parentOf(id) === parent);
            const t = b.find((id) => index.has(id) && parentOf(id) === parent);
            if (s == null || t == null || s === t) continue;
            const key = `${s}\u0000${t}`;
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push([/** @type {number} */ (index.get(s)), /** @type {number} */ (index.get(t))]);
            labels.push(e.label || null);
        }
        const boxes = ids.map((id, k) => {
            const s = /** @type {{ w: number, h: number }} */ (size.get(id));
            return { cx: k, cy: k, hw: s.w / 2, hh: s.h / 2 };
        });
        const g = parent == null ? { gap, rankGap } : inner;
        const pts = layered(boxes, pairs, { direction, gap: g.gap, rankGap: g.rankGap, labels });
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        ids.forEach((id, k) => {
            const p = pts[k] || { x: 0, y: 0 };
            const b = boxes[k];
            x0 = Math.min(x0, p.x - b.hw); x1 = Math.max(x1, p.x + b.hw);
            y0 = Math.min(y0, p.y - b.hh); y1 = Math.max(y1, p.y + b.hh);
        });
        if (!ids.length) { x0 = y0 = 0; x1 = y1 = 0; }
        // Children's centres from the content's top left.
        ids.forEach((id, k) => {
            const p = pts[k] || { x: 0, y: 0 };
            local.set(id, { x: p.x - x0, y: p.y - y0 });
        });
        const content = { w: x1 - x0, h: y1 - y0 };
        if (parent != null) {
            const w = Math.max(minC.w, content.w + pad.left + pad.right);
            const h = Math.max(minC.h, content.h + pad.top + pad.bottom);
            // Centre the content across a container wider than it.
            const dx = pad.left + (w - pad.left - pad.right - content.w) / 2;
            const dy = pad.top + (h - pad.top - pad.bottom - content.h) / 2;
            for (const id of ids) {
                const p = /** @type {{ x: number, y: number }} */ (local.get(id));
                local.set(id, { x: p.x + dx - w / 2, y: p.y + dy - h / 2 });
            }
            size.set(parent, { w, h });
        }
        return content;
    };

    const top = arrange(null);
    /** @type {Map<string, Placed>} */
    const at = new Map();
    /** @param {string | null} parent @param {number} ox @param {number} oy */
    const place = (parent, ox, oy) => {
        for (const id of kids.get(parent) || []) {
            const p = /** @type {{ x: number, y: number }} */ (local.get(id));
            const s = /** @type {{ w: number, h: number }} */ (size.get(id));
            const x = ox + p.x, y = oy + p.y;
            at.set(id, { x, y, w: s.w, h: s.h });
            place(id, x, y);
        }
    };
    place(null, 0, 0);
    return { at, width: top.w, height: top.h };
}

/**
 * Turn placed centres into 0 to 100 columns over a plot, the drawing centred in it.
 * y runs up, as the widgets' y scale does.
 * @param {Map<string, Placed>} at
 * @param {{ width: number, height: number }} drawing the placed drawing's size
 * @param {{ width: number, height: number }} plot
 * @returns {Map<string, { x: number, y: number }>}
 */
export function toData(at, drawing, plot) {
    const dx = (plot.width - drawing.width) / 2;
    const dy = (plot.height - drawing.height) / 2;
    /** @type {Map<string, { x: number, y: number }>} */
    const out = new Map();
    const round = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    for (const [id, p] of at) {
        out.set(id, {
            x: round(((p.x + dx) / plot.width) * 100),
            y: round(100 - ((p.y + dy) / plot.height) * 100),
        });
    }
    return out;
}

/**
 * Place the drawing running `direction`, or with none given, running right when
 * that fits `room` across and down when it does not.
 * @param {PlaceItem[]} items
 * @param {PlaceEdge[]} edges
 * @param {Parameters<typeof placeCompound>[2]} options
 * @param {string | undefined} direction
 * @param {number} room the plot's width, in px
 * @returns {ReturnType<typeof placeCompound> & { direction: 'down' | 'right' }}
 */
export function placeFitting(items, edges, options, direction, room) {
    if (direction === 'down' || direction === 'right') return { ...placeCompound(items, edges, { ...options, direction }), direction };
    const right = placeCompound(items, edges, { ...options, direction: 'right' });
    if (right.width <= room) return { ...right, direction: 'right' };
    return { ...placeCompound(items, edges, { ...options, direction: 'down' }), direction: 'down' };
}
