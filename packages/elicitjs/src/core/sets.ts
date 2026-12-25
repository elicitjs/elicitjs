// Sets — the one reader of a sets table: a links table declared `sets: true`,
// one row = a set and one of its members. Unlike a tree, a member may belong
// to any number of sets; self-loops, duplicates and cycles are forbidden.
// Pure data: no scales, no pixels, no scene.
import type { Datum, SchemaSpec } from '../types.ts';

export type SetsSpec = {
    /** the memberships table's name */
    table: string;
    /** the column naming the containing set */
    set: string;
    /** the column naming the member node */
    member: string;
    /** the nodes table's name */
    nodes: string;
    /** the nodes table's key column */
    key: string;
};

/** A resolved sets table -> its membership spec. */
const memberships = new WeakMap();

/**
 * Where set membership lives in this schema: the links table declared `sets: true`
 * (`spec.links`, resolved by core/schema.ts). `table` names it; with none, the
 * only sets table the schema declares. Null when there is none, or several and no name.
 * Its source end is the set and its target the member.
 */
export function membershipOf(spec: SchemaSpec, table?: string | null): SetsSpec | null {
    const list = spec && spec.links ? spec.links.filter((l) => l.sets) : [];
    const found = table != null ? list.find((l) => l.table === table) : (list.length === 1 ? list[0] : null);
    if (!found || !found.source || !found.target || !found.nodes || !found.key) return null;
    let out = memberships.get(found);
    if (!out) {
        out = { table: found.table, set: found.source, member: found.target, nodes: found.nodes, key: found.key };
        memberships.set(found, out);
    }
    return out;
}

export type SetGraph = {
    /** node row index for a key, -1 if none */
    indexOf: (key: any) => number;
    /** immediate sets containing `i`, in membership-row order */
    setsOf: (i: number) => number[];
    /** immediate members of `i`, in membership-row order */
    membersOf: (i: number) => number[];
    hasMembers: (i: number) => boolean;
    inSet: (i: number, setIdx: number) => boolean;
    /** longest path from a top-level node (0 for top-level) */
    depthOf: (i: number) => number;
    /** all containing sets transitively (BFS, deduplicated) */
    ancestorsOf: (i: number) => number[];
    /** all members transitively (BFS, deduplicated) */
    descendantsOf: (i: number) => number[];
    /** the members in it with no members of their own, through the sets inside it */
    itemsOf: (i: number) => number[];
    /** `list` without a set that holds another one in it: the sets a member is recorded in */
    innermost: (list: number[]) => number[];
    /** `list` without a node that another one in it holds: the members a set records */
    outermost: (list: number[]) => number[];
    /** every node index, deepest first (members before their sets) */
    bottomUp: number[];
    /** containers beneath their members (top-down order) */
    paintRank: (i: number) => number;
};

const FLAT: SetGraph = {
    indexOf: () => -1,
    setsOf: () => [],
    membersOf: () => [],
    hasMembers: () => false,
    inSet: () => false,
    depthOf: () => 0,
    ancestorsOf: () => [],
    descendantsOf: () => [],
    itemsOf: () => [],
    innermost: (list) => list,
    outermost: (list) => list,
    bottomUp: [],
    paintRank: () => 0,
};

/** membership rows array -> (node rows array -> SetGraph). */
const cache = new WeakMap();

/** Check whether `target` is reachable from `start` following `nextOf` edges. */
function reaches(start: number, target: number, nextOf: number[][]): boolean {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
        const cur = queue.shift() as number;
        for (const n of nextOf[cur] || []) {
            if (n === target) return true;
            if (!seen.has(n)) { seen.add(n); queue.push(n); }
        }
    }
    return false;
}

/**
 * The set-membership DAG of a dataset, addressed by node row index. Tolerant of
 * broken data (a seed, a proposal about to be rejected): self-loops, duplicates
 * and cycle-closing rows are skipped. `setsProblems` reports those; this never throws.
 */
