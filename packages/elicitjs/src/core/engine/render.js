// @ts-check
import { SceneGraph, paintOrder } from '../scene.js';
import { resolveScales } from '../resolve.js';
import { resolveView } from '../magnify.js';
import { isNodeLocked } from '../lock.js';
import { collectEdits, resolveChannels, warnMisplacedEdits } from '../../edit/route.js';
import { portKey } from '../../plot/port.js';
import { needsPlaneOnTop, rowTargeted } from '../../edit/drivers/index.js';
import { grabsNode } from '../../edit/shared.js';
import { stateEffectNodes, outlineNodes, effectStyleFor, elementEffectOf, othersOf, EFFECT_STATES } from '../effects.js';
import { neighboursOf } from '../neighbours.js';
import { panelNodes } from '../panel.js';
import { reserveLegends } from '../legends.js';
import { reserveTitles, titleNodes } from '../titles.js';
import { treeOf, nestingOf } from '../hierarchy.js';
import { layoutIO } from '../fit.js';
import { createMotion, easeRows } from '../motion.js';
import { createNodeMotion } from './carry.js';
import { createFade, blendStyle } from './fade.js';
import { fieldsOf } from '../schema.js';
import { warn, warnScope } from '../dev.js';
import { cursorFor, planeCursorFor } from '../../edit/cursor.js';
import {
    markLabel,
    warnScaleRequirements, warnScopeMismatch, warnProjectionCartesianMix, warnImageSupport,
    warnDuplicatePlaneEdits, warnUnreachableLegendRow, warnConnectConflict, warnNestAlone,
    warnCreateOnNonMark, warnCreateEmptyExtent, warnDeadEditChannels, warnMissingEditChannels, warnHiddenHandles,
    warnUnclaimedPick, warnUnknownEditOptions, warnNoTextEditor,
} from '../guards.js';
import { drawsRows, requestFrame, cancelFrame } from '../util.js';
import { pointerPass, guidePass } from './render/guides.js';
import { statePass } from './render/state.js';

/**
 * Dim a ghost-preview node in place: scale its opacity by theme.ghost's and apply
 * any ghost fill/stroke/dash.
 * @param {any} node @param {any} ghost the theme.ghost tokens
 */
function applyGhostStyle(node, ghost) {
    const g = ghost || {};
    const base = node.opacity != null ? node.opacity : 1;
    node.opacity = base * (g.opacity != null ? g.opacity : 0.45);
    if (g.fill != null) node.fill = g.fill;
    if (g.stroke != null) node.stroke = g.stroke;
    if (g.strokeDash != null) node.strokeDasharray = g.strokeDash;
}


/**
 * A count beside each link that stands for several (a fold merged them): "×3" at
 * the middle of the link's drawn path.
 * @param {any[]} nodes a link mark's built nodes
 * @param {Map<number, number>} counts
 * @param {any} theme
 * @returns {any[]}
 */
function mergedBadges(nodes, counts, theme) {
    /** @type {any[]} */
    const out = [];
    const ui = theme.ui || {};
    for (const [index, n] of counts) {
        const body = nodes.find((m) => m && m.index === index && m.type === 'path' && !m.hit && Array.isArray(m.points) && m.points.length > 1);
        if (!body) continue;
        const pts = body.points;
        let total = 0;
        for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        let left = total / 2;
        let mid = pts[0];
        for (let k = 1; k < pts.length; k++) {
            const step = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
            if (step >= left) {
                const t = step ? left / step : 0;
                mid = [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t];
                break;
            }
            left -= step;
        }
        out.push({
            type: 'text', x: mid[0], y: mid[1] - 6, text: `×${n}`,
            textAnchor: 'middle', fontSize: 10, fill: ui.muted || '#6b7280',
            stroke: theme.background || '#fff', strokeWidth: 3,
            data: body.data, index, pointerEvents: 'none',
        });
    }
    return out;
}

