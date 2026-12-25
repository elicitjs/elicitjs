// linkEnds.ts — the ends pass: where every link of a table meets its two nodes.
// A pass over the whole table, because ends that share a node's side are spread
// along it. Boxes in, anchors out (`LinkAnchor`, on each node's outline); the
// shapes and routes are built from these, and the gap off the outline (`inset`,
// an arrowhead) is the shape's to keep.
//
// An end is, in order:
//
//   pinned    `sourceSide` / `targetSide` names its side
//   at a port the node declares ports: the usable one facing the other node
//   side      `dock: 'side'`: the side facing the other node
//   sliding   `dock: 'slide'`: where the line toward the other end leaves the outline
//
// "Facing" is one rule (`sidesFacing`): see the comment there.

import { dock, sideLength, spreadReach } from './linkDock.ts';
import { LINK_SIDES, SIDE_NORMALS, toBox, boxBounds } from './linkRouter.ts';
import type { DockBox, LinkAnchor } from './linkDock.ts';
import type { Side } from '../core/graph/sketch.ts';
import type { Box } from '../core/graph/shared.ts';

/** The space kept between links, in px, where they share a side (`gap` on `link`). */
export const DEFAULT_GAP = 10;

/** The space a diagonal pair needs between them on the flow axis to follow it, in px: two stubs. */
const FLOW_ROOM = 32;

const OPPOSITE: Record<string, string> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/** One end of a link, as the ends pass reads it. */
export type EndInput = {
    /** the node's box (a point for a free end) */
    box: DockBox;
    /** the node's row index, or null for a free end */
    node: number | null;
    /** a pinned side */
    side?: string | null;
    /** an explicit offset (clockwise fraction of the side); null takes a slot */
    offset?: number | null;
    /** the sides this end may use on a node with ports */
    ports?: string[] | null;
    /** how an unpinned end meets a node without ports */
    dock?: 'side' | 'slide';
    /** a fraction added to the offset (an orthogonal bow with no gap) */
    nudge?: number;
};

/** One link, as the ends pass reads it. */
export type LinkInput = {
    source: EndInput;
    target: EndInput;
    /** a route on the screen's axes: a lone side end gets `slack`, so the router can pull two facing ends into line */
    align?: boolean;
    /** how far a chord kind bows (its control point sits `bow` × the chord, turned a quarter, off the middle): ends sharing a side are ordered by where the curve heads */
    bow?: number;
    /** the space a route's two ends keep off their outlines, in px (inset and markers). Two boxes with less than that between them have no room for the link there, so it goes round them (`sidesFacing`). Null: not a route */
    room?: number | null;
};

/**
 * An end on its outline, with how far it may slide along its side (lone side ends on
 * a route only).
 */
export type EndAnchor = LinkAnchor & { slack?: [number, number] | null };
export type LinkEnds = { a: EndAnchor, b: EndAnchor };

/**
 * How two boxes sit: the other's centre from this one's, in this box's own frame,
 * and the empty space between them on each axis (negative where they overlap).
 */
function separation(self: DockBox, other: DockBox) {
    const c = toBox(self, { x: other.cx, y: other.cy });
    const dx = c.x - self.cx;
    const dy = c.y - self.cy;
    const o = boxBounds(other);
    return { dx, dy, gx: Math.abs(dx) - self.hw - o.hw, gy: Math.abs(dy) - self.hh - o.hh };
}

/**
 * The axis each link's neighbourhood runs along: a vote of the other links at its
 * two nodes. A link apart on one axis only votes twice for it; a diagonal one votes
 * once, for the axis with the wider space. 'x', 'y', or null on a tie. It decides
 * for a pair apart on both axes. Local, so a link between two nodes that a moving
 * node is not linked to keeps its sides.
 * @returns one per link
 */
