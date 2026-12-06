// @ts-check
// foldButton.js — the button a `fold` channel draws on each node that holds
// others, on its outline near the top-right corner: "−" while it is open, "+" and
// how many rows it hides while folded. The
// engine adds it beside its node mark when the channel carries an edit
// (engine/features.js `desugarFold`), as it does for `ports`, so a click on it
// never reaches the node's own edits.

import { themeOf } from './mark.js';
import { treeOf } from '../core/hierarchy.js';

/** The button's radius, and how far its centre sits in from the box's right edge, in pixels. */
const RADIUS = 7;
const INSET = 14;

/**
 * @param {any} host the node mark carrying the `fold` channel
 * @param {Record<string, any>} channel the channel, without its edit
 * @param {import('../types').Edit} edit
 * @returns {any}
 */
export function foldButton(host, channel, edit) {
    const channels = { fold: channel };
    return {
        id: `${host.id}/fold`,
        type: 'fold',
        table: host.table,
        ...(host.glyph ? { glyph: host.glyph } : {}),
        ...(host.clip === false ? { clip: false } : {}),
        channels,
        edits: [edit],
        rawChannels: ['fold'],
        foldHost: host,

        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @param {any} [context]
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height, context) => {
            if (typeof host.nodeBox !== 'function' || !context || !context.schema) return [];
            const tree = treeOf(context.schema, context.tables || {});
            const fold = context.fold || null;
            const ui = themeOf(scales).ui || {};
            /** @type {import('../types').FeatureNode[]} */
            const out = [];
            currentData.forEach((d, index) => {
                if (!d || !tree.hasChildren(index)) return;
                if (fold && fold.hidden.has(index)) return;
                const box = host.nodeBox(d, index, currentData, scales, width, height);
                if (!box || ![box.cx, box.cy, box.hw, box.hh].every(Number.isFinite)) return;
                // On the box's outline, near its top-right corner.
                const cx = box.round ? box.cx + box.hw * Math.SQRT1_2 : box.cx + box.hw - INSET;
                const cy = box.round ? box.cy - box.hh * Math.SQRT1_2 : box.cy - box.hh;
                const folded = !!(fold && fold.folded.has(index));
                const common = { channel: 'fold', data: d, index, raise: true, folded };
                // Only the circle takes the pointer. A press on the − or + and a
                // release on the circle would be two elements, and no click.
                const ink = { ...common, pointerEvents: 'none' };
                out.push({
                    type: 'circle', cx, cy, r: RADIUS,
                    fill: ui.surface || '#fff', stroke: ui.border || '#d5dbe5', strokeWidth: 1,
                    ...common,
                });
                out.push({
                    type: 'line', x1: cx - 3.5, y1: cy, x2: cx + 3.5, y2: cy,
                    stroke: ui.ink || '#1f2937', strokeWidth: 1.5, ...ink,
                });
                if (!folded) return;
                out.push({
                    type: 'line', x1: cx, y1: cy - 3.5, x2: cx, y2: cy + 3.5,
                    stroke: ui.ink || '#1f2937', strokeWidth: 1.5, ...ink,
                });
                const n = fold.inside.get(index) || 0;
                if (n) {
                    // How many rows it hides, just above the outline beside the button.
                    out.push({
                        type: 'text', x: cx - RADIUS - 3, y: cy - 3, text: String(n),
                        textAnchor: 'end',
                        fontSize: 10, fill: ui.muted || '#6b7280', ...ink,
                    });
                }
            });
            return out;
        },
    };
}
