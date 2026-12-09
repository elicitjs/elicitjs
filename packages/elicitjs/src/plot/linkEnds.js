// @ts-check
// linkEnds.js — the ends pass: where every link of a table meets its two nodes.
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

import { dock, sideLength, sideReach, spreadReach } from './linkDock.js';
import { LINK_SIDES, SIDE_NORMALS, MIN_STUB, toBox, boxBounds } from './linkRouter.js';

/** The space kept between links, in px, where they share a side (`gap` on `link`). */
export const DEFAULT_GAP = 10;

/** @type {Record<string, string>} */
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/**
 * One end of a link, as the ends pass reads it.
 * @typedef {object} EndInput
 * @property {import('./linkDock.js').DockBox} box the node's box (a point for a free end)
 * @property {number | null} node the node's row index, or null for a free end
 * @property {string | null} [side] a pinned side
 * @property {number | null} [offset] an explicit offset (clockwise fraction of the side); null takes a slot
 * @property {string[] | null} [ports] the sides this end may use on a node with ports
 * @property {'side' | 'slide'} [dock] how an unpinned end meets a node without ports
 * @property {number} [nudge] a fraction added to the offset (an orthogonal bow with no gap)
 */

/**
 * One link, as the ends pass reads it.
 * @typedef {object} LinkInput
 * @property {EndInput} source
 * @property {EndInput} target
 * @property {boolean} [align] pull two facing ends into line (a route on the screen's axes)
 */

/**
 * @typedef {{ a: import('./linkDock.js').LinkAnchor, b: import('./linkDock.js').LinkAnchor }} LinkEnds
 */

/**
 * How two boxes sit: the other's centre from this one's, in this box's own frame,
 * and the empty space between them on each axis (negative where they overlap).
 * @param {import('./linkDock.js').DockBox} self @param {import('./linkDock.js').DockBox} other
 */
function separation(self, other) {
    const c = toBox(self, { x: other.cx, y: other.cy });
    const dx = c.x - self.cx;
    const dy = c.y - self.cy;
    const o = boxBounds(other);
    return { dx, dy, gx: Math.abs(dx) - self.hw - o.hw, gy: Math.abs(dy) - self.hh - o.hh };
}

/**
 * The axis most links of the table run along: 'x' when more links join boxes
 * side by side (apart on x only) than one above the other (apart on y only), 'y'
 * for the reverse, null on a tie. It decides for a pair apart on both axes.
 * @param {(LinkInput | null)[]} links
 * @returns {'x' | 'y' | null}
 */
export function flowAxis(links) {
    let x = 0;
    let y = 0;
    for (const link of links) {
        if (!link || link.source.node == null || link.target.node == null) continue;
        if (link.source.node === link.target.node) continue;
        const { gx, gy } = separation(boxBounds(link.source.box), boxBounds(link.target.box));
        if (gx > 0 && gy <= 0) x++;
        else if (gy > 0 && gx <= 0) y++;
    }
    return x > y ? 'x' : y > x ? 'y' : null;
}

/**
 * The sides of `self` in the order they face `other`. The first is the side
 * facing it: left/right when the two boxes are apart on x only, top/bottom when
 * apart on y only. Apart on both (a diagonal), the table's flow axis decides, else
 * the axis with the wider space between them; overlapping on both, the wider too.
 * Then the facing side on the other axis, then the two that face away.
 *
 * The space between the boxes, not their centres, decides, so the choice changes
 * only where one box stops overlapping the other on an axis, not on a diagonal
 * through the centres.
 * @param {import('./linkDock.js').DockBox} self @param {import('./linkDock.js').DockBox} other
 * @param {'x' | 'y' | null} [flow]
 * @returns {string[]}
 */
export function sidesFacing(self, other, flow = null) {
    const { dx, dy, gx, gy } = separation(self, other);
    /** @type {boolean} */
    let horizontal;
    if (gx > 0 && gy <= 0) horizontal = true;
    else if (gy > 0 && gx <= 0) horizontal = false;
    else if (gx > 0 && gy > 0 && flow && !self.angle) horizontal = flow === 'x';
    else horizontal = gx >= gy;
    const xSide = dx >= 0 ? 'right' : 'left';
    const ySide = dy >= 0 ? 'bottom' : 'top';
    const first = horizontal ? xSide : ySide;
    const second = horizontal ? ySide : xSide;
    return [first, second, OPPOSITE[second], OPPOSITE[first]];
}

/**
 * Of the sides allowed, the one that best faces the other box (`sidesFacing`).
 * @param {import('./linkDock.js').DockBox} self @param {import('./linkDock.js').DockBox} other
 * @param {string[]} allowed at least one
 * @param {'x' | 'y' | null} [flow]
 * @returns {string}
 */
export function chooseSide(self, other, allowed, flow = null) {
    return sidesFacing(self, other, flow).find((s) => allowed.includes(s)) || allowed[0];
}

/**
 * What an end will do: its side (null slides) and its explicit offset.
 * @param {EndInput} end @param {EndInput} other @param {'x' | 'y' | null} flow
 * @returns {{ side: string | null, offset: number | null, mode: 'pin' | 'port' | 'side' | 'slide', along?: number, alone?: boolean }}
 */
function planEnd(end, other, flow) {
    const offset = end.offset == null ? null : +end.offset;
    if (end.side) return { side: end.side, offset, mode: 'pin' };
    if (end.ports && end.ports.length) return { side: chooseSide(end.box, other.box, end.ports, flow), offset, mode: 'port' };
    if (end.dock === 'side') return { side: chooseSide(end.box, other.box, LINK_SIDES, flow), offset, mode: 'side' };
    return { side: null, offset, mode: 'slide' };
}