export function flowAxes(links: (LinkInput | null)[]): ('x' | 'y' | null)[] {
    /** Each link's vote: [x, y]. */
    const votes: ([number, number] | null)[] = links.map((link) => {
        if (!link || link.source.node == null || link.target.node == null) return null;
        if (link.source.node === link.target.node) return null;
        const { gx, gy } = separation(boxBounds(link.source.box), boxBounds(link.target.box));
        if (gx > 0 && gy <= 0) return [2, 0];
        if (gy > 0 && gx <= 0) return [0, 2];
        if (gx > 0 && gy > 0) return gx > gy ? [1, 0] : gy > gx ? [0, 1] : null;
        return null;
    });
    /** Per node: the votes of its links. */
    const at: Map<number, [number, number]> = new Map();
    links.forEach((link, i) => {
        const v = votes[i];
        if (!link || !v) return;
        for (const node of new Set([link.source.node, link.target.node])) {
            const c = at.get(node as number) || [0, 0];
            at.set(node as number, [c[0] + v[0], c[1] + v[1]]);
        }
    });
    return links.map((link, i) => {
        if (!link || link.source.node == null || link.target.node == null) return null;
        const a = at.get(link.source.node) || [0, 0];
        const b = at.get(link.target.node) || [0, 0];
        // A link's own vote is counted at both its nodes: leave it out.
        const own = votes[i] || [0, 0];
        const x = a[0] + b[0] - 2 * own[0];
        const y = a[1] + b[1] - 2 * own[1];
        return x > y ? 'x' : y > x ? 'y' : null;
    });
}

/**
 * The sides of `self` in the order they face `other`. The first is the side
 * facing it: left/right when the two boxes are apart on x only, top/bottom when
 * apart on y only. Apart on both (a diagonal), the link's flow axis (`flowAxes`) decides when
 * there is room for two stubs along it (FLOW_ROOM), else the axis with the wider
 * space between them; overlapping on both, the wider too.
 * Then the facing side on the other axis, then the two that face away.
 *
 * With `room` (a route): two boxes closer on that axis than the link's ends need, or
 * overlapping a little, have no room for it between them. Both ends then take the side
 * they share on the other axis, and the link goes round the pair.
 *
 * The space between the boxes, not their centres, decides, so the choice changes
 * only where one box stops overlapping the other on an axis, not on a diagonal
 * through the centres.
 */
export function sidesFacing(
    self: DockBox,
    other: DockBox,
    flow: 'x' | 'y' | null = null,
    room: number | null = null,
): string[] {
    const { dx, dy, gx, gy } = separation(self, other);
    let horizontal: boolean;
    if (gx > 0 && gy <= 0) horizontal = true;
    else if (gy > 0 && gx <= 0) horizontal = false;
    else if (gx > 0 && gy > 0 && flow && !self.angle && (flow === 'x' ? gx : gy) >= FLOW_ROOM) horizontal = flow === 'x';
    else horizontal = gx >= gy;
    const o = boxBounds(other);
    // No room between them on that axis, and side by side on the other: go round.
    // Not where one holds the other's centre (a container and what it holds).
    if (room != null && (horizontal ? gx : gy) < room && (horizontal ? gy : gx) <= 0) {
        const within = (hw: number, hh: number) => Math.abs(dx) < hw && Math.abs(dy) < hh;
        if (!within(self.hw, self.hh) && !within(o.hw, o.hh)) horizontal = !horizontal;
    }
    const xSide = gx > 0 ? (dx >= 0 ? 'right' : 'left') : sharedSide(self.hw, o.hw, dx, 'right', 'left');
    const ySide = gy > 0 ? (dy >= 0 ? 'bottom' : 'top') : sharedSide(self.hh, o.hh, dy, 'bottom', 'top');
    const first = horizontal ? xSide : ySide;
    const second = horizontal ? ySide : xSide;
    return [first, second, OPPOSITE[second], OPPOSITE[first]];
}

/**
 * On an axis where two boxes overlap, the side both ends take, so a link that must
 * use it loops round the pair (a C) instead of crossing between them (an S): the
 * side where their outer edges are closer, the far one (`hi`) on a tie. The same
 * answer from either box.
 * @param h this box's half size @param oh the other's
 * @param d the other's centre from this one's
 */
function sharedSide(h: number, oh: number, d: number, hi: string, lo: string) {
    const atHi = Math.abs(h - d - oh);
    const atLo = Math.abs(-h - d + oh);
    return atHi <= atLo + 1e-9 ? hi : lo;
}

/**
 * Of the sides allowed, the one that best faces the other box (`sidesFacing`).
 * @param allowed at least one
 */
