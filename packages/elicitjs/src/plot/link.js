// @ts-check
// link.js — an edge of a network: one row of the links table, drawn between the
// two nodes it names. A mark because its geometry comes from a join with another
// table.
//
//   plot.link()                              // the whole thing, on a standard network
//   plot.link({ channels: { stroke: { field: 'weight' } } })
//   plot.link({ curve: 'step', arrow: true })
//   plot.link({ channels: { curve: { field: 'kind' } } })   // per-row connector style
//
// Defaults come from the schema: the links table (by role), its `ref` columns, the
// node table's `key` and x/y. Per row it emits a transparent hit path (first, so
// it sits beneath the paint), the visible path, its end markers and an optional
// label. A row whose source or target names no node draws nothing. `curve`,
// `arrow`, the markers, sides, offsets and `dock` are read raw per row.
//
// A build runs in passes over the whole table:
//   read     each row's nodes, curve, markers and ends
//   ends     every anchor at once, on the node outlines (linkEnds.js, linkDock.js),
//            spread where ends share a side
//   routes   every routed row at once (linkRoutes.js), legs on one line spread apart
//   shapes   each connector (linkGeometry.js) and its markers (linkMarkers.js)
//   labels   every label at once, clear of nodes, markers and each other (linkLabels.js)
//   paint
// Node boxes come from `context.nodeBox`, port sides from port.js. Endpoint
// handles appear only where an edit writes that end.

import { treeOf } from '../core/hierarchy.js';
import {
    encodeChannel, resolveStyle, normalizeMarkOptions, themeOf, markDefaults, resolveHandles, markCommon, rawChannel,} from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { textNodeAt } from './text.js';
import { textBox } from '../core/measure.js';
import { LINK_SHAPES, LINK_CURVES, LINK_SIDES } from './linkGeometry.js';
import { loopSides, boxBounds } from './linkRouter.js';
import { routeLinks } from './linkRoutes.js';
import { placeLabels } from './linkLabels.js';
import { markerShape, placeMarker, markerNodes, LINK_MARKER_NAMES } from './linkMarkers.js';
import { dockSide, screenBox, MAX_OFFSET } from './linkDock.js';
import { resolveLinkEnds, DEFAULT_GAP } from './linkEnds.js';
import { portSidesFor } from './port.js';
import { nodeChannelsOf, nodeBoxesOf } from './nodeBox.js';
import { HIT_WIDTH, trimPolyline } from './hitpath.js';
import { isDirected, linksIn } from '../core/schema.js';
import { resolveFormat } from '../core/format.js';
import { warn } from '../core/dev.js';
import { clamp } from '../core/util.js';

// Apex offset (fraction of the chord) between adjacent links of one pair under `curvature: 'auto'`.
const AUTO_SPREAD = 0.16;
// The most `"auto"` will bow a labelled sibling to clear its neighbour's label.
const MAX_AUTO_BOW = 0.9;

// How far a self-loop reaches from its node, in px, when the spec names no size.
const LOOP_RADIUS = 22;

// Half-extent, in px, assumed for a node with no declared box.
const DEFAULT_EXTENT = 12;
// Counts link marks made, for a warning key of each one's own.
let linkMarks = 0;

// Default corner rounding of a routed connector, in px.
const CORNER_RADIUS = 8;

// Default marker size, in px.
const ARROW_SIZE = 8;

// A routed link's shortest first and last leg, in px, and the room kept past a
// marker the line runs under (a crow's foot), so it ends before the first turn.
const STUB = 16;
const STUB_CLEAR = 4;

// Size of the inline editor box (`node.editBox`), centred on the label's midpoint.
const EDITOR_WIDTH = 140;
const EDITOR_PADDING = 10;

// Paint for the line that must not reach the label. `fill` colours the label.
const LABEL_EXCLUDES = ['stroke', 'strokeWidth', 'strokeOpacity'];

// The label's optional backing plate (`labelBackground`). `true` uses `backdropOf`.
const LABEL_BACKGROUND = '#ffffff';

/**
 * The colour under a link: the chart's backdrop, else the handle halo (a theme
 * sets it to its page on a transparent chart), else white. A plate and a hollow
 * marker are filled with it.
 * @param {any} theme
 */
const backdropOf = (theme) => theme.background || theme.handleStroke || LABEL_BACKGROUND;
const LABEL_PADDING = 3;
const LABEL_RADIUS = 3;
const LABEL_OPACITY = 0.9;

/**
 * Resolve the join from the schema: the links table this mark draws, its two
 * ends and the nodes they name. Per build, since only the engine knows it.
 * @param {import('../types').MarkBuildContext | undefined} context
 * @param {string} table this mark's table name
 * @returns {any | null}
 */
function resolveJoin(context, table) {
    if (!context || !context.schema) return null;
    const spec = context.schema;
    const links = linksIn(spec, table);
    if (!links || !spec.tables[links.nodes]) return null;
    return {
        rows: (context.tables && context.tables[links.nodes]) || [],
        nodesName: links.nodes,
        sourceField: links.source,
        targetField: links.target,
        // The node table's `key: true` field.
        keyField: links.key,
    };
}

/**
 * A pinned edge, or null (also for `'auto'`) for an end that slides along the box
 * toward the other node.
 * @param {any} value @param {string} which the option's name, for the message
 * @returns {string | null}
 */
function resolveSide(value, which) {
    if (value === undefined || value === null || value === 'auto') return null;
    const v = String(value);
    if (LINK_SIDES.includes(v)) return v;
    warn(
        'invalid-value', `link:side:${v}`,
        `link() got ${which}: ${JSON.stringify(value)}, which is not an edge. Use ` +
        `${LINK_SIDES.map((s) => `"${s}"`).join(', ')}, or null to let the end slide ` +
        `along the box toward the other node. Sliding.`
    );
    return null;
}

/**
 * Where along its side an end sits, as a clockwise fraction of the side from its
 * midpoint, or null when none is given (the end takes a slot). Clamped to the
 * corner; the node's outline clamps it further.
 * @param {any} value @param {string} which the option's name, for the message
 * @returns {number | null}
 */
function resolveOffset(value, which) {
    if (value === undefined || value === null) return null;
    const v = +value;
    if (!Number.isFinite(v)) {
        warn(
            'invalid-value', `link:offset:${which}`,
            `link() got ${which}: ${JSON.stringify(value)}, which is not a number. It is a ` +
            `fraction of the side from its midpoint, between ${-MAX_OFFSET} and ${MAX_OFFSET}. ` +
            `Spreading it with the other ends on that side instead.`
        );
        return null;
    }
    return clamp(v, -MAX_OFFSET, MAX_OFFSET);
}

const DOCKS = ['auto', 'side', 'slide'];

