// @ts-check
import { needsPlaneOnTop } from '../../../edit/drivers/index.js';
import { planeCursorFor } from '../../../edit/cursor.js';

/** @typedef {import('../render.js').PassContext} PassContext */

/**
 * PLANE: whether the interaction plane sits on top, listens to the wheel, and which
 * cursor it shows.
 * @param {PassContext} ctx
 */
export function planeState(ctx) {
    const { chart, features, activeEdits, ui } = ctx;
    // The plane sits on top when an active edit picks from the pointer position
    // (nearest/sweep/draw/brush). Per render, since the active set changes with the stage.
    const planeOnTop = features.some(feature => needsPlaneOnTop(activeEdits(feature)));
    const hasWheel = features.some(feature => activeEdits(feature).some(e => e.gesture === 'wheel'));
    chart.planeRaised = planeOnTop;
    // Resting cursor from the plane-picked edits; a hover or session overrides it.
    let planeCursor = planeOnTop
        ? planeCursorFor(features.map(feature => ({
            feature, edits: activeEdits(feature).filter(e => e.pick !== 'direct'),
        })), chart.scales)
        : 'pointer';
    // Over a grabbable mark, show its cursor; else a driver's session cursor hint.
    const hoveredNode = planeOnTop && ui.hover && ui.hover.node;
    if (hoveredNode && hoveredNode.editable) planeCursor = hoveredNode.cursor || 'move';
    else if (planeOnTop && ui.session) {
        for (const fid of Object.keys(ui.session)) {
            const cur = ui.session[fid] && ui.session[fid].cursor;
            if (cur) { planeCursor = cur; break; }
        }
    }
    return { planeOnTop, hasWheel, planeCursor };
}