/**
 * @typedef {object} RenderDeps
 * @property {any[]} features
 * @property {Map<string, any>} featureById
 * @property {any} ui
 * @property {import('../../types').ChartSpec} spec
 * @property {any} theme
 * @property {any} effects
 * @property {any} renderer
 * @property {import('../../types').Look[]} looks
 * @property {'fixed' | 'scale' | 'reflow'} mode
 * @property {any} overflow
 * @property {any} focusOutline
 * @property {number} designW
 * @property {{ top: number, right: number, bottom: number, left: number }} authorMargins
 * @property {{ width: number, height: number }} dims
 * @property {any} liveSpec
 * @property {Record<string, import('../../types').FieldSchema>} schema
 * @property {import('../../types').SchemaSpec} schemaSpec
 * @property {import('../../types').SchemaSpec} seedSchemaSpec  the schema as declared
 * @property {boolean} magnifies  does a view edit scale sizes with the zoom?
 * @property {any[]} allGuides
 * @property {import('../../types').Constraint[]} datasetConstraints
 * @property {boolean} tracksPointer
 * @property {boolean} hasLegends
 * @property {boolean} hasAxisTitles
 * @property {Record<string, any[]>} featureNodes
 * @property {string | null} hierarchyNodes
 * @property {boolean} hasLayout
 * @property {string[]} layoutTables
 * @property {any[]} boxHosts
 * @property {(table: string) => any[]} boxHostsOf
 * @property {(feature: any) => any[]} tableOf
 * @property {(feature: any, edit: import('../../types').Edit) => string} targetTableOf
 * @property {() => any[]} primaryRows
 * @property {(name: string) => ((d: any, i: number) => boolean) | null} isLockedIn
 * @property {(table: string) => import('../../types').Constraint[]} constraintsIn
 * @property {() => import('../../types').NodeBoxRule | null} nodeBoxRule
 * @property {((row: any, i: number, rows: any[]) => Record<string, string> | null) | null} nodePortsRule
 * @property {() => boolean} settleOwn  settle at render time when this chart may (engine/nodes.js)
 * @property {() => void} layoutMoved  that settle changed the rows: redraw the other charts
 * @property {() => void} rendered  a frame was drawn: tell the chart's `render` listeners
 * @property {(from: Record<string, any[]>, before: any[] | null, frozen: Set<number> | null, dodge?: any, table?: string | null) => any[]} settledNodes
 * @property {() => Set<number> | null} heldStill
 * @property {() => number[] | null} inFlight
 * @property {(feature: any) => import('../../types').Edit[]} activeEdits
 * @property {ReturnType<typeof import('./fold.js').createFold>} fold
 * @property {() => number} getStage
 * @property {(table: string) => Set<number>} selectionIn
 * @property {(table?: string) => number[]} selectionList
 * @property {() => number | null} selectionPrimary
 * @property {() => { table: string, index: number } | null} hoverRow  the dataset's hovered row
 * @property {() => true | false | 'receive'} hoverLink  is this chart's hover the dataset's?
 * @property {() => boolean} hoverWide  does a hover light its row in every mark over the table?
 * @property {(feature: any, node: any) => boolean} portAvailable
 * @property {(node: any) => string} handleKey
 * @property {() => any} clipNow
 * @property {(nodes: any[], x: number, y: number) => any[]} visibleAt
 * @property {(event: any) => any} handleEvent
 * @property {number} motionDuration  ms an eased change takes to settle; 0 for none
 */

/**
 * What every pass in `render/` reads: the dependencies and the state that lives as
 * long as the chart. Made once in `createRender`; a pass never copies it.
 * @typedef {RenderDeps & {
 *   chart: import('./state.js').ChartState,
 *   scene: SceneGraph,
 *   fade: ReturnType<typeof createFade> | null,
 * }} PassContext
 */

/**
 * Rendering: the chart's container and size, and `update()`, which rebuilds the
 * scene graph from current state in named passes and hands it to the renderer.
 *
 * @param {import('./state.js').ChartState} chart
 * @param {RenderDeps} deps
 */
