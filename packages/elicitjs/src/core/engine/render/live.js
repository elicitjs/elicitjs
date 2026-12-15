// @ts-check
import { treeOf, nestingOf } from '../../hierarchy.js';
import { setsOf, membershipOf } from '../../sets.js';
import { layoutIO } from '../../fit.js';
import { easeRows } from '../../motion.js';

/** @typedef {import('../render.js').PassContext} PassContext */

/** A container that is changing size takes this much longer, so its contents are seen to move first. */
const CONTAINER_LAG = 1.4;

/**
 * Changes when a scale or the plot size does: pixels before and after are not comparable.
 * @param {PassContext} ctx @param {string} table
 */
function layoutSignature(ctx, table) {
    const { chart, boxHostsOf } = ctx;
    return layoutIO(chart.scales, boxHostsOf(table))
        .map((io) => `${io.field}:${io.invert(0)}:${io.invert(100)}`).join('|')
        + `|${chart.innerWidth}|${chart.innerHeight}`;
}

/**
 * The rows of `table` to draw this frame, on their way to `rows`.
 * @param {PassContext} ctx
 * @param {string} table
 * @param {any[]} rows @param {Set<number>} flying rows the pointer carries
 * @param {(i: number) => boolean} isContainer
 * @param {boolean} snapAll data arrived from outside: draw at once
 */
function easedLayout(ctx, table, rows, flying, isContainer, snapAll) {
    const { chart, layoutTracks, layoutSigs, boxHostsOf, schemaSpec } = ctx;
    const track = layoutTracks.get(table);
    const hosts = boxHostsOf(table);
    const columns = layoutIO(chart.scales, hosts);
    const sig = `${layoutSignature(ctx, table)}|${rows.length}`;
    const snap = sig !== (layoutSigs.get(table) || '') || snapAll;
    layoutSigs.set(table, sig);
    const sizes = columns.filter((c) => c.extent).map((c) => c.field);
    const keyCol = schemaSpec.tables[table] && schemaSpec.tables[table].key;
    return easeRows(track, rows, columns, {
        keyOf: (row, i) => (keyCol && row[keyCol] != null ? row[keyCol] : `#${i}`),
        snap,
        fixed: (i) => flying.has(i),
        slow: (i, was, goal) => (isContainer(i) && sizes.some((f) => Math.abs(was[f] - goal[f]) > 0.25) ? CONTAINER_LAG : 1),
    });
}

/**
 * The rows of a layout table settled around the stroke, from `strokeMemos` while
 * nothing they read changed.
 * @param {PassContext} ctx @param {string} table
 */
function strokeRows(ctx, table) {
    const { chart, hierarchyNodes, setsNodes, heldStill, settledNodes, layoutTracks, schemaSpec, strokeMemos } = ctx;
    const isHierarchy = table === hierarchyNodes;
    const isSets = table === setsNodes;
    const held = (isHierarchy || isSets) ? heldStill() : null;
    const settle = () => settledNodes(chart.tables, null, null, {
        since: chart.strokeNodes, preview: true, keepSize: held,
        yields: chart.strokeRows || (chart.strokeRow != null ? new Set([chart.strokeRow]) : null),
    }, table);
    if (!layoutTracks.has(table)) return settle();
    const found = isHierarchy ? nestingOf(schemaSpec) : null;
    const foundSets = isSets ? membershipOf(schemaSpec) : null;
    const nesting = found ? found.table : null;
    const setsTbl = foundSets ? foundSets.table : null;
    const key = [chart.tables[table], nesting ? chart.tables[nesting] : null,
        setsTbl ? chart.tables[setsTbl] : null,
        chart.strokeNodes, chart.strokeRow, held ? [...held].join() : '', layoutSignature(ctx, table)];
    const memo = strokeMemos.get(table);
    if (!memo || key.some((k, i) => k !== memo.key[i])) {
        const next = { key, rows: settle() };
        strokeMemos.set(table, next);
        return next.rows;
    }
    return memo.rows;
}

/**
 * The tables as drawn. A live proposal (`live`: a nest drop, a typed draft) is
 * drawn in place of its table's rows. While a row of a layout table is dragged,
 * its rows are drawn as a release would leave them: a nest proposal's layout
 * when a hierarchy node would change container, else the committed rows settled
 * around the stroke. So the drag shows containers growing/shrinking and siblings making
 * room. Rows in flight stay committed, so the dragged mark follows the pointer.
 * @param {PassContext} ctx @param {boolean} snapAll
 */
export function liveTables(ctx, snapAll) {
    const { chart, hasLayout, ui, featureById, layoutTables, hierarchyNodes, setsNodes, layoutTracks, fold, schemaSpec, inFlight } = ctx;
    /** A live proposal of `table`, drawn in place of its rows (a nest drop, a typed draft). @param {string} table */
    const liveOf = (table) => Object.values(ui.preview || {}).find((p) => p && p.live && p.table === table);
    /** @type {Record<string, any[]> | null} */
    let overrides = null;
    // A table no layout settles draws a live proposal as it is.
    for (const p of Object.values(ui.preview || {})) {
        if (!p || !p.live || layoutTables.includes(p.table)) continue;
        const committed = chart.tables[p.table] || [];
        if (p.rows.length === committed.length) (overrides || (overrides = {}))[p.table] = p.rows;
    }
    if (!hasLayout) return overrides ? { ...chart.tables, ...overrides } : chart.tables;
    const grabbed = ui.grab ? featureById.get(ui.grab.featureId) : null;
    for (const table of layoutTables) {
        const committed = chart.tables[table] || [];
        const isHierarchy = table === hierarchyNodes;
        const isSets = table === setsNodes;
        const live = liveOf(table);
        /** @type {any[] | null} */
        let rows = live && live.rows.length === committed.length ? live.rows : null;
        if (!rows && chart.stroking && chart.strokeTable === table && chart.strokeNodes) {
            rows = strokeRows(ctx, table);
        }
        const hasTrack = layoutTracks.has(table);
        const folds = isHierarchy && fold.on;
        if (!hasTrack && !folds && (!rows || rows === committed)) continue;
        const tree = isHierarchy ? treeOf(schemaSpec, chart.tables) : null;
        const setGraph = isSets ? setsOf(schemaSpec, chart.tables) : null;
        const roots = (isHierarchy || isSets) ? [...(inFlight() || [])] : [];
        if (grabbed && grabbed.table === table && ui.grab.index != null) roots.push(ui.grab.index);
        const flying = new Set(roots.flatMap((i) => [
            i,
            ...(tree ? tree.descendantsOf(i) : []),
            ...(setGraph ? setGraph.descendantsOf(i) : []),
        ]));
        // Any other row the stroke itself is writing follows the pointer too.
        const before = chart.stroking && chart.strokeTable === table ? chart.strokeNodes : null;
        if (before && before.length === committed.length) {
            committed.forEach((row, i) => { if (row !== before[i]) flying.add(i); });
        }
        let drawn = rows && rows !== committed
            ? rows.map((row, i) => (flying.has(i) ? committed[i] : row))
            : committed;
        // A folded node is drawn at its folded size, eased like any size change.
        if (folds) drawn = fold.drawRows(drawn, chart.tables);
        if (hasTrack) drawn = easedLayout(ctx, table, drawn, flying, (i) => (tree ? tree.hasChildren(i) : false) || (setGraph ? setGraph.hasMembers(i) : false), snapAll);
        if (drawn !== committed) (overrides || (overrides = {}))[table] = drawn;
    }
    return overrides ? { ...chart.tables, ...overrides } : chart.tables;
}
