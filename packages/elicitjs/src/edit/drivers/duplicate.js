// @ts-check
// duplicate driver — the lifecycle for `edit.duplicate`: Alt+drag (by default)
// clones the grabbed row — or every selected row when the grabbed mark is part
// of a multi-selection — on the first drag tick and drags the copy(ies) by the
// pointer's travel since the press. An Alt+click with no drag creates nothing.

import { nearestMark, pickThreshold } from '../pick.js';

/** @type {import('./index.js').Driver} */
export const duplicateDriver = {
    name: 'duplicate',
    cursor: 'copy',
    sessionKeys: ['duplicate'],
    wants: (e) => e.type === 'duplicate',
    onEvent({ event, edits, marks, data, index, selected, session, runEdit }) {
        if (!edits.length) return false;
        let changed = false;

        if (event.type === 'dragstart') {
            const target = index != null
                ? index
                : nearestMark(marks, event.x, event.y, pickThreshold(edits[0]));
            if (target == null || !data[target]) return false;
            const list = Array.isArray(selected) && selected.length > 1 && selected.includes(target)
                ? selected.filter((i) => data[i] != null)
                : [target];
            if (!list.length) return false;
            session.set({
                duplicate: {
                    grab: { x: event.x, y: event.y },
                    sources: list.map((i) => ({ index: i, row: data[i] })),
                    created: false,
                },
            });
            changed = true;
        } else if (event.type === 'drag') {
            const lock = (session.get() || {}).duplicate;
            if (!lock || !lock.sources || !lock.sources.length) return false;
            for (const edit of edits) {
                const ok = runEdit(edit, lock.sources[0].index);
                if (ok) {
                    if (!lock.created) lock.created = true;
                    changed = true;
                }
            }
        } else if (event.type === 'dragend' || event.type === 'hoverout') {
            const lock = (session.get() || {}).duplicate;
            if (!lock) return false;
            if (event.type === 'dragend' && lock.created && lock.sources && lock.sources.length) {
                for (const edit of edits) runEdit(edit, lock.sources[0].index);
            }
            session.set({ duplicate: null });
            changed = true;
        }
        return changed;
    },
};