export function setsOf(spec: SchemaSpec, tables: Record<string, Datum[]>, table?: string | null): SetGraph {
    const specM = membershipOf(spec, table);
    if (!specM) return FLAT;
    const nodeRows = (tables && tables[specM.nodes]) || [];
    const memRows = (tables && tables[specM.table]) || [];

    let byNodes = cache.get(memRows);
    if (!byNodes) cache.set(memRows, (byNodes = new WeakMap()));
    const hit = byNodes.get(nodeRows);
    if (hit) return hit;

    const index = new Map();
    nodeRows.forEach((row, i) => {
        const k = row ? row[specM.key] : undefined;
        if (k !== undefined && k !== null && !index.has(k)) index.set(k, i);
    });
    const indexOf = (key: any) => (index.has(key) ? index.get(key) : -1);

    const parents: number[][] = nodeRows.map(() => []);
    const members: number[][] = nodeRows.map(() => []);
    const seenPairs: Set<string> = new Set();

    for (const row of memRows) {
        if (!row) continue;
        const s = indexOf(row[specM.set]);
        const m = indexOf(row[specM.member]);
        if (s < 0 || m < 0 || s === m) continue;
        const pairKey = `${s}\0${m}`;
        if (seenPairs.has(pairKey)) continue;
        // Skip if m already reaches s (would close a cycle).
        if (reaches(m, s, members)) continue;
        seenPairs.add(pairKey);
        parents[m].push(s);
        members[s].push(m);
    }

    const walk = (i: number, edges: number[][]) => {
        const out: number[] = [];
        const seen = new Set();
        const queue = [...(edges[i] || [])];
        while (queue.length) {
            const n = queue.shift() as number;
            if (seen.has(n)) continue;
            seen.add(n);
            out.push(n);
            queue.push(...(edges[n] || []));
        }
        return out;
    };

    const ancestorsOf = (i: number) => walk(i, parents);
    const descendantsOf = (i: number) => walk(i, members);
    const items: number[][] = [];
    const itemsOf = (i: number) => items[i] || (items[i] = descendantsOf(i).filter((d) => !members[d].length));

    // Longest-path depth in the DAG (memoized).
    const depth: number[] = nodeRows.map(() => -1);
    const depthOf = (i: number): number => {
        if (i < 0 || i >= depth.length) return 0;
        if (depth[i] >= 0) return depth[i];
        const ps = parents[i];
        if (!ps || !ps.length) return (depth[i] = 0);
        let max = 0;
        for (const p of ps) {
            const d = depthOf(p) + 1;
            if (d > max) max = d;
        }
        return (depth[i] = max);
    };
    nodeRows.forEach((_, i) => depthOf(i));

    const bottomUp = nodeRows.map((_, i) => i).sort((a, b) => depth[b] - depth[a] || a - b);

    // Paint containers beneath their members: shallower depth first, containers
    // before leaves, larger supersets beneath subsets, and outer concentric rings
    // (higher row index for equal-sized sets) beneath inner rings.
    const topDown = nodeRows.map((_, i) => i).sort((a, b) => {
        if (depth[a] !== depth[b]) return depth[a] - depth[b];
        const ha = members[a].length ? 0 : 1;
        const hb = members[b].length ? 0 : 1;
        if (ha !== hb) return ha - hb;
        if (ha === 0 && itemsOf(a).length !== itemsOf(b).length) return itemsOf(b).length - itemsOf(a).length;
        if (ha === 0) return b - a;
        return a - b;
    });
    const rank: number[] = nodeRows.map(() => 0);
    topDown.forEach((nodeIdx, pos) => { rank[nodeIdx] = pos; });

    const graph: SetGraph = {
        indexOf,
        setsOf: (i) => parents[i] || [],
        membersOf: (i) => members[i] || [],
        hasMembers: (i) => !!(members[i] && members[i].length),
        inSet: (i, setIdx) => !!(parents[i] && parents[i].includes(setIdx)),
        depthOf,
        ancestorsOf,
        descendantsOf,
        itemsOf,
        innermost: (list) => {
            const outer = new Set(list.flatMap(ancestorsOf));
            return list.filter((i) => !outer.has(i));
        },
        outermost: (list) => {
            const inner = new Set(list.flatMap(descendantsOf));
            return list.filter((i) => !inner.has(i));
        },
        bottomUp,
        paintRank: (i) => rank[i] || 0,
    };
    byNodes.set(nodeRows, graph);
    return graph;
}

export type SetsProblem = { kind: 'self' | 'duplicate' | 'cycle'; row: number; set: any; member: any; key: string };

/**
 * The membership rows that contradict a sets DAG: a node inside itself, a
 * duplicate `(set, member)` pair, or a row that closes a cycle. Earlier rows
 * stand, matching `setsOf`.
 */
export function setsProblems(
    spec: SchemaSpec,
    tables: Record<string, Datum[]>,
    table?: string | null,
): SetsProblem[] {
    const specM = membershipOf(spec, table);
    if (!specM) return [];
    const problems: SetsProblem[] = [];
    const childrenByKey: Map<any, Set<any>> = new Map();
    const counts: Map<string, number> = new Map();
    const rows = (tables && tables[specM.table]) || [];

    const push = (kind: 'self' | 'duplicate' | 'cycle', row: number, set: unknown, member: unknown) => {
        const base = `${kind}:${String(set)}>${String(member)}`;
        const n = (counts.get(base) || 0) + 1;
        counts.set(base, n);
        problems.push({ kind, row, set, member, key: `${base}:${n}` });
    };

    const reachesKey = (start: any, target: any) => {
        const seen = new Set([start]);
        const queue = [start];
        while (queue.length) {
            const cur = queue.shift();
            const kids = childrenByKey.get(cur);
            if (!kids) continue;
            for (const k of kids) {
                if (k === target) return true;
                if (!seen.has(k)) { seen.add(k); queue.push(k); }
            }
        }
        return false;
    };

    rows.forEach((row, i) => {
        if (!row) return;
        const set = row[specM.set];
        const member = row[specM.member];
        if (set === undefined || set === null || member === undefined || member === null) return;
        if (set === member) { push('self', i, set, member); return; }
        let kids = childrenByKey.get(set);
        if (kids && kids.has(member)) { push('duplicate', i, set, member); return; }
        if (reachesKey(member, set)) { push('cycle', i, set, member); return; }
        if (!kids) childrenByKey.set(set, (kids = new Set()));
        kids.add(member);
    });
    return problems;
}

/**
 * Drop the rows `setsProblems` reports from every sets table, for data from
 * outside a gesture (the seed, `setData`). A gesture's proposal is refused
 * instead (computeEdit / checkRows).
 * @param tables mutated in place
 */
export function enforceSets(spec: SchemaSpec, tables: Record<string, Datum[]>): SetsProblem[] {
    const dropped: SetsProblem[] = [];
    for (const links of (spec && spec.links) || []) {
        if (!links.sets) continue;
        const problems = setsProblems(spec, tables, links.table);
        if (!problems.length) continue;
        const bad = new Set(problems.map((p) => p.row));
        tables[links.table] = tables[links.table].filter((_, i) => !bad.has(i));
        dropped.push(...problems);
    }
    return dropped;
}
