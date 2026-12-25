// network.ts — the network edits:
//   edit.network.connect()   drag from a node's port to another node -> a new link row
//   edit.network.rewire()    drag a link's end onto a node -> that end re-points;
//                            into empty space -> the link is removed
//   edit.network.reverse()   click a link -> its two ends swap
//
// Landing is tested against node geometry from `ctx.nodeBox` / `ctx.nodePorts`:
//
//   a port dot        pins that side, offset null
//   a node's edge     pins the nearest side and the offset of the nearest outline
//                     point, snapped to the side's middle and quarters (only where
//                     both the side and the offset channel name a field)
//   a node's body     null side, null offset: the end follows `dock`
//
// Link columns come from the link mark's channels (`ctx.targetChannels` for
// connect). See .claude/rules/network.md.

import { makeEdit, mintDatum, acceptPick, acceptGesture, editOptions, PICKS, STEP_GESTURES, DRAG_GESTURES } from './shared.ts';
import { HANDLE_DEFAULTS } from '../plot/mark.ts';
import { pickThreshold, HIT_TOLERANCE } from './pick.ts';
import { nodeBoxesOf, boxAt } from '../plot/nodeBox.ts';
import { portSidesFor, portAnchor, portKey } from '../plot/port.ts';
import { undock, insideOutline, sideLength } from '../plot/linkDock.ts';
import { isDirected, linkRulesOf, linksIn } from '../core/schema.ts';
import { warn } from '../core/dev.ts';
import type { DockBox } from '../plot/linkDock.ts';
import type { Datum, Edit, EditContext, FeatureNode, NodeBox } from '../types.ts';

/** How near the pointer must come to a node's CENTRE for a drag to land on it, when no mark declares the node's box. */
const CONNECT_THRESHOLD = 28;

/** Half-extent assumed for a node with no declared box — the same as link's. */
const DEFAULT_EXTENT = 12;

/** Pointer travel needed before a release on the starting node makes a loop. */
const LOOP_TRAVEL = 8;

/** How near a node's outline a drop is on its edge, in px, outside it or inside. */
const EDGE_REACH = 8;

/** Inside, the edge is at most this share of the node's smaller half-size, so a small node keeps a body. */
const EDGE_DEPTH = 0.3;

/** An edge drop this near the side's middle or a quarter point snaps to it, in px... */
const SNAP = 6;

/** ...and at most this share of the side, so the marks stay apart on a short side. */
const SNAP_SHARE = 0.1;

/** The offsets an edge drop snaps to: the middle and the quarter points. */
const SNAPS = [0, -0.25, 0.25];

/** A rewire released this near its press re-places nothing: a press is not a placement. */
const PRESS_SLOP = 3;

/** The table one end of the written links joins: its name, schema, rows and key column. */
function nodesOf(ctx: EditContext, end: 'source' | 'target' = 'target'): { name: string, table: any, rows: Datum[], key: string } | null {
    const spec = (ctx as any).schemaSpec;
    if (!spec) return null;
    const links = linksIn(spec, (ctx as any).table);
    const endSpec = links ? (end === 'source' ? links.sourceEnd : links.targetEnd) : null;
    const name = endSpec ? endSpec.table : (spec.byRole.nodes || spec.primary);
    const table = spec.tables[name];
    const key = (endSpec && endSpec.key) || (table && table.key) || null;
    if (!table || !key) return null;
    return { name, table, rows: ((ctx as any).tables || {})[name] || [], key };
}

/**
 * The link columns of the table the edit writes: its two ends, from the schema,
 * and the sides and offsets (only where a channel names a field).
 */
export type LinkFields = { source: string, target: string, sourceSide: string | null, targetSide: string | null, sourceOffset: string | null, targetOffset: string | null };
function linkFieldsOf(ctx: EditContext, channels: Record<string, any>): LinkFields | null {
    const spec = (ctx as any).schemaSpec;
    const links = spec ? linksIn(spec, (ctx as any).table) : null;
    if (!links || !links.source || !links.target) return null;
    const named = (ch: string) => (channels[ch] && channels[ch].field != null ? channels[ch].field : null);
    return {
        source: links.source, target: links.target,
        sourceSide: named('sourceSide'), targetSide: named('targetSide'),
        sourceOffset: named('sourceOffset'), targetOffset: named('targetOffset'),
    };
}