export function chooseSide(
    self: DockBox,
    other: DockBox,
    allowed: string[],
    flow: 'x' | 'y' | null = null,
    room: number | null = null,
): string {
    return sidesFacing(self, other, flow, room).find((s) => allowed.includes(s)) || allowed[0];
}

/**
 * The sides the ends pass gives plain routed links, for a layout that has to know
 * before they are drawn (`SideRule` in `core/graph/sketch.ts`): no pins and no ports.
 * Null for a self-loop and for two boxes on one centre, which have no route.
 * @param links source and target, by box
 * @param room the space each route's two ends keep off their outlines, in px
 */
export function linkSides(boxes: Box[], links: [number, number][], room: number = 0): ([Side, Side] | null)[] {
    const inputs = links.map(([s, t]): LinkInput | null => (s === t || (boxes[s].cx === boxes[t].cx && boxes[s].cy === boxes[t].cy)
        ? null : { source: { box: boxes[s], node: s }, target: { box: boxes[t], node: t }, room }));
    const flows = flowAxes(inputs);
    return inputs.map((link, i) => link && [
        chooseSide(link.source.box, link.target.box, LINK_SIDES, flows[i], room) as Side,
        chooseSide(link.target.box, link.source.box, LINK_SIDES, flows[i], room) as Side,
    ]);
}

/** What an end will do: its side (null slides) and its explicit offset. */
function planEnd(
    end: EndInput,
    other: EndInput,
    flow: 'x' | 'y' | null,
    room: number | null,
): { side: string | null, offset: number | null, mode: 'pin' | 'port' | 'side' | 'slide', along?: number, alone?: boolean } {
    const offset = end.offset == null ? null : +end.offset;
    if (end.side) return { side: end.side, offset, mode: 'pin' };
    if (end.ports && end.ports.length) return { side: chooseSide(end.box, other.box, end.ports, flow, room), offset, mode: 'port' };
    if (end.dock === 'side') return { side: chooseSide(end.box, other.box, LINK_SIDES, flow, room), offset, mode: 'side' };
    return { side: null, offset, mode: 'slide' };
}

/**
 * Where a link heads from an end: the other node's centre, or for a bowed curve
 * its control point, so parallel curves take slots in the order they fan.
 */
function headingOf(link: LinkInput, other: EndInput) {
    const bow = +(link.bow || 0);
    const to = { x: other.box.cx, y: other.box.cy };
    if (!bow) return to;
    const s = link.source.box;
    const t = link.target.box;
    const dx = t.cx - s.cx;
    const dy = t.cy - s.cy;
    return { x: (s.cx + t.cx) / 2 - dy * bow, y: (s.cy + t.cy) / 2 + dx * bow };
}

/**
 * A side's clockwise direction against the screen axis ends are ordered along
 * (y for left/right, x for top/bottom): +1 on top and right, -1 on bottom and left.
 */
const clockwise = (side: string) => (side === 'top' || side === 'right' ? 1 : -1);

/**
 * Spread the ends sharing a node and a side `gap` px apart, centred on the side's
 * middle and ordered by where each link heads (`toward`), so they don't cross by
 * the node. Writes `along` (clockwise px) on each plan.
 */
function spread(
    members: { i: number, end: 'a' | 'b', box: any, toward: { x: number, y: number }, plan: any }[],
    gap: number,
) {
    const { box, plan: first } = members[0];
    const side = first.side;
    const n = SIDE_NORMALS[side];
    const axis = n.x ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const key = members.map((m) => {
        const c = toBox(box, m.toward);
        const rx = c.x - box.cx;
        const ry = c.y - box.cy;
        return Math.atan2(rx * axis.x + ry * axis.y, rx * n.x + ry * n.y);
    });
    const order = members.map((_, k) => k).sort((p, q) => (key[p] - key[q])
        || (members[p].i - members[q].i) || (members[p].end < members[q].end ? -1 : 1));
    const [lo, hi] = spreadReach(box, side);
    const sign = clockwise(side);
    // The window on the screen axis.
    const wlo = sign > 0 ? lo : -hi;
    const whi = sign > 0 ? hi : -lo;
    const count = members.length;
    const step = count > 1 ? Math.max(0, Math.min(gap, (whi - wlo) / (count - 1))) : 0;
    const half = (step * (count - 1)) / 2;
    const centre = Math.min(whi - half, Math.max(wlo + half, 0));
    order.forEach((k, rank) => {
        const m = members[k];
        m.plan.along = sign * (centre + (rank - (count - 1) / 2) * step);
        m.plan.alone = count === 1;
    });
}

