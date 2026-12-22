// edit.hierarchy.* — edits on a hierarchy's containment. Re-parenting writes the
// tree table (`table: 'tree'`) from a gesture on a node mark; folding writes
// the column behind the node mark's `fold` channel.

import { makeEdit, mintDatum, acceptPick, acceptGesture, editOptions, STEP_GESTURES, DRAG_GESTURES } from './shared.js';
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
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'hierarchy.nest'), 'hierarchy.nest', ['direct'],
            'the nest driver serves it from the node you press, and commits on release', true),
        'hierarchy.nest', DRAG_GESTURES, 'it drops a dragged node into a container (or "commit" for external control)'
    );
    return makeEdit({
        gesture: 'drag',
        table: 'tree',
        ...rest,
        type: 'hierarchy.nest',
        pick: 'direct',
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const nesting = nestingOf(c.schemaSpec, c.table);
            if (!nesting || ctx.index == null || !c.nodeBox) return undefined;
            const rows = (c.tables || {})[nesting.nodes] || [];
            const tree = treeOf(c.schemaSpec, c.tables, c.table);
            const raw = c.session && Array.isArray(c.session.nestTargets) && c.session.nestTargets.length
                ? c.session.nestTargets
                : [ctx.index];
            const rawSet = new Set(raw);
            // Only reparent top-level dragged rows: a child whose ancestor is also
            // dragged rides along inside it instead of being flattened to its sibling.
            const targets = raw.filter((/** @type {number} */ i) =>
                rows[i] && rows[i][nesting.key] != null && !tree.ancestorsOf(i).some((a) => rawSet.has(a)));
            if (!targets.length) return undefined;

            const off = new Set(targets.flatMap((/** @type {number} */ i) => [i, ...tree.descendantsOf(i)]));
            const into = containerAt(ctx.pointer, rows, c.nodeBox, tree, c.contains, off);
            const parentKey = into === null ? null : rows[into][nesting.key];

            let next = ctx.data;
            let changed = false;
            for (const i of targets) {
                if (tree.parentOf(i) === into) continue;
                const childId = rows[i][nesting.key];
                const updated = nestedRows({ ...ctx, data: next }, nesting, childId, parentKey, defaults);
                if (!updated) return undefined;
                next = updated;
                changed = true;
            }
            return changed ? next : undefined;
        },
    });
}

/**
 * The container a node row lands in at `point`: the deepest box under it whose
 * row may hold others (`contains`), leaving out `off` (the row itself and what is
 * inside it). Null over none. A row dropped by `nest` and a row `create` makes
 * inside a container both land here.
 * @param {{ x: number, y: number }} point
 * @param {any[]} rows the node rows
 * @param {import('../types').NodeBoxRule} nodeBox
 * @param {import('../core/hierarchy.js').Tree} tree
 * @param {((row: any, i: number, rows: any[]) => boolean) | null} contains
 * @param {Set<number>} [off]
 * @returns {number | null}
 */
export function containerAt(point, rows, nodeBox, tree, contains, off = new Set()) {
    return boxAt(point, rows, nodeBox, {
        accepts: (i) => !off.has(i) && (!contains || contains(rows[i], i, rows)),
        // Innermost first: the deepest container the point is inside.
        rank: (i) => tree.depthOf(i),
    });
}

/**
 * The nesting rows with `childId` moved into the node keyed `parent`, or to the
 * root when it is null: its old row out, a new one in.
 * @param {{ data: any[], schema?: any, channels: any[], pointer: any }} ctx the
 *   nesting table's rows and schema
 * @param {import('../core/hierarchy.js').NestingSpec} nesting
 * @param {any} childId
 * @param {any} parent
 * @param {Record<string, any>} [defaults] further columns of the new row
 * @returns {any[] | undefined}
 */
export function nestedRows(ctx, nesting, childId, parent, defaults = {}) {
    const others = ctx.data.filter((d) => !d || d[nesting.child] !== childId);
    if (parent === null || parent === undefined) return others;
    const row = mintDatum(/** @type {any} */ (ctx), { defaults, seed: { [nesting.child]: childId, [nesting.parent]: parent } });
    return row ? [...others, row] : undefined;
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
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'hierarchy.fold'), 'hierarchy.fold', ['direct'], 'it folds the node you press', true),
        'hierarchy.fold', STEP_GESTURES, 'one gesture is one step, and a drag would run it on every tick'
    );
    return makeEdit({
        gesture: 'click',
        channels: ['fold'],
        ...rest,
        type: 'hierarchy.fold',
        pick: 'direct',
        // Only a node that holds others has anything to fold.
        grabs: (/** @type {any} */ node) => !!(node && node.holds),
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