/**
 * The columns one end writes: its side and its offset, each null without a field.
 * An end records where on an edge it was dropped only when both are named.
 */
function endFieldsOf(fields: LinkFields, end: 'source' | 'target') {
    const side = end === 'source' ? fields.sourceSide : fields.targetSide;
    const offset = end === 'source' ? fields.sourceOffset : fields.targetOffset;
    return { side, offset, edges: !!(side && offset) };
}

/** What a landing writes to one end's side and offset columns. */
function placeOf(
    cols: { side: string | null, offset: string | null },
    to: { side: string | null, offset?: number | null } | null,
): Record<string, any> {
    return {
        ...(cols.side ? { [cols.side]: to ? to.side : null } : {}),
        ...(cols.offset ? { [cols.offset]: to && to.offset != null ? to.offset : null } : {}),
    };
}

/**
 * An offset snapped to the side's middle or a quarter point when it is near one,
 * else rounded to a thousandth of the side.
 */
export function snapOffset(box: DockBox, side: string, offset: number) {
    const edge = sideLength(box, side);
    const reach = Math.min(SNAP, SNAP_SHARE * edge);
    for (const at of SNAPS) if (Math.abs(offset - at) * edge <= reach) return at;
    return Math.round(offset * 1000) / 1000;
}

function warnRefs(edit: string) {
    warn(
        'schema-incomplete', `${edit}:refs`,
        `edit.network.${edit}() writes a links table, and the table it would write is not one. ` +
        'Declare it (source: { type: "source" }, target: { type: "target" }), and name it with ' +
        '`table` when the schema has several links tables.'
    );
}

/**
 * Every node's box and allowed sides, from the engine's two rules. `roles` is null
 * for a row when the chart declares no ports at all (every side, both ways) and an
 * empty object when its ports allow nothing.
 */
function nodeGeometry(
    ctx: EditContext,
    nodes: { name: string, table: any, rows: Datum[] },
): { boxed: boolean, ported: boolean, boxes: (NodeBox | null)[], declared: boolean[], roles: (Record<string, string> | null)[] } {
    const cache = (ctx as any)._nodeGeo;
    const cacheKey = nodes.name;
    if (cache) {
        const hit = cache.get(cacheKey);
        if (hit && hit.rows === nodes.rows) return hit.geo;
    }
    const c = ctx as any;
    const rule = (typeof c.nodeBoxFor === 'function' ? c.nodeBoxFor(nodes.name) : c.nodeBox) || null;
    const portsRule = (typeof c.nodePortsFor === 'function' ? c.nodePortsFor(nodes.name) : c.nodePorts) || null;
    // Which rows a mark gives a box; the others get a stand-in about their position.
    const declared: boolean[] = [];
    const noted = rule
        ? (row: Datum, i: number, rows: Datum[]) => {
            const box = rule(row, i, rows);
            declared[i] = !!box && [box.cx, box.cy, box.hw, box.hh].every(Number.isFinite);
            return box;
        }
        : null;
    const boxes = nodeBoxesOf(
        ctx.scales, {}, nodes.table, nodes.rows, noted,
        DEFAULT_EXTENT * 2, DEFAULT_EXTENT * 2, ctx.width || 0, ctx.height || 0
    );
    const roles = nodes.rows.map((row, i) => {
        if (!portsRule || !row) return null;
        return portsRule(row, i, nodes.rows) || {};
    });
    const geo = { boxed: !!rule, ported: !!portsRule, boxes, declared, roles };
    if (cache) cache.set(cacheKey, { rows: nodes.rows, geo });
    return geo;
}

/** The sides of one node an END may use, or null for "any, sliding". */
const allowedSides = (roles: Record<string, string> | null, end: 'source' | 'target'): string[] | null => portSidesFor(roles, end);

/**
 * Where a link end would land: an allowed port, else a node's edge (when `edges`),
 * else a node's body, else (a node no mark gives a box) the node whose centre is
 * within the edit's `threshold`.
 */
