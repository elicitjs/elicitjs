// @ts-check
// fold.js — what a folded hierarchy node hides, and what stands in for it.
// A node is folded when it holds others and its `fold` channel reads true. Every
// row inside it is hidden, and the folded node that is still shown stands in for
// them: a link to a hidden row is drawn to it. Pure data: no scales, no pixels.

import { treeOf, nestingOf } from './hierarchy.js';

/**
 * @typedef {object} FoldState
 * @property {Set<number>} folded  shown rows that are folded
 * @property {Set<number>} hidden  rows inside a folded row
 * @property {Map<number, number>} standIn  a hidden row -> the shown folded row holding it
 * @property {Map<number, number>} inside  a shown folded row -> how many rows it hides
 */

/**
 * The fold state of a hierarchy, or null when nothing is folded.
 * @param {import('../types').SchemaSpec} spec
 * @param {Record<string, any[]>} tables
 * @param {(row: any, i: number, rows: any[]) => boolean} isFolded
 * @returns {FoldState | null}
 */
export function foldOf(spec, tables, isFolded) {
    const nesting = nestingOf(spec);
    if (!nesting) return null;
    const rows = tables[nesting.nodes] || [];
    const tree = treeOf(spec, tables);
    /** @type {FoldState} */
    const state = { folded: new Set(), hidden: new Set(), standIn: new Map(), inside: new Map() };
    // Parents before children.
    for (const i of [...tree.bottomUp].reverse()) {
        const parent = tree.parentOf(i);
        if (parent !== null && (state.hidden.has(parent) || state.folded.has(parent))) {
            const holder = state.hidden.has(parent) ? /** @type {number} */ (state.standIn.get(parent)) : parent;
            state.hidden.add(i);
            state.standIn.set(i, holder);
            state.inside.set(holder, (state.inside.get(holder) || 0) + 1);
            continue;
        }
        if (rows[i] && tree.hasChildren(i) && isFolded(rows[i], i, rows)) state.folded.add(i);
    }
    return state.folded.size ? state : null;
}

/**
 * @typedef {object} FoldedLinks
 * @property {any[]} rows  the links as drawn: an end on a hidden row names its stand-in
 * @property {Set<number>} hidden  links not drawn: inside one folded node, or merged into another
 * @property {Map<number, number>} count  a drawn link -> how many links it stands for, when more than one
 * @property {Set<number>} proxy  drawn links that stand only for links with a hidden end
 */

/**
 * The links of a folded hierarchy as drawn. Links whose ends land on the same two
 * shown nodes are drawn once; a link between two rows of one folded node is not
 * drawn. The returned rows keep their indices.
 * @param {any[]} links
 * @param {{ source: string, target: string }} ends  the link columns naming each end
 * @param {any[]} nodes  the node rows
 * @param {string} key  the nodes' key column
 * @param {FoldState} state
 * @param {boolean} [unordered]  A→B and B→A are one link (an undirected table)
 * @returns {FoldedLinks}
 */
export function foldLinks(links, ends, nodes, key, state, unordered = false) {
    /** @type {Map<any, number>} */
    const at = new Map();
    nodes.forEach((row, i) => { if (row && row[key] != null && !at.has(row[key])) at.set(row[key], i); });
    /** @param {any} k */
    const shownKey = (k) => {
        const i = at.get(k);
        const holder = i === undefined ? undefined : state.standIn.get(i);
        return holder === undefined ? k : nodes[holder][key];
    };
    /** @param {any} s @param {any} t */
    const pairOf = (s, t) => (unordered && String(s) > String(t) ? `${t}\0${s}` : `${s}\0${t}`);

    const rows = links.slice();
    /** @type {Set<number>} */
    const hidden = new Set();
    /** @type {Map<number, number>} */
    const count = new Map();
    /** @type {Set<number>} */
    const proxy = new Set();
    /** @type {Map<string, number>} */
    const drawnFor = new Map();
    // Links with both ends shown first, so a proxy merges into a real link.
    links.forEach((row, i) => {
        if (!row) return;
        const s = shownKey(row[ends.source]), t = shownKey(row[ends.target]);
        if (s !== row[ends.source] || t !== row[ends.target]) return;
        const pair = pairOf(s, t);
        if (!drawnFor.has(pair)) drawnFor.set(pair, i);
    });
    links.forEach((row, i) => {
        if (!row) return;
        const s = shownKey(row[ends.source]), t = shownKey(row[ends.target]);
        if (s === row[ends.source] && t === row[ends.target]) return;
        if (s === t) { hidden.add(i); return; }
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