/**
 * How an unpinned end meets its node: `'side'` or `'slide'`. `'auto'` is the
 * shape's own choice (`dock` on its LINK_SHAPES row, else slide).
 * @param {any} value @param {{ dock?: string }} entry the row's shape
 * @returns {'side' | 'slide'}
 */
function resolveDock(value, entry) {
    let v = value == null ? 'auto' : String(value);
    if (!DOCKS.includes(v)) {
        warn(
            'invalid-value', `link:dock:${v}`,
            `link() got dock: ${JSON.stringify(value)}. Use "auto", "side" (on the side facing the ` +
            `other node) or "slide" (where the line toward the other end leaves the node). Using "auto".`
        );
        v = 'auto';
    }
    if (v === 'auto') v = entry.dock === 'side' ? 'side' : 'slide';
    return /** @type {'side' | 'slide'} */ (v);
}

/**
 * The space kept between links, in px: a number of 0 or more.
 * @param {any} value
 * @returns {number}
 */
function resolveGap(value) {
    const v = +value;
    if (Number.isFinite(v) && v >= 0) return v;
    warn(
        'invalid-value', 'link:gap',
        `link() got gap: ${JSON.stringify(value)}. It is the space kept between links where ` +
        `they share a side, in px: 0 or more. Using ${DEFAULT_GAP}.`, { at: 'gap' }
    );
    return DEFAULT_GAP;
}

/**
 * Which ends carry an arrowhead. `'auto'` means the target end when the links
 * table declares `directed: true`, else none.
 * @param {any} value
 * @param {boolean | undefined} directed
 * @returns {{ source: boolean, target: boolean }}
 */
function resolveArrow(value, directed) {
    let v = value;
    if (v === undefined || v === null || v === 'auto') v = directed === true ? 'target' : 'none';
    else if (v === true) v = 'target';
    else if (v === false) v = 'none';

    switch (v) {
        case 'none': return { source: false, target: false };
        case 'target': return { source: false, target: true };
        case 'source': return { source: true, target: false };
        case 'both': return { source: true, target: true };
        default:
            warn(
                'invalid-value', `link:arrow:${v}`,
                `link() got arrow: ${JSON.stringify(v)}, which it doesn't know. Use ` +
                `"none", "target", "source", "both", or "auto" (the target end when the ` +
                `links table declares directed: true). Drawing no arrowhead.`
            );
            return { source: false, target: false };
    }
}

/**
 * The marker an end carries (`sourceArrow` / `targetArrow`), in its local frame. An
 * unknown name warns and draws the triangle.
 * @param {any} value @param {string} which the option's name, for the message
 * @param {number} size @param {number} strokeWidth
 * @returns {import('./linkMarkers.js').Marker}
 */
function resolveMarker(value, which, size, strokeWidth) {
    const name = value == null ? 'triangle' : String(value);
    const m = markerShape(name, size, strokeWidth);
    if (m) return m;
    warn(
        'invalid-value', `link:${which}:${name}`,
        `link() got ${which}: ${JSON.stringify(value)}, which is not a marker. Use one of ` +
        `${LINK_MARKER_NAMES.map((n) => `"${n}"`).join(', ')}. Drawing a triangle.`, { at: which }
    );
    return /** @type {import('./linkMarkers.js').Marker} */ (markerShape('triangle', size, strokeWidth));
}

/**
 * The marker size, in px: a positive number.
 * @param {any} value
 * @returns {number}
 */
function resolveArrowSize(value) {
    const v = +value;
    if (Number.isFinite(v) && v > 0) return v;
    warn(
        'invalid-value', 'link:arrowSize',
        `link() got arrowSize: ${JSON.stringify(value)}. It is the marker's size in px, a number above 0. ` +
        `Using ${ARROW_SIZE}.`, { at: 'arrowSize' }
    );
    return ARROW_SIZE;
}

// Room a label keeps from a marker along its line, beyond the usual pad, so a
// plate never touches a crow's foot. Sideways it keeps only the pad.
const MARKER_ROOM = 4;

/**
 * The upright box around a placed marker, grown MARKER_ROOM along its line, for labels to keep off.
 * @param {import('./linkMarkers.js').Marker} m @param {number} id
 * @param {{ x: number, y: number }} dir the marker's direction
 * @returns {import('./linkRoutes.js').RouteBox}
 */
function boundsOf(m, id, dir) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const part of m.parts) {
        for (const [x, y] of part.points) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    return { id, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2 + MARKER_ROOM * Math.abs(dir.x), hh: (y1 - y0) / 2 + MARKER_ROOM * Math.abs(dir.y) };
}

/**
 * How far each row bows, so links sharing a pair of nodes don't overlap. A pass
 * over the whole table. Directed: each link bows to the same side of its own
 * direction, so a reciprocal pair lands on opposite sides. Undirected: the group
 * fans symmetrically about one shared direction, whichever way each row runs. A
 * lone link stays straight.
 * @param {any[]} rows @param {string} sourceField @param {string} targetField
 * @param {boolean | undefined} directed @param {number} spread
 * @returns {number[]} one signed bow per row, aligned by index
 */
function separationBows(rows, sourceField, targetField, directed, spread) {
    /** @type {Map<string, number[]>} */
    const pairs = new Map();
    /** @type {Map<string, number>} */
    const seen = new Map();

    const pairKey = (/** @type {any} */ d) => {
        const a = String(d[sourceField]);
        const b = String(d[targetField]);
        return a < b ? `${a}\0${b}` : `${b}\0${a}`;
    };

    rows.forEach((d, i) => {
        if (!d) return;
        const key = pairKey(d);
        const group = pairs.get(key);
        if (group) group.push(i); else pairs.set(key, [i]);
    });

    /** @type {number[]} */
    const bows = new Array(rows.length).fill(0);
    for (const members of pairs.values()) {
        if (members.length < 2) continue;
        members.forEach((i, k) => {
            const d = rows[i];
            if (directed) {
                // Rank within this row's own direction.
                const orient = `${d[sourceField]}\0${d[targetField]}`;
                const n = seen.get(orient) || 0;
                seen.set(orient, n + 1);
                bows[i] = spread * (n + 1);
            } else {
                // Symmetric fan: …, -1.5, -0.5, +0.5, +1.5, … times the spread.
                // A bow is to one side of the row's own direction, so a row that
                // runs the other way flips it to keep its place in the fan.
                const reversed = String(d[sourceField]) > String(d[targetField]);
                bows[i] = (reversed ? -1 : 1) * spread * ((2 * k - (members.length - 1)) / 2);
            }
        });
    }
    return bows;
}

/**
 * Each self-loop's rank among the loops on its node (0, 1, …), or -1 for a non-loop,
 * so several loops on one node take different edges, then nest.
 * @param {any[]} rows @param {string} sourceField @param {string} targetField
 * @returns {number[]}
 */
