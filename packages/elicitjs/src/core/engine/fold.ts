// fold.ts (engine) — a hierarchy node mark's `fold` channel, applied to what is
// drawn. Folding is a view of the data: the fold column is the only thing a fold
// writes. A folded node is drawn at the size it takes when empty, its contents
// are not drawn, and a link to one of them is drawn to it (core/fold.ts).
//
//   room: 'push'     opening it pushes its neighbours aside (with `layout.dodge`)
//         'overlap'  opening it moves nothing; it is drawn over its neighbours
//   drop: 'stay'     a node dropped into it goes inside and it stays folded
//         'open'     it opens while a node is dragged over it, and on the drop

import { rawChannel } from '../../plot/mark.ts';
import { foldOf, foldLinks } from '../fold.ts';
import { treeOf, nestingOf } from '../hierarchy.ts';
import { isDirected, linksIn } from '../schema.ts';
import { emptySize, paddingOf } from '../fit.ts';
import type { Datum, NodeBoxRule, SchemaSpec } from '../../types.ts';
import type { FoldState } from '../fold.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

export type FoldRule = {
    /** the mark whose `fold` channel it is */
    host: any;
    /** `{ fold: { field | value | fn } }` */
    channels: Record<string, any>;
    room: 'push' | 'overlap';
    drop: 'stay' | 'open';
};

export type FoldView = {
    /** the tables as drawn */
    tables: Record<string, any[]>;
    /** rows not drawn, per table */
    hidden: Record<string, Set<number>>;
    /** a drawn row -> how many rows it stands for */
    count: Record<string, Map<number, number>>;
    /** drawn rows that stand only for hidden rows */
    proxy: Record<string, Set<number>>;
    state: FoldState;
};

