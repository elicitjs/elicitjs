// @ts-check
// nearest driver — edit the closest node within a threshold, locked for the drag.
// It finds a node, not just a row, among the nodes its edits grab, and hands it to
// each edit that grabs it, so an edit reads `ctx.node` as on a direct press (a
// stack's boundary, a waffle's grid). Writes px/py/threshold and hover/active
// index for the catchment ring.

import { nearestTarget, pickThreshold, sameHandle } from '../pick.js';
import { grabsNode } from '../shared.js';

/** @type {import('./index.js').Driver} */
export const nearestDriver = {
    name: 'nearest',
    sessionKeys: ['px', 'py', 'threshold', 'hoverIndex', 'activeIndex', 'held'],
    selects: true,
    // The edit's apply is an ordinary per-row write; this driver only finds the row.
    targetsRow: true,
    onEvent({ event, edits, marks, session, runEdit }) {
        const threshold = Math.max(...edits.map((e) => pickThreshold(e)));
        const find = () => nearestTarget(marks, event.x, event.y, threshold, edits);
        let changed = false;

        if (event.type === 'hover') {
            const hit = find();
            session.set({ px: event.x, py: event.y, threshold, hoverIndex: hit ? hit.index : null });
            changed = true; // redraw ring only
        } else if (event.type === 'hoverout') {
            session.clear();
            changed = true;
        } else if (event.type === 'dragstart') {
            const hit = find();
            const index = hit ? hit.index : null;
            session.set({ px: event.x, py: event.y, threshold, hoverIndex: index, activeIndex: index, held: hit });
            changed = true;
        } else if (event.type === 'dragend') {
            const info = session.get();
            if (info) { info.activeIndex = null; info.held = null; }
            changed = true;
        } else {
            // A drag keeps the node its press took, found again in this frame's
            // nodes; a click or dblclick takes the nearest one.
            const info = session.get();
            if (info) { info.px = event.x; info.py = event.y; }
            const matching = edits.filter((e) => e.gesture === event.type);
            if (matching.length > 0) {
                const held = info && info.held;
                let node = held ? (marks || []).find((m) => m && !m.ghost && sameHandle(held, m)) || null : null;
                // A drag that grabbed nothing at its press picks nothing up on the way.
                if (!node && event.type !== 'drag') node = find();
                if (node) {
                    matching.forEach((edit) => {
                        if (grabsNode(edit, node) && runEdit(edit, node.index, undefined, node)) changed = true;
                    });
                }
            } else if (info) {
                changed = true; // nothing to run; still redraw the ring
            }
        }
        return changed;
    }
};