export function createRender(chart, deps) {
    const {
        features, featureById, ui, spec, theme, effects, looks, renderer, mode, overflow, focusOutline, designW, authorMargins, dims, liveSpec, schema, schemaSpec, seedSchemaSpec, magnifies, tracksPointer, hasLegends, hasAxisTitles, featureNodes, hierarchyNodes, hasLayout, layoutTables, boxHostsOf, tableOf, targetTableOf, isLockedIn, nodeBoxRule, nodePortsRule, settleOwn, layoutMoved, settledNodes, heldStill, inFlight, activeEdits, fold, selectionList, selectionPrimary, hoverWide, handleKey, clipNow, motionDuration, rendered,
    } = deps;
    const handleEvent = (/** @type {any} */ event) => deps.handleEvent(event);
    // Set up container. 'fixed' pins pixel dims; 'scale' and 'reflow' fill the parent's width.
    const container = document.createElement('div');
    container.style.position = 'relative';
    if (mode === 'scale') {
        container.style.width = '100%';
        container.style.height = 'auto';
    } else if (mode === 'reflow') {
        container.style.width = '100%';
        container.style.height = `${chart.curH}px`;
    } else {
        container.style.width = `${chart.curW}px`;
        container.style.height = `${chart.curH}px`;
    }

    // recomputeInner: inner dims from outer dims minus margins. measure (reflow only):
    // re-read the container width; returns whether it changed.
    // A chart smaller than its margins draws in a zero-size plot, never a negative
    // one (that would reverse every scale).
    const recomputeInner = () => {
        const m = chart.effectiveMargins;
        const w = chart.curW - m.left - m.right;
        const h = chart.curH - m.top - m.bottom;
        if (w < 0 || h < 0) {
            warn('degraded-drawing', 'chart:margins',
                `The chart (${chart.curW} x ${chart.curH} px) is smaller than its margins (left ${m.left}, right ${m.right}, top ${m.top}, bottom ${m.bottom}), so its plot has no room to draw in.`,
                { path: 'margins', hint: 'Make the chart larger, or its margins, legends and titles smaller.' });
        }
        chart.innerWidth = Math.max(0, w);
        chart.innerHeight = Math.max(0, h);
        dims.width = chart.innerWidth;
        dims.height = chart.innerHeight;
    };
    const measure = () => {
        if (mode !== 'reflow') return false;
        const w = container.clientWidth || designW;
        if (w > 0 && w !== chart.curW) {
            chart.curW = w;
            recomputeInner();
            return true;
        }
        return false;
    };

    // Adopt new outer pixel dims (axis drag in `grow` mode) on the chart and container.
    /** @param {{ width?: number, height?: number }} size */
    const applyResize = (size) => {
        if (typeof size.width === 'number' && size.width > 0) chart.curW = size.width;
        if (typeof size.height === 'number' && size.height > 0) chart.curH = size.height;
        if (mode === 'fixed') {
            container.style.width = `${chart.curW}px`;
            container.style.height = `${chart.curH}px`;
        } else if (mode === 'reflow') {
            container.style.height = `${chart.curH}px`;
        }
        recomputeInner();
    };

    const scene = new SceneGraph();

    // Titles wrap to the chart width from the plot's left edge.
    const titleWidth = () => Math.max(0, chart.curW - chart.effectiveMargins.left - 4);

    // LAYOUT: reserve the legend, axis-title and chart-title bands, and size the plot
    // rect.
    const layoutPass = () => {
        // Legend bands depend only on scale domains, so one provisional resolve is
        // enough. Bands from inside out: author margin (axes), legends, titles.
        chart.effectiveMargins = { ...authorMargins };
        recomputeInner();
        let legendBands = { top: 0, right: 0, bottom: 0, left: 0 };
        // An axis title reserves only what it needs beyond the author's margin.
        /** @type {Record<string, number>} */
        const axisBands = { top: 0, right: 0, bottom: 0, left: 0 };
        if (hasLegends || hasAxisTitles) {
            const provisional = resolveScales(features, chart.tables, liveSpec, dims);
            /** @type {any} */ (provisional).theme = theme; // measure reads legend font tokens
            for (const f of features) {
                if (!f || !f.isAxis || typeof f.measureTitle !== 'function') continue;
                const side = f.anchor || (f.channel === 'y' ? 'left' : 'bottom');
                if (!(side in axisBands)) continue;
                const need = f.measureTitle(provisional) || 0;
                const short = need - /** @type {any} */ (authorMargins)[side];
                if (short > axisBands[side]) axisBands[side] = short;
            }
            if (hasLegends) {
                // A legend sits past the axis's own room, and wraps at the plot that leaves.
                const past = {
                    top: authorMargins.top + axisBands.top, right: authorMargins.right + axisBands.right,
                    bottom: authorMargins.bottom + axisBands.bottom, left: authorMargins.left + axisBands.left,
                };
                const plot = { width: Math.max(0, dims.width - axisBands.left - axisBands.right), height: Math.max(0, dims.height - axisBands.top - axisBands.bottom) };
                legendBands = reserveLegends(features, provisional, past, 8, plot);
            }
        }
        chart.effectiveMargins = {
            top: authorMargins.top + axisBands.top + legendBands.top,
            right: authorMargins.right + axisBands.right + legendBands.right,
            bottom: authorMargins.bottom + axisBands.bottom + legendBands.bottom,
            left: authorMargins.left + axisBands.left + legendBands.left,
        };
        // Reserved once the left margin is known, at the width the titles are drawn at.
        const titleBands = reserveTitles(spec, theme, titleWidth());
        chart.effectiveMargins.top += titleBands.top;
        chart.effectiveMargins.bottom += titleBands.bottom;
        recomputeInner();
    };

    // SCALES: re-resolve the global scales from the live data, stamp the reserved keys on
    // the scale map, and settle a hierarchy. Returns whether the settle moved rows.
    const resolvePass = () => {
        const view = resolveView(features, chart.tables, liveSpec, dims, seedSchemaSpec, magnifies);
        chart.scales = view.scales;
        chart.baseScales = view.base;
        chart.magnify = view.magnify;
        // Reserved non-Scale keys on the scale map, shared by build() and edit ctx:
        // projection (set by resolveScales), theme, selection (first selected
        // primary row, or null), selectionAll (every selected row per table), and schema.
        for (const map of new Set([chart.scales, chart.baseScales])) {
            /** @type {any} */ (map).theme = theme;
            /** @type {any} */ (map).selection = selectionPrimary();
            /** @type {any} */ (map).selectionAll = selectionList;
            /** @type {any} */ (map).schema = schema;
        }
        warnProjectionCartesianMix(features, chart.scales);
        // Settle the hierarchy against the current scales, if this chart's pixels
        // are the ones its rows are settled in. Another chart's rows are drawn as stored.
        return settleOwn();
    };

    // PLANE: whether the interaction plane sits on top, listens to the wheel, and which
    // cursor it shows.
    const planeState = () => {
        // The plane sits on top when an active edit picks from the pointer position
        // (nearest/sweep/draw/brush). Per render, since the active set changes with the stage.
        const planeOnTop = features.some(feature => needsPlaneOnTop(activeEdits(feature)));
        const hasWheel = features.some(feature => activeEdits(feature).some(e => e.gesture === 'wheel'));
        chart.planeRaised = planeOnTop;
        // Resting cursor from the plane-picked edits; a hover or session overrides it.
        let planeCursor = planeOnTop
            ? planeCursorFor(features.map(feature => ({
                feature, edits: activeEdits(feature).filter(e => e.pick !== 'direct'),
            })), chart.scales)
            : 'pointer';
        // Over a grabbable mark, show its cursor; else a driver's session cursor hint.
        const hoveredNode = planeOnTop && ui.hover && ui.hover.node;
        if (hoveredNode && hoveredNode.editable) planeCursor = hoveredNode.cursor || 'move';
        else if (planeOnTop && ui.session) {
            for (const fid of Object.keys(ui.session)) {
                const cur = ui.session[fid] && ui.session[fid].cursor;
                if (cur) { planeCursor = cur; break; }
            }
        }
        return { planeOnTop, hasWheel, planeCursor };
    };

    // Motion (core/motion.js): what is drawn eases to where it belongs. Each client
    // opens a track; `update()` starts the frame and keeps rendering until all arrive.
    const motion = motionDuration > 0 ? createMotion(motionDuration) : null;
    // Spatial layouts are one client: each layout table's rows ease to where they settle.
    /** @type {Map<string, any>} */
    const layoutTracks = new Map();
    if (motion && hasLayout) {
        for (const t of layoutTables) layoutTracks.set(t, motion.track(`layout:${t}`));
    }
    /** A container that is changing size takes this much longer, so its contents are seen to move first. */
    const CONTAINER_LAG = 1.4;
    /** @type {Map<string, string>} */
    const layoutSigs = new Map();
    /** Changes when a scale or the plot size does: pixels before and after are not comparable.
     *  @param {string} table */
    const layoutSignature = (table) => layoutIO(chart.scales, boxHostsOf(table))
        .map((io) => `${io.field}:${io.invert(0)}:${io.invert(100)}`).join('|')
        + `|${chart.innerWidth}|${chart.innerHeight}`;
    // A third: how far each row is into each effect state (engine/fade.js).
    const fade = motion ? createFade(motion) : null;
    // The other client: a mark with `motion: true` eases its built nodes (engine/carry.js).
    const nodeMotion = createNodeMotion(chart, {
        motion, features, featureById, ui, featureNodes, activeEdits, handleKey, schemaSpec,
    });
    /**
     * The rows of `table` to draw this frame, on their way to `rows`.
     * @param {string} table
     * @param {any[]} rows @param {Set<number>} flying rows the pointer carries
     * @param {(i: number) => boolean} isContainer
     * @param {boolean} snapAll data arrived from outside: draw at once
     */
    const easedLayout = (table, rows, flying, isContainer, snapAll) => {
        const track = layoutTracks.get(table);
        const hosts = boxHostsOf(table);
        const columns = layoutIO(chart.scales, hosts);
        const sig = `${layoutSignature(table)}|${rows.length}`;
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
    };
    /** The pending animation frame, or 0. */
    let frame = 0;
    const stopMotion = () => {
        if (!frame) return;
        cancelFrame(frame);
        frame = 0;
    };
    /** The stroke's settled rows per table, kept between frames while nothing they read changed. */
    /** @type {Map<string, { key: any[], rows: any[] }>} */
    const strokeMemos = new Map();
    /** @param {string} table */
    const strokeRows = (table) => {
        const isHierarchy = table === hierarchyNodes;
        const held = isHierarchy ? heldStill() : null;
        const settle = () => settledNodes(chart.tables, null, null, {
            since: chart.strokeNodes, preview: true, keepSize: held,
            yields: chart.strokeRow != null ? new Set([chart.strokeRow]) : null,
        }, table);
        if (!layoutTracks.has(table)) return settle();
        const found = isHierarchy ? nestingOf(schemaSpec) : null;
        const nesting = found ? found.table : null;
        const key = [chart.tables[table], nesting ? chart.tables[nesting] : null,
            chart.strokeNodes, chart.strokeRow, held ? [...held].join() : '', layoutSignature(table)];
        const memo = strokeMemos.get(table);
        if (!memo || key.some((k, i) => k !== memo.key[i])) {
            const next = { key, rows: settle() };
            strokeMemos.set(table, next);
            return next.rows;
        }
        return memo.rows;
    };

    /** @type {PassContext} */
    const ctx = { ...deps, chart, scene, fade };

    // The tables as drawn. While a row of a layout table is dragged, its rows are
    // drawn as a release would leave them: a nest proposal's layout (`live`) when a
    // hierarchy node would change container, else the committed rows settled around
    // the stroke. So the drag shows containers growing/shrinking and siblings making
    // room. Rows in flight stay committed, so the dragged mark follows the pointer.
    /** @param {boolean} snapAll */
    const liveTables = (snapAll) => {
        if (!hasLayout) return chart.tables;
        /** @type {Record<string, any[]> | null} */
        let overrides = null;
        const grabbed = ui.grab ? featureById.get(ui.grab.featureId) : null;
        for (const table of layoutTables) {
            const committed = chart.tables[table] || [];
            const isHierarchy = table === hierarchyNodes;
            const live = isHierarchy ? Object.values(ui.preview || {}).find((p) => p && p.live && p.table === table) : null;
            /** @type {any[] | null} */
            let rows = live && live.rows.length === committed.length ? live.rows : null;
            if (!rows && chart.stroking && chart.strokeTable === table && chart.strokeNodes) {
                rows = strokeRows(table);
            }
            const hasTrack = layoutTracks.has(table);
            const folds = isHierarchy && fold.on;
            if (!hasTrack && !folds && (!rows || rows === committed)) continue;
            const tree = isHierarchy ? treeOf(schemaSpec, chart.tables) : null;
            const roots = isHierarchy ? [...(inFlight() || [])] : [];
            if (grabbed && grabbed.table === table && ui.grab.index != null) roots.push(ui.grab.index);
            const flying = new Set(tree ? roots.flatMap((i) => [i, ...tree.descendantsOf(i)]) : roots);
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
            if (hasTrack) drawn = easedLayout(table, drawn, flying, (i) => (tree ? tree.hasChildren(i) : false), snapAll);
            if (drawn !== committed) (overrides || (overrides = {}))[table] = drawn;
        }
        return overrides ? { ...chart.tables, ...overrides } : chart.tables;
    };

    // BUILD: build every feature from its committed rows, tag its nodes for dispatch, and
    // add them to the scene in paint order with the panel and titles.
    const buildPass = () => {
        warnDuplicatePlaneEdits(features, activeEdits, targetTableOf);
        warnUnreachableLegendRow(features, activeEdits, tableOf);

        // Built nodes per feature, ordered by `paintOrder` once all are known.
        /** @type {{ glyph?: string, nodes: any[] }[]} */
        const built = [];
        // Data from outside is drawn at once by both motion clients.
        const snapAll = chart.snapNext;
        chart.snapNext = false;
        if (fade) fade.begin(snapAll);
        const live = liveTables(snapAll);
        // What a fold hides, and the links it merges (engine/fold.js).
        const folding = fold.on ? fold.view(live) : null;
        chart.folding = folding;
        const drawn = folding ? folding.tables : live;

        features.forEach(feature => {
            // A feature draws its committed rows, or a live proposal's. Any other
            // proposal is drawn by ghostPass.
            const currentData = drawn[feature.table] || [];
            const hiddenRows = folding ? folding.hidden[feature.table] : null;
            const proxyRows = folding ? folding.proxy[feature.table] : null;
            const counts = folding && feature.table !== fold.nodesTable ? folding.count[feature.table] : null;
            const isLocked = isLockedIn(feature.table);
            // Row handles are dropped on locked rows and when no edit is active.
            // Dropped before featureNodes is written, so picking never sees them.
            const hasLiveEdit = activeEdits(feature).length > 0;
            const nodes = warnScope(feature.specPath, () => feature.build(currentData, chart.scales, chart.innerWidth, chart.innerHeight, {
                tables: drawn, schema: schemaSpec, table: feature.table,
                nodeBox: nodeBoxRule(), nodePorts: nodePortsRule,
                fold: folding ? folding.state : null,
            })).filter((/** @type {any} */ node) => !(node && node.rowHandle && (!hasLiveEdit
                || (isLocked && isNodeLocked(node, feature, currentData, isLocked))))
                // A row inside a folded node is not drawn.
                && !(hiddenRows && node && typeof node.index === 'number' && hiddenRows.has(node.index)));
            // A link drawn for several merged ones says how many.
            if (counts && counts.size) nodes.push(...mergedBadges(nodes, counts, theme));
            featureNodes[feature.id] = nodes;

            const declaredEdits = collectEdits(feature);
            warnScaleRequirements(feature, chart.scales);
            warnImageSupport(feature);
            warnScopeMismatch(feature, declaredEdits);
            warnMisplacedEdits(feature, markLabel);
            warnCreateOnNonMark(feature, declaredEdits, chart.scales);
            warnCreateEmptyExtent(feature, declaredEdits, fieldsOf(schemaSpec, feature.table));
            warnDeadEditChannels(feature, declaredEdits, chart.scales);
            warnMissingEditChannels(feature, declaredEdits);
            warnHiddenHandles(feature, declaredEdits);
            warnConnectConflict(feature, declaredEdits);
            warnNestAlone(feature, declaredEdits);
            warnUnclaimedPick(feature, declaredEdits);
            warnUnknownEditOptions(feature, declaredEdits);

            // Only direct-pick edits make nodes editable; plane picks own the cursor.
            const directEdits = activeEdits(feature).filter(e => e.pick === 'direct');
            const editable = directEdits.length > 0;
            // A drag edit whose driver only chooses the row (nearest, sweep) takes the
            // arrow keys on a focused node; the press stays with the plane.
            const keyEdits = activeEdits(feature).filter(e => e.pick !== 'direct' && e.gesture === 'drag'
                && rowTargeted(e) && !e.target && typeof e.targets !== 'function');
            // The cursor the edits imply. Per node only when an edit `grabs` some nodes.
            const perNode = directEdits.some(e => typeof e.grabs === 'function');
            const authored = directEdits.some(e => e.cursor);
            const sharedCursor = perNode ? null : cursorFor(directEdits, feature, chart.scales);
            // A host whose only edit lives on its ports still answers hover (not drag).
            const portHosted = features.some((f) => f.portHost === feature);

            // An `inline` (typed) edit flags nodes `editText` for the renderer's editor.
            const inlineEdit = activeEdits(feature).find(e => e.inline);
            if (inlineEdit) warnNoTextEditor(feature, inlineEdit, renderer);

            // The edited column's current value, so the editor opens with it even
            // on a node that paints no text (a sticker's box).
            const inlineField = inlineEdit
                ? (resolveChannels(inlineEdit.channels, feature.channels || {}, chart.scales, feature)[0] || {}).field
                : null;

            // Tag nodes with their feature and flag editable ones. Inert nodes (no
            // direct-pick edit, or a locked row) get pointerEvents 'none' so they never
            // swallow a drag meant for a node beneath them.
            const tree = feature.table === hierarchyNodes ? treeOf(schemaSpec, chart.tables) : null;
            const carried = tree ? inFlight() : null;
            // A row-wide hover is reported by every mark that draws rows.
            const rowHover = hoverWide() && drawsRows(feature);
            const lifted = tree && carried
                ? new Set(carried.flatMap((i) => [i, ...tree.descendantsOf(i)]))
                : null;
            nodes.forEach((/** @type {any} */ node) => {
                node.featureId = feature.id;
                // A composite's parts share it: the inline editor finds a box's label by it.
                if (feature.glyph) node.glyph = feature.glyph;
                // Each node row paints as one unit, a container beneath what it holds (see paintOrder).
                if (tree && typeof node.index === 'number') {
                    node.stack = tree.paintRank(node.index);
                    // A node that holds others (what `edit.hierarchy.fold` grabs).
                    if (tree.hasChildren(node.index)) node.holds = true;
                    // What is being carried paints above everything it passes over.
                    if (lifted && lifted.has(node.index)) node.raise = true;
                }
                // Chart elements and `clip: false` marks are never clipped.
                if ((feature.views === 'scale' || feature.clip === false) && node.unclipped == null) node.unclipped = true;
                // A link standing for links into a folded node is drawn, not edited.
                const locked = (isLocked && isNodeLocked(node, feature, currentData, isLocked))
                    || !!(proxyRows && typeof node.index === 'number' && proxyRows.has(node.index));
                if (locked) node.locked = true;
                if (editable && !locked) {
                    node.editable = true;
                    // An edit's own cursor, then the node's, then the heuristic.
                    const implied = perNode ? cursorFor(directEdits, feature, chart.scales, node) : sharedCursor;
                    if (authored && implied) node.cursor = implied;
                    else if (!node.cursor) node.cursor = implied || 'default';
                }
                else if (portHosted && !locked && node.pointerEvents == null) node.hoverable = true;
                else if (rowHover && node.index != null && node.pointerEvents == null) node.hoverable = true;
                else if (node.pointerEvents == null) node.pointerEvents = 'none';
                if (!node.editable && !locked && node.index != null && keyEdits.some((e) => grabsNode(e, node))) node.focusable = true;
                if (inlineEdit && !locked) {
                    node.editText = true;
                    if (inlineEdit.multiline) node.multiline = true;
                    if (inlineField != null && node.data) {
                        const current = node.data[inlineField];
                        if (current != null) node.editValue = String(current);
                    }
                }
            });
            built.push({ glyph: feature.glyph, nodes });
        });

        // Ease the nodes of `motion` marks before anything reads or orders them.
        nodeMotion.apply(snapAll);

        // The plot area's own surface (theme.panel), first so it is the floor.
        panelNodes(theme, chart.innerWidth, chart.innerHeight).forEach((/** @type {any} */ node) => scene.add(node));
        paintOrder(built).forEach((/** @type {any} */ node) => scene.add(node));
        // The chart's title block and caption, as background chrome.
        if (spec.title || spec.subtitle || spec.caption) {
            titleNodes(spec, theme, { outerHeight: chart.curH, effectiveMargins: chart.effectiveMargins, maxWidth: titleWidth() })
                .forEach((/** @type {any} */ node) => scene.add(node));
        }
    };

    // GHOST: draw the uncommitted proposal, if any, as inert ghosts of the rows it would
    // change.
    const ghostPass = () => {
        // Build each feature from the proposed rows and add only nodes for changed rows
        // (by identity) plus series chrome (index == null). Ghosts are inert and never
        // written to featureNodes, so picking and guides see committed geometry only.
        if (ui.preview) {
            // Previews are parked per feature id. With exactly one proposal (`sole`),
            // every feature over its table ghosts it; with several, each proposer
            // ghosts its own. A proposal is matched by table, not feature, since an
            // edit can propose rows for another table (connect proposes a link row).
            const proposals = Object.values(ui.preview);
            const sole = proposals.length === 1 ? proposals[0] : null;
            /** @type {{ glyph?: string, nodes: any[] }[]} */
            const ghostBuilt = [];
            for (const feature of features) {
                // Chart elements and chrome draw no rows: no ghost.
                if (!drawsRows(feature)) continue;
                const proposal = ui.preview[feature.id] || sole;
                if (!proposal || proposal.live || proposal.table !== feature.table) continue;
                const proposed = proposal.rows;
                const committed = tableOf(feature);

                // Which rows the proposal changes, by reference identity.
                /** @type {Set<number>} */
                const changedIdx = new Set();
                const n = Math.max(proposed.length, committed.length);
                for (let i = 0; i < n; i++) {
                    if (proposed[i] !== committed[i]) changedIdx.add(i);
                }
                if (!changedIdx.size) continue;

                const ghostNodes = feature.build(proposed, chart.scales, chart.innerWidth, chart.innerHeight, {
                    // Links resolve endpoints against the proposed rows too.
                    tables: { ...chart.tables, [proposal.table]: proposed },
                    schema: schemaSpec,
                    table: feature.table,
                    // A ghost build may draw a FREE end at the pointer.
                    ghost: { pointer: proposal.pointer },
                    nodeBox: nodeBoxRule(),
                    nodePorts: nodePortsRule,
                });
                const hiddenRows = chart.folding ? chart.folding.hidden[feature.table] : null;
                const kept = ghostNodes.filter((/** @type {any} */ node) => {
                    const keep = node.index != null ? changedIdx.has(node.index) && !(hiddenRows && hiddenRows.has(node.index)) : true;
                    if (!keep) return false;
                    node.ghost = true;
                    node.featureId = feature.id;
                    node.editable = false;
                    node.pointerEvents = 'none';
                    applyGhostStyle(node, theme.ghost);
                    return true;
                });
                ghostBuilt.push({ glyph: feature.glyph, nodes: kept });
            }
            paintOrder(ghostBuilt).forEach((/** @type {any} */ node) => scene.add(node));
        }
    };

    // 2g. Look pass - a geometry look redraws the finished scene. It runs last and
    // only on what the renderer is handed: `featureNodes`, which picking, guides and
    // edits read, keep the true geometry.
    const geometryLooks = looks.filter((look) => look.kind === 'geometry' && typeof look.transform === 'function');
    const lookPass = () => {
        for (const look of geometryLooks) {
            scene.children = /** @type {any} */ (look.transform)(scene.children);
        }
    };

    // 3. Coordinator - rebuild the scene graph from current state and render.
    const update = () => {
        measure(); // reflow: pick up the container's current width before drawing
        if (motion) motion.begin();
        scene.clear();
        layoutPass();
        const moved = resolvePass();
        const { planeOnTop, hasWheel, planeCursor } = planeState();
        buildPass();
        ghostPass();
        pointerPass(ctx);
        guidePass(ctx);
        statePass(ctx);
        lookPass();

        renderer.render({
            container,
            scene,
            width: chart.curW,
            height: chart.curH,
            margins: chart.effectiveMargins,
            scales: chart.scales,
            spec,
            planeOnTop,
            planeCursor,
            tracksPointer,
            hasWheel,
            clip: clipNow(),
            responsive: mode,
            overflow,
            focusOutline,
            effects,
            looks,
            theme,
            onEvent: handleEvent
        });
        rendered();
        // Keep drawing until everything eased has arrived.
        if (motion && motion.moving() && !frame) frame = requestFrame(() => { frame = 0; update(); });
        // The other charts draw what this settle wrote; they do not settle it again.
        if (moved) layoutMoved();
    };

    return { container, measure, applyResize, update, stopMotion, followsPointer: nodeMotion.followsPointer };
}
