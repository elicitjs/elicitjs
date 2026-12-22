// @ts-check
// network.js — the network edits:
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

import { makeEdit, mintDatum, acceptPick, acceptGesture, editOptions, PICKS, STEP_GESTURES, DRAG_GESTURES } from './shared.js';
import { HANDLE_DEFAULTS } from '../plot/mark.js';
import { pickThreshold, HIT_TOLERANCE } from './pick.js';
import { nodeBoxesOf, boxAt } from '../plot/nodeBox.js';
import { portSidesFor, portAnchor, portKey } from '../plot/port.js';
import { undock, insideOutline, sideLength } from '../plot/linkDock.js';
import { isDirected, linkRulesOf, linksIn } from '../core/schema.js';
import { warn } from '../core/dev.js';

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

/**
 * The table the written links join: its name, schema, rows and key column.
 * @param {import('../types').EditContext} ctx
 * @returns {{ name: string, table: any, rows: any[], key: string } | null}
 */
function nodesOf(ctx) {
    const spec = /** @type {any} */ (ctx).schemaSpec;
    if (!spec) return null;
    const links = linksIn(spec, /** @type {any} */ (ctx).table);
    const name = links ? links.nodes : (spec.byRole.nodes || spec.primary);
    const table = spec.tables[name];
    if (!table || !table.key) return null;
    return { name, table, rows: (/** @type {any} */ (ctx).tables || {})[name] || [], key: table.key };
}

/**
 * The link columns of the table the edit writes: its two ends, from the schema,
 * and the sides and offsets (only where a channel names a field).
 * @typedef {{ source: string, target: string, sourceSide: string | null, targetSide: string | null, sourceOffset: string | null, targetOffset: string | null }} LinkFields
 * @param {import('../types').EditContext} ctx
 * @param {Record<string, any>} channels the link mark's channel map
 * @returns {LinkFields | null}
 */
function linkFieldsOf(ctx, channels) {
    const spec = /** @type {any} */ (ctx).schemaSpec;
    const links = spec ? linksIn(spec, /** @type {any} */ (ctx).table) : null;
    if (!links || !links.source || !links.target) return null;
    const named = (/** @type {string} */ ch) => (channels[ch] && channels[ch].field != null ? channels[ch].field : null);
    return {
        source: links.source, target: links.target,
        sourceSide: named('sourceSide'), targetSide: named('targetSide'),
        sourceOffset: named('sourceOffset'), targetOffset: named('targetOffset'),
    };
}

/**
 * The columns one end writes: its side and its offset, each null without a field.
 * An end records where on an edge it was dropped only when both are named.
 * @param {LinkFields} fields @param {'source' | 'target'} end
 */
function endFieldsOf(fields, end) {
    const side = end === 'source' ? fields.sourceSide : fields.targetSide;
    const offset = end === 'source' ? fields.sourceOffset : fields.targetOffset;
    return { side, offset, edges: !!(side && offset) };
}

/**
 * What a landing writes to one end's side and offset columns.
 * @param {{ side: string | null, offset: string | null }} cols
 * @param {{ side: string | null, offset?: number | null } | null} to
 * @returns {Record<string, any>}
 */
function placeOf(cols, to) {
    return {
        ...(cols.side ? { [cols.side]: to ? to.side : null } : {}),
        ...(cols.offset ? { [cols.offset]: to && to.offset != null ? to.offset : null } : {}),
    };
}

/**
 * An offset snapped to the side's middle or a quarter point when it is near one,
 * else rounded to a thousandth of the side.
 * @param {import('../plot/linkDock.js').DockBox} box @param {string} side @param {number} offset
 */
export function snapOffset(box, side, offset) {
    const edge = sideLength(box, side);
    const reach = Math.min(SNAP, SNAP_SHARE * edge);
    for (const at of SNAPS) if (Math.abs(offset - at) * edge <= reach) return at;
    return Math.round(offset * 1000) / 1000;
}

