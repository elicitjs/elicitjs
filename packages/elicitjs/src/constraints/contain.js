// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { nestingOf, treeOf } from '../core/hierarchy.js';
import { warnInvalid } from './shared.js';

// contain: pure-data invariant over a hierarchy's `nesting` table.
//
//   constraints.contain({ parent: d => d.kind === 'lane', maxDepth: 1, maxChildren: 5 })
//
// Gates which nodes may hold others (`parent`), which may be nested (`child`),
// how deep nesting may go (`maxDepth`), and how many children a container may
// hold (`maxChildren`). Runs on every nesting commit (`edit.hierarchy.nest` and
// `ds.set`). Pure data: never reads pixels or scales.
//
// It judges what an edit adds: a nesting the seed already broke the rule with is
// kept (the seed check names it once) and does not block other edits.

/**
 * @param {import('../types').ContainConstraintOptions} [options]
 * @returns {import('../types').Constraint}
 */
export function contain(options = {}) {
    const { parent, child, maxDepth, maxChildren, table = 'tree' } = constraintOptions('contain', options);
    // Each is read only in its own shape; any other value is skipped.
    for (const [key, value] of /** @type {[string, any][]} */ ([['maxDepth', maxDepth], ['maxChildren', maxChildren]])) {
        if (value != null && typeof value !== 'number') warnInvalid('contain', key, value, 'a number', 'Ignoring it.');
    }
    for (const [key, value] of /** @type {[string, any][]} */ ([['parent', parent], ['child', child]])) {
        if (value != null && typeof value !== 'function') warnInvalid('contain', key, value, 'a function (row, i, rows) => boolean', 'Ignoring it.');
    }

    /**
     * Every way these nesting rows break the rule: the nesting row and a key
     * naming the break, so a proposal can be judged on the breaks it adds.
     * @param {any} schemaSpec @param {Record<string, any[]>} tables @param {any[]} nestRows @param {string} [name] the tree table
     * @returns {{ row: number, key: string }[]}
     */
    const problems = (schemaSpec, tables, nestRows, name) => {
        const nesting = schemaSpec ? nestingOf(schemaSpec, name) : null;
        if (!nesting || !nestRows || !nestRows.length) return [];
        const nodeRows = (tables && tables[nesting.nodes]) || [];
        const index = new Map();
        nodeRows.forEach((row, i) => {
            const k = row ? row[nesting.key] : undefined;
            if (k !== undefined && k !== null && !index.has(k)) index.set(k, i);
        });
        const tree = typeof maxDepth === 'number'
            ? treeOf(schemaSpec, { ...tables, [nesting.table]: nestRows }, nesting.table)
            : null;

        /** @type {{ row: number, key: string }[]} */
        const out = [];
        /** @type {Map<number, number>} */
        const counts = new Map();
        nestRows.forEach((row, r) => {
            if (!row) return;
            const c = index.has(row[nesting.child]) ? index.get(row[nesting.child]) : -1;
            const p = index.has(row[nesting.parent]) ? index.get(row[nesting.parent]) : -1;
            if (c < 0 || p < 0) return;
            if (typeof parent === 'function' && !parent(nodeRows[p], p, nodeRows)) out.push({ row: r, key: `parent:${c}>${p}` });
            if (typeof child === 'function' && !child(nodeRows[c], c, nodeRows)) out.push({ row: r, key: `child:${c}>${p}` });
            if (typeof maxChildren === 'number') {
                const n = (counts.get(p) || 0) + 1;
                counts.set(p, n);
                if (n > maxChildren) out.push({ row: r, key: `children:${p}:${n}` });
            }
            if (tree && tree.parentOf(c) === p && tree.depthOf(c) > /** @type {number} */ (maxDepth)) {
                out.push({ row: r, key: `depth:${c}:${tree.depthOf(c)}` });
            }
        });
        return out;
    };

    return defineConstraint(
        (ctx) => {
            const next = problems(ctx.schemaSpec, ctx.tables || {}, ctx.data, ctx.table);
            if (!next.length) return undefined;
            const had = new Set(problems(ctx.schemaSpec, ctx.tables || {}, ctx.oldData, ctx.table).map((p) => p.key));
            return next.some((p) => !had.has(p.key)) ? false : undefined;
        },
        {
            type: 'contain',
            table,
            options: { parent, child, maxDepth, maxChildren },
            // The seed check (core/engine/tables.js): the rows that break the rule.
            audit: (ctx) => [...new Set(problems(ctx.schemaSpec, ctx.tables || {}, ctx.data, ctx.table).map((p) => p.row))],
            // Which node rows may hold others: the engine reads it for drops and spacing.
            ...(typeof parent === 'function' ? { holds: parent } : {}),
        }
    );
}
