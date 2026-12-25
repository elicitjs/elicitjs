// fold.ts — what a folded hierarchy node hides, and what stands in for it.
// A node is folded when it holds others and its `fold` channel reads true. Every
// row inside it is hidden, and the folded node that is still shown stands in for
// them: a link to a hidden row is drawn to it. Pure data: no scales, no pixels.

import { treeOf, nestingOf } from './hierarchy.ts';
import type { Datum, SchemaSpec } from '../types.ts';

export type FoldState = {
    /** shown rows that are folded */
    folded: Set<number>;
    /** rows inside a folded row */
    hidden: Set<number>;
    /** a hidden row -> the shown folded row holding it */
    standIn: Map<number, number>;
    /** a shown folded row -> how many rows it hides */
    inside: Map<number, number>;
};

/** The fold state of a hierarchy, or null when nothing is folded. */
export function foldOf(
    spec: SchemaSpec,
    tables: Record<string, any[]>,
    isFolded: (row: Datum, i: number, rows: Datum[]) => boolean,
): FoldState | null {
    const nesting = nestingOf(spec);
    if (!nesting) return null;
    const rows = tables[nesting.nodes] || [];
    const tree = treeOf(spec, tables);
    const state: FoldState = { folded: new Set(), hidden: new Set(), standIn: new Map(), inside: new Map() };
    // Parents before children.
    for (const i of [...tree.bottomUp].reverse()) {
        const parent = tree.parentOf(i);
        if (parent !== null && (state.hidden.has(parent) || state.folded.has(parent))) {
            const holder = state.hidden.has(parent) ? (state.standIn.get(parent) as number) : parent;
            state.hidden.add(i);
            state.standIn.set(i, holder);
            state.inside.set(holder, (state.inside.get(holder) || 0) + 1);
            continue;
        }
        if (rows[i] && tree.hasChildren(i) && isFolded(rows[i], i, rows)) state.folded.add(i);
    }
    return state.folded.size ? state : null;
}

export type FoldedLinks = {
    /** the links as drawn: an end on a hidden row names its stand-in */
    rows: Datum[];
    /** links not drawn: inside one folded node, or merged into another */
    hidden: Set<number>;
    /** a drawn link -> how many links it stands for, when more than one */
    count: Map<number, number>;
    /** drawn links that stand only for links with a hidden end */
    proxy: Set<number>;
};

/**
 * The links of a folded hierarchy as drawn. Links whose ends land on the same two
 * shown nodes are drawn once; a link between two rows of one folded node is not
 * drawn. The returned rows keep their indices.
 * @param ends  the link columns naming each end, and whether it names a row of `nodes`
 *   (default true). An end in another table is never hidden, whatever its key.
 * @param nodes  the node rows
 * @param key  the nodes' key column
 * @param unordered  A→B and B→A are one link (an undirected table)
 */
export function foldLinks(
    links: any[],
    ends: { source: string, target: string, sourceIn?: boolean, targetIn?: boolean },
    nodes: Datum[],
    key: string,
    state: FoldState,
    unordered: boolean = false,
): FoldedLinks {
    const at: Map<any, number> = new Map();
    nodes.forEach((row, i) => { if (row && row[key] != null && !at.has(row[key])) at.set(row[key], i); });
    const shownKey = (k: any) => {
        const i = at.get(k);
        const holder = i === undefined ? undefined : state.standIn.get(i);
        return holder === undefined ? k : nodes[holder][key];
    };
    const { sourceIn = true, targetIn = true } = ends;
    const sourceOf = (row: Datum) => (sourceIn ? shownKey(row[ends.source]) : row[ends.source]);
    const targetOf = (row: Datum) => (targetIn ? shownKey(row[ends.target]) : row[ends.target]);
    const sameTable = sourceIn && targetIn;
    const pairOf = (s: unknown, t: unknown) => (unordered && sameTable && String(s) > String(t) ? `${t}\0${s}` : `${s}\0${t}`);

    const rows = links.slice();
    const hidden: Set<number> = new Set();
    const count: Map<number, number> = new Map();
    const proxy: Set<number> = new Set();
    const drawnFor: Map<string, number> = new Map();
    // Links with both ends shown first, so a proxy merges into a real link.
    links.forEach((row, i) => {
        if (!row) return;
        const s = sourceOf(row), t = targetOf(row);
        if (s !== row[ends.source] || t !== row[ends.target]) return;
        const pair = pairOf(s, t);
        if (!drawnFor.has(pair)) drawnFor.set(pair, i);
    });
    links.forEach((row, i) => {
        if (!row) return;
        const s = sourceOf(row), t = targetOf(row);
        if (s === row[ends.source] && t === row[ends.target]) return;
        if (sameTable && s === t) { hidden.add(i); return; }
        const pair = pairOf(s, t);
        const into = drawnFor.get(pair);
        if (into !== undefined) {
            hidden.add(i);
            count.set(into, (count.get(into) || 1) + 1);
            return;
        }
        drawnFor.set(pair, i);
        rows[i] = { ...row, [ends.source]: s, [ends.target]: t };
        proxy.add(i);
    });
    return { rows, hidden, count, proxy };
}