export type Landing = { row: Datum, index: number, side: string | null, offset: number | null, on: 'port' | 'edge' | 'body' };
function landingOf(
    ctx: EditContext,
    nodes: { name: string, table: any, rows: Datum[] },
    end: 'source' | 'target',
    exclude: number | null,
    self: { index: number, side: string | null, body: boolean } | null = null,
    edges: boolean = false,
): Landing | null {
    const geo = nodeGeometry(ctx, nodes);
    const p = ctx.pointer;
    const bodyOff = (i: number) => i === exclude || (!!self && i === self.index && !self.body);
    // A node whose ports allow this end nowhere takes nothing.
    const closed = (i: number) => { const s = allowedSides(geo.roles[i], end); return !!s && !s.length; };
    let best: Landing | null = null;
    let bestDist = Infinity;
    // A port first, at the radius the ports are drawn with.
    if (geo.ported) {
        const reach = HANDLE_DEFAULTS.size + HIT_TOLERANCE;
        geo.boxes.forEach((box, i) => {
            if (!box || i === exclude) return;
            for (const side of allowedSides(geo.roles[i], end) || []) {
                if (self && i === self.index && side === self.side) continue;
                const at = portAnchor(box, side);
                const d = Math.hypot(at.x - p.x, at.y - p.y);
                if (d <= reach && d < bestDist) { bestDist = d; best = { row: nodes.rows[i], index: i, side, offset: null, on: 'port' }; }
            }
        });
        if (best) return best;
    }
    // Then an edge: near the outline, on a side the node's ports allow.
    if (edges && geo.boxed) {
        geo.boxes.forEach((box, i) => {
            if (!box || !geo.declared[i] || bodyOff(i) || closed(i)) return;
            const at = undock(box, p, allowedSides(geo.roles[i], end) || undefined);
            if (!at) return;
            const reach = insideOutline(box, p) ? Math.min(EDGE_REACH, EDGE_DEPTH * Math.min(box.hw, box.hh)) : EDGE_REACH;
            if (at.distance > reach || at.distance >= bestDist) return;
            bestDist = at.distance;
            best = { row: nodes.rows[i], index: i, side: at.side, offset: snapOffset(box, at.side, at.offset), on: 'edge' };
        });
        if (best) return best;
    }
    // Then a body: inside its outline.
    if (geo.boxed) {
        const inside = boxAt(p, nodes.rows, (_, i) => (geo.declared[i] ? geo.boxes[i] : null), {
            outline: true,
            accepts: (i) => !bodyOff(i) && !closed(i),
        });
        if (inside !== null) return { row: nodes.rows[inside], index: inside, side: null, offset: null, on: 'body' };
    }
    // A node no mark gives a box (a dot network): its centre within reach.
    const threshold = pickThreshold(ctx.edit, CONNECT_THRESHOLD);
    geo.boxes.forEach((box, i) => {
        if (!box || geo.declared[i] || bodyOff(i) || closed(i)) return;
        const d = Math.hypot(box.cx - p.x, box.cy - p.y);
        if (d <= threshold && d < bestDist) {
            bestDist = d;
            best = { row: nodes.rows[i], index: i, side: null, offset: null, on: 'body' };
        }
    });
    return best;
}

/**
 * The ports a drop for this end could land on, as `{ x, y, key }`, for the engine
 * to probe (`Edit.targets`). Null when the chart has no ports.
 */
function portTargets(ctx: EditContext, end: 'source' | 'target'): { x: number, y: number, key: string }[] | null {
    const nodes = nodesOf(ctx, end);
    if (!nodes) return null;
    const geo = nodeGeometry(ctx, nodes);
    if (!geo.ported) return null;
    const out: { x: number, y: number, key: string }[] = [];
    geo.boxes.forEach((box, i) => {
        if (!box) return;
        for (const side of allowedSides(geo.roles[i], end) || []) {
            const at = portAnchor(box, side);
            out.push({ x: at.x, y: at.y, key: portKey(nodes.name, i, side) });
        }
    });
    return out;
}

