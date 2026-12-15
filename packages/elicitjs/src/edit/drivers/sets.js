// @ts-check
// sets driver — the lifecycle for `edit.sets.assign`, `join`, and `leave` (direct-pick):
//   dragstart  store the row(s) in flight as `setsFrom` / `setsRows` / `setsTargets`.
//   drag       preview where a release here would put them (live fitted containers).
//   dragend    clear in-flight state first (so containers re-fit on commit), then commit.
// Registered after `move`, so its live preview survives the move's per-tick commit.

const SETS_DRAG_TYPES = new Set(['sets.assign', 'sets.join', 'sets.leave']);

/** @type {import('./index.js').Driver} */
export const setsDriver = {
    name: 'sets',
    sessionKeys: ['setsFrom', 'setsRows', 'setsTargets'],
    wants: (e) => SETS_DRAG_TYPES.has(e.type),
    onEvent({ event, edits, index, selected, session, runEdit, previewEdit, preview }) {
        if (!edits.length) return false;

        if (event.type === 'dragstart') {
            if (index == null) return false;
            const setsRows = Array.isArray(selected) && selected.length > 1 && selected.includes(index)
                ? selected
                : [index];
            session.set({ setsFrom: index, setsRows, setsTargets: setsRows });
            return true;
        }

        const info = session.get();
        if (!info || info.setsFrom == null) return false;
        const from = info.setsFrom;

        if (event.type === 'drag') {
            let previewed = false;
            for (const edit of edits) {
                if (previewEdit(edit, from)) previewed = true;
            }
            if (!previewed) preview.clear();
            return true;
        }
        if (event.type === 'dragend') {
            session.set({ setsFrom: null, setsRows: null });
            for (const edit of edits) runEdit(edit, from);
            session.clear();
            preview.clear();
            return true;
        }
        return false;
    },
};
