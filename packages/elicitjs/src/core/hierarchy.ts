// Hierarchy — the one reader of a tree table: a links table declared `tree` (or
// `nesting`), one row = a child and its parent. Everything that asks "who is
// inside whom" goes through `treeOf`. Pure data: no scales, no pixels, no scene.
import type { Datum, SchemaSpec } from '../types.ts';

export type NestingSpec = {
    /** the nesting table's name */
    table: string;
    /** the column naming the contained node */
    child: string;
    /** the column naming the container */
    parent: string;
    /** the nodes table's name */
    nodes: string;
    /** the nodes table's key column */
    key: string;
};

/** A resolved tree table -> its nesting. */
const nestings = new WeakMap();

/**
 * Where containment lives in this schema: the links table that is a tree
 * (`spec.links`, resolved by core/schema.ts). `table` names it; with none, the
 * only tree the schema declares. Null when there is none, or several and no name.
 * Its source end is the parent and its target the child.
 */
export function nestingOf(spec: SchemaSpec, table?: string | null): NestingSpec | null {
    const trees = spec && spec.links ? spec.links.filter((l) => l.tree) : [];
    const tree = table != null ? trees.find((l) => l.table === table) : (trees.length === 1 ? trees[0] : null);
    if (!tree || !tree.source || !tree.target || !tree.nodes || !tree.key) return null;
    let out = nestings.get(tree);
    if (!out) {
        out = { table: tree.table, child: tree.target, parent: tree.source, nodes: tree.nodes, key: tree.key };
        nestings.set(tree, out);
    }
    return out;
}

export type Tree = {
    /** node row index for a key, -1 if none */
    indexOf: (key: any) => number;
    parentOf: (i: number) => number | null;
    /** in nesting-row order */
    childrenOf: (i: number) => number[];
    hasChildren: (i: number) => boolean;
    /** 0 for a root */
    depthOf: (i: number) => number;
    /** nearest first */
    ancestorsOf: (i: number) => number[];
    /** every level, parents before children */
    descendantsOf: (i: number) => number[];
    /** every node index, children before their parent */
    bottomUp: number[];
    /** position in paint order: a node, then everything inside it, then its next sibling (roots and children in row order) */
    paintRank: (i: number) => number;
};

