// Hierarchy — the one reader of a tree table: a links table declared `tree` (or
// `nesting`), one row = a child and its parent. Everything that asks "who is
// inside whom" goes through `treeOf`. Pure data: no scales, no pixels, no scene.

/**
 * @typedef {object} NestingSpec
 * @property {string} table   the nesting table's name
 * @property {string} child   the column naming the contained node
 * @property {string} parent  the column naming the container
 * @property {string} nodes   the nodes table's name
 * @property {string} key     the nodes table's key column
 */

/** A resolved tree table -> its nesting. */
const nestings = new WeakMap();

/**
 * Where containment lives in this schema: the links table that is a tree
 * (`spec.links`, resolved by core/schema.js). `table` names it; with none, the
 * only tree the schema declares. Null when there is none, or several and no name.
 * Its source end is the parent and its target the child.
 * @param {import('../types').SchemaSpec} spec
 * @param {string | null} [table]
 * @returns {NestingSpec | null}
 */
export function nestingOf(spec, table) {
    const trees = spec && spec.links ? spec.links.filter((l) => l.tree) : [];
    const tree = table != null ? trees.find((l) => l.table === table) : (trees.length === 1 ? trees[0] : null);
    if (!tree || !tree.source || !tree.target || !tree.key) return null;
    let out = nestings.get(tree);
    if (!out) {
        out = { table: tree.table, child: tree.target, parent: tree.source, nodes: tree.nodes, key: tree.key };
        nestings.set(tree, out);
    }
    return out;
}

/**
 * @typedef {object} Tree
 * @property {(key: any) => number} indexOf  node row index for a key, -1 if none
 * @property {(i: number) => number | null} parentOf
 * @property {(i: number) => number[]} childrenOf  in nesting-row order
 * @property {(i: number) => boolean} hasChildren
 * @property {(i: number) => number} depthOf  0 for a root
 * @property {(i: number) => number[]} ancestorsOf  nearest first
 * @property {(i: number) => number[]} descendantsOf  every level, parents before children
 * @property {number[]} bottomUp  every node index, children before their parent
 * @property {(i: number) => number} paintRank  position in paint order: a node, then
 *   everything inside it, then its next sibling (roots and children in row order)
 */

/** @type {Tree} */
const FLAT = {
    indexOf: () => -1,
    parentOf: () => null,
    childrenOf: () => [],
    hasChildren: () => false,
    depthOf: () => 0,
    ancestorsOf: () => [],
    descendantsOf: () => [],
    bottomUp: [],
    paintRank: () => 0,
};

/** nesting rows array -> (node rows array -> Tree). Row arrays are replaced, never
 *  mutated, on every commit, so identity is a sound cache key. */
const cache = new WeakMap();

/**
 * The containment tree of a dataset, addressed by node row index. Tolerant of
 * broken data (a seed, a proposal about to be rejected): a child's first nesting
 * row wins, a row naming a missing node is skipped, and a cycle is cut.
 * `treeProblems` reports those; this never throws.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables
 * @param {string | null} [table] the tree table; the only one when omitted
 * @returns {Tree}
 */
export function treeOf(spec, tables, table) {
    const nesting = nestingOf(spec, table);
    if (!nesting) return FLAT;
    const nodeRows = (tables && tables[nesting.nodes]) || [];
    const nestRows = (tables && tables[nesting.table]) || [];

    let byNodes = cache.get(nestRows);
    if (!byNodes) cache.set(nestRows, (byNodes = new WeakMap()));
    const hit = byNodes.get(nodeRows);
    if (hit) return hit;

    const index = new Map();
    nodeRows.forEach((row, i) => {
        const k = row ? row[nesting.key] : undefined;
        if (k !== undefined && k !== null && !index.has(k)) index.set(k, i);
    });
    const indexOf = (/** @type {any} */ key) => (index.has(key) ? index.get(key) : -1);

    /** @type {(number | null)[]} */
    const parent = nodeRows.map(() => null);
    /** @type {number[][]} */
    const children = nodeRows.map(() => []);
    for (const row of nestRows) {
        if (!row) continue;
        const c = indexOf(row[nesting.child]);
        const p = indexOf(row[nesting.parent]);
        if (c < 0 || p < 0 || c === p || parent[c] !== null) continue;
        // Would this close a loop? Walk up from the proposed parent.
        let up = /** @type {number | null} */ (p);
        let loops = false;
        while (up !== null) {
            if (up === c) { loops = true; break; }
            up = parent[up];
        }
        if (loops) continue;
        parent[c] = p;
        children[p].push(c);
    }

    const ancestorsOf = (/** @type {number} */ i) => {
        const out = [];
        for (let up = parent[i]; up !== null && up !== undefined; up = parent[up]) out.push(up);
        return out;
    };
    const descendantsOf = (/** @type {number} */ i) => {
        const out = [];
        const queue = [...(children[i] || [])];
        while (queue.length) {
            const n = /** @type {number} */ (queue.shift());
            out.push(n);
            queue.push(...children[n]);
        }
        return out;
    };
    const depth = nodeRows.map((_, i) => ancestorsOf(i).length);
    const bottomUp = nodeRows.map((_, i) => i).sort((a, b) => depth[b] - depth[a]);
    /** @type {number[]} */
    const rank = nodeRows.map(() => 0);
    let next = 0;
    const visit = (/** @type {number} */ i) => {
        rank[i] = next++;
        for (const c of [...children[i]].sort((a, b) => a - b)) visit(c);
    };
    nodeRows.forEach((_, i) => { if (parent[i] === null) visit(i); });

    /** @type {Tree} */
    const tree = {
        indexOf,
        parentOf: (i) => (parent[i] === undefined ? null : parent[i]),
        childrenOf: (i) => children[i] || [],
        hasChildren: (i) => !!(children[i] && children[i].length),
        depthOf: (i) => depth[i] || 0,
        ancestorsOf,
        descendantsOf,
        bottomUp,
        paintRank: (i) => rank[i] || 0,
    };
    byNodes.set(nodeRows, tree);
    return tree;
}

