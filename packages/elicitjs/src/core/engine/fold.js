// @ts-check
// fold.js (engine) — a hierarchy node mark's `fold` channel, applied to what is
// drawn. Folding is a view of the data: the fold column is the only thing a fold
// writes. A folded node is drawn at the size it takes when empty, its contents
// are not drawn, and a link to one of them is drawn to it (core/fold.js).
//
//   room: 'push'     opening it pushes its neighbours aside (with `layout.dodge`)
//         'overlap'  opening it moves nothing; it is drawn over its neighbours
//   drop: 'stay'     a node dropped into it goes inside and it stays folded
//         'open'     it opens while a node is dragged over it, and on the drop

import { rawChannel } from '../../plot/mark.js';
import { foldOf, foldLinks } from '../fold.js';
import { treeOf, nestingOf } from '../hierarchy.js';
import { isDirected } from '../schema.js';
import { emptySize, paddingOf } from '../fit.js';

/**
 * @typedef {object} FoldRule
 * @property {any} host  the mark whose `fold` channel it is
 * @property {Record<string, any>} channels  `{ fold: { field | value | fn } }`
 * @property {'push' | 'overlap'} room
 * @property {'stay' | 'open'} drop
 */

/**
 * @typedef {object} FoldView
 * @property {Record<string, any[]>} tables  the tables as drawn
 * @property {Record<string, Set<number>>} hidden  rows not drawn, per table
 * @property {Record<string, Map<number, number>>} count  a drawn row -> how many rows it stands for
 * @property {Record<string, Set<number>>} proxy  drawn rows that stand only for hidden rows
 * @property {import('../fold.js').FoldState} state
 */

/**
 * @param {import('./state.js').ChartState} chart
 * @param {{
 *   rule: FoldRule | null,
 *   schemaSpec: import('../../types').SchemaSpec,
 *   features: any[],
 *   ui: any,
 *   paddingAt: (row: any, i: number, rows: any[]) => any,
 * }} deps
 */
