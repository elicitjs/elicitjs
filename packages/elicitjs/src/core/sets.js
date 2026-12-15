// @ts-check
// Sets — the one reader of a sets table: a links table declared `sets: true`,
// one row = a set and one of its members. Unlike a tree, a member may belong
// to any number of sets; self-loops, duplicates and cycles are forbidden.
// Pure data: no scales, no pixels, no scene.

/**
 * @typedef {object} SetsSpec
 * @property {string} table   the memberships table's name
 * @property {string} set     the column naming the containing set
 * @property {string} member  the column naming the member node
 * @property {string} nodes   the nodes table's name
 * @property {string} key     the nodes table's key column
 */

/** A resolved sets table -> its membership spec. */
const memberships = new WeakMap();

/**
 * Where set membership lives in this schema: the links table declared `sets: true`
 * (`spec.links`, resolved by core/schema.js). `table` names it; with none, the
 * only sets table the schema declares. Null when there is none, or several and no name.
 * Its source end is the set and its target the member.
 * @param {import('../types').SchemaSpec} spec
 * @param {string | null} [table]
 * @returns {SetsSpec | null}
 */
export function membershipOf(spec, table) {
    const list = spec && spec.links ? spec.links.filter((l) => l.sets) : [];
    const found = table != null ? list.find((l) => l.table === table) : (list.length === 1 ? list[0] : null);
    if (!found || !found.source || !found.target || !found.key) return null;
    let out = memberships.get(found);
    if (!out) {
        out = { table: found.table, set: found.source, member: found.target, nodes: found.nodes, key: found.key };
        memberships.set(found, out);
    }
    return out;
}

/**
 * @typedef {object} SetGraph
 * @property {(key: any) => number} indexOf         node row index for a key, -1 if none
 * @property {(i: number) => number[]} setsOf       immediate sets containing `i`, in membership-row order
 * @property {(i: number) => number[]} membersOf    immediate members of `i`, in membership-row order
 * @property {(i: number) => boolean} hasMembers
 * @property {(i: number, setIdx: number) => boolean} inSet
 * @property {(i: number) => number} depthOf        longest path from a top-level node (0 for top-level)
 * @property {(i: number) => number[]} ancestorsOf  all containing sets transitively (BFS, deduplicated)
 * @property {(i: number) => number[]} descendantsOf all members transitively (BFS, deduplicated)
 * @property {number[]} bottomUp                    every node index, deepest first (members before their sets)
 * @property {(i: number) => number} paintRank      containers beneath their members (top-down order)
 */

/** @type {SetGraph} */
const FLAT = {
    indexOf: () => -1,
    setsOf: () => [],
    membersOf: () => [],
    hasMembers: () => false,
    inSet: () => false,
    depthOf: () => 0,
    ancestorsOf: () => [],
    descendantsOf: () => [],
    bottomUp: [],
    paintRank: () => 0,
};

/** membership rows array -> (node rows array -> SetGraph). */
const cache = new WeakMap();

/**
 * Check whether `target` is reachable from `start` following `nextOf` edges.
 * @param {number} start
 * @param {number} target
 * @param {number[][]} nextOf
 * @returns {boolean}
 */
function reaches(start, target, nextOf) {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
        const cur = /** @type {number} */ (queue.shift());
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
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables
 * @param {string | null} [table]
 * @returns {SetGraph}
 */
export function setsOf(spec, tables, table) {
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
    const indexOf = (/** @type {any} */ key) => (index.has(key) ? index.get(key) : -1);

    /** @type {number[][]} */
    const parents = nodeRows.map(() => []);
    /** @type {number[][]} */
    const members = nodeRows.map(() => []);
    /** @type {Set<string>} */
    const seenPairs = new Set();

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

    /** @param {number} i @param {number[][]} edges */
    const walk = (i, edges) => {
        /** @type {number[]} */
        const out = [];
        const seen = new Set();
        const queue = [...(edges[i] || [])];
        while (queue.length) {
            const n = /** @type {number} */ (queue.shift());
            if (seen.has(n)) continue;
            seen.add(n);
            out.push(n);
            queue.push(...(edges[n] || []));
        }
        return out;
    };

    const ancestorsOf = (/** @type {number} */ i) => walk(i, parents);
    const descendantsOf = (/** @type {number} */ i) => walk(i, members);

    // Longest-path depth in the DAG (memoized).
    /** @type {number[]} */
    const depth = nodeRows.map(() => -1);
    /** @param {number} i @returns {number} */
    const depthOf = (i) => {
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
        if (ha === 0 && members[a].length !== members[b].length) return members[b].length - members[a].length;
        if (ha === 0) return b - a;
        return a - b;
    });
    /** @type {number[]} */
    const rank = nodeRows.map(() => 0);
    topDown.forEach((nodeIdx, pos) => { rank[nodeIdx] = pos; });

    /** @type {SetGraph} */
    const graph = {
        indexOf,
        setsOf: (i) => parents[i] || [],
        membersOf: (i) => members[i] || [],
        hasMembers: (i) => !!(members[i] && members[i].length),
        inSet: (i, setIdx) => !!(parents[i] && parents[i].includes(setIdx)),
        depthOf,
        ancestorsOf,
        descendantsOf,
        bottomUp,
        paintRank: (i) => rank[i] || 0,
    };
    byNodes.set(nodeRows, graph);
    return graph;
}

/**
 * @typedef {object} SetsProblem
 * @property {'self' | 'duplicate' | 'cycle'} kind
 * @property {number} row
 * @property {any} set
 * @property {any} member
 */

/**
 * The membership rows that contradict a sets DAG: a node inside itself, a
 * duplicate `(set, member)` pair, or a row that closes a cycle. Earlier rows
 * stand, matching `setsOf`.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables
 * @param {string | null} [table]
 * @returns {SetsProblem[]}
 */
export function setsProblems(spec, tables, table) {
    const specM = membershipOf(spec, table);
    if (!specM) return [];
    /** @type {SetsProblem[]} */
    const problems = [];
    /** @type {Map<any, Set<any>>} */
    const childrenByKey = new Map();
    const rows = (tables && tables[specM.table]) || [];

    /** @param {any} start @param {any} target */
    const reachesKey = (start, target) => {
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
        if (set === member) { problems.push({ kind: 'self', row: i, set, member }); return; }
        let kids = childrenByKey.get(set);
        if (kids && kids.has(member)) { problems.push({ kind: 'duplicate', row: i, set, member }); return; }
        if (reachesKey(member, set)) { problems.push({ kind: 'cycle', row: i, set, member }); return; }
        if (!kids) childrenByKey.set(set, (kids = new Set()));
        kids.add(member);
    });
    return problems;
}

/**
 * Drop the rows `setsProblems` reports from every sets table, for data from
 * outside a gesture (the seed, `setData`). A gesture's proposal is refused
 * instead (computeEdit / checkRows).
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, import('../types').Datum[]>} tables mutated in place
 * @returns {SetsProblem[]}
 */
export function enforceSets(spec, tables) {
    /** @type {SetsProblem[]} */
    const dropped = [];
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