/** @param {string} edit */
function warnRefs(edit) {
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
 * @param {import('../types').EditContext} ctx
 * @param {{ table: any, rows: any[] }} nodes
 * @returns {{ boxed: boolean, ported: boolean, boxes: (import('../types').NodeBox | null)[], declared: boolean[], roles: (Record<string, string> | null)[] }}
 */
function nodeGeometry(ctx, nodes) {
    const cache = /** @type {any} */ (ctx)._nodeGeo;
    if (cache) {
        const hit = cache.get(nodes.rows);
        if (hit) return hit;
    }
    const rule = /** @type {any} */ (ctx).nodeBox || null;
    const portsRule = /** @type {any} */ (ctx).nodePorts || null;
    // Which rows a mark gives a box; the others get a stand-in about their position.
    /** @type {boolean[]} */
    const declared = [];
    const noted = rule
        ? (/** @type {any} */ row, /** @type {number} */ i, /** @type {any[]} */ rows) => {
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
    if (cache) cache.set(nodes.rows, geo);
    return geo;
}

/**
 * The sides of one node an END may use, or null for "any, sliding".
 * @param {Record<string, string> | null} roles
 * @param {'source' | 'target'} end
 * @returns {string[] | null}
 */
const allowedSides = (roles, end) => portSidesFor(roles, end);

/**
 * Where a link end would land: an allowed port, else a node's edge (when `edges`),
 * else a node's body, else (a node no mark gives a box) the node whose centre is
 * within the edit's `threshold`.
 * @typedef {{ row: any, index: number, side: string | null, offset: number | null, on: 'port' | 'edge' | 'body' }} Landing
 * @param {import('../types').EditContext} ctx
 * @param {{ name: string, table: any, rows: any[] }} nodes
 * @param {'source' | 'target'} end which end is being placed
 * @param {number | null} exclude a row that may not be chosen (the other end's node, with no self-loops)
 * @param {{ index: number, side: string | null, body: boolean } | null} [self] the node a
 *   loop would return to: its starting port never lands, its body only when `body` is set
 * @param {boolean} [edges] whether a drop on an edge records its place
 * @returns {Landing | null}
 */
function landingOf(ctx, nodes, end, exclude, self = null, edges = false) {
    const geo = nodeGeometry(ctx, nodes);
    const p = ctx.pointer;
    const bodyOff = (/** @type {number} */ i) => i === exclude || (!!self && i === self.index && !self.body);
    // A node whose ports allow this end nowhere takes nothing.
    const closed = (/** @type {number} */ i) => { const s = allowedSides(geo.roles[i], end); return !!s && !s.length; };
    /** @type {Landing | null} */
    let best = null;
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
 * @param {import('../types').EditContext} ctx
 * @param {'source' | 'target'} end
 * @returns {{ x: number, y: number, key: string }[] | null}
 */
function portTargets(ctx, end) {
    const nodes = nodesOf(ctx);
    if (!nodes) return null;
    const geo = nodeGeometry(ctx, nodes);
    if (!geo.ported) return null;
    /** @type {{ x: number, y: number, key: string }[]} */
    const out = [];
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
 * @param {import('../types').EditContext} ctx
 * @param {{ source: string, target: string }} fields
 * @param {any} a @param {any} b @param {number | null} skip
 */
function linked(ctx, fields, a, b, skip) {
    const spec = /** @type {any} */ (ctx).schemaSpec;
    const table = /** @type {any} */ (ctx).table;
    if (linkRulesOf(spec, table).multi) return false;
    const undirected = isDirected(spec, table) === false;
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
 * @param {any} [options]
 * @returns {import('../types').Edit}
 */
export function connect(options = {}) {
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
        targets: (/** @type {import('../types').EditContext} */ ctx) => portTargets(ctx, 'target'),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const nodes = nodesOf(ctx);
            const session = /** @type {any} */ (ctx).session;
            if (!nodes || !session || session.fromIndex == null) return undefined;
            const fields = linkFieldsOf(ctx, /** @type {any} */ (ctx).targetChannels || {});
            if (!fields) { warnRefs('connect'); return undefined; }

            const from = nodes.rows[session.fromIndex];
            if (!from) return undefined;
            const fromId = from[nodes.key];
            if (fromId == null) return undefined;
            // Nothing from a port a link may not leave by.
            const portsRule = /** @type {any} */ (ctx).nodePorts;
            if (portsRule) {
                const roles = portsRule(from, session.fromIndex, nodes.rows) || {};
                const sides = allowedSides(roles, 'source') || [];
                if (session.fromSide != null ? !sides.includes(session.fromSide) : !sides.length) return undefined;
            }
            // The source leaves by the port pressed (else its side follows `dock`); the
            // target end records where it landed.
            const targetCols = endFieldsOf(fields, 'target');
            /** @param {Landing | null} to */
            const sideSeed = (to) => ({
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

            const loops = linkRulesOf(/** @type {any} */ (ctx).schemaSpec, /** @type {any} */ (ctx).table).selfLoops;
            const start = session.fromPoint;
            const travelled = !start || Math.hypot(ctx.pointer.x - start.x, ctx.pointer.y - start.y) >= LOOP_TRAVEL;
            const to = loops
                ? landingOf(ctx, nodes, 'target', null, { index: session.fromIndex, side: session.fromSide, body: travelled }, targetCols.edges)
                : landingOf(ctx, nodes, 'target', session.fromIndex, null, targetCols.edges);
            if (!to) return dangling();
            const toId = to.row[nodes.key];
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
 * @param {any} [options]
 * @returns {import('../types').Edit}
 */
export function rewire(options = {}) {
    const { threshold, channel, channels, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'network.rewire'), 'network.rewire', ['direct'],
            'the connect driver serves it from the end handle you press', true),
        'network.rewire', DRAG_GESTURES, 'it drags a link end to a new node (or "commit" for external control)'
    );
    const endsAllowed = channel ? [channel] : Array.isArray(channels) ? channels : ['source', 'target'];
    /** @param {import('../types').EditContext} ctx @returns {'source' | 'target' | null} */
    const endOf = (ctx) => {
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
        grabs: (/** @type {any} */ node) => endsAllowed.includes(node.channel),
        // Ports the moved end could land on, excluding the other end's node
        // (a drop there removes the link).
        targets: (/** @type {import('../types').EditContext} */ ctx) => {
            const end = endOf(ctx);
            const nodes = nodesOf(ctx);
            const places = end ? portTargets(ctx, end) : null;
            if (!places || !nodes || !ctx.datum) return places;
            // With loops allowed, the other end's node IS a place to land: a loop.
            if (linkRulesOf(/** @type {any} */ (ctx).schemaSpec, /** @type {any} */ (ctx).table).selfLoops) return places;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            const otherId = fields && ctx.datum[end === 'source' ? fields.target : fields.source];
            const other = nodes.rows.findIndex((r) => r && r[nodes.key] === otherId);
            return places.filter((t) => !t.key.startsWith(portKey(nodes.name, other, '')));
        },
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const nodes = nodesOf(ctx);
            const end = endOf(ctx);
            if (!nodes || !end || !endsAllowed.includes(end) || ctx.index == null || !ctx.datum) return undefined;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            if (!fields) { warnRefs('rewire'); return undefined; }
            const field = end === 'source' ? fields.source : fields.target;
            const cols = endFieldsOf(fields, end);
            const otherId = ctx.datum[end === 'source' ? fields.target : fields.source];
            const otherIndex = nodes.rows.findIndex((r) => r && r[nodes.key] === otherId);
            // A press with no travel is not a placement.
            const start = /** @type {any} */ (ctx).session && /** @type {any} */ (ctx).session.fromPoint;
            if (start && Math.hypot(ctx.pointer.x - start.x, ctx.pointer.y - start.y) < PRESS_SLOP) return undefined;

            const loops = linkRulesOf(/** @type {any} */ (ctx).schemaSpec, /** @type {any} */ (ctx).table).selfLoops;
            const to = landingOf(ctx, nodes, end, !loops && otherIndex >= 0 ? otherIndex : null, null, cols.edges);
            if (!to || to.row[nodes.key] == null) {
                // Off every node: preview follows the pointer; commit removes the link.
                if (ctx.preview) return { ...ctx.datum, [field]: null };
                return ctx.data.filter((_, i) => i !== ctx.index);
            }
            const toId = to.row[nodes.key];
            const placed = placeOf(cols, to);
            const d = /** @type {any} */ (ctx.datum);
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
 * @param {any} [options]
 * @returns {import('../types').Edit}
 */
export function reverse(options = {}) {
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
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            if (!ctx.datum) return undefined;
            const fields = linkFieldsOf(ctx, ctx.markChannels || {});
            if (!fields) { warnRefs('reverse'); return undefined; }
            // Undirected: swapping has no visible effect, so warn instead.
            if (isDirected(/** @type {any} */ (ctx).schemaSpec, /** @type {any} */ (ctx).table) === false) {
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
            /** @param {string | null} a @param {string | null} b */
            const swapped = (a, b) => ({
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