export function createFold(chart, deps) {
    const { rule, schemaSpec, features, ui, paddingAt } = deps;
    const nesting = nestingOf(schemaSpec);
    const on = !!(rule && nesting);
    const nodesTable = nesting ? nesting.nodes : null;
    const fields = nodesTable ? schemaSpec.tables[nodesTable].fields : {};

    /** @param {any} row @param {number} i @param {any[]} rows */
    const readsFolded = (row, i, rows) => !!(rule && rawChannel(rule.channels, 'fold', row, false, i, rows));

    /**
     * The containers a drag is over that open on a drop (`drop: 'open'`): drawn
     * open while the node is held over them.
     * @returns {Set<number>}
     */
    const opening = () => {
        /** @type {Set<number>} */
        const out = new Set();
        if (!rule || rule.drop !== 'open' || !ui.preview) return out;
        for (const p of Object.values(ui.preview)) if (p && p.dropInto != null) out.add(p.dropInto);
        return out;
    };

    /** @type {WeakMap<any[], WeakMap<any[], { open: string, state: any }>>} */
    const memo = new WeakMap();
    /**
     * The fold state of `tables`, memoized on the node and nesting rows.
     * @param {Record<string, any[]>} tables
     * @returns {import('../fold.js').FoldState | null}
     */
    const stateOf = (tables) => {
        if (!on || !nesting) return null;
        const nodes = tables[nesting.nodes] || [];
        const nest = tables[nesting.table] || [];
        const open = opening();
        const openKey = [...open].join();
        let inner = memo.get(nodes);
        if (!inner) memo.set(nodes, (inner = new WeakMap()));
        const hit = inner.get(nest);
        if (hit && hit.open === openKey) return hit.state;
        const state = foldOf(schemaSpec, tables, (row, i, rows) => !open.has(i) && readsFolded(row, i, rows));
        inner.set(nest, { open: openKey, state });
        return state;
    };

    /** @type {WeakMap<any, { key: any, row: any }>} */
    const rowMemo = new WeakMap();
    /**
     * Row `i` as a folded node is drawn: its size columns at the size it takes
     * when empty, its centre where it is.
     * @param {any} row @param {number} i @param {any[]} rows
     */
    const foldedRow = (row, i, rows) => {
        if (!rule || !row) return row;
        const scales = chart.baseScales || chart.scales;
        const hit = rowMemo.get(row);
        if (hit && hit.key === scales) return hit.row;
        const pad = paddingOf(paddingAt(row, i, rows));
        const next = { ...row, ...emptySize(rule.host.channels, scales, fields, pad) };
        rowMemo.set(row, { key: scales, row: next });
        return next;
    };

    /**
     * The node rows as drawn: every folded row at its folded size.
     * @param {any[]} rows the node rows to draw
     * @param {Record<string, any[]>} tables the tables they belong to
     * @returns {any[]}
     */
    const drawRows = (rows, tables) => {
        const state = stateOf({ ...tables, [/** @type {string} */ (nodesTable)]: rows });
        if (!state) return rows;
        const out = rows.slice();
        for (const i of state.folded) out[i] = foldedRow(rows[i], i, rows);
        return out;
    };

    /**
     * Every table a `link` mark draws, with the columns naming each end: the
     * mark's, else the table's first two refs. Usually the links table; a link
     * mark over the nesting table draws the tree itself.
     * @returns {{ table: string, source: string, target: string }[]}
     */
    const linkTables = () => {
        /** @type {{ table: string, source: string, target: string }[]} */
        const out = [];
        for (const m of features) {
            if (!m || m.type !== 'link' || !m.table || m.table === nodesTable) continue;
            if (out.some((e) => e.table === m.table) || !schemaSpec.tables[m.table]) continue;
            const f = schemaSpec.tables[m.table].fields;
            const refs = Object.keys(f).filter((k) => f[k] && f[k].type === 'ref');
            const named = (/** @type {string} */ ch) => (m.channels && m.channels[ch] && m.channels[ch].field) || null;
            const source = named('source') || refs[0];
            const target = named('target') || refs[1];
            if (source && target) out.push({ table: m.table, source, target });
        }
        return out;
    };
    const linked = on ? linkTables() : [];

    /**
     * What the fold hides and merges in `tables` (the node rows already drawn by
     * `drawRows`), or null when nothing is folded.
     * @param {Record<string, any[]>} tables
     * @returns {FoldView | null}
     */
    const view = (tables) => {
        const state = stateOf(tables);
        if (!state || !nesting) return null;
        /** @type {FoldView} */
        const out = {
            tables, state,
            hidden: { [nesting.nodes]: state.hidden },
            count: { [nesting.nodes]: state.inside },
            proxy: {},
        };
        const undirected = isDirected(schemaSpec) === false;
        for (const ends of linked) {
            // Only the links table says whether it is directed; nesting has a direction.
            const folded = foldLinks(tables[ends.table] || [], ends, tables[nesting.nodes] || [], nesting.key, state,
                ends.table === schemaSpec.byRole.links && undirected);
            out.tables = { ...out.tables, [ends.table]: folded.rows };
            out.hidden[ends.table] = folded.hidden;
            out.count[ends.table] = folded.count;
            out.proxy[ends.table] = folded.proxy;
        }
        return out;
    };

    /**
     * A node box rule that sees the fold: a folded row has its folded box (unless
     * a drag holds it open), a hidden row has none. For the edits' context.
     * @param {import('../../types').NodeBoxRule | null} base
     * @returns {import('../../types').NodeBoxRule | null}
     */
    const boxRule = (base) => {
        if (!base || !on) return base;
        const state = stateOf(chart.tables);
        if (!state) return base;
        return (row, i, rows) => {
            if (state.hidden.has(i)) return null;
            return base(state.folded.has(i) ? foldedRow(row, i, rows) : row, i, rows);
        };
    };

    /**
     * The box a settle pushes row `i` apart by: a folded row's folded box. With
     * `room: 'overlap'`, a row the commit just opened keeps it for that settle.
     * @param {(row: any, i: number, rows: any[]) => any} boxOf the row's own box
     * @param {Set<number> | null} opened
     * @returns {((i: number, rows: any[]) => any) | null}
     */
    const spaceBox = (boxOf, opened) => {
        if (!on) return null;
        return (i, rows) => {
            const row = rows[i];
            if (!row) return null;
            const tree = treeOf(schemaSpec, { ...chart.tables, [/** @type {string} */ (nodesTable)]: rows });
            if (!tree.hasChildren(i)) return null;
            const kept = !!(opened && opened.has(i) && rule && rule.room === 'overlap');
            if (!kept && !readsFolded(row, i, rows)) return null;
            return boxOf(foldedRow(row, i, rows), i, rows);
        };
    };

    /**
     * The rows a commit opened: folded before, not now.
     * @param {any[] | null} before @param {any[]} rows
     * @returns {Set<number> | null}
     */
    const openedBy = (before, rows) => {
        if (!on || !before || before.length !== rows.length) return null;
        /** @type {Set<number>} */
        const out = new Set();
        rows.forEach((row, i) => {
            if (row !== before[i] && before[i] && readsFolded(before[i], i, before) && !readsFolded(row, i, rows)) out.add(i);
        });
        return out.size ? out : null;
    };

    /**
     * `drop: 'open'`: a folded node that just took a new child opens. Writes the
     * fold column of the node rows in `chart.tables`, inside the commit.
     * @param {Record<string, any[]>} before the tables before the commit
     */
    const openOnDrop = (before) => {
        if (!on || !rule || !nesting || rule.drop !== 'open') return;
        const field = rule.channels.fold && rule.channels.fold.field;
        if (field == null) return;
        const was = foldOf(schemaSpec, before, readsFolded);
        if (!was) return;
        const rows = chart.tables[nesting.nodes] || [];
        const tree = treeOf(schemaSpec, chart.tables);
        const old = treeOf(schemaSpec, before);
        /** @type {any[] | null} */
        let next = null;
        for (const i of was.folded) {
            const gained = tree.childrenOf(i).some((c) => !old.childrenOf(i).includes(c));
            if (!gained || !rows[i]) continue;
            if (!next) next = rows.slice();
            next[i] = { ...rows[i], [field]: false };
        }
        if (next) chart.tables[nesting.nodes] = next;
    };

    return { on, nodesTable, stateOf, drawRows, view, boxRule, spaceBox, openedBy, openOnDrop, foldedRow };
}