/**
 * How far a side end may slide along its side on the screen axis, as [lo, hi] px
 * (`RouteAnchor.slack`): within the spread reach and the side's straight part, so
 * it stays on the outline. None on a round or polygon outline.
 */
function slackOf(box: DockBox, anchor: LinkAnchor): [number, number] | null {
    if (box.round || box.angle || (Array.isArray(box.outline) && box.outline.length >= 3)) return null;
    const edge = sideLength(box, anchor.side);
    const flat = Math.max(0, edge / 2 - Math.max(0, Math.min(+(box.cornerRadius || 0), box.hw, box.hh)));
    const [lo, hi] = spreadReach(box, anchor.side);
    const a = Math.max(lo, -flat);
    const b = Math.min(hi, flat);
    if (!(a < b)) return null;
    const sign = clockwise(anchor.side);
    const at = sign * anchor.offset * edge;
    return [(sign > 0 ? a : -b) - at, (sign > 0 ? b : -a) - at];
}

/**
 * The ends pass: both anchors of every link, on the nodes' outlines. A null
 * entry (a self-loop, a row that draws nothing) gives null.
 *
 * Ends sharing a node and a side with no explicit offset are spread `gap` px
 * apart (0 puts them on one point). A sliding end aims at the other end's anchor
 * when that one sits on a side, else at its node's centre.
 */
export function resolveLinkEnds(
    links: (LinkInput | null)[],
    { gap = DEFAULT_GAP }: { gap?: number } = {},
): (LinkEnds | null)[] {
    const flows = flowAxes(links);
    const plans = links.map((link, i) => {
        if (!link) return null;
        // A free end (the pointer) is a point: nothing to go round.
        const room = link.room != null && link.source.node != null && link.target.node != null ? +link.room : null;
        return { a: planEnd(link.source, link.target, flows[i], room), b: planEnd(link.target, link.source, flows[i], room) };
    });

    const groups: Map<string, any[]> = new Map();
    plans.forEach((p, i) => {
        const link = links[i];
        if (!p || !link) return;
        for (const [end, self, other] of ([
            ['a', link.source, link.target], ['b', link.target, link.source],
        ] as ['a' | 'b', EndInput, EndInput][])) {
            const plan = p[end];
            if (!plan.side || plan.offset != null || self.node == null) continue;
            const key = `${self.node}\0${plan.side}`;
            const member = { i, end, box: self.box, toward: headingOf(link, other), plan };
            const group = groups.get(key);
            if (group) group.push(member); else groups.set(key, [member]);
        }
    });
    const step = Math.max(0, +gap || 0);
    for (const members of groups.values()) spread(members, step);

    return plans.map((p, i) => {
        const link = links[i];
        if (!p || !link) return null;
        const onSide = (end: EndInput, plan: any) => {
            if (!plan.side) return null;
            const edge = sideLength(end.box, plan.side);
            const base = plan.offset != null ? plan.offset : edge ? (plan.along || 0) / edge : 0;
            return dock(end.box, { side: plan.side, offset: base + (+(end.nudge || 0)) }, { x: end.box.cx, y: end.box.cy });
        };
        let a: EndAnchor | null = onSide(link.source, p.a);
        let b: EndAnchor | null = onSide(link.target, p.b);
        // A lone side end on a route may slide to meet a facing end in line (linkRoutes.ts).
        const loose = (plan: any) => link.align && plan.mode === 'side' && plan.offset == null && plan.alone;
        if (a && loose(p.a)) a = { ...a, slack: slackOf(link.source.box, a) };
        if (b && loose(p.b)) b = { ...b, slack: slackOf(link.target.box, b) };
        const A = link.source.box;
        const B = link.target.box;
        const resolvedA = a || dock(A, { side: null, offset: p.a.offset || 0 }, b || { x: B.cx, y: B.cy });
        const resolvedB = b || dock(B, { side: null, offset: p.b.offset || 0 }, a || { x: A.cx, y: A.cy });
        return { a: resolvedA, b: resolvedB };
    });
}
