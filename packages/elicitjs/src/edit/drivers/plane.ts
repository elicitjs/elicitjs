// plane driver — runs each edit whose gesture matches the event, with a null
// index (create, anchor, newSeries, axis zoom).
import type { Driver } from './index.ts';

export const planeDriver: Driver = {
    name: 'plane',
    sessionKeys: [],
    onEvent({ event, edits, runEdit }) {
        let changed = false;
        edits
            .filter((e) => e.gesture === event.type)
            .forEach((edit) => { if (runEdit(edit, null)) changed = true; });
        return changed;
    }
};