/**
 * A side's clockwise direction against the screen axis ends are ordered along
 * (y for left/right, x for top/bottom): +1 on top and right, -1 on bottom and left.
 * @param {string} side
 */
const clockwise = (side) => (side === 'top' || side === 'right' ? 1 : -1);

/**
 * Spread the ends sharing a node and a side `gap` px apart, centred on the side's
 * middle and ordered by where each link's other end lies, so they don't cross by
 * the node. Writes `along` (clockwise px) on each plan.
 * @param {{ i: number, end: 'a' | 'b', box: any, other: any, plan: any }[]} members
 * @param {number} gap
 */
function spread(members, gap) {
    const { box, plan: first } = members[0];
    const side = first.side;
    const n = SIDE_NORMALS[side];
    const axis = n.x ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const key = members.map((m) => {
        const c = toBox(box, { x: m.other.cx, y: m.other.cy });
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
 * Pull two facing side ends into line, closing a small jog. Each may move up to
 * MIN_STUB toward the other, within its side's reach.
 * @param {import('./linkDock.js').DockBox} A @param {import('./linkDock.js').LinkAnchor} a
 * @param {import('./linkDock.js').DockBox} B @param {import('./linkDock.js').LinkAnchor} b
 * @returns {LinkEnds}
 */
function alignFacing(A, a, B, b) {
    if (OPPOSITE[a.side] !== b.side || A.angle || B.angle) return { a, b };
    const nA = SIDE_NORMALS[a.side];
    if ((b.x - a.x) * nA.x + (b.y - a.y) * nA.y < 0) return { a, b };
    const horizontal = !!nA.x;
    const off = horizontal ? b.y - a.y : b.x - a.x;
    if (Math.abs(off) < 0.01) return { a, b };
    const s = Math.sign(off);
    /** How far an end can go along the screen axis in `dir`. */
    const room = (/** @type {any} */ p, /** @type {any} */ box, /** @type {number} */ dir) => {
        const [lo, hi] = sideReach(box, p.side);
        const sign = clockwise(p.side);
        const wlo = sign > 0 ? lo : -hi;
        const whi = sign > 0 ? hi : -lo;
        const at = horizontal ? p.y - box.cy : p.x - box.cx;
        return Math.max(0, dir > 0 ? whi - at : at - wlo);
    };
    const budgetA = Math.min(MIN_STUB, room(a, A, s));
    const budgetB = Math.min(MIN_STUB, room(b, B, -s));
    const total = Math.min(Math.abs(off), budgetA + budgetB);
    if (!total) return { a, b };
    const dA = ((total * budgetA) / (budgetA + budgetB)) * s;
    const dB = total * s - dA;
    const moved = (/** @type {any} */ box, /** @type {any} */ p, /** @type {number} */ d) => {
        const edge = sideLength(box, p.side) || 1;
        return dock(box, { side: p.side, offset: p.offset + (clockwise(p.side) * d) / edge }, p);
    };
    return { a: moved(A, a, dA), b: moved(B, b, -dB) };
}

/**
 * The ends pass: both anchors of every link, on the nodes' outlines. A null
 * entry (a self-loop, a row that draws nothing) gives null.
 *
 * Ends sharing a node and a side with no explicit offset are spread `gap` px
 * apart (0 puts them on one point). A sliding end aims at the other end's anchor
 * when that one sits on a side, else at its node's centre.
 * @param {(LinkInput | null)[]} links
 * @param {{ gap?: number }} [options]
 * @returns {(LinkEnds | null)[]}
 */
export function resolveLinkEnds(links, { gap = DEFAULT_GAP } = {}) {
    const flow = flowAxis(links);
    const plans = links.map((link) => (link
        ? { a: planEnd(link.source, link.target, flow), b: planEnd(link.target, link.source, flow) }
        : null));

    /** @type {Map<string, any[]>} */
    const groups = new Map();
    plans.forEach((p, i) => {
        const link = links[i];
        if (!p || !link) return;
        for (const [end, self, other] of /** @type {['a' | 'b', EndInput, EndInput][]} */ ([
            ['a', link.source, link.target], ['b', link.target, link.source],
        ])) {
            const plan = p[end];
            if (!plan.side || plan.offset != null || self.node == null) continue;
            const key = `${self.node}\0${plan.side}`;
            const member = { i, end, box: self.box, other: other.box, plan };
            const group = groups.get(key);
            if (group) group.push(member); else groups.set(key, [member]);
        }
    });
    const step = Math.max(0, +gap || 0);
    for (const members of groups.values()) spread(members, step);

    return plans.map((p, i) => {
        const link = links[i];
        if (!p || !link) return null;
        /** @param {EndInput} end @param {any} plan */
        const onSide = (end, plan) => {
            if (!plan.side) return null;
            const edge = sideLength(end.box, plan.side);
            const base = plan.offset != null ? plan.offset : edge ? (plan.along || 0) / edge : 0;
            return dock(end.box, { side: plan.side, offset: base + (+(end.nudge || 0)) }, { x: end.box.cx, y: end.box.cy });
        };
        let a = onSide(link.source, p.a);
        let b = onSide(link.target, p.b);
        if (link.align && a && b && p.a.mode === 'side' && p.b.mode === 'side'
            && p.a.offset == null && p.b.offset == null && p.a.alone && p.b.alone) {
            ({ a, b } = alignFacing(link.source.box, a, link.target.box, b));
        }
        const A = link.source.box;
        const B = link.target.box;
        const resolvedA = a || dock(A, { side: null, offset: p.a.offset || 0 }, b || { x: B.cx, y: B.cy });
        const resolvedB = b || dock(B, { side: null, offset: p.b.offset || 0 }, a || { x: A.cx, y: A.cy });
        return { a: resolvedA, b: resolvedB };
    });
}
