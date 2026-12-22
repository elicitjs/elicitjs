// place.ts: where a diagram widget's seed nodes go, before the chart is drawn.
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

import { layered } from '../core/graph/layered.ts';

/** `w`, `h`: a leaf's size in px. A container's size comes from its children. */
export type PlaceItem = { id: string, w: number, h: number, parent?: string | null };

export type PlaceEdge = { source: string, target: string, label?: { w: number, h: number } | null };

export type Pad = { top: number, right: number, bottom: number, left: number };

/** centre and size, in px */
export type Placed = { x: number, y: number, w: number, h: number };

/**
 * Place every item: containers from the inside out, then the top level.
 * @param options
 *   `inner`: the gaps inside a container, when they differ from the top level's
 * @returns centres from the drawing's top left
 */
export function placeCompound(
    items: PlaceItem[],
    edges: PlaceEdge[],
    options: { direction?: string, gap?: number, rankGap?: number, pad?: Pad, inner?: { gap?: number, rankGap?: number },
  minContainer?: { w: number, h: number } } = {},
): { at: Map<string, Placed>, width: number, height: number } {
    const { direction = 'down', gap = 32, rankGap = 48, pad = { top: 30, right: 16, bottom: 16, left: 16 } } = options;
    const inner = { gap: options.inner?.gap ?? gap, rankGap: options.inner?.rankGap ?? rankGap };
    const minC = options.minContainer || { w: 120, h: 60 };
    const byId = new Map(items.map((d) => [d.id, d]));
    const parentOf = (id: string) => {
        const p = byId.get(id)?.parent;
        return p != null && byId.has(p) ? p : null;
    };
    const kids: Map<string | null, string[]> = new Map();
    for (const d of items) {
        const p = parentOf(d.id);
        if (!kids.has(p)) kids.set(p, []);
        (kids.get(p) as string[]).push(d.id);
    }
    /** The chain from an item up to the top, the item first. */
    const chain = (id: string) => {
        const out = [id];
        let p = parentOf(id);
        while (p != null && !out.includes(p)) { out.push(p); p = parentOf(p); }
        return out;
    };

    /** Each item's size, and its children's centres relative to its own centre. */
    const size: Map<string, { w: number, h: number }> = new Map();
    const local: Map<string, { x: number, y: number }> = new Map();

    /** Rank the children of `parent` and return the box they fill, from its top left. */
    const arrange = (parent: string | null) => {
        const ids = kids.get(parent) || [];
        for (const id of ids) if (kids.has(id)) arrange(id);
        for (const id of ids) {
            if (!size.has(id)) {
                const d = byId.get(id) as PlaceItem;
                size.set(id, { w: d.w, h: d.h });
            }
        }
        const index = new Map(ids.map((id, k) => [id, k]));
        const pairs: [number, number][] = [];
        const labels: ({ w: number, h: number } | null)[] = [];
        const seen: Set<string> = new Set();
        for (const e of edges) {
            // The two ends, lifted to the children of `parent` that hold them.
            const a = chain(e.source), b = chain(e.target);
            const s = a.find((id) => index.has(id) && parentOf(id) === parent);
            const t = b.find((id) => index.has(id) && parentOf(id) === parent);
            if (s == null || t == null || s === t) continue;
            const key = `${s}\u0000${t}`;
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push([index.get(s) as number, index.get(t) as number]);
            labels.push(e.label || null);
        }
        const boxes = ids.map((id, k) => {
            const s = size.get(id) as { w: number, h: number };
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
                const p = local.get(id) as { x: number, y: number };
                local.set(id, { x: p.x + dx - w / 2, y: p.y + dy - h / 2 });
            }
            size.set(parent, { w, h });
        }
        return content;
    };

    const top = arrange(null);
    const at: Map<string, Placed> = new Map();
    const place = (parent: string | null, ox: number, oy: number) => {
        for (const id of kids.get(parent) || []) {
            const p = local.get(id) as { x: number, y: number };
            const s = size.get(id) as { w: number, h: number };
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
 * @param drawing the placed drawing's size
 */
export function toData(
    at: Map<string, Placed>,
    drawing: { width: number, height: number },
    plot: { width: number, height: number },
): Map<string, { x: number, y: number }> {
    const dx = (plot.width - drawing.width) / 2;
    const dy = (plot.height - drawing.height) / 2;
    const out: Map<string, { x: number, y: number }> = new Map();
    const round = (v: number) => Math.round(v * 100) / 100;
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
 * @param room the plot's width, in px
 */
export function placeFitting(
    items: PlaceItem[],
    edges: PlaceEdge[],
    options: Parameters<typeof placeCompound>[2],
    direction: string | undefined,
    room: number,
): ReturnType<typeof placeCompound> & { direction: 'down' | 'right' } {
    if (direction === 'down' || direction === 'right') return { ...placeCompound(items, edges, { ...options, direction }), direction };
    const right = placeCompound(items, edges, { ...options, direction: 'right' });
    if (right.width <= room) return { ...right, direction: 'right' };
    return { ...placeCompound(items, edges, { ...options, direction: 'down' }), direction: 'down' };
}
