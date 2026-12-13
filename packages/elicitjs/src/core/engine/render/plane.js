// @ts-check
import { needsPlaneOnTop } from '../../../edit/drivers/index.js';
import { planeCursorFor } from '../../../edit/cursor.js';

/** @typedef {import('../render.js').PassContext} PassContext */

/**
 * PLANE: whether the interaction plane sits on top, listens to the wheel, which
 * cursor it shows (null: none), and whether it reports hover while lowered.
 * @param {PassContext} ctx
 */
export function planeState(ctx) {
    const { chart, features, activeEdits, ui } = ctx;
    // The plane sits on top when an active edit picks from the pointer position
    // (nearest/sweep/draw/brush). Per render, since the active set changes with the stage.
    const planeOnTop = features.some(feature => needsPlaneOnTop(activeEdits(feature)));
    const hasWheel = features.some(feature => activeEdits(feature).some(e => e.gesture === 'wheel'));
    chart.planeRaised = planeOnTop;
    // The plane's cursor, raised or not: from its edits with no `when`, and those
    // whose `when` accepted the last hover (`ui.planeHover`).
    // `planeGated`: the renderer reports hover on a lowered plane too, so those can be asked.
    const planeHover = ui.planeHover || {};
    let planeGated = false;
    let planeCursor = planeCursorFor(features.map(feature => {
        const plane = activeEdits(feature).filter(e => e.pick !== 'direct');
        if (plane.some(e => e.when)) planeGated = true;
        const accepted = planeHover[feature.id] || [];
        return { feature, edits: plane.filter(e => !e.when || accepted.includes(e)) };
    }), chart.scales);
    // Over a grabbable mark, show its cursor; else a driver's session cursor hint.
    const hoveredNode = planeOnTop && ui.hover && ui.hover.node;
    if (hoveredNode && hoveredNode.editable) planeCursor = hoveredNode.cursor || 'move';
    else if (planeOnTop && ui.session) {
        for (const fid of Object.keys(ui.session)) {
            const cur = ui.session[fid] && ui.session[fid].cursor;
            if (cur) { planeCursor = cur; break; }
        }
    }
    return { planeOnTop, hasWheel, planeCursor, planeGated };
}
