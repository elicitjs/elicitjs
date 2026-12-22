// @ts-check
// slide driver — the lifecycle for a relative `slide`. Claimed by capability for a
// direct-pick slide (`ctx.index` names the datum, the plane stays down), or by
// name for `pick: 'slide'`, which finds the nearest mark. At dragstart it stores
// `{ startPx, startValue }` per `slideAnchorKey(axis, field)`; the edit's apply
// does the math.

import { nearestMark, pickThreshold } from '../pick.js';
import { slideAnchorKey } from '../basic.js';
import { numOf } from '../../core/util.js';

/** @type {import('./index.js').Driver} */
export const slideDriver = {
    name: 'slide',
    sessionKeys: ['px', 'py', 'threshold', 'hoverIndex', 'activeIndex', 'slideIndex', 'slide'],
    selects: true,
    // The edit's apply is an ordinary per-row write; in plane mode this driver only finds the row.
    targetsRow: true,
    // Relative slide still needs its dragstart anchor when nudged or controlled directly.
    anchorsRow: true,
    wants: (e) => e.type === 'slide' && /** @type {any} */ (e).mode === 'relative',
    onEvent({ feature, event, edits, marks, data, index, session, runEdit }) {
        if (!edits.length) return false;
        const threshold = Math.max(...edits.map((e) => pickThreshold(e)));
        const plane = index == null && edits.some((e) => e.pick === 'slide');
        let changed = false;

        if (event.type === 'hover') {
            if (!plane) return false;
            const hit = nearestMark(marks, event.x, event.y, threshold);
            session.set({ px: event.x, py: event.y, threshold, hoverIndex: hit });
            return true;
        } else if (event.type === 'dragstart') {
            // Direct pick already names the datum; the plane form has to find it.
            const target = index != null
                ? index
                : nearestMark(marks, event.x, event.y, threshold);
            if (target == null) return false;
            const row = data[target];
            /** @type {Record<string, { startPx: number, startValue: number }>} */
            const anchors = {};
            for (const edit of edits) {
                const axis = /** @type {any} */ (edit).axis === 'y' ? 'y' : 'x';
                const name = (edit.channels && edit.channels[0]) || null;
                const spec = name && feature.channels && feature.channels[name];
                const field = spec && spec.field;
                if (!field) continue;
                // A Date anchors at its time; the edit writes a Date back.
                const startValue = row ? numOf(row[field]) : undefined;
                if (typeof startValue !== 'number' || !Number.isFinite(startValue)) continue;
                anchors[slideAnchorKey(axis, field)] = {
                    startPx: axis === 'x' ? event.x : event.y,
                    startValue
                };
            }
            if (!Object.keys(anchors).length) return false;
            session.set({
                ...(plane ? { px: event.x, py: event.y, threshold, hoverIndex: target, activeIndex: target } : {}),
                slideIndex: target,
                slide: anchors,
            });
            changed = true;
        } else if (event.type === 'drag') {
            const lock = session.get();
            if (!lock || lock.slideIndex == null || !lock.slide) return false;
            if (plane) { lock.px = event.x; lock.py = event.y; }
            for (const edit of edits) if (runEdit(edit, lock.slideIndex)) changed = true;
        } else if (event.type === 'dragend' || event.type === 'hoverout') {
            // Null only this driver's keys (see drivers/index.js).
            if (!session.get()) return false;
            if (event.type === 'hoverout') {
                session.clear();
            } else {
                session.set({ slideIndex: null, slide: null, ...(plane ? { activeIndex: null } : {}) });
            }
            changed = true;
        }
        return changed;
    }
};
