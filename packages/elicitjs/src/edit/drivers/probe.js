// @ts-check
// probe.js — preview / settle lifecycle. Hover and drag preview the edit as a
// ghost (`previewEdit`); click or dragend commits it (`runEdit`). Both share one
// `computeEdit`, so the ghost is exactly what a commit writes.
//
//   angle:  { field: 'r',      edit: rotate({ pick: 'probe', stage: 0 }) }
//   spread: { field: 'spread', edit: rotate({ pick: 'probe', stage: 1, relativeTo: 'angle' }) }
//
// Committing a staged edit advances the stage, unless it sets `advance: false`.

import { nearestTarget, pickThreshold, sameHandle } from '../pick.js';
import { nodeForRow } from '../shared.js';

/**
 * The node a probe targets: the nearest one the edit grabs, else the node of
 * row 0 of a single-row table. `{ index, node }`; both null for none.
 * @param {any} ctx
 * @param {import('../../types').Edit} edit
 * @returns {{ index: number | null, node: any }}
 */
function targetOf(ctx, edit) {
    const { marks, data, event } = ctx;
    if (event.x != null && event.y != null) {
        const hit = nearestTarget(marks, event.x, event.y, pickThreshold(edit), [edit]);
        if (hit) return { index: hit.index, node: hit };
    }
    if (data.length === 1) return { index: 0, node: nodeForRow(marks, edit, 0) };
    return { index: null, node: null };
}

/** @type {import('./index.js').Driver} */
export const probeDriver = {
    name: 'probe',
    settlesValue: true,
    // `probeHeld`: per edit, the target a stroke's press took, kept to its release.
    sessionKeys: ['probeHeld'],
    onEvent: (ctx) => {
        const { event, edits, preview, stage, session, runEdit, previewEdit } = ctx;
        if (!edits.length) return false;
        const type = event.type;
        const info = session.get();
        const heldList = (info && info.probeHeld) || null;

        // The target for an edit: the one its stroke's press took, found again in
        // this frame's nodes, else the nearest.
        /** @param {any} edit @param {number} i */
        const target = (edit, i) => {
            const held = heldList && (type === 'drag' || type === 'dragend') ? heldList[i] : undefined;
            if (held === undefined) return targetOf(ctx, edit);
            if (!held || !held.node) return held || { index: null, node: null };
            const node = (ctx.marks || []).find((/** @type {any} */ m) => m && !m.ghost && sameHandle(held.node, m)) || null;
            return node ? { index: node.index, node } : { index: held.index, node: null };
        };

        // Preview; if nothing proposes, clear the stale ghost.
        if (type === 'hover' || type === 'dragstart' || type === 'drag') {
            let any = false;
            const taken = edits.map((edit, i) => target(edit, i));
            if (type === 'dragstart') session.set({ probeHeld: taken });
            edits.forEach((edit, i) => {
                if (previewEdit(edit, taken[i].index, taken[i].node || undefined)) any = true;
            });
            return any || preview.clear();
        }

        // Leaving the plane drops the proposal — the ghost vanishes.
        if (type === 'hoverout') return preview.clear();

        // Settle: commit, then advance the stage. The renderer drops the click after
        // a drag, so a drag settles once.
        if (type === 'click' || type === 'dragend') {
            let changed = false;
            let advance = false;
            edits.forEach((edit, i) => {
                const t = target(edit, i);
                if (!runEdit(edit, t.index, undefined, t.node || undefined)) return;
                changed = true;
                if (edit.stage != null && edit.advance !== false) advance = true;
            });
            if (type === 'dragend') session.set({ probeHeld: null });
            if (advance) stage.next();
            return changed;
        }

        return false;
    }
};