/**
 * Whether a→b would be a disallowed parallel link: false when `multi: true`, else
 * whether the pair already exists (either way round when undirected). `skip` is
 * the row being rewired.
 */
function linked(
    ctx: EditContext,
    fields: { source: string, target: string },
    a: any,
    b: any,
    skip: number | null,
) {
    const spec = (ctx as any).schemaSpec;
    const table = (ctx as any).table;
    if (linkRulesOf(spec, table).multi) return false;
    // Between two tables the ends are not interchangeable, directed or not.
    const links = linksIn(spec, table);
    const undirected = isDirected(spec, table) === false && !!links && links.nodes != null;
    return ctx.data.some((d, i) => {
        if (!d || i === skip) return false;
        if (d[fields.source] === a && d[fields.target] === b) return true;
        return undirected && d[fields.source] === b && d[fields.target] === a;
    });
}

/**
 * connect — drag from a node's port to another node to create a link.
 *
 * Goes on a node mark's `ports` channel: `ports: { value: …, edit:
 * edit.network.connect() }`. Direct-pick, claimed by the connect driver. Writes a
 * row to the `links` role table. Parallel links need `multi: true`; self-loops
 * need `selfLoops: true`.
 */
export function connect(options: any = {}): Edit {
    const { defaults = {}, threshold, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'network.connect'), 'network.connect', ['direct'],
            'the connect driver serves it from the node you press', true),
        'network.connect', DRAG_GESTURES, 'it drags from a port or node to its target (or "commit" for external control)'
    );
    return makeEdit({
        gesture: 'drag',
        table: 'links',
        threshold: threshold != null ? threshold : CONNECT_THRESHOLD,
        ...rest,
        type: 'network.connect',
        pick: 'direct',
        cardinality: 'append',
        targets: (ctx: EditContext) => portTargets(ctx, 'target'),
        apply: (ctx: EditContext) => {
            const sourceNodes = nodesOf(ctx, 'source');
            const targetNodes = nodesOf(ctx, 'target');
            const session = (ctx as any).session;
            if (!sourceNodes || !targetNodes || !session || session.fromIndex == null) return undefined;
            const fields = linkFieldsOf(ctx, (ctx as any).targetChannels || {});
            if (!fields) { warnRefs('connect'); return undefined; }

            const from = sourceNodes.rows[session.fromIndex];
            if (!from) return undefined;
            const fromId = from[sourceNodes.key];
            if (fromId == null) return undefined;
            // Nothing from a port a link may not leave by.
            const c = ctx as any;
            const sourcePortsRule = typeof c.nodePortsFor === 'function' ? c.nodePortsFor(sourceNodes.name) : c.nodePorts;
            if (sourcePortsRule) {
                const roles = sourcePortsRule(from, session.fromIndex, sourceNodes.rows) || {};
                const sides = allowedSides(roles, 'source') || [];
                if (session.fromSide != null ? !sides.includes(session.fromSide) : !sides.length) return undefined;
            }
            // The source leaves by the port pressed (else its side follows `dock`); the
            // target end records where it landed.
            const targetCols = endFieldsOf(fields, 'target');
            const sideSeed = (to: Landing | null) => ({
                ...placeOf(endFieldsOf(fields, 'source'), { side: session.fromSide != null ? session.fromSide : null }),
                ...placeOf(targetCols, to),
            });
            // Preview only: a link with no target yet, its free end at the pointer.
            const dangling = () => {
                if (!ctx.preview) return undefined;
                const datum = mintDatum(ctx, {
                    defaults,
                    seed: { [fields.source]: fromId, [fields.target]: null, ...sideSeed(null) },
                });
                return datum ? [...ctx.data, datum] : undefined;
            };

            const sameTable = sourceNodes.name === targetNodes.name;
            const loops = sameTable && linkRulesOf((ctx as any).schemaSpec, (ctx as any).table).selfLoops;
            const start = session.fromPoint;
            const travelled = !start || Math.hypot(ctx.pointer.x - start.x, ctx.pointer.y - start.y) >= LOOP_TRAVEL;
            const to = !sameTable
                ? landingOf(ctx, targetNodes, 'target', null, null, targetCols.edges)
                : loops
                    ? landingOf(ctx, targetNodes, 'target', null, { index: session.fromIndex, side: session.fromSide, body: travelled }, targetCols.edges)
                    : landingOf(ctx, targetNodes, 'target', session.fromIndex, null, targetCols.edges);
            if (!to) return dangling();
            const toId = to.row[targetNodes.key];
            if (toId == null) return dangling();
            if (linked(ctx, fields, fromId, toId, null)) return dangling();

            const datum = mintDatum(ctx, {
                defaults,
                seed: { [fields.source]: fromId, [fields.target]: toId, ...sideSeed(to) },
            });
            return datum ? [...ctx.data, datum] : undefined;
        },
    });
}

