import { defineConstraint, constraintOptions } from './define.ts';
import { membershipOf, setsOf } from '../core/sets.ts';
import { warnInvalid, worse } from './shared.ts';
import type { Break } from './shared.ts';
import type { Constraint, SetsConstraintOptions } from '../types.ts';

// sets: pure-data invariant over a sets table (`sets: true`).
//
//   constraints.sets({
//     set: d => d.kind === 'set',
//     member: d => d.kind === 'item',
//     maxSets: 2,
//     minSets: 1,
//     maxMembers: 8,
//     maxDepth: 1,
//     disjoint: (a, b) => a.exclusive && b.exclusive,
//     subset: (sub, sup) => sub.id === 'sub' && sup.id === 'sup',
//   })
//
// Runs on every sets commit (`edit.sets.*` and `ds.set`). Pure data: never reads
// pixels or scales. Judges only what an edit adds or makes worse: violations already
// present in the seed are reported once (`audit`) and kept without blocking an edit
// that leaves them alone or brings them nearer the rule.

export function sets(options: SetsConstraintOptions = {}): Constraint {
    const {
        set, member, maxSets, minSets, maxMembers, minMembers, maxDepth,
        disjoint, subset, table = 'sets',
    } = constraintOptions('sets', options);

    for (const [key, value] of ([
        ['maxSets', maxSets], ['minSets', minSets],
        ['maxMembers', maxMembers], ['minMembers', minMembers],
        ['maxDepth', maxDepth],
    ] as [string, any][])) {
        if (value != null && typeof value !== 'number') {
            warnInvalid('sets', key, value, 'a number', 'Ignoring it.');
        }
    }
    for (const [key, value] of ([['set', set], ['member', member]] as [string, any][])) {
        if (value != null && typeof value !== 'function') {
            warnInvalid('sets', key, value, 'a function (row, i, rows) => boolean', 'Ignoring it.');
        }
    }
    for (const [key, value] of ([['disjoint', disjoint], ['subset', subset]] as [string, any][])) {
        if (value != null && typeof value !== 'function') {
            warnInvalid('sets', key, value, 'a function (setA, setB) => boolean', 'Ignoring it.');
        }
    }

    /**
     * Every way these membership rows break the rule. A break is named by the
     * nodes' own keys, not their row numbers, so it is the same one after an edit
     * that also adds or removes nodes.
     */
    const problems = (
        schemaSpec: any,
        tables: Record<string, any[]>,
        memRows: any[],
        name?: string,
    ): Break[] => {
        const specM = schemaSpec ? membershipOf(schemaSpec, name) : null;
        if (!specM) return [];
        const nodeRows = (tables && tables[specM.nodes]) || [];
        const rows = memRows || [];

        const index = new Map();
        nodeRows.forEach((row, i) => {
            const k = row ? row[specM.key] : undefined;
            if (k !== undefined && k !== null && !index.has(k)) index.set(k, i);
        });

        const graph = typeof maxDepth === 'number'
            ? setsOf(schemaSpec, { ...tables, [specM.table]: rows }, specM.table)
            : null;

        const out: Break[] = [];
        const keyOf = (i: number) => JSON.stringify(nodeRows[i][specM.key]);
        /** member -> set indices */
        const setsByMember: Map<number, number[]> = new Map();
        /** set -> member indices */
        const membersBySet: Map<number, number[]> = new Map();
        /** "s:m" -> row index */
        const rowOfPair: Map<string, number> = new Map();

        rows.forEach((row, r) => {
            if (!row) return;
            const s = index.has(row[specM.set]) ? index.get(row[specM.set]) : -1;
            const m = index.has(row[specM.member]) ? index.get(row[specM.member]) : -1;
            if (s < 0 || m < 0) return;

            if (typeof set === 'function' && !set(nodeRows[s], s, nodeRows)) {
                out.push({ row: r, key: `set:${keyOf(m)}>${keyOf(s)}` });
            }
            if (typeof member === 'function' && !member(nodeRows[m], m, nodeRows)) {
                out.push({ row: r, key: `member:${keyOf(m)}>${keyOf(s)}` });
            }

            let ms = setsByMember.get(m);
            if (!ms) setsByMember.set(m, (ms = []));
            if (!ms.includes(s)) ms.push(s);

            let sm = membersBySet.get(s);
            if (!sm) membersBySet.set(s, (sm = []));
            if (!sm.includes(m)) sm.push(m);

            rowOfPair.set(`${s}:${m}`, r);

            if (typeof maxMembers === 'number' && sm.length > maxMembers) {
                out.push({ row: r, key: `maxMembers:${keyOf(s)}`, by: sm.length });
            }
            if (typeof maxSets === 'number' && ms.length > maxSets) {
                out.push({ row: r, key: `maxSets:${keyOf(m)}`, by: ms.length });
            }
            if (graph && graph.depthOf(m) > (maxDepth as number)) {
                out.push({ row: r, key: `depth:${keyOf(m)}`, by: graph.depthOf(m) });
            }
        });

        /** Each set `m` is in, itself or through a set inside it -> the row that puts it there. */
        const reachOf = (m: number): Map<number, number> => {
            const reached: Map<number, number> = new Map();
            for (const s of setsByMember.get(m) || []) {
                const row = rowOfPair.get(`${s}:${m}`) ?? 0;
                const queue = [s];
                while (queue.length) {
                    const at = queue.shift() as number;
                    if (at === m || (reached.has(at) && at !== s)) continue;
                    // Its own row names a set better than one that reaches it.
                    if (!reached.has(at) || at === s) reached.set(at, row);
                    queue.push(...(setsByMember.get(at) || []).filter((up) => !reached.has(up)));
                }
            }
            return reached;
        };

        // Disjoint sets: no member may belong to both A and B.
        if (typeof disjoint === 'function') {
            for (const m of setsByMember.keys()) {
                const reached = reachOf(m);
                const sList = [...reached.keys()];
                for (let i = 0; i < sList.length; i++) {
                    for (let j = i + 1; j < sList.length; j++) {
                        const a = sList[i], b = sList[j];
                        if (disjoint(nodeRows[a], nodeRows[b]) || disjoint(nodeRows[b], nodeRows[a])) {
                            const pair = [keyOf(a), keyOf(b)].sort().join(':');
                            const r = Math.max(reached.get(a) ?? 0, reached.get(b) ?? 0);
                            out.push({ row: r, key: `disjoint:${keyOf(m)}:${pair}` });
                        }
                    }
                }
            }
        }

        // Subset rule: if member is in `sub` and `subset(sub, sup)` holds, it must also be in `sup`.
        if (typeof subset === 'function') {
            const setIndices = nodeRows
                .map((row, i) => (row && (typeof set !== 'function' || set(row, i, nodeRows)) ? i : -1))
                .filter((i) => i >= 0);
            for (const m of setsByMember.keys()) {
                const inSets = reachOf(m);
                for (const sub of inSets.keys()) {
                    for (const sup of setIndices) {
                        if (sub === sup || inSets.has(sup)) continue;
                        if (subset(nodeRows[sub], nodeRows[sup])) {
                            const r = inSets.get(sub) ?? 0;
                            out.push({ row: r, key: `subset:${keyOf(m)}:${keyOf(sub)}>${keyOf(sup)}` });
                        }
                    }
                }
            }
        }

        // Minimum sets per eligible member.
        if (typeof minSets === 'number' && minSets > 0) {
            nodeRows.forEach((row, m) => {
                if (!row) return;
                const eligible = typeof member === 'function'
                    ? !!member(row, m, nodeRows)
                    : (typeof set === 'function' ? !set(row, m, nodeRows) : true);
                if (!eligible) return;
                const count = (setsByMember.get(m) || []).length;
                if (count < minSets) out.push({ row: -1, key: `minSets:${keyOf(m)}`, by: minSets - count });
            });
        }

        // Minimum members per eligible set.
        if (typeof minMembers === 'number' && minMembers > 0) {
            nodeRows.forEach((row, s) => {
                if (!row) return;
                if (typeof set === 'function' && !set(row, s, nodeRows)) return;
                if (typeof set !== 'function' && !membersBySet.has(s)) return;
                const count = (membersBySet.get(s) || []).length;
                if (count < minMembers) out.push({ row: -1, key: `minMembers:${keyOf(s)}`, by: minMembers - count });
            });
        }

        return out;
    };

    return defineConstraint(
        (ctx) => {
            const next = problems(ctx.schemaSpec, ctx.tables || {}, ctx.data, ctx.table);
            if (!next.length) return undefined;
            // The old memberships beside the old nodes: a dissolved set still held its members.
            const before = ctx.tablesBefore || ctx.tables || {};
            const had = problems(ctx.schemaSpec, before, ctx.oldData, ctx.table);
            // A node this commit adds starts with nothing, so a minimum is not broken by adding it.
            const specM = ctx.schemaSpec ? membershipOf(ctx.schemaSpec, ctx.table) : null;
            if (specM) {
                const old = new Set((before[specM.nodes] || []).map((row) => row && row[specM.key]));
                for (const row of (ctx.tables || {})[specM.nodes] || []) {
                    if (!row || old.has(row[specM.key])) continue;
                    const k = JSON.stringify(row[specM.key]);
                    had.push({ row: -1, key: `minSets:${k}`, by: Infinity }, { row: -1, key: `minMembers:${k}`, by: Infinity });
                }
            }
            return worse(next, had) ? false : undefined;
        },
        {
            type: 'sets',
            table,
            options: { set, member, maxSets, minSets, maxMembers, minMembers, maxDepth, disjoint, subset },
            audit: (ctx) => [...new Set(problems(ctx.schemaSpec, ctx.tables || {}, ctx.data, ctx.table).map((p) => p.row).filter((r) => r >= 0))],
            ...(typeof set === 'function' ? { holds: set } : {}),
        }
    );
}