export function createFold(
    chart: ChartState,
    deps: {
  rule: FoldRule | null,
  schemaSpec: SchemaSpec,
  features: Feature[],
  ui: Interaction,
  paddingAt: (row: Datum, i: number, rows: Datum[]) => any,
},
) {
    const { rule, schemaSpec, features, ui, paddingAt } = deps;
    const nesting = nestingOf(schemaSpec);
    const on = !!(rule && nesting);
    const nodesTable = nesting ? nesting.nodes : null;
    const fields = nodesTable ? schemaSpec.tables[nodesTable].fields : {};

    const readsFolded = (row: Datum, i: number, rows: Datum[]) => !!(rule && rawChannel(rule.channels, 'fold', row, false, i, rows));

    /**
     * The containers a drag is over that open on a drop (`drop: 'open'`): drawn
     * open while the node is held over them.
     */
    const opening = (): Set<number> => {
        const out: Set<number> = new Set();
        if (!rule || rule.drop !== 'open' || !ui.preview) return out;
        for (const p of Object.values(ui.preview)) if (typeof p.dropInto === 'number') out.add(p.dropInto);
        return out;
    };

    const memo: WeakMap<any[], WeakMap<any[], { open: string, state: any }>> = new WeakMap();
    /** The fold state of `tables`, memoized on the node and nesting rows. */
    const stateOf = (tables: Record<string, any[]>): FoldState | null => {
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

    const rowMemo: WeakMap<any, { key: any, row: Datum }> = new WeakMap();
    /**
     * Row `i` as a folded node is drawn: its size columns at the size it takes
     * when empty, its centre where it is.
     */
    const foldedRow = (row: Datum, i: number, rows: Datum[]) => {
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
     * @param rows the node rows to draw
     * @param tables the tables they belong to
     */
    const drawRows = (rows: Datum[], tables: Record<string, any[]>): any[] => {
        const state = stateOf({ ...tables, [(nodesTable as string)]: rows });
        if (!state) return rows;
        const out = rows.slice();
        for (const i of state.folded) out[i] = foldedRow(rows[i], i, rows);
        return out;
    };

    /**
     * Every links table a `link` mark draws, with the columns naming each end.
     * A link mark over the nesting table draws the tree itself.
     */
    type Ends = { table: string, source: string, target: string, sourceIn: boolean, targetIn: boolean };
    const linkTables = (): Ends[] => {
        const out: Ends[] = [];
        const isNode = (end: { table: string, key: string | null }) => !!nesting && end.table === nesting.nodes && end.key === nesting.key;
        for (const m of features) {
            if (!m || m.tableRole !== 'links' || !m.table || m.table === nodesTable) continue;
            const links = linksIn(schemaSpec, m.table);
            if (out.some((e) => e.table === m.table) || !links || !links.source || !links.target) continue;
            const sourceIn = isNode(links.sourceEnd), targetIn = isNode(links.targetEnd);
            // A link between two other tables has no end to hide.
            if (!sourceIn && !targetIn) continue;
            out.push({ table: m.table, source: links.source, target: links.target, sourceIn, targetIn });
        }
        return out;
    };
    const linked = on ? linkTables() : [];

    /**
     * What the fold hides and merges in `tables` (the node rows already drawn by
     * `drawRows`), or null when nothing is folded.
     */
    const view = (tables: Record<string, any[]>): FoldView | null => {
        const state = stateOf(tables);
        if (!state || !nesting) return null;
        const out: FoldView = {
            tables, state,
            hidden: { [nesting.nodes]: state.hidden },
            count: { [nesting.nodes]: state.inside },
            proxy: {},
        };
        for (const ends of linked) {
            const folded = foldLinks(tables[ends.table] || [], ends, tables[nesting.nodes] || [], nesting.key, state,
                isDirected(schemaSpec, ends.table) === false);
            out.tables = { ...out.tables, [ends.table]: folded.rows };
            out.hidden[ends.table] = folded.hidden;
            out.count[ends.table] = folded.count;
            out.proxy[ends.table] = folded.proxy;
        }
        return out;
    };

    let boxRuleMemo: NodeBoxRule | null = null;
    let boxRuleBase: any = null;
    let boxRuleState: any = null;
    /**
     * A node box rule that sees the fold: a folded row has its folded box (unless
     * a drag holds it open), a hidden row has none. For the edits' context.
     */
    const boxRule = (base: NodeBoxRule | null): NodeBoxRule | null => {
        if (!base || !on) return base;
        const state = stateOf(chart.tables);
        if (!state) return base;
        if (boxRuleMemo && boxRuleBase === base && boxRuleState === state) return boxRuleMemo;
        boxRuleBase = base;
        boxRuleState = state;
        boxRuleMemo = (row, i, rows) => {
            if (state.hidden.has(i)) return null;
            return base(state.folded.has(i) ? foldedRow(row, i, rows) : row, i, rows);
        };
        return boxRuleMemo;
    };

    /**
     * The box a settle pushes row `i` apart by: a folded row's folded box. With
     * `room: 'overlap'`, a row the commit just opened keeps it for that settle.
     * @param boxOf the row's own box
     */
    const spaceBox = (
        boxOf: (row: Datum, i: number, rows: Datum[]) => any,
        opened: Set<number> | null,
    ): ((i: number, rows: Datum[]) => any) | null => {
        if (!on) return null;
        return (i, rows) => {
            const row = rows[i];
            if (!row) return null;
            const tree = treeOf(schemaSpec, { ...chart.tables, [(nodesTable as string)]: rows });
            if (!tree.hasChildren(i)) return null;
            const kept = !!(opened && opened.has(i) && rule && rule.room === 'overlap');
            if (!kept && !readsFolded(row, i, rows)) return null;
            return boxOf(foldedRow(row, i, rows), i, rows);
        };
    };

    /** The rows a commit opened: folded before, not now. */
    const openedBy = (before: Datum[] | null, rows: Datum[]): Set<number> | null => {
        if (!on || !before || before.length !== rows.length) return null;
        const out: Set<number> = new Set();
        rows.forEach((row, i) => {
            if (row !== before[i] && before[i] && readsFolded(before[i], i, before) && !readsFolded(row, i, rows)) out.add(i);
        });
        return out.size ? out : null;
    };

    /**
     * `drop: 'open'`: a folded node that just took a new child opens. Writes the
     * fold column of the node rows in `chart.tables`, inside the commit.
     * @param before the tables before the commit
     */
    const openOnDrop = (before: Record<string, any[]>) => {
        if (!on || !rule || !nesting || rule.drop !== 'open') return;
        const field = rule.channels.fold && rule.channels.fold.field;
        if (field == null) return;
        const was = foldOf(schemaSpec, before, readsFolded);
        if (!was) return;
        const rows = chart.tables[nesting.nodes] || [];
        const tree = treeOf(schemaSpec, chart.tables);
        const old = treeOf(schemaSpec, before);
        let next: Datum[] | null = null;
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
