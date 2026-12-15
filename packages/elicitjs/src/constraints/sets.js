// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { membershipOf, setsOf } from '../core/sets.js';
import { warnInvalid } from './shared.js';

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
// pixels or scales. Judges only what an edit adds: violations already present in
// the seed are reported once (`audit`) and kept without blocking unrelated edits.

/**
 * @param {import('../types').SetsConstraintOptions} [options]
 * @returns {import('../types').Constraint}
 */
export function sets(options = {}) {
    const {
        set, member, maxSets, minSets, maxMembers, minMembers, maxDepth,
        disjoint, subset, table = 'sets',
    } = constraintOptions('sets', options);

    for (const [key, value] of /** @type {[string, any][]} */ ([
        ['maxSets', maxSets], ['minSets', minSets],
        ['maxMembers', maxMembers], ['minMembers', minMembers],
        ['maxDepth', maxDepth],
    ])) {
        if (value != null && typeof value !== 'number') {
            warnInvalid('sets', key, value, 'a number', 'Ignoring it.');
        }
    }
    for (const [key, value] of /** @type {[string, any][]} */ ([['set', set], ['member', member]])) {
        if (value != null && typeof value !== 'function') {
            warnInvalid('sets', key, value, 'a function (row, i, rows) => boolean', 'Ignoring it.');
        }
    }
    for (const [key, value] of /** @type {[string, any][]} */ ([['disjoint', disjoint], ['subset', subset]])) {
        if (value != null && typeof value !== 'function') {
            warnInvalid('sets', key, value, 'a function (setA, setB) => boolean', 'Ignoring it.');
        }
    }

    /**
     * Every way these membership rows break the rule, with stable keys so a
     * proposal is judged only on the breaks it adds.
     * @param {any} schemaSpec
     * @param {Record<string, any[]>} tables
     * @param {any[]} memRows
     * @param {string} [name]
     * @returns {{ row: number, key: string }[]}
     */
    const problems = (schemaSpec, tables, memRows, name) => {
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

        /** @type {{ row: number, key: string }[]} */
        const out = [];
        /** @type {Map<number, number[]>} member -> set indices */
        const setsByMember = new Map();
        /** @type {Map<number, number[]>} set -> member indices */
        const membersBySet = new Map();
        /** @type {Map<string, number>} "s:m" -> row index */
        const rowOfPair = new Map();

        rows.forEach((row, r) => {
            if (!row) return;
            const s = index.has(row[specM.set]) ? index.get(row[specM.set]) : -1;
            const m = index.has(row[specM.member]) ? index.get(row[specM.member]) : -1;
            if (s < 0 || m < 0) return;

            if (typeof set === 'function' && !set(nodeRows[s], s, nodeRows)) {
                out.push({ row: r, key: `set:${m}>${s}` });
            }
            if (typeof member === 'function' && !member(nodeRows[m], m, nodeRows)) {
                out.push({ row: r, key: `member:${m}>${s}` });
            }

            let ms = setsByMember.get(m);
            if (!ms) setsByMember.set(m, (ms = []));
            if (!ms.includes(s)) ms.push(s);

            let sm = membersBySet.get(s);
            if (!sm) membersBySet.set(s, (sm = []));
            if (!sm.includes(m)) sm.push(m);

            rowOfPair.set(`${s}:${m}`, r);

            if (typeof maxMembers === 'number' && sm.length > maxMembers) {
                out.push({ row: r, key: `maxMembers:${s}:${sm.length}` });
            }
            if (typeof maxSets === 'number' && ms.length > maxSets) {
                out.push({ row: r, key: `maxSets:${m}:${ms.length}` });
            }
            if (graph && graph.depthOf(m) > /** @type {number} */ (maxDepth)) {
                out.push({ row: r, key: `depth:${m}:${graph.depthOf(m)}` });
            }
        });

        // Disjoint sets: no member may belong to both A and B.
        if (typeof disjoint === 'function') {
            for (const [m, sList] of setsByMember) {
                for (let i = 0; i < sList.length; i++) {
                    for (let j = i + 1; j < sList.length; j++) {
                        const a = sList[i], b = sList[j];
                        if (disjoint(nodeRows[a], nodeRows[b]) || disjoint(nodeRows[b], nodeRows[a])) {
                            const lo = Math.min(a, b), hi = Math.max(a, b);
                            const r = Math.max(rowOfPair.get(`${a}:${m}`) ?? 0, rowOfPair.get(`${b}:${m}`) ?? 0);
                            out.push({ row: r, key: `disjoint:${m}:${lo}:${hi}` });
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
            for (const [m, sList] of setsByMember) {
                const inSets = new Set(sList);
                for (const sub of sList) {
                    for (const sup of setIndices) {
                        if (sub === sup || inSets.has(sup)) continue;
                        if (subset(nodeRows[sub], nodeRows[sup])) {
                            const r = rowOfPair.get(`${sub}:${m}`) ?? 0;
                            out.push({ row: r, key: `subset:${m}:${sub}>${sup}` });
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
                if (count < minSets) out.push({ row: -1, key: `minSets:${m}:${count}` });
            });
        }

        // Minimum members per eligible set.
        if (typeof minMembers === 'number' && minMembers > 0) {
            nodeRows.forEach((row, s) => {
                if (!row) return;
                if (typeof set === 'function' && !set(row, s, nodeRows)) return;
                if (typeof set !== 'function' && !membersBySet.has(s)) return;
                const count = (membersBySet.get(s) || []).length;
                if (count < minMembers) out.push({ row: -1, key: `minMembers:${s}:${count}` });
            });
        }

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
            type: 'sets',
            table,
            options: { set, member, maxSets, minSets, maxMembers, minMembers, maxDepth, disjoint, subset },
            audit: (ctx) => [...new Set(problems(ctx.schemaSpec, ctx.tables || {}, ctx.data, ctx.table).map((p) => p.row).filter((r) => r >= 0))],
            ...(typeof set === 'function' ? { holds: set } : {}),
        }
    );
}
