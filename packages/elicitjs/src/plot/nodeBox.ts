// nodeBox.ts — a node's box and outline, as links, ports and connect edits see it.
// The node mark declares both as a rule over the row (`Mark.nodeBox`); this turns
// that rule into boxes. Without a rule, a node is a small square about its
// position. Where something meets the outline is `linkDock.ts`.

import { encodeChannel } from './mark.ts';
import { toBox } from './linkRouter.ts';
import { insideOutline } from './linkDock.ts';
import type { Datum, NodeBox, NodeBoxRule, ScaleMap } from '../types.ts';

/**
 * Which channels place a node when no box rule does: the mark's own `x`/`y`, else
 * the node table's columns of those names.
 * @param nodes the nodes TableSchema
 */
export function nodeChannelsOf(channels: Record<string, any>, nodes: any): Record<string, any> {
    const has = (f: string) => !!(nodes && nodes.fields[f]);
    return {
        x: channels.x || (has('x') ? { field: 'x' } : undefined),
        y: channels.y || (has('y') ? { field: 'y' } : undefined),
    };
}

/**
 * The row whose declared box contains a point, or null. `accepts` filters rows;
 * among hits the highest `rank` wins, then the nearest centre. `outline: true`
 * counts only a point inside the node's outline (`linkDock.ts`), not its box.
 * @returns the row's index
 */
export function boxAt(
    point: { x: number, y: number },
    rows: Datum[],
    rule: NodeBoxRule,
    { accepts, rank, outline = false }: { accepts?: (i: number) => boolean, rank?: (i: number) => number, outline?: boolean } = {},
): number | null {
    let best: number | null = null;
    let bestRank = -Infinity;
    let bestDist = Infinity;
    rows.forEach((row, i) => {
        if (!row || (accepts && !accepts(i))) return;
        const box = rule(row, i, rows);
        if (!box || ![box.cx, box.cy, box.hw, box.hh].every(Number.isFinite)) return;
        const p = toBox(box, point);
        if (Math.abs(p.x - box.cx) > box.hw || Math.abs(p.y - box.cy) > box.hh) return;
        if (outline && !insideOutline(box, point)) return;
        const r = rank ? rank(i) : 0;
        const d = Math.hypot(box.cx - point.x, box.cy - point.y);
        if (r > bestRank || (r === bestRank && d < bestDist)) { best = i; bestRank = r; bestDist = d; }
    });
    return best;
}

/**
 * Every node's box, in scene coordinates, aligned by row index (null for a null
 * row). The declared rule wins; without one, the node's encoded position with a
 * `w`×`h` box about it.
 * @param channels the reader's channel map (x/y fallback only)
 * @param nodes the nodes TableSchema
 * @param rows the node table
 * @param w default width @param h default height
 * @param width chart inner width @param height chart inner height
 */
export function nodeBoxesOf(
    scales: ScaleMap,
    channels: Record<string, any>,
    nodes: any,
    rows: Datum[],
    rule: NodeBoxRule | null | undefined,
    w: number,
    h: number,
    width: number,
    height: number,
): (NodeBox | null)[] {
    const pos = nodeChannelsOf(channels, nodes);
    return rows.map((row, i) => {
        if (!row) return null;
        if (rule) {
            const box = rule(row, i, rows);
            if (box && [box.cx, box.cy, box.hw, box.hh].every(Number.isFinite)) return box;
        }
        return {
            cx: encodeChannel(scales, pos, 'x', row, width / 2, i, rows),
            cy: encodeChannel(scales, pos, 'y', row, height / 2, i, rows),
            hw: w / 2,
            hh: h / 2,
        };
    });
}