function loopRanks(rows, sourceField, targetField) {
    /** @type {Map<string, number>} */
    const count = new Map();
    return rows.map((d) => {
        if (!d || d[sourceField] == null || d[sourceField] !== d[targetField]) return -1;
        const key = String(d[sourceField]);
        const n = count.get(key) || 0;
        count.set(key, n + 1);
        return n;
    });
}

/**
 * The directions of a route's legs, one letter each (R, L, D, U): what a route's
 * form is, so a Z turning into an L is a change of form (core/motion.js morphs it).
 * @param {[number, number][]} route @returns {string}
 */
function legsOf(route) {
    let out = '';
    for (let i = 1; i < route.length; i++) {
        const dx = route[i][0] - route[i - 1][0], dy = route[i][1] - route[i - 1][1];
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
        const c = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U');
        if (out[out.length - 1] !== c) out += c;
    }
    return out;
}

/**
 * How an end meets its node, for a route's form: the side it sits on, `slide`
 * (it moves smoothly round the outline), or `free` (the pointer).
 * @param {import('./linkEnds.js').EndAnchor} end @param {boolean} free @returns {string}
 */
const endForm = (end, free) => (free ? 'free' : end.slides ? 'slide' : end.side);

/**
 * link — one row of the links table drawn between the nodes it references.
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function link(options = {}) {
    const opts = normalizeMarkOptions(options, {
        mark: 'link',
        allow: MARK_OPTIONS.link,
    });
    const {
        channels: given = {}, edits, table,
        curve = 'line', curvature = 'auto', spread = AUTO_SPREAD,
        arrow = 'auto', sourceArrow = 'triangle', targetArrow = 'triangle',
        arrowSize = ARROW_SIZE, loopRadius = LOOP_RADIUS,
        inset = 0, sourceInset, targetInset, format: formatOpt,
        cornerRadius = CORNER_RADIUS,
        sourceSide = 'auto', targetSide = 'auto',
        sourceOffset, targetOffset, dock = 'auto', gap = DEFAULT_GAP,
        labelBackground = true, labelPadding = LABEL_PADDING,
        labelRadius = LABEL_RADIUS, labelOpacity = LABEL_OPACITY,
    } = opts;

    const format = resolveFormat(formatOpt);
    const spacing = resolveGap(gap);
    const channels = { ...given };
    // The schema names a link's ends; a channel here only carries an edit.
    for (const end of ['source', 'target']) {
        if (!channels[end] || channels[end].field == null) continue;
        warn(
            'ignored-channel', `link:${end}:field`,
            `link(): the \`${end}\` channel names a field ("${channels[end].field}"), but the schema says which ` +
            `column is each end of a link (type: "source" / "target", or "parent" / "child" in a tree). The field is ignored.`,
            { at: `channels.${end}.field` }
        );
        const { field: _field, ...rest } = channels[end];
        channels[end] = rest;
    }
    // An end gets a handle when an edit writes its column (on the channel, or a
    // mark-level edit naming it, like `edit.network.rewire()`).
    /** @param {string} name */
    const endEdited = (name) => !!(channels[name] && channels[name].edit)
        || (Array.isArray(edits) && edits.some((e) => e && Array.isArray(e.channels) && e.channels.includes(name)));
    /** @type {Record<string, boolean>} */
    const handleEdits = { source: endEdited('source'), target: endEdited('target') };

    // The key of this mark's "no mark draws the nodes" warning, so each link mark says it once.
    const nodesKey = `link:nodes:${++linkMarks}`;

    // What the last build found, so the next one searches, places and shapes only the
    // links whose own geometry or surroundings changed. A ghost build keeps its own.
    const newMemo = () => ({
        /** @type {import('./linkRoutes.js').RouteMemo} */ routes: {},
        /** @type {import('./linkLabels.js').LabelMemo} */ labels: {},
        /** @type {{ from: any[], shape: import('./linkGeometry.js').LinkShape | null }[]} */ shapes: [],
    });
    const drawnMemo = newMemo();
    const ghostMemo = newMemo();

    return {
        ...markCommon(opts),
        type: 'link',
        channels,
        // Explicit name wins; otherwise the table filling the `links` role.
        table,
        tableRole: 'links',
        // Declares the capability the `network`-scoped edits check for.
        supportsNetwork: true,
        // Every channel read through `rawChannel` (no scale) must be listed here.
        rawChannels: [
            'sourceSide', 'targetSide',
            'sourceOffset', 'targetOffset', 'dock', 'curve', 'arrow',
            'sourceArrow', 'targetArrow', 'arrowSize', 'fontSize',
        ],
        // A link only spans, so it leaves the discrete scale to others (like rule).
        discreteScale: undefined,

        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @param {import('../types').MarkBuildContext} [context]
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height, context) => {
            // Several links tables and none named: the engine has said so.
            if (context && context.schema && context.table == null) return [];
            const memo = context && context.ghost ? ghostMemo : drawnMemo;
            const join = resolveJoin(context, context ? context.table : '');
            if (!join) {
                warn(
                    'structure-mismatch', 'link:structure',
                    'link() draws a links table: declare schema: { structure: "network", ' +
                    'tables: { nodes: {…}, links: { source: { type: "source" }, target: { type: "target" } } } }, ' +
                    'and name the table with `table` when the mark is to draw another.'
                );
                return [];
            }
            if (!join.keyField) {
                warn(
                    'schema-incomplete', 'link:key',
                    'link() cannot find the column that identifies a node. Mark one in the node ' +
                    'table with `key: true` (e.g. id: { type: "categorical", key: true }). ' +
                    'No links are drawn until it can.'
                );
                return [];
            }

            const spec = /** @type {any} */ (context).schema;
            const nodesTable = spec.tables[join.nodesName];
            const nodeChannels = nodeChannelsOf(channels, nodesTable);
            const theme = themeOf(scales);
            const defaults = markDefaults(scales, 'link', { stroke: theme.ink, fill: 'none' });
            const handle = resolveHandles(scales, opts);
            const startInset = sourceInset != null ? sourceInset : inset;
            const endInset = targetInset != null ? targetInset : inset;
            // The node mark's `nodeBox` rule, handed over by the engine.
            const rule = (context && context.nodeBox) || null;
            // The node mark's `ports` rule: an end on a node with ports meets it at one.
            const portsRule = (context && context.nodePorts) || null;
            // Fallback box size with no rule; `inset` doubles as the half-extent.
            const extent = (inset || DEFAULT_EXTENT) * 2;

            const directed = isDirected(spec, /** @type {any} */ (context).table);
            // `curvature: 'auto'` bows per row; a number applies to every link.
            const autoBows = curvature === 'auto'
                ? separationBows(currentData, join.sourceField, join.targetField, directed, spread)
                : null;
            const loopRank = loopRanks(currentData, join.sourceField, join.targetField);

            // The label's channels: the stroke family describes the connector and is
            // dropped, so the label isn't outlined. `fill` colours the label.
            const labelChannels = channels.text ? { ...channels } : null;
            if (labelChannels) {
                for (const key of LABEL_EXCLUDES) delete labelChannels[key];
            }
            // `true` means the chart's own background.
            const labelPlate = labelChannels && labelBackground
                ? (labelBackground === true ? backdropOf(theme) : String(labelBackground))
                : null;

            // Identity -> node row, once per build rather than once per link.
            /** @type {Map<any, { row: any, index: number }>} */
            const byKey = new Map();
            join.rows.forEach((/** @type {any} */ row, /** @type {number} */ i) => {
                const k = row ? row[join.keyField] : undefined;
                if (k !== undefined && k !== null && !byKey.has(k)) byKey.set(k, { row, index: i });
            });

            // Every node's box, built lazily once per build. `declared[i]`: the node
            // mark drew row i (the others get a guessed box about their position).
            /** @type {(import('./linkRouter.js').LinkBox | null)[] | null} */
            let boxes = null;
            /** @type {boolean[]} */
            const declared = [];
            const recording = rule
                ? (/** @type {any} */ row, /** @type {number} */ i, /** @type {any[]} */ rows) => {
                    const box = rule(row, i, rows);
                    declared[i] = !!box && [box.cx, box.cy, box.hw, box.hh].every(Number.isFinite);
                    return box;
                }
                : null;
            const nodeBoxes = () => {
                if (!boxes) {
                    boxes = nodeBoxesOf(scales, channels, nodesTable, join.rows, recording, extent, extent, width, height);
                }
                return boxes;
            };
            // Only a declared box makes a chord end or a loop dock at the box. A row
            // no node mark takes (`where`) has a guessed box, as with no node mark.
            const sized = (/** @type {number} */ i) => !!rule && (nodeBoxes(), declared[i]);

            // No node mark and no position for any node: every end would fall at the
            // plot's middle. Say what is missing instead of drawing on one point.
            const unplaced = !rule && join.rows.length > 0 && !join.rows.some((/** @type {any} */ row, /** @type {number} */ i) => row && (
                Number.isFinite(encodeChannel(scales, nodeChannels, 'x', row, NaN, i, join.rows))
                || Number.isFinite(encodeChannel(scales, nodeChannels, 'y', row, NaN, i, join.rows))));
            if (unplaced) {
                warn(
                    'missing-option', nodesKey,
                    `link() joins its links to the "${join.nodesName}" table, but no mark draws that table, ` +
                    'so no node has a place and every link falls on one point.',
                    { hint: `Add a mark that draws the "${join.nodesName}" table, such as plot.point() with x and y channels.` }
                );
            }
            // A node's box as routes and labels see it: upright, the space it takes.
            /** @param {number} i @returns {import('./linkRoutes.js').RouteBox | null} */
            const spaceOf = (i) => {
                const box = nodeBoxes()[i];
                if (!box || (rule && !declared[i])) return null;
                const u = boxBounds(box);
                return { id: i, cx: u.cx, cy: u.cy, hw: u.hw, hh: u.hh };
            };

            // The free end of a link being drawn or rewired, in a ghost build.
            const pointer = context && context.ghost && context.ghost.pointer
                ? context.ghost.pointer
                : null;

            // The sides an end may use on a node with ports (port.js decides), or null.
            /** @param {{ row: any, index: number } | undefined} node @param {'source' | 'target'} end */
            const portSides = (node, end) => {
                const sides = portsRule && node ? portSidesFor(portsRule(node.row, node.index, join.rows), end) : null;
                return sides && sides.length ? sides : null;
            };

            // Where a route starts: the anchor backed off its outline by the end's gap,
            // along the side's normal. A free end (the pointer) leaves any way.
            /** @param {import('./linkEnds.js').EndAnchor} p @param {number} gap @param {boolean} free
             *  @returns {import('./linkRoutes.js').RouteAnchor} */
            const routeEnd = (p, gap, free) => (free
                ? { x: p.x, y: p.y, side: null }
                : {
                    x: p.x + p.normal.x * gap, y: p.y + p.normal.y * gap,
                    side: /** @type {any} */ (p.side), slack: p.slack || null,
                });

            /**
             * Route every routed row of the table in one pass. The boxes are the top-level
             * nodes plus the contents of each container a link enters, so a link may cross
             * only its own nodes' containers, and a container nobody enters costs one box.
             * @param {any[]} reads @param {(import('./linkEnds.js').LinkEnds | null)[]} ends
             * @returns {([number, number][] | null)[]}
             */
            const routeTable = (reads, ends) => {
                /** @type {([number, number][] | null)[]} */
                const routes = reads.map(() => null);
                const tree = treeOf(spec, /** @type {any} */ (context).tables);
                /** @type {number[]} */
                const rows = [];
                /** @type {import('./linkRoutes.js').RouteRequest[]} */
                const requests = [];
                let reach = 0;
                reads.forEach((r, index) => {
                    const e = ends[index];
                    if (!r || r.selfLoop || !r.entry.routed || !e) return;
                    // Concentric boxes have no side facing anything.
                    if (r.from && r.to && r.sourceBox.cx === r.targetBox.cx && r.sourceBox.cy === r.targetBox.cy) return;
                    /** @type {number[]} */
                    const through = [];
                    for (const node of [r.from, r.to]) {
                        if (!node) continue;
                        through.push(node.index);
                        for (const up of tree.ancestorsOf(node.index)) through.push(up);
                    }
                    // A marker the line runs under (a crow's foot) needs a first leg as long as it.
                    for (const m of [r.sourceMarker, r.targetMarker]) if (m) reach = Math.max(reach, m.reach - m.inset);
                    rows.push(index);
                    requests.push({
                        a: routeEnd(e.a, r.startGap, !r.from), b: routeEnd(e.b, r.endGap, !r.to),
                        through, sourceGap: r.startGap, targetGap: r.endGap, key: String(index),
                    });
                });
                if (!requests.length) return routes;
                // A container: a row that holds others, or an empty one that may.
                const mayHold = (context && /** @type {any} */ (context).contains) || null;
                const isContainer = (/** @type {number} */ i) => tree.hasChildren(i)
                    || !!(mayHold && mayHold(join.rows[i], i, join.rows));
                /** @type {import('./linkRoutes.js').RouteBox[]} */
                const obstacles = [];
                /** @type {Set<number>} */
                const seen = new Set();
                const add = (/** @type {number} */ i) => {
                    if (seen.has(i)) return;
                    seen.add(i);
                    const box = spaceOf(i);
                    if (box) obstacles.push(isContainer(i) ? { ...box, holds: true } : box);
                };
                // Every row: a link may cross a container that holds neither of its ends
                // where no way round costs less, and still keeps off what it holds.
                const addTree = (/** @type {number} */ i) => {
                    add(i);
                    for (const k of tree.childrenOf(i)) addTree(k);
                };
                join.rows.forEach((/** @type {any} */ _, /** @type {number} */ i) => { if (tree.parentOf(i) == null) addTree(i); });
                const found = routeLinks(requests, obstacles, {
                    gap: spacing, stub: Math.max(STUB, Math.ceil(reach) + STUB_CLEAR),
                    bounds: width > 0 && height > 0 ? { x0: 0, y0: 0, x1: width, y1: height } : null,
                }, memo.routes);
                found.forEach((route, k) => {
                    if (!route) return;
                    if (route.capped) {
                        warn(
                            'degraded-drawing', 'link:route:capped',
                            'link() with curve: "orthogonal": a route met more nodes in its way than its search takes in, ' +
                            'so it may run through one. Move the nodes apart, or use a chord curve ("line", "bezier", …).'
                        );
                    }
                    routes[rows[k]] = route.points;
                });
                return routes;
            };

            /**
             * Place every label of the table at once (`placeLabels`): on its link's best
             * straight run, clear of the nodes, the markers, the other labels and, where it
             * can, the other links' lines. A label with no room clear sits at its link's middle.
             * @param {({ shape: import('./linkGeometry.js').LinkShape } | null)[]} shapes
             * @param {import('./linkRoutes.js').RouteBox[]} markers
             */
            const placeTable = (shapes, markers) => {
                /** @type {({ node: any, plate: any, at: { x: number, y: number } | null } | null)[]} */
                const labels = shapes.map(() => null);
                if (!labelChannels) return labels;
                /** @type {[number, number][][]} */
                const paths = [];
                /** @type {{ w: number, h: number }[]} */
                const sizes = [];
                /** @type {{ index: number, node: any, cx: number, cy: number, ox: number, oy: number }[]} */
                const pending = [];
                shapes.forEach((built, index) => {
                    if (!built) return;
                    const { shape } = built;
                    const node = textNodeAt(scales, labelChannels, currentData[index], index, 0, 0, { format, data: currentData });
                    if (node.text === '' || node.text == null) {
                        Object.assign(node, { x: (node.x || 0) + shape.mid.x, y: (node.y || 0) + shape.mid.y });
                        labels[index] = { node, plate: null, at: null };
                        return;
                    }
                    const ox = node.x || 0;
                    const oy = node.y || 0;
                    const box = textBox(node);
                    const pad = labelPlate ? labelPadding : 0;
                    paths.push(shape.labelPath || shape.points || shape.hit || [[shape.mid.x, shape.mid.y]]);
                    sizes.push({ w: box.width + pad * 2, h: box.height + pad * 2 });
                    // The text's centre from its anchor, leaving out dx/dy.
                    pending.push({ index, node, cx: box.x + box.width / 2 - ox, cy: box.y + box.height / 2 - oy, ox, oy });
                });
                if (!pending.length) return labels;
                /** @type {import('./linkRoutes.js').RouteBox[]} */
                const avoid = [...markers];
                join.rows.forEach((/** @type {any} */ _, /** @type {number} */ i) => {
                    const box = spaceOf(i);
                    if (box) avoid.push(box);
                });
                const placed = placeLabels(paths, sizes, avoid, {}, memo.labels);
                pending.forEach(({ index, node, cx, cy, ox, oy }, k) => {
                    const at = placed[k] || /** @type {any} */ (shapes[index]).shape.mid;
                    node.x = at.x - cx + ox;
                    node.y = at.y - cy + oy;
                    /** @type {any} */
                    let plate = null;
                    if (labelPlate) {
                        // Under the label, sized by measurement.
                        const b = textBox(node);
                        plate = {
                            type: 'rect',
                            x: b.x - labelPadding,
                            y: b.y - labelPadding,
                            width: b.width + labelPadding * 2,
                            height: b.height + labelPadding * 2,
                            rx: labelRadius,
                            fill: labelPlate,
                            fillOpacity: labelOpacity,
                            stroke: 'none',
                            ...(node.angle ? { angle: node.angle } : {}),
                        };
                    }
                    labels[index] = { node, plate, at: { x: at.x, y: at.y } };
                });
                return labels;
            };

            // The rows that carry a marker at each end, to say when `sourceArrow` / `targetArrow` draw nothing.
            const markerUsed = { source: false, target: false };

            // ── (a) Read each row: its nodes, boxes, curve, markers and how each end meets its node.
            const reads = currentData.map((d, index) => {
                const from = byKey.get(d ? d[join.sourceField] : undefined);
                const to = byKey.get(d ? d[join.targetField] : undefined);
                // A reference naming no node draws nothing, except in a ghost build,
                // where one unresolved end is the pointer (a link being drawn or rewired).
                const freeFrom = !from && to && pointer ? pointer : null;
                const freeTo = !to && from && pointer ? pointer : null;
                const free = freeFrom || freeTo;
                if ((!from && !freeFrom) || (!to && !freeTo)) return null;

                // Endpoints: the node's box centre, else encodeChannel on the node row.
                const fromBox = rule && from ? nodeBoxes()[from.index] : null;
                const toBox = rule && to ? nodeBoxes()[to.index] : null;
                const x1 = fromBox ? fromBox.cx
                    : from ? encodeChannel(scales, nodeChannels, 'x', from.row, width / 2, from.index, join.rows)
                        : /** @type {{x:number,y:number}} */ (freeFrom).x;
                const y1 = fromBox ? fromBox.cy
                    : from ? encodeChannel(scales, nodeChannels, 'y', from.row, height / 2, from.index, join.rows)
                        : /** @type {{x:number,y:number}} */ (freeFrom).y;
                const x2 = toBox ? toBox.cx
                    : to ? encodeChannel(scales, nodeChannels, 'x', to.row, width / 2, to.index, join.rows)
                        : /** @type {{x:number,y:number}} */ (freeTo).x;
                const y2 = toBox ? toBox.cy
                    : to ? encodeChannel(scales, nodeChannels, 'y', to.row, height / 2, to.index, join.rows)
                        : /** @type {{x:number,y:number}} */ (freeTo).y;

                const selfLoop = !!to && !!from && from.index === to.index;
                const arrows = resolveArrow(
                    rawChannel(channels, 'arrow', d, arrow, index, currentData), directed
                );
                const bow = autoBows ? autoBows[index] : +curvature || 0;
                const style = resolveStyle(scales, channels, d, defaults, index, currentData);
                const strokeWidth = Number.isFinite(+style.strokeWidth) ? +style.strokeWidth : 1;

                // The marker at each end that carries one, in its local frame.
                const size = arrows.source || arrows.target
                    ? resolveArrowSize(rawChannel(channels, 'arrowSize', d, arrowSize, index, currentData))
                    : 0;
                const sourceMarker = arrows.source
                    ? resolveMarker(rawChannel(channels, 'sourceArrow', d, sourceArrow, index, currentData), 'sourceArrow', size, strokeWidth)
                    : null;
                const targetMarker = arrows.target
                    ? resolveMarker(rawChannel(channels, 'targetArrow', d, targetArrow, index, currentData), 'targetArrow', size, strokeWidth)
                    : null;
                if (sourceMarker) markerUsed.source = true;
                if (targetMarker) markerUsed.target = true;

                // A row referencing one node twice is always a loop.
                let kind = selfLoop
                    ? 'loop'
                    : String(rawChannel(channels, 'curve', d, curve, index, currentData));
                if (kind === 'loop' && !selfLoop) {
                    // A loop is drawn for a link from a node to itself, never asked for.
                    warn(
                        'invalid-value', 'link:curve:loop',
                        'link() got curve: "loop" on a link between two different nodes. A loop is what a link ' +
                        'from a node to itself draws; it is not a curve to choose. Use one of ' +
                        `${LINK_CURVES.map((c) => `"${c}"`).join(', ')}. Drawing a straight line.`
                    );
                    kind = 'line';
                } else if (!LINK_SHAPES[kind]) {
                    warn(
                        'invalid-value', `link:curve:${kind}`,
                        `link() got curve: "${kind}", which it doesn't know. Use one of ` +
                        `${LINK_CURVES.map((c) => `"${c}"`).join(', ')}. Drawing a straight line.`
                    );
                    kind = 'line';
                }
                // A straight line cannot bow, so a bowed line becomes an arc.
                if (kind === 'line' && bow) kind = 'arc';
                const entry = LINK_SHAPES[kind];
                // A route on the screen's axes ('box' anchors) docks on what a node takes on screen.
                const boxKind = entry.anchors === 'box';

                // Where each end meets its node: a pinned side, an offset, and how an unpinned end docks.
                const sourceSideOf = resolveSide(rawChannel(channels, 'sourceSide', d, sourceSide, index, currentData), 'sourceSide');
                const targetSideOf = resolveSide(rawChannel(channels, 'targetSide', d, targetSide, index, currentData), 'targetSide');
                const sourceOffsetOf = resolveOffset(rawChannel(channels, 'sourceOffset', d, sourceOffset, index, currentData), 'sourceOffset');
                const targetOffsetOf = resolveOffset(rawChannel(channels, 'targetOffset', d, targetOffset, index, currentData), 'targetOffset');
                const docking = resolveDock(rawChannel(channels, 'dock', d, dock, index, currentData), entry);
                const sourcePorts = portSides(from, 'source');
                const targetPorts = portSides(to, 'target');

                // A node's box, or a fallback box about its endpoint. Without a declared
                // box a chord end meets the node's centre, unless a side is named.
                /** @param {any} node @param {number} cx @param {number} cy @param {boolean} placed */
                const boxOf = (node, cx, cy, placed) => {
                    if (!node) return { cx, cy, hw: 0, hh: 0 };
                    const box = nodeBoxes()[node.index] || { cx, cy, hw: extent / 2, hh: extent / 2 };
                    if (!sized(node.index) && !boxKind && !placed) return { cx, cy, hw: 0, hh: 0 };
                    return boxKind ? screenBox(box) : box;
                };
                const sourceBox = boxOf(from, x1, y1, !!(sourceSideOf || sourcePorts));
                const targetBox = boxOf(to, x2, y2, !!(targetSideOf || targetPorts));
                if (boxKind && !selfLoop) {
                    const turned = (/** @type {any} */ node, /** @type {any} */ side, /** @type {any} */ ports) =>
                        node && (side || ports) && nodeBoxes()[node.index] && /** @type {any} */ (nodeBoxes()[node.index]).angle;
                    if (turned(from, sourceSideOf, sourcePorts) || turned(to, targetSideOf, targetPorts)) {
                        warn('degraded-drawing', `link:${kind}:angle`, `link() with curve: "${kind}" routes on the screen's axes, so a side or port on a turned node is taken as the side of the space it takes on screen, not the node's own edge. Use a chord curve ("line", "bezier", …) to leave by the turned sides.`);
                    }
                }

                // Each end's clearance: `inset` (none at a port) plus how far its marker stops the line.
                const startGap = (sourcePorts ? 0 : startInset) + (sourceMarker ? sourceMarker.inset : 0);
                const endGap = (targetPorts ? 0 : endInset) + (targetMarker ? targetMarker.inset : 0);
                // With no space kept between links, an orthogonal pair splays by its bow.
                const nudge = boxKind && !spacing ? bow : 0;
                return {
                    d, index, from, to, free, selfLoop, bow, kind, entry, boxKind, style, strokeWidth,
                    sourceMarker, targetMarker,
                    x1, y1, x2, y2, sourceBox, targetBox, startGap, endGap, sourcePorts, targetPorts,
                    sourceSide: sourceSideOf, targetSide: targetSideOf,
                    /** @type {import('./linkEnds.js').LinkInput} */
                    ends: {
                        source: {
                            box: sourceBox, node: from ? from.index : null, side: sourceSideOf,
                            offset: sourceOffsetOf, ports: sourcePorts, dock: from ? docking : 'slide', nudge,
                        },
                        target: {
                            box: targetBox, node: to ? to.index : null, side: targetSideOf,
                            offset: targetOffsetOf, ports: targetPorts, dock: to ? docking : 'slide', nudge: -nudge,
                        },
                        align: boxKind,
                        bow: entry.anchors === 'chord' ? bow : 0,
                        room: boxKind ? startGap + endGap : null,
                    },
                };
            });

            // `sourceArrow` / `targetArrow` asked for, on an end no row puts a marker on.
            // Not when `arrow` is read per row: another row may carry one later.
            const arrowPerRow = !!(channels.arrow && (typeof channels.arrow.fn === 'function' || channels.arrow.field != null));
            if (reads.some(Boolean) && !arrowPerRow) {
                for (const end of /** @type {('source' | 'target')[]} */ (['source', 'target'])) {
                    const name = `${end}Arrow`;
                    if ((opts[name] === undefined && !channels[name]) || markerUsed[end]) continue;
                    warn(
                        'ignored-option', `link:${name}:unused`,
                        `link() got ${name}, but no link carries a marker at its ${end} end, so it draws nothing. ` +
                        `\`arrow\` says which ends do: set arrow: "${end}" or "both" (its default, "auto", is the ` +
                        'target end on a links table declared directed: true).', { at: name }
                    );
                }
            }

            // ── (b) The ends pass: both anchors of every link, on the outlines, spread per side.
            const ends = resolveLinkEnds(reads.map((r) => (r && !r.selfLoop ? r.ends : null)), { gap: spacing });
            // The sides of each node other links' ends sit on, so a loop takes a free one.
            /** @type {Map<number, Record<string, number>>} */
            const sidesUsed = new Map();
            ends.forEach((e, k) => {
                const r = reads[k];
                if (!e || !r) return;
                const count = (/** @type {{ index: number } | null | undefined} */ node, /** @type {{ side: string }} */ anchor) => {
                    if (!node || !anchor) return;
                    const use = sidesUsed.get(node.index) || {};
                    use[anchor.side] = (use[anchor.side] || 0) + 1;
                    sidesUsed.set(node.index, use);
                };
                count(r.from, e.a);
                count(r.to, e.b);
            });

            // ── (c) The routes pass: every routed row of the table in one search, so
            // links sharing a line are spread `gap` apart.
            /** @type {([number, number][] | null)[]} */
            const routes = routeTable(reads, ends);

            // ── (d) The shapes, from the resolved anchors and routes.
            /** @type {import('./linkRoutes.js').RouteBox[]} */
            const markerBoxes = [];
            if (memo.shapes.length > reads.length) memo.shapes.length = reads.length;
            const shapes = reads.map((r, index) => {
                if (!r) return null;
                const { d, selfLoop, entry, x1, y1, x2, y2, sourceBox, startGap, endGap } = r;
                let bow = r.bow;

                /** @type {import('./linkGeometry.js').LinkShapeOptions} */
                const shapeOpts = { loopRadius, cornerRadius: +cornerRadius || 0 };
                /** @type {{ x1: number, y1: number, x2: number, y2: number } | null} */
                let seg = null;
                // The route's form: [source end, the legs, target end]. A change of it eases.
                /** @type {string[]} */
                let form = [];
                if (selfLoop) {
                    seg = { x1, y1, x2: x1, y2: y1 };
                    // Docked on the node when its box is declared.
                    if (r.from && sized(r.from.index)) {
                        // `loopSides` picks a loop's edges from the ports and its rank.
                        const sides = loopSides(
                            r.sourcePorts, r.targetPorts, r.sourceSide, r.targetSide, Math.max(0, loopRank[index]),
                            r.from ? sidesUsed.get(r.from.index) : undefined
                        );
                        const box = /** @type {any} */ (nodeBoxes()[/** @type {any} */ (r.from).index]) || sourceBox;
                        shapeOpts.loopOut = sides.out;
                        shapeOpts.loopIn = sides.in;
                        form = [String(sides.out), 'loop', String(sides.in)];
                        shapeOpts.nest = sides.nest;
                        shapeOpts.source = box;
                        shapeOpts.sourceGap = startGap;
                        shapeOpts.targetGap = endGap;
                        shapeOpts.dock = (side, along) => dockSide(box, side, along);
                    } else {
                        // Above the centre, the next below, then nested: by the loop's
                        // rank on its node. A negative `curvature` starts below.
                        const rank = Math.max(0, loopRank[index]);
                        shapeOpts.nest = Math.floor(rank / 2);
                        bow = (rank % 2 ? -1 : 1) * (!autoBows && bow < 0 ? -1 : 1);
                    }
                } else {
                    const e = /** @type {import('./linkEnds.js').LinkEnds} */ (ends[index]);
                    // Two nodes on one centre have no side facing each other.
                    if (r.from && r.to && r.sourceBox.cx === r.targetBox.cx && r.sourceBox.cy === r.targetBox.cy) {
                        if (!unplaced) warn(
                            'degraded-drawing', 'link:concentric',
                            'link() between two nodes with the same centre draws nothing: neither has a side facing the other. ' +
                            'Move one of them.'
                        );
                        return null;
                    }
                    if (Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) < 1) return null;
                    form = [endForm(e.a, !r.from), r.kind, endForm(e.b, !r.to)];
                    if (entry.routed) {
                        if (!routes[index]) return null;
                        seg = { x1, y1, x2, y2 };
                        shapeOpts.route = routes[index];
                        form[1] = legsOf(/** @type {[number, number][]} */ (routes[index]));
                    } else {
                        // A chord kind runs between the two outline points; a side end
                        // leaves along its normal.
                        seg = { x1: e.a.x, y1: e.a.y, x2: e.b.x, y2: e.b.y };
                        if (!e.a.slides) shapeOpts.sourceNormal = e.a.normal;
                        if (!e.b.slides) shapeOpts.targetNormal = e.b.normal;
                        // The gaps eat into the chord; nothing to draw if they consume it.
                        if (startGap + endGap >= Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1)) return null;
                    }
                }
                const labelSize = +rawChannel(channels, 'fontSize', d, 12, index, currentData) || 12;

                // Widen the auto fan so labelled siblings' labels clear each other.
                if (autoBows && bow && labelChannels && entry.anchors === 'chord' && !selfLoop) {
                    const chord = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
                    const step = spread * chord / 2;
                    const need = labelSize + labelPadding * 2 + 2;
                    if (step > 0 && step < need) {
                        bow = Math.sign(bow) * Math.min(Math.abs(bow) * (need / step), MAX_AUTO_BOW);
                    }
                }

                const chordSeg = /** @type {{ x1: number, y1: number, x2: number, y2: number }} */ (seg);
                const make = () => {
                    const first = entry.build(chordSeg, bow, shapeOpts);
                    // A chord kind backs off each outline by its gap along its own direction
                    // there, so a marker's tip lands on the node.
                    if (!first || selfLoop || entry.routed || !(startGap || endGap)) return first;
                    const tIn = first.tangentIn;
                    const tOut = first.tangentOut;
                    return entry.build({
                        x1: chordSeg.x1 + tIn.x * startGap, y1: chordSeg.y1 + tIn.y * startGap,
                        x2: chordSeg.x2 - tOut.x * endGap, y2: chordSeg.y2 - tOut.y * endGap,
                    }, bow, shapeOpts);
                };
                // The same shape object while everything it is made from is the same. A loop
                // docks through a function of its node's outline, so it is always made.
                const { sourceNormal: nA, targetNormal: nB } = shapeOpts;
                const made = selfLoop ? null : [
                    r.kind, bow, chordSeg.x1, chordSeg.y1, chordSeg.x2, chordSeg.y2, startGap, endGap,
                    nA && nA.x, nA && nA.y, nB && nB.x, nB && nB.y, shapeOpts.route,
                ];
                const kept = made && memo.shapes[index];
                const shape = kept && kept.from.every((v, k) => v === /** @type {any[]} */ (made)[k]) ? kept.shape : make();
                if (made) memo.shapes[index] = { from: made, shape };
                // A shape may decline the row (e.g. two concentric boxes).
                if (!shape) return null;

                // Each marker at the shape's own end, pointing down its tangent into the node.
                /** @type {import('./linkMarkers.js').Marker[]} */
                const markers = [];
                /** @type {boolean[]} */
                const atPort = [];
                /** Which end each marker sits at. @type {string[]} */
                const markerEnd = [];
                if (r.targetMarker) {
                    const dir = shape.tangentOut;
                    const m = r.targetMarker;
                    markers.push(placeMarker(m, { x: shape.end.x + dir.x * m.inset, y: shape.end.y + dir.y * m.inset }, dir));
                    markerBoxes.push(boundsOf(markers[markers.length - 1], -1 - index, dir));
                    atPort.push(!!r.targetPorts);
                    markerEnd.push('target');
                }
                if (r.sourceMarker) {
                    const dir = { x: -shape.tangentIn.x, y: -shape.tangentIn.y };
                    const m = r.sourceMarker;
                    markers.push(placeMarker(m, { x: shape.start.x + dir.x * m.inset, y: shape.start.y + dir.y * m.inset }, dir));
                    markerBoxes.push(boundsOf(markers[markers.length - 1], -1 - index, dir));
                    atPort.push(!!r.sourcePorts);
                    markerEnd.push('source');
                }
                // The ends on the outlines, before the gaps: where a handle sits.
                const tips = {
                    source: { x: shape.start.x - shape.tangentIn.x * startGap, y: shape.start.y - shape.tangentIn.y * startGap },
                    target: { x: shape.end.x + shape.tangentOut.x * endGap, y: shape.end.y + shape.tangentOut.y * endGap },
                };
                return { shape, markers, atPort, markerEnd, tips, labelSize, form };
            });

            // ── (e) The labels pass: every label at once, on its link's best straight
            // run, clear of the nodes, the markers and each other.
            const labels = placeTable(shapes, markerBoxes);

            /** @type {import('../types').FeatureNode[]} */
            const out = [];
            reads.forEach((r, index) => {
                const built = shapes[index];
                if (!r || !built) return;
                const { d, free, style } = r;
                const { shape, markers, atPort, markerEnd, tips, labelSize, form } = built;
                const label = labels[index];
                // The drawn line, and where its label sits, for `chart.scene()`.
                const route = shape.points || shape.hit || null;
                const at = label && label.at ? label.at : null;
                const tag = { linkRoute: route, linkLabel: at };

                // ── (f) Paint: the paths, markers, label and end handles.
                // Where the inline editor opens, on the label. A path has no x/y for the
                // renderer to fall back on, so every node of the row states it.
                const centre = at || shape.mid;
                const editBox = {
                    x: centre.x - EDITOR_WIDTH / 2,
                    y: centre.y - (labelSize + EDITOR_PADDING) / 2,
                    width: EDITOR_WIDTH,
                    height: labelSize + EDITOR_PADDING,
                };

                // An end at a port names it (`onPort`): while the port shows, its dot takes the press.
                const endsHere = !r.selfLoop ? /** @type {any} */ (ends[index]) : null;
                const portOf = (/** @type {any} */ node, /** @type {any} */ ports, /** @type {any} */ end) =>
                    (node && ports && end && end.side ? { table: join.nodesName, index: node.index, side: end.side } : null);
                const onPort = {
                    source: portOf(r.from, r.sourcePorts, endsHere && endsHere.a),
                    target: portOf(r.to, r.targetPorts, endsHere && endsHere.b),
                };
                // At a port the hit path's round cap stops at the outline, so it never reaches
                // over the node: from the node, the pointer comes to the port's dot.
                const hitWidth = Math.max(HIT_WIDTH, +style.strokeWidth || 0);
                const hitLine = shape.hit || shape.points;
                // What the cap would reach past the outline: half the width, less the end's gap.
                const capPast = (/** @type {'source' | 'target'} */ end) => (onPort[end]
                    ? Math.max(0, hitWidth / 2 - Math.hypot(tips[end].x - shape[end === 'source' ? 'start' : 'end'].x, tips[end].y - shape[end === 'source' ? 'start' : 'end'].y))
                    : 0);
                const hitPoints = hitLine && (onPort.source || onPort.target)
                    ? trimPolyline(hitLine, capPast('source'), capPast('target'))
                    : hitLine;
                if (hitPoints) {
                    out.push({
                        type: 'path',
                        points: hitPoints,
                        curve: shape.hit ? 'linear' : shape.curve,
                        stroke: 'transparent',
                        strokeWidth: hitWidth,
                        // Round caps, so pointing at an end handle hovers the link.
                        strokeLinecap: 'round',
                        fill: 'none',
                        hit: true,
                        editBox,
                        rides: 'route',
                        ...tag,
                        data: d,
                        index,
                    });
                }

                out.push({
                    type: 'path',
                    // A curved body draws `d`; its sampled polyline lets a tip measure to it.
                    ...(shape.d
                        ? { d: shape.d, ...(shape.hit ? { points: shape.hit } : {}) }
                        : { points: shape.points, curve: shape.curve }),
                    ...style,
                    fill: 'none',
                    // Dashed while one end is free.
                    ...(free ? { strokeDasharray: '4 3' } : {}),
                    editBox,
                    // A route that changes form eases into the new one, with `motion` (core/motion.js).
                    rides: 'route',
                    routeForm: form,
                    // Where its two nodes are (or the pointer): a morph moves with them.
                    routeEnds: [[r.x1, r.y1], [r.x2, r.y2]],
                    ...tag,
                    data: d,
                    index,
                });

                // Markers in the link's colour; a hollow one is filled with the backdrop.
                const markerPaint = {
                    color: style.stroke || defaults.stroke,
                    background: backdropOf(theme),
                    strokeWidth: r.strokeWidth,
                };
                // At a port the marker goes above the port's dot and lets a press through to it.
                const overPort = { atop: true, raise: true, pointerEvents: 'none' };
                markers.forEach((m, k) => {
                    const over = atPort[k] ? overPort : null;
                    const rides = markerEnd[k];
                    for (const n of markerNodes(m, markerPaint)) out.push(/** @type {any} */ ({ ...n, ...over, rides, ...tag, data: d, index }));
                });

                if (label) {
                    if (label.plate) out.push({ ...label.plate, editBox, rides: 'label', ...tag, data: d, index });
                    out.push(Object.assign(label.node, { editBox, rides: 'label' }, tag));
                }

                // Endpoint handles where an edit writes that end, tagged with the end.
                // On the outline, where a drop places the end; the marker shows behind.
                // `onHover` + `atop` + `raise`: shown only while the link is lit, above the nodes, their
                // outlines and their ports.
                for (const [name, pt] of /** @type {['source' | 'target', {x:number,y:number}][]} */ ([
                    ['source', tips.source],
                    ['target', tips.target],
                ])) {
                    if (!handleEdits[name] || !handle.grabbable) continue;
                    out.push({
                        type: 'circle',
                        cx: pt.x,
                        cy: pt.y,
                        r: handle.size,
                        fill: handle.fill,
                        stroke: handle.stroke,
                        strokeWidth: handle.strokeWidth,
                        channel: name,
                        onHover: true,
                        ...(onPort[name] ? { onPort: onPort[name] } : {}),
                        atop: true,
                        raise: true,
                        rides: name,
                        ...tag,
                        data: d,
                        index,
                    });
                }
            });

            return out;
        },
    };
}