const FLAT: Tree = {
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
 * @param table the tree table; the only one when omitted
 */
export function treeOf(spec: SchemaSpec, tables: Record<string, Datum[]>, table?: string | null): Tree {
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
    const indexOf = (key: any) => (index.has(key) ? index.get(key) : -1);

    const parent: (number | null)[] = nodeRows.map(() => null);
    const children: number[][] = nodeRows.map(() => []);
    for (const row of nestRows) {
        if (!row) continue;
        const c = indexOf(row[nesting.child]);
        const p = indexOf(row[nesting.parent]);
        if (c < 0 || p < 0 || c === p || parent[c] !== null) continue;
        // Would this close a loop? Walk up from the proposed parent.
        let up = p as number | null;
        let loops = false;
        while (up !== null) {
            if (up === c) { loops = true; break; }
            up = parent[up];
        }
        if (loops) continue;
        parent[c] = p;
        children[p].push(c);
    }

    const ancestorsOf = (i: number) => {
        const out = [];
        for (let up = parent[i]; up !== null && up !== undefined; up = parent[up]) out.push(up);
        return out;
    };
    const descendantsOf = (i: number) => {
        const out = [];
        const queue = [...(children[i] || [])];
        while (queue.length) {
            const n = queue.shift() as number;
            out.push(n);
            queue.push(...children[n]);
        }
        return out;
    };
    const depth = nodeRows.map((_, i) => ancestorsOf(i).length);
    const bottomUp = nodeRows.map((_, i) => i).sort((a, b) => depth[b] - depth[a]);
    const rank: number[] = nodeRows.map(() => 0);
    let next = 0;
    const visit = (i: number) => {
        rank[i] = next++;
        for (const c of [...children[i]].sort((a, b) => a - b)) visit(c);
    };
    nodeRows.forEach((_, i) => { if (parent[i] === null) visit(i); });

    const tree: Tree = {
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

export type TreeProblem = {
    kind: 'second-parent' | 'self' | 'cycle';
    /** index of the offending nesting row */
    row: number;
    child: any;
    parent: any;
    key: string;
};

/**
 * The nesting rows that contradict a tree: a second parent, a node inside itself,
 * or a row that closes a loop. The earlier row stands, matching `treeOf`.
 * Half-built rows and rows naming a missing node are skipped.
 * @param table the tree table; the only one when omitted
 */
export function treeProblems(
    spec: SchemaSpec,
    tables: Record<string, Datum[]>,
    table?: string | null,
): TreeProblem[] {
    const nesting = nestingOf(spec, table);
    if (!nesting) return [];
    const problems: TreeProblem[] = [];
    const parentOfKey = new Map();
    const counts: Map<string, number> = new Map();
    const rows = (tables && tables[nesting.table]) || [];
    const push = (kind: 'second-parent' | 'self' | 'cycle', row: number, child: unknown, parent: unknown) => {
        const base = `${kind}:${String(child)}>${String(parent)}`;
        const n = (counts.get(base) || 0) + 1;
        counts.set(base, n);
        problems.push({ kind, row, child, parent, key: `${base}:${n}` });
    };
    rows.forEach((row, i) => {
        if (!row) return;
        const child = row[nesting.child];
        const parent = row[nesting.parent];
        if (child === undefined || child === null || parent === undefined || parent === null) return;
        if (child === parent) { push('self', i, child, parent); return; }
        if (parentOfKey.has(child)) { push('second-parent', i, child, parent); return; }
        const seen = new Set([child]);
        for (let up = parent; up !== undefined; up = parentOfKey.get(up)) {
            if (seen.has(up)) { push('cycle', i, child, parent); return; }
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
 * @param tables mutated in place
 * @returns what was dropped
 */
export function enforceTree(spec: SchemaSpec, tables: Record<string, Datum[]>): TreeProblem[] {
    const dropped: TreeProblem[] = [];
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
 * @param tables the committed tables
 * @param table the table the proposal is for
 * @param rows the proposed rows
 */
export function keptChildren(
    spec: SchemaSpec,
    tables: Record<string, Datum[]>,
    table: string,
    rows: Datum[],
): { table: string, rows: Datum[] } | null {
    const nesting = nestingOf(spec);
    const before = (tables && tables[table]) || [];
    if (!nesting || nesting.nodes !== table || rows.length >= before.length) return null;
    const { key, parent, child } = nesting;
    const kept = new Set(rows.map((r) => (r ? r[key] : undefined)));
    const gone = new Set(before.filter((r) => r && !kept.has(r[key])).map((r) => r[key]));
    const links = (tables && tables[nesting.table]) || [];
    if (!links.some((r) => r && gone.has(r[parent]) && !gone.has(r[child]))) return null;
    const out: any[] = [];
    const seen: Set<any> = new Set();
    // The rows under removed node `k`, moved to `to`; a removed one hands on its own.
    const lift = (k: any, to: any) => {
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
 * The keys of every row inside the nodes named by `keys`, at any depth.
 * @param tables the committed tables
 */
export function insideOf(spec: SchemaSpec, tables: Record<string, Datum[]>, keys: Iterable<unknown>): Set<unknown> {
    const nesting = nestingOf(spec);
    const out: Set<unknown> = new Set();
    if (!nesting) return out;
    const tree = treeOf(spec, tables);
    const rows = (tables && tables[nesting.nodes]) || [];
    for (const k of keys) for (const d of tree.descendantsOf(tree.indexOf(k))) out.add(rows[d][nesting.key]);
    return out;
}

/**
 * What a removal from the tree's node table takes with it: every row inside a
 * removed node, at any depth, that the proposal still holds. A removed node is a
 * committed row whose key the proposal no longer has; only a proposal with fewer
 * rows removes any (a key typed over keeps the count). Indices into the committed
 * rows, parents before children.
 * @param tables the committed tables
 * @param table the table the proposal is for
 * @param rows the proposed rows
 */
export function removedInside(
    spec: SchemaSpec,
    tables: Record<string, Datum[]>,
    table: string,
    rows: Datum[],
): number[] {
    const nesting = nestingOf(spec);
    const before = (tables && tables[table]) || [];
    if (!nesting || nesting.nodes !== table || rows.length >= before.length) return [];
    const key = nesting.key;
    const kept = new Set(rows.map((r) => (r ? r[key] : undefined)));
    const tree = treeOf(spec, tables);
    const out: Set<number> = new Set();
    before.forEach((row, i) => {
        if (!row || kept.has(row[key]) || !tree.hasChildren(i)) return;
        for (const d of tree.descendantsOf(i)) if (kept.has(before[d][key])) out.add(d);
    });
    return [...out];
}