/**
 * rewire — drag a link's end to reconnect it, or into empty space to remove it.
 *
 * Goes in a `link` mark's `edits`; each end handle is tagged with its end.
 * `rewire({ channels: ['target'] })` limits it to one end. A port drop pins that
 * side; an edge drop pins the side and the offset (where both columns are named);
 * a body drop writes nulls. Released on the same node, the end is re-placed there.
 */
export function rewire(options: any = {}): Edit {
    const { threshold, channel, channels, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'network.rewire'), 'network.rewire', ['direct'],
            'the connect driver serves it from the end handle you press', true),
        'network.rewire', DRAG_GESTURES, 'it drags a link end to a new node (or "commit" for external control)'
    );
    const endsAllowed = channel ? [channel] : Array.isArray(channels) ? channels : ['source', 'target'];
    const endOf = (ctx: EditContext): 'source' | 'target' | null => {
        const tag = ctx.node && ctx.node.channel;
        return tag === 'source' || tag === 'target' ? tag : null;
    };
    return makeEdit({
        gesture: 'drag',
        threshold: threshold != null ? threshold : CONNECT_THRESHOLD,
        ...rest,
        type: 'network.rewire',
        pick: 'direct',
        scope: 'network',
        channels: endsAllowed,
        // It acts on the end handles it may move, not the link body.
        grabs: (node: FeatureNode) => endsAllowed.includes(node.channel),
        // Ports the moved end could land on, excluding the other end's node
        // (a drop there removes the link).
        targets: (ctx: EditContext) => {
            const end = endOf(ctx);
            const nodes = end ? nodesOf(ctx, end) : null;
            const otherNodes = end ? nodesOf(ctx, end === 'source' ? 'target' : 'source') : null;
            const places = end ? portTargets(ctx, end) : null;
            if (!places || !nodes || !otherNodes || !ctx.datum) return places;
            if (nodes.name !== otherNodes.name) return places;
            // With loops allowed, the other end's node IS a place to land: a loop.
            if (linkRulesOf((ctx as any).schemaSpec, (ctx as any).table).selfLoops) return places;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            const otherId = fields && ctx.datum[end === 'source' ? fields.target : fields.source];
            const other = nodes.rows.findIndex((r) => r && r[nodes.key] === otherId);
            return places.filter((t) => !t.key.startsWith(portKey(nodes.name, other, '')));
        },
        apply: (ctx: EditContext) => {
            const end = endOf(ctx);
            if (!end || !endsAllowed.includes(end) || ctx.index == null || !ctx.datum) return undefined;
            const nodes = nodesOf(ctx, end);
            const otherNodes = nodesOf(ctx, end === 'source' ? 'target' : 'source');
            if (!nodes || !otherNodes) return undefined;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            if (!fields) { warnRefs('rewire'); return undefined; }
            const field = end === 'source' ? fields.source : fields.target;
            const cols = endFieldsOf(fields, end);
            const otherId = ctx.datum[end === 'source' ? fields.target : fields.source];
            const sameTable = nodes.name === otherNodes.name;
            const otherIndex = sameTable ? nodes.rows.findIndex((r) => r && r[nodes.key] === otherId) : -1;
            // A press with no travel is not a placement.
            const start = (ctx as any).session && (ctx as any).session.fromPoint;
            if (start && Math.hypot(ctx.pointer.x - start.x, ctx.pointer.y - start.y) < PRESS_SLOP) return undefined;

            const loops = sameTable && linkRulesOf((ctx as any).schemaSpec, (ctx as any).table).selfLoops;
            const to = landingOf(ctx, nodes, end, !loops && otherIndex >= 0 ? otherIndex : null, null, cols.edges);
            if (!to || to.row[nodes.key] == null) {
                // Off every node: preview follows the pointer; commit removes the link.
                if (ctx.preview) return { ...ctx.datum, [field]: null };
                return ctx.data.filter((_, i) => i !== ctx.index);
            }
            const toId = to.row[nodes.key];
            const placed = placeOf(cols, to);
            const d = ctx.datum as any;
            const samePlace = Object.keys(placed).every((k) => (d[k] == null ? null : d[k]) === placed[k]);
            if (d[field] === toId && samePlace) return undefined;
            const pair = end === 'source' ? [toId, otherId] : [otherId, toId];
            if (d[field] !== toId && linked(ctx, fields, pair[0], pair[1], ctx.index)) return undefined;
            return { ...d, [field]: toId, ...placed };
        },
    });
}

