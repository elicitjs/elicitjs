// edit.hierarchy.* — edits on a hierarchy's containment. Re-parenting writes the
// tree table (`table: 'tree'`) from a gesture on a node mark; folding writes
// the column behind the node mark's `fold` channel.

import { makeEdit, mintDatum, acceptPick, acceptGesture, STEP_GESTURES } from './shared.js';
import { nestingOf, treeOf } from '../core/hierarchy.js';
import { boxAt } from '../plot/nodeBox.js';

/**
 * nest — drop a node into a container, or out of one.
 *
 * Goes on the node mark beside a `move`. The node lands in the deepest container
 * under the pointer (one the `contains` channel allows); over no container it goes
 * to the root. The node and its descendants are never targets.
 *
 * Pair with `move({ mode: 'relative' })` to get a preview while aiming; with an
 * absolute move the release still works, without a preview.
 *
 * `defaults` seeds any further columns of the nesting row (a confidence, a note).
 * @param {any} [options]
 * @returns {import('../types').Edit}
 */
export function nest(options = {}) {
    const { defaults = {}, ...rest } = acceptPick(options, 'hierarchy.nest', ['direct'],
        'the nest driver serves it from the node you press, and commits on release', true);
    return makeEdit({
        type: 'hierarchy.nest',
        gesture: 'drag',
        pick: 'direct',
        table: 'tree',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const nesting = nestingOf(c.schemaSpec, c.table);
            if (!nesting || ctx.index == null || !c.nodeBox) return undefined;
            const rows = (c.tables || {})[nesting.nodes] || [];
            const child = rows[ctx.index];
            const childId = child ? child[nesting.key] : null;
            if (childId === undefined || childId === null) return undefined;

            const tree = treeOf(c.schemaSpec, c.tables, c.table);
            const off = new Set([ctx.index, ...tree.descendantsOf(ctx.index)]);
            const into = boxAt(ctx.pointer, rows, c.nodeBox, {
                accepts: (/** @type {number} */ i) => !off.has(i) && (!c.contains || c.contains(rows[i], i, rows)),
                // Innermost first: the deepest container the pointer is inside.
                rank: (/** @type {number} */ i) => tree.depthOf(i),
            });
            const current = tree.parentOf(ctx.index);
            if (into === current) return undefined; // already there

            const others = ctx.data.filter((d) => !d || d[nesting.child] !== childId);
            if (into === null) return others;
            const row = mintDatum(ctx, {
                defaults,
                seed: { [nesting.child]: childId, [nesting.parent]: rows[into][nesting.key] },
            });
            return row ? [...others, row] : undefined;
        },
    });
}

/**
 * fold — fold a node that holds others, or open it. Writes the column behind the
 * node mark's `fold` channel: true folds, false opens.
 *
 * Goes on the `fold` channel, which then draws a button on every node that holds
 * others: `fold: { field: 'folded', edit: edit.hierarchy.fold() }`. On the node
 * mark's own edits it toggles on a click or double-click on the node, or, with
 * `gesture: 'commit'`, only from outside (a UI button, `chart.control`).
 * @param {any} [options]
 * @returns {import('../types').Edit}
 */
export function fold(options = {}) {
    return makeEdit({
        type: 'hierarchy.fold',
        gesture: 'click',
        pick: 'direct',
        channels: ['fold'],
        // Only a node that holds others has anything to fold.
        grabs: (/** @type {any} */ node) => !!(node && node.holds),
        ...acceptGesture(
            acceptPick(options, 'hierarchy.fold', ['direct'], 'it folds the node you press', true),
            'hierarchy.fold', STEP_GESTURES, 'one gesture is one step, and a drag would run it on every tick'
        ),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const ch = ctx.channels[0];
            if (!ch || !ctx.datum || ctx.index == null) return undefined;
            // Only a node that holds others has anything to fold.
            if (!treeOf(c.schemaSpec, c.tables).hasChildren(ctx.index)) return undefined;
            return { ...ctx.datum, [ch.field]: !ctx.datum[ch.field] };
        },
    });
}
