// @ts-check
// moveSeries driver — the lifecycle for `edit.line.moveSeries`: drag a whole line
// or closed region. At dragstart it finds the series under the pointer (inside a
// closed path, or within `threshold` of a line) and stores the grab point and that
// series' rows as they stood; each drag tick runs the edit, which moves them by
// the pointer's travel since the grab.

import { nearestSeries, pickThreshold } from '../pick.js';
import { seriesKeyOf } from '../shared.js';

// How near an open line the pointer must be to grab it, in px.
export const SERIES_GRAB = 6;

/** @type {import('./index.js').Driver} */
export const moveSeriesDriver = {
    name: 'moveSeries',
    sessionKeys: ['px', 'py', 'moveSeries', 'cursor'],
    onEvent({ feature, event, edits, marks, data, session, runEdit }) {
        if (!edits.length) return false;
        const threshold = Math.max(...edits.map((e) => pickThreshold(e, SERIES_GRAB)));
        let changed = false;

        if (event.type === 'hover') {
            const over = nearestSeries(marks, event.x, event.y, threshold);
            session.set({ px: event.x, py: event.y, cursor: over != null ? 'move' : 'default' });
            changed = true;
        } else if (event.type === 'hoverout') {
            session.clear();
            changed = true;
        } else if (event.type === 'dragstart') {
            const over = nearestSeries(marks, event.x, event.y, threshold);
            if (over == null) return false;
            const field = feature.seriesKey || null;
            const key = seriesKeyOf(over);
            /** @type {[number, any][]} */
            const rows = [];
            data.forEach((d, i) => { if (!field || seriesKeyOf(d[field]) === key) rows.push([i, d]); });
            session.set({
                px: event.x, py: event.y,
                moveSeries: { series: over, grab: { x: event.x, y: event.y }, rows },
                cursor: 'move',
            });
            changed = true;
        } else if (event.type === 'drag') {
            const info = session.get();
            if (!info || !info.moveSeries) return false;
            info.px = event.x;
            info.py = event.y;
            for (const edit of edits) if (runEdit(edit, null)) changed = true;
        } else if (event.type === 'dragend') {
            const info = session.get();
            if (!info || !info.moveSeries) return false;
            session.set({ moveSeries: null });
            changed = true;
        }
        return changed;
    },
};