/**
 * reverse — click a link to swap its two ends. Goes on the `link` mark. Each
 * node keeps the port the link met it at: the side columns swap with the ends.
 */
export function reverse(options: any = {}): Edit {
    const rest = acceptGesture(
        acceptPick(editOptions(options, 'network.reverse'), 'network.reverse', PICKS.row),
        'network.reverse', STEP_GESTURES, 'a drag would reverse the link on every tick'
    );
    return makeEdit({
        gesture: 'click',
        pick: 'direct',
        ...rest,
        type: 'network.reverse',
        scope: 'network',
        apply: (ctx: EditContext) => {
            if (!ctx.datum) return undefined;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            if (!fields) { warnRefs('reverse'); return undefined; }
            const links = linksIn((ctx as any).schemaSpec, (ctx as any).table);
            if (links && !links.nodes) {
                warn(
                    'edit-never-fires', 'reverse:bipartite',
                    `edit.network.reverse() cannot swap ends of "${links.table}": its source references ` +
                    `"${links.sourceEnd.table}" and its target references "${links.targetEnd.table}".`
                );
                return undefined;
            }
            // Undirected: swapping has no visible effect, so warn instead.
            if (isDirected((ctx as any).schemaSpec, (ctx as any).table) === false) {
                warn(
                    'edit-never-fires', 'reverse:undirected',
                    'edit.network.reverse() is on a links table declared directed: false, ' +
                    'where source and target name the same relationship either way round — ' +
                    'so swapping them has no visible effect. Declare directed: true, or drop ' +
                    'the edit.'
                );
                return undefined;
            }
            const d = ctx.datum;
            // The reversed link must not double one already there (the table's `multi`).
            // The UI does not offer it (`EditInfo.available`); a click that asks anyway is refused.
            if (linked(ctx, fields, d[fields.target], d[fields.source], ctx.index ?? null)) {
                if (!ctx.preview) {
                    warn(
                        'write-refused', `reverse:opposite:${ctx.table}`,
                        `edit.network.reverse(): the link from "${d[fields.source]}" to "${d[fields.target]}" ` +
                        `already has its opposite in "${ctx.table}", and that table does not take two links ` +
                        'between one pair of nodes, so nothing was reversed. Declare multi: true on it to allow both.'
                    );
                }
                return undefined;
            }
            // Each end keeps its place on its node: the side and offset columns swap
            // with the ends (an offset is the node's own, clockwise along its side).
            // An end with no column of its own gives the other a null.
            const swapped = (a: string | null, b: string | null) => ({
                ...(a ? { [a]: b ? d[b] : null } : {}),
                ...(b ? { [b]: a ? d[a] : null } : {}),
            });
            return {
                ...d,
                [fields.source]: d[fields.target],
                [fields.target]: d[fields.source],
                ...swapped(fields.sourceSide, fields.targetSide),
                ...swapped(fields.sourceOffset, fields.targetOffset),
            };
        },
    });
}