/**
 * @typedef {object} TreeProblem
 * @property {'second-parent' | 'self' | 'cycle'} kind
 * @property {number} row   index of the offending nesting row
 * @property {any} child
 * @property {any} parent
 */

/**
 * The nesting rows that contradict a tree: a second parent, a node inside itself,
 * or a row that closes a loop. The earlier row stands, matching `treeOf`.
 * Half-built rows and rows naming a missing node (`enforceRefs`'s job) are skipped.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables
 * @param {string | null} [table] the tree table; the only one when omitted
 * @returns {TreeProblem[]}
 */
export function treeProblems(spec, tables, table) {
    const nesting = nestingOf(spec, table);
    if (!nesting) return [];
    /** @type {TreeProblem[]} */
    const problems = [];
    const parentOfKey = new Map();
    const rows = (tables && tables[nesting.table]) || [];
    rows.forEach((row, i) => {
        if (!row) return;
        const child = row[nesting.child];
        const parent = row[nesting.parent];
        if (child === undefined || child === null || parent === undefined || parent === null) return;
        if (child === parent) { problems.push({ kind: 'self', row: i, child, parent }); return; }
        if (parentOfKey.has(child)) { problems.push({ kind: 'second-parent', row: i, child, parent }); return; }
        const seen = new Set([child]);
        for (let up = parent; up !== undefined; up = parentOfKey.get(up)) {
            if (seen.has(up)) { problems.push({ kind: 'cycle', row: i, child, parent }); return; }
            seen.add(up);
        }
        parentOfKey.set(child, parent);
    });
    return problems;
}

/**
 * Drop the rows `treeProblems` reports from every tree table, for data from
 * outside a gesture (the seed, `setData`). A gesture's proposal is refused
 * instead (computeEdit).
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables mutated in place
 * @returns {TreeProblem[]} what was dropped
 */
export function enforceTree(spec, tables) {
    /** @type {TreeProblem[]} */
    const dropped = [];
    for (const links of (spec && spec.links) || []) {
        if (!links.tree) continue;
        const problems = treeProblems(spec, tables, links.table);
        if (!problems.length) continue;
        const bad = new Set(problems.map((p) => p.row));
        tables[links.table] = tables[links.table].filter((_, i) => !bad.has(i));
        dropped.push(...problems);
    }
    return dropped;
}

/**
 * The tree table after a removal that keeps the removed nodes' children: each
 * kept child moves up to the nearest ancestor that stays, in the removed node's
 * place among its siblings, or becomes a root when none stays. Null when the
 * proposal removes no node that holds one that stays.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables the committed tables
 * @param {string} table the table the proposal is for
 * @param {any[]} rows the proposed rows
 * @returns {{ table: string, rows: any[] } | null}
 */
export function keptChildren(spec, tables, table, rows) {
    const nesting = nestingOf(spec);
    const before = (tables && tables[table]) || [];
    if (!nesting || nesting.nodes !== table || rows.length >= before.length) return null;
    const { key, parent, child } = nesting;
    const kept = new Set(rows.map((r) => (r ? r[key] : undefined)));
    const gone = new Set(before.filter((r) => r && !kept.has(r[key])).map((r) => r[key]));
    const links = (tables && tables[nesting.table]) || [];
    if (!links.some((r) => r && gone.has(r[parent]) && !gone.has(r[child]))) return null;
    /** @type {any[]} */
    const out = [];
    /** @type {Set<any>} */
    const seen = new Set();
    // The rows under removed node `k`, moved to `to`; a removed one hands on its own.
    /** @param {any} k @param {any} to */
    const lift = (k, to) => {
        if (seen.has(k)) return;
        seen.add(k);
        for (const r of links) {
            if (!r || r[parent] !== k) continue;
            if (gone.has(r[child])) lift(r[child], to);
            else if (to != null) out.push({ ...r, [parent]: to });
        }
    };
    for (const r of links) {
        if (!r) { out.push(r); continue; }
        // A removed node's place goes to its children, unless its parent goes too.
        if (gone.has(r[child])) { if (!gone.has(r[parent])) lift(r[child], r[parent]); continue; }
        if (gone.has(r[parent])) continue;
        out.push(r);
    }
    return { table: nesting.table, rows: out };
}

/**
 * What a removal from the tree's node table takes with it: every row inside a
 * removed node, at any depth, that the proposal still holds. A removed node is a
 * committed row whose key the proposal no longer has; only a proposal with fewer
 * rows removes any (a key typed over keeps the count). Indices into the committed
 * rows, parents before children.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables the committed tables
 * @param {string} table the table the proposal is for
 * @param {any[]} rows the proposed rows
 * @returns {number[]}
 */
export function removedInside(spec, tables, table, rows) {
    const nesting = nestingOf(spec);
    const before = (tables && tables[table]) || [];
    if (!nesting || nesting.nodes !== table || rows.length >= before.length) return [];
    const key = nesting.key;
    const kept = new Set(rows.map((r) => (r ? r[key] : undefined)));
    const tree = treeOf(spec, tables);
    /** @type {Set<number>} */
    const out = new Set();
    before.forEach((row, i) => {
        if (!row || kept.has(row[key]) || !tree.hasChildren(i)) return;
        for (const d of tree.descendantsOf(i)) if (kept.has(before[d][key])) out.add(d);
    });
    return [...out];
}
