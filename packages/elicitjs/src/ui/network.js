// @ts-check
import { warn } from '../core/dev.js';
import { UI_OPTIONS } from '../vocabulary.js';
import { findEdit, rootOf, rowsIn, valueOf } from './bind.js';
import { driveStroke } from './stroke.js';
import { hoverGroup } from './hover.js';
import { contextMenu } from './parts/contextMenu.js';
import { handles } from './parts/handles.js';
import { warnUnknownUiOptions, warnUnknownNested, UI_NESTED } from './guard.js';
import { turnOffset } from './place.js';

// How far from a port a link's end may sit and still be docked there, in pixels:
// several ends at one port spread out along the node's edge.
const DOCKED = 16;
// How near a port the pointer must come for its icons, in pixels: under half a
// small node's height, so the middle of a node is near no port.
const PORT_REACH = 14;
// How near a link, in pixels.
const LINK_REACH = 8;
// The clear space left between a node and the one "+" adds beside it, in pixels.
const SPAWN_GAP = 56;
// The least space between that new node and any other, in pixels.
const SPAWN_CLEAR = 8;
const OUTWARD = /** @type {Record<string, { x: number, y: number }>} */ ({
    top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
});

/**
 * Which way a port faces: its side's outward direction, turned with its node.
 * @param {import('../types').SceneView} port
 * @returns {{ x: number, y: number }}
 */
function outwardOf(port) {
    const n = OUTWARD[/** @type {string} */ (port.side)] || OUTWARD.right;
    return turnOffset(n.x, n.y, port.angle);
}

/**
 * Add a node at `spot` (inner pixels) like row `like`: the same category and size.
 * @param {import('../types').Chart} chart
 * @param {{ nodes: string, nodeMark: string | null, category: { channel: string, mark: string } | null, create: import('../types').EditInfo, createName: string }} found
 * @param {import('../types').Point} spot
 * @param {number | null} like
 * @returns {number | null} the new row's index, or null when the add was refused
 */
function addNodeLike(chart, found, spot, like) {
    const nodes = found.nodes, nodeMark = found.nodeMark, category = found.category;
    const before = rowsIn(chart, nodes).length;
    chart.control(found.createName).emit({ type: found.create.gesture, x: spot.x, y: spot.y });
    if (rowsIn(chart, nodes).length !== before + 1) return null;
    if (nodeMark && like != null && like >= 0) {
        for (const ch of [category ? category.channel : null, 'width', 'height']) {
            if (!ch || !chart.scale(ch, { mark: nodeMark })) continue;
            const v = valueOf(chart, 'network', { mark: nodeMark, channel: ch });
            if (v && v.read(like) != null) v.write(before, v.read(like));
        }
    }
    return before;
}

/**
 * A node's ports, nearest a point first.
 * @param {import('../types').Chart} chart @param {string} nodes @param {number} index
 * @param {import('../types').Point} point
 * @returns {import('../types').SceneView[]}
 */
function portsNear(chart, nodes, index, point) {
    const d = (/** @type {import('../types').SceneView} */ p) => Math.hypot(/** @type {any} */ (p.center).x - point.x, /** @type {any} */ (p.center).y - point.y);
    return chart.scene({ table: nodes, index, channel: 'port' }).filter((p) => p.center).sort((a, b) => d(a) - d(b));
}

/**
 * The middle of a node's box: the largest piece its mark draws for the row.
 * @param {import('../types').Chart} chart @param {string} nodes @param {number} index
 * @returns {import('../types').Point | null}
 */
function centreOf(chart, nodes, index) {
    const area = (/** @type {import('../types').SceneView} */ v) => (v.box ? v.box.width * v.box.height : 0);
    const body = chart.scene({ table: nodes, index }).filter((v) => v.channel == null && v.center).sort((a, b) => area(b) - area(a))[0];
    return body ? /** @type {import('../types').Point} */ (body.center) : null;
}

/**
 * Press a control, drag it to `at` and let go.
 * @param {import('../types').EditControl} control @param {import('../types').Point} at
 */
function dropAt(control, at) {
    control.begin();
    control.emit({ type: 'drag', x: at.x, y: at.y });
    control.end();
}

/** A table entry's columns, in either spelling. @param {any} entry */
const columnsOf = (entry) => (entry && entry.fields) || entry || {};

/**
 * The column of a links table typed as one end. A tree's parent is its source.
 * @param {Record<string, any>} columns @param {'source' | 'target'} end
 * @returns {string | undefined}
 */
function endColumn(columns, end) {
    const types = end === 'source' ? ['source', 'parent'] : ['target', 'child'];
    return Object.keys(columns).find((f) => columns[f] && types.includes(columns[f].type));
}

/**
 * The columns a link names its two nodes by, and the column that keys a node.
 * @param {import('../types').Chart} chart
 * @param {{ nodes: string, links: string }} roles
 * @returns {{ source: string, target: string, key: string } | null}
 */
function linkColumns(chart, roles) {
    const schema = /** @type {any} */ (chart.getSchema());
    const tables = (schema && schema.tables) || {};
    const links = columnsOf(tables[roles.links]);
    const source = endColumn(links, 'source');
    const target = endColumn(links, 'target');
    const nodeFields = columnsOf(tables[roles.nodes]);
    const key = Object.keys(nodeFields).find((f) => nodeFields[f] && nodeFields[f].key);
    return source && target && key ? { source, target, key } : null;
}

/**
 * Put a new node on a link, at `point`: the link now ends at the new node, and a
 * new link runs on from it to where the old one went. One undo step; if any part
 * is refused, nothing changes.
 * @param {import('../types').Chart} chart
 * @param {{ roles: { nodes: string, links: string }, linkMark: string, nodeMark: string | null, category: { channel: string, mark: string } | null, create: import('../types').EditInfo, createName: string, connectName: string, rewireName: string }} found
 * @param {number} link the link's row
 * @param {import('../types').Point} point
 */
function splitLink(chart, found, link, point) {
    const roles = found.roles, connectName = found.connectName, rewireName = found.rewireName;
    const cols = linkColumns(chart, roles);
    if (!cols) {
        warn('schema-incomplete', 'ui:network:split:columns', 'ui.network: "Add node in between" needs the links table\'s `source` and `target` columns and a `key: true` column on the nodes table.');
        return;
    }
    const linkRows = () => rowsIn(chart, roles.links);
    const row = linkRows()[link];
    if (!row) return;
    const nodeRows = rowsIn(chart, roles.nodes);
    const from = nodeRows.findIndex((r) => r && r[cols.key] === row[cols.source]);
    const to = nodeRows.findIndex((r) => r && r[cols.key] === row[cols.target]);
    if (from < 0 || to < 0) return;
    // Where the link meets each node now. The new link lands where the old one did.
    const endOf = (/** @type {string} */ channel) => {
        const v = chart.scene({ table: roles.links, index: link, channel })[0];
        return v && v.center ? v.center : null;
    };
    const fromAt = endOf('source') || centreOf(chart, roles.nodes, from) || point;
    const landings = /** @type {import('../types').Point[]} */ ([endOf('target'), centreOf(chart, roles.nodes, to)].filter(Boolean));

    const end = chart.transaction();
    let made = false;
    let done = false;
    try {
        const added = addNodeLike(chart, { nodes: roles.nodes, nodeMark: found.nodeMark, category: found.category, create: found.create, createName: found.createName }, point, from);
        if (added == null) return;
        made = true;
        const key = rowsIn(chart, roles.nodes)[added][cols.key];
        // The link now ends at the new node: on its port facing the source, else its body.
        const body = centreOf(chart, roles.nodes, added) || point;
        for (const at of [...portsNear(chart, roles.nodes, added, fromAt).map((p) => /** @type {import('../types').Point} */ (p.center)), body]) {
            dropAt(chart.control(rewireName, { index: link, channel: 'target' }), at);
            if (linkRows()[link][cols.target] === key) break;
        }
        if (linkRows()[link][cols.target] !== key) return;
        // A new link from the new node on to the old target.
        const before = linkRows().length;
        const starts = portsNear(chart, roles.nodes, added, landings[0] || point);
        for (const start of starts.length ? starts : [null]) {
            for (const at of landings) {
                dropAt(chart.control(connectName, start ? { index: added, channel: 'port', side: /** @type {string} */ (start.side) } : added), at);
                if (linkRows().length === before + 1) break;
            }
            if (linkRows().length === before + 1) { done = true; break; }
        }
    } finally { end(); }
    if (made && !done && chart.canUndo()) {
        chart.undo();
        warn('write-refused', 'ui:network:split', 'ui.network: "Add node in between" added a node, but the links to it were refused (a constraint, or ports that only go one way), so nothing changed.');
    }
}

/**
 * The tables a network dataset names for its nodes and its links. With several
 * links tables, the one that is not a tree, when there is one such.
 * @param {import('../types').Chart} chart
 * @returns {{ nodes: string | null, links: string | null, all: string[] }}
 */
function rolesOf(chart) {
    const schema = /** @type {any} */ (chart.getSchema());
    const tables = (schema && schema.tables) || {};
    /** @type {string | null} */
    let nodes = null;
    /** @type {string[]} */
    const all = [];
    /** @type {string[]} */
    const plain = [];
    for (const name of Object.keys(tables)) {
        const entry = tables[name];
        // A table states its role, or takes it from its name.
        if (((entry && entry.role) || name) === 'nodes') nodes = name;
        const columns = columnsOf(entry);
        if (!endColumn(columns, 'source') || !endColumn(columns, 'target')) continue;
        all.push(name);
        if (!(entry && (entry.tree || entry.nesting))) plain.push(name);
    }
    const links = all.length === 1 ? all[0] : plain.length === 1 ? plain[0] : null;
    return { nodes, links, all };
}

/**
 * The UI a node-link chart needs, built from the edits its spec names:
 *
 * - beside a port, "+" adds a new node on that side, linked to this one; a link
 *   icon connects to a node that is already there (drag it, or click and then
 *   click the node); and at a port that holds a link, a third icon detaches it;
 * - on a link, icons to reverse it, to put a new node on it where the pointer
 *   met it, and to remove it;
 * - a right-click menu: add a node (of a chosen category) on empty space, a
 *   node's category and Remove on a node, Reverse and Remove on a link;
 * - grips to resize a node whose width or height is data.
 *
 * Each piece appears only where the spec declares the edit behind it.
 * @param {import('../types').NetworkOptions} [options]
 * @returns {import('../types').UiPart}
 */
export function network(options = {}) {
    warnUnknownUiOptions('network', options, UI_OPTIONS.network);
    const { ports = true, links = true, menu = true, resize = true, edits: names = {} } = options;
    warnUnknownNested('ui.network menu', 'menu', menu, UI_NESTED.networkMenu);
    warnUnknownNested('ui.network edits', 'edits', names, UI_NESTED.networkEdits);
    warnUnknownNested('ui.network links', 'links', links, UI_NESTED.networkLinks);
    // `links: { items }` adds the author's icons after the built-in ones.
    const linkItems = links && typeof links === 'object' && Array.isArray(links.items) ? links.items : [];
    for (const item of linkItems) warnUnknownNested('ui.network links item', 'Action item', item, UI_NESTED.actionItem);
    return {
        type: 'network',
        mount(ctx) {
            const { chart } = ctx;
            const found = rolesOf(chart);
            // The links table: the one the link edits are on, else the dataset's.
            const linkEdit = chart.edits().find((e) => e.type === 'network.rewire' || e.type === 'network.reverse');
            const roles = { nodes: found.nodes, links: linkEdit && linkEdit.table && found.all.includes(linkEdit.table) ? linkEdit.table : found.links };
            if (!roles.nodes || !roles.links) {
                warn('structure-mismatch', 'ui:network:structure', 'ui.network: this chart\'s dataset is not a network (structure: "network" with a nodes and a links table), so there is nothing to attach to.');
                return () => {};
            }
            // The edits, by what they do: the author's name, else the declared capability.
            /** @param {keyof NonNullable<import('../types').NetworkOptions['edits']>} key @param {(e: import('../types').EditInfo) => boolean} where */
            const edit = (key, where) => findEdit(chart, 'network', { name: names[key], where });
            const connect = edit('connect', (e) => e.type === 'network.connect');
            const rewire = edit('rewire', (e) => e.type === 'network.rewire');
            const reverse = edit('reverse', (e) => e.type === 'network.reverse');
            const unlink = edit('unlink', (e) => e.cardinality === 'delete' && e.table === roles.links && e.pick === 'direct');
            const remove = edit('remove', (e) => e.cardinality === 'delete' && e.table === roles.nodes && e.pick === 'direct');
            const create = edit('create', (e) => e.cardinality === 'append' && e.table === roles.nodes && e.pick !== 'direct' && e.type !== 'network.connect');

            // The mark that draws the nodes.
            const nodePiece = chart.scene({ table: roles.nodes }).find((v) => v.index != null && v.channel == null);
            const nodeMark = connect ? rootOf(connect.mark) : nodePiece ? rootOf(nodePiece.mark) : null;

            /** @type {(() => void)[]} */
            const offs = [];
            /** @param {import('../types').UiPart} part */
            const add = (part) => { const off = part.mount(ctx); if (typeof off === 'function') offs.push(off); };

            // The channel a node's category is chosen on: the one asked for, else a discrete fill.
            const asked = typeof menu === 'object' && menu.channel != null ? menu.channel : null;
            const fill = nodeMark ? chart.scale(asked || 'fill', { mark: nodeMark }) : null;
            const channel = asked || (fill && fill.field != null && fill.kind && fill.kind !== 'continuous' && fill.domain && fill.domain.length ? 'fill' : null);
            const category = channel && nodeMark && fill && fill.field != null ? { channel, mark: nodeMark } : null;

            // A new node put on a link, at a point on it: needs a named create, connect and rewire.
            const linkMark = rewire ? rootOf(rewire.mark) : null;
            const split = create && create.name != null && connect && connect.name != null && rewire && rewire.name != null && linkMark
                ? (/** @type {number} */ link, /** @type {import('../types').Point} */ at) => splitLink(chart, {
                    roles: /** @type {{ nodes: string, links: string }} */ (roles), linkMark, nodeMark, category,
                    create, createName: /** @type {string} */ (create.name), connectName: /** @type {string} */ (connect.name), rewireName: /** @type {string} */ (rewire.name),
                }, link, at)
                : null;

            const showPorts = ports && !!(connect || rewire || unlink);
            // The author's link icons, each with the edit it names, found once.
            const extra = linkItems.map((item) => ({
                item,
                info: item.edit != null ? findEdit(chart, 'network', { name: item.edit }) : null,
            })).filter((b) => b.item.edit == null || b.info);
            const showLinks = !!links && !!(reverse || unlink || split || extra.length);
            if (showPorts || showLinks) {
                offs.push(mountIcons(ctx, {
                    roles, nodeMark, category,
                    connect: showPorts ? connect : null,
                    rewire: showPorts ? rewire : null,
                    create: showPorts ? create : null,
                    unlink, reverse, split, extra, showPorts, showLinks,
                }));
            }

            if (menu) {
                if (asked && !(fill && fill.field != null)) {
                    warn('edit-never-fires', `ui:network:channel:${asked}`, `ui.network: the node mark binds no field on its "${asked}" channel, so the menu offers no categories.`);
                }
                /** @type {import('../types').MenuEntry[]} */
                const entries = [
                    ...(create && create.name ? [category ? { edit: create.name, ...category, label: 'Add' } : { edit: create.name, label: 'Add node' }] : []),
                    ...(category ? [category] : []),
                    { separator: true },
                    ...(reverse && reverse.name ? [{ edit: reverse.name, label: 'Reverse', icon: 'swap' }] : []),
                    ...(unlink && unlink.name ? [{ edit: unlink.name, label: 'Remove link' }] : []),
                    ...(remove && remove.name ? [{ edit: remove.name, label: 'Remove' }] : []),
                ];
                if (entries.length > 1) add(contextMenu({ items: entries }));
            }

            if (resize && nodeMark && (chart.scale('width', { mark: nodeMark }) || chart.scale('height', { mark: nodeMark }))) {
                add(handles({ on: { mark: nodeMark }, resize: true }));
            }

            return () => { offs.splice(0).forEach((off) => off()); };
        },
    };
}

/**
 * The icons beside a port and on a link: one set at a time, the port's first.
 *
 * At a port: "+" adds a node on that side, linked from this one; the link icon
 * connects to a node already there; detach shows where a link is docked.
 * On a link: reverse, a new node in between, remove, then the author's own.
 * @param {import('../types').UiContext} ctx
 * @param {{
 *   roles: { nodes: string | null, links: string | null },
 *   nodeMark: string | null,
 *   category: { channel: string, mark: string } | null,
 *   connect: import('../types').EditInfo | null,
 *   rewire: import('../types').EditInfo | null,
 *   create: import('../types').EditInfo | null,
 *   unlink: import('../types').EditInfo | null,
 *   reverse: import('../types').EditInfo | null,
 *   split: ((link: number, at: import('../types').Point) => void) | null,
 *   extra: { item: import('../types').ActionItem, info: import('../types').EditInfo | null }[],
 *   showPorts: boolean,
 *   showLinks: boolean,
 * }} found
 * @returns {() => void}
 */
function mountIcons(ctx, found) {
    const { chart } = ctx;
    const { roles, nodeMark, category, connect, rewire, create, unlink, reverse, split, extra, showPorts, showLinks } = found;
    const nodes = /** @type {string} */ (roles.nodes);
    const linksTable = /** @type {string} */ (roles.links);
    const { gap, size } = chart.theme.ui;
    const nameOf = (/** @type {import('../types').EditInfo | null} */ e) => (e && e.name != null ? e.name : null);
    const connectName = nameOf(connect), rewireName = nameOf(rewire), createName = nameOf(create);
    const unlinkName = nameOf(unlink), reverseName = nameOf(reverse);
    // Any named edit on the link mark, to light a link with.
    const linkLighter = unlinkName || reverseName || rewireName;

    /** @typedef {{ kind: 'port', view: import('../types').SceneView } | { kind: 'link', view: import('../types').SceneView, at: import('../types').Point }} Target */

    // The way out of a node at a port: from the node's middle through the port,
    // else the side's own normal, turned with the node.
    /** @param {import('../types').SceneView} port @returns {import('../types').Point} */
    const awayFrom = (port) => {
        const c = port.index != null ? centreOf(chart, nodes, port.index) : null;
        const p = port.center;
        const len = c && p ? Math.hypot(p.x - c.x, p.y - c.y) : 0;
        return c && p && len > 1e-6 ? { x: (p.x - c.x) / len, y: (p.y - c.y) / len } : outwardOf(port);
    };
    const samePort = (/** @type {any} */ a, /** @type {any} */ b) => !!a && !!b && a.mark === b.mark && a.index === b.index && a.side === b.side;
    const portsNow = () => chart.scene({ table: nodes, channel: 'port' }).filter((p) => p.index != null && p.center);
    // The link ends docked at a port: those it is the nearest port to.
    /** @param {import('../types').SceneView} port */
    const dockedAt = (port) => {
        const all = portsNow();
        return chart.scene({ table: linksTable }).filter((v) => {
            if ((v.channel !== 'source' && v.channel !== 'target') || v.index == null || !v.center) return false;
            const c = v.center;
            let nearest = null;
            let best = Infinity;
            for (const p of all) {
                const d = Math.hypot(c.x - /** @type {any} */ (p.center).x, c.y - /** @type {any} */ (p.center).y);
                if (d < best) { best = d; nearest = p; }
            }
            return best <= DOCKED && samePort(nearest, port);
        });
    };

    // A node's box: the largest piece its mark draws for the row.
    /** @param {number} index */
    const boxOf = (index) => {
        const boxes = chart.scene({ table: nodes, index }).filter((v) => v.box && v.channel == null)
            .map((v) => /** @type {import('../types').Box} */ (v.box));
        return boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;
    };
    // Is a node drawn at this point?
    /** @param {import('../types').Point} p */
    const nodeAt = (p) => { const v = chart.hit(p, { reach: 6 }); return !!v && v.table === nodes; };
    // Every node's box, to keep a new one clear of them.
    const allBoxes = () => {
        /** @type {Map<number, import('../types').Box>} */
        const byRow = new Map();
        for (const v of chart.scene({ table: nodes })) {
            if (v.index == null || !v.box || v.channel != null) continue;
            const had = byRow.get(v.index);
            if (!had || v.box.width * v.box.height > had.width * had.height) byRow.set(v.index, v.box);
        }
        return [...byRow.values()];
    };

    // Where a new node goes beside a port: one gap out from that side, kept
    // inside the plot, and moved along the side until it overlaps no node.
    /** @param {import('../types').SceneView} port */
    const spotBeside = (port) => {
        // Straight out from the port, turned with its node.
        const out = outwardOf(port);
        const box = boxOf(/** @type {number} */ (port.index)) || { x: 0, y: 0, width: 80, height: 40 };
        const c = /** @type {import('../types').Point} */ (port.center);
        // The screen axis nearest that direction, for stepping aside.
        const sideways = Math.abs(out.x) >= Math.abs(out.y);
        const along = Math.abs(out.x) * box.width + Math.abs(out.y) * box.height;
        const across = sideways ? box.height : box.width;
        const m = chart.metrics();
        const hw = box.width / 2, hh = box.height / 2;
        // The new node is the size of this one: keep its whole box in the plot.
        const fit = (/** @type {import('../types').Point} */ p) => ({
            x: Math.max(hw, Math.min(m.innerWidth - hw, p.x)),
            y: Math.max(hh, Math.min(m.innerHeight - hh, p.y)),
        });
        const others = allBoxes();
        const free = (/** @type {import('../types').Point} */ p) => others.every((b) => p.x + hw + SPAWN_CLEAR <= b.x || b.x + b.width + SPAWN_CLEAR <= p.x - hw
            || p.y + hh + SPAWN_CLEAR <= b.y || b.y + b.height + SPAWN_CLEAR <= p.y - hh);
        const base = { x: c.x + out.x * (SPAWN_GAP + along / 2), y: c.y + out.y * (SPAWN_GAP + along / 2) };
        // Nearest first: straight out, then stepped across the side (down or up
        // for a left/right port, sideways for a top/bottom one), then a row further out.
        for (const far of [0, 1, 2]) {
            for (const k of [0, 1, -1, 2, -2, 3, -3]) {
                const further = far * (along + SPAWN_CLEAR * 2);
                const step = k * (across + SPAWN_CLEAR * 2);
                const p = fit({
                    x: base.x + out.x * further + (sideways ? 0 : step),
                    y: base.y + out.y * further + (sideways ? step : 0),
                });
                if (free(p)) return p;
            }
        }
        return fit(base);
    };

    // Add a node and link this port to it, as one undo step. The new node is
    // like the one it grows from: same category, same size.
    /** @param {import('../types').SceneView} port @param {import('../types').Point} [at] */
    const spawn = (port, at) => {
        if (!createName || !connectName || !create || port.index == null) return;
        const from = port.index;
        const side = /** @type {string} */ (port.side);
        const spot = at || spotBeside(port);
        const linksBefore = rowsIn(chart, linksTable).length;
        const end = chart.transaction();
        let made = false;
        let linked = false;
        try {
            const added = addNodeLike(chart, { nodes, nodeMark, category, create, createName }, spot, from);
            if (added == null) return;
            made = true;
            // Land on the new node's port nearest this one (the facing side, when
            // the node sits straight out), else on its body.
            const facing = portsNear(chart, nodes, added, port.center || spot)[0];
            const to = facing ? /** @type {import('../types').Point} */ (facing.center) : centreOf(chart, nodes, added) || spot;
            dropAt(chart.control(connectName, { index: from, channel: 'port', side }), to);
            linked = rowsIn(chart, linksTable).length === linksBefore + 1;
        } finally { end(); }
        // A node the link could not reach is not what was asked for: take it back.
        if (made && !linked && chart.canUndo()) {
            chart.undo();
            warn('write-refused', 'ui:network:spawn', 'ui.network: "+" added a node but the link to it was refused (a constraint, or a port that only takes incoming links), so the node was removed again.');
        }
    };

    const group = hoverGroup(ctx, {
        /** @returns {Target | null} */
        find(point) {
            const s = Math.min(1, chart.metrics().scale || 1);
            if (showPorts) {
                /** @type {import('../types').SceneView | null} */
                let near = null;
                let best = Infinity;
                for (const v of portsNow()) {
                    const d = Math.hypot(point.x - /** @type {any} */ (v.center).x, point.y - /** @type {any} */ (v.center).y);
                    if (d < best) { best = d; near = v; }
                }
                if (near && best <= PORT_REACH / s) return { kind: 'port', view: near };
            }
            if (showLinks) {
                const under = chart.hit(point, { reach: LINK_REACH / s });
                if (under && under.table === linksTable && under.index != null) return { kind: 'link', view: under, at: point };
            }
            return null;
        },
        // A selected link shows its icons at its middle. A node's icons belong to a
        // port, not the row, so a selected node shows none (its grips still show).
        /** @returns {Target | null} */
        resting() {
            if (!showLinks) return null;
            const picked = chart.scene({ table: linksTable }).filter((v) => v.index != null && v.channel == null && v.center && v.selected);
            if (!picked.length) return null;
            const low = Math.min(...picked.map((v) => /** @type {number} */ (v.index)));
            const view = /** @type {import('../types').SceneView} */ (picked.find((v) => v.index === low));
            return { kind: 'link', view, at: /** @type {import('../types').Point} */ (view.center) };
        },
        same: (a, b) => a.kind === b.kind && (a.kind === 'port' ? samePort(a.view, b.view) : a.view.index === b.view.index),
        // A port's icons go outward from it. A link's sit where the pointer met it.
        anchor(t) {
            if (t.kind === 'link') return t.at;
            const p = chart.scene({ mark: t.view.mark, index: /** @type {number} */ (t.view.index), channel: 'port', side: /** @type {string} */ (t.view.side) })[0];
            return p ? p.center : null;
        },
        placement(t) {
            if (t.kind === 'port') {
                const off = gap + 6;
                // Out from the node through the port (on a round or turned node, the
                // outline's way out there), from the screen side nearest that way.
                const n = awayFrom(t.view);
                const at = Math.abs(n.x) >= Math.abs(n.y) ? (n.x > 0 ? 'right' : 'left') : (n.y > 0 ? 'bottom' : 'top');
                const s = OUTWARD[at];
                const dx = Math.round((n.x - s.x) * off), dy = Math.round((n.y - s.y) * off);
                return dx || dy ? { at, offset: off, dx, dy } : { at, offset: off };
            }
            // Off the link's line: out along its normal, on the upper side.
            const far = gap + 6 + size / 2;
            const ends = chart.scene({ mark: t.view.mark, index: /** @type {number} */ (t.view.index) })
                .filter((v) => (v.channel === 'source' || v.channel === 'target') && v.center);
            if (ends.length < 2) return { at: 'top', offset: gap + 6 };
            const a = /** @type {import('../types').Point} */ (ends[0].center), b = /** @type {import('../types').Point} */ (ends[1].center);
            const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            let nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
            if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
            return { at: 'center', dx: Math.round(nx * far), dy: Math.round(ny * far) };
        },
        // Mark what the icons belong to, as the chart marks a hovered piece.
        light(t, lit) {
            const type = lit ? 'pointerover' : 'pointerout';
            if (t.view.index == null) return;
            if (t.kind === 'port') {
                // Through the port's own connect: another mark's would name a row it does not draw.
                const side = /** @type {string} */ (t.view.side);
                const own = chart.edits({ table: nodes, index: t.view.index, channel: 'port', side })
                    .find((e) => e.type === 'network.connect' && e.name != null);
                if (own) chart.control(/** @type {string} */ (own.name), { index: t.view.index, channel: 'port', side }).emit({ type });
            }
            if (t.kind === 'link' && linkLighter) chart.control(linkLighter, t.view.index).emit({ type });
        },
        build(t, add, onClear) {
            const stroke = { onStart: () => group.busy(true), onDone: () => { group.busy(false); group.show(null); } };
            // A click listener that goes with the buttons: a fading button keeps no write.
            /** @param {HTMLElement} el @param {(e: Event) => void} fn @param {boolean} [capture] */
            const onClick = (el, fn, capture = false) => {
                el.addEventListener('click', fn, capture);
                onClear(() => el.removeEventListener('click', fn, capture));
            };
            if (t.kind === 'link') {
                const index = /** @type {number} */ (t.view.index);
                // A link edit that would change nothing here (a reverse onto a link
                // whose opposite is there, a locked row) is not offered.
                const can = (/** @type {string} */ name) => chart.edits({ table: linksTable, index }).some((e) => e.name === name && e.available);
                if (reverseName && can(reverseName)) {
                    const btn = ctx.button({ icon: 'swap', label: 'Reverse link' });
                    onClick(btn, () => { group.show(null); chart.control(reverseName, index).fire(); });
                    add(btn);
                }
                if (split) {
                    const at = t.at;
                    const btn = ctx.button({ icon: 'plus', label: 'Add a node in between' });
                    onClick(btn, () => { group.show(null); split(index, at); });
                    add(btn);
                }
                if (unlinkName && can(unlinkName)) {
                    const btn = ctx.button({ icon: 'trash', label: 'Remove link', tone: 'danger' });
                    onClick(btn, () => { group.show(null); chart.control(unlinkName, index).fire(); });
                    add(btn);
                }
                // The author's own, as `ui.actions` items: an edit to drive on the link, or a click.
                const view = t.view;
                for (const { item, info } of extra) {
                    if (typeof item.show === 'function' && !item.show(view)) continue;
                    if (info && (info.table !== linksTable || !can(/** @type {string} */ (info.name)))) continue;
                    const btn = ctx.button({ icon: item.icon, label: item.label, tone: item.tone });
                    if (info && info.name != null && info.gesture === 'drag') {
                        onClear(driveStroke(ctx, btn, info.name, () => ({ index }), stroke));
                    } else {
                        onClick(btn, () => {
                            group.show(null);
                            if (info && info.name != null) chart.control(info.name, index).fire();
                            else if (typeof item.onClick === 'function') item.onClick(view);
                        });
                    }
                    add(btn);
                }
                return;
            }

            const port = t.view;
            const index = /** @type {number} */ (port.index);
            const side = /** @type {string} */ (port.side);
            const here = connect && connectName
                ? chart.edits({ mark: connect.mark, index, channel: 'port', side }).find((e) => e.name === connectName) || null
                : null;

            // "+": a new node on this side, linked from here. Dragged, it draws a
            // link instead, and makes the node where the link is dropped on nothing.
            if (here && connectName && createName) {
                const btn = ctx.button({ icon: 'plus', label: 'Add a linked node' });
                /** @type {import('../types').EditControl | null} */
                let live = null;
                let linksBefore = 0;
                onClear(ctx.drag(btn, {
                    click: () => { group.show(null); spawn(port); },
                    start: ({ point }) => {
                        group.busy(true);
                        linksBefore = rowsIn(chart, linksTable).length;
                        live = chart.control(connectName, { index, channel: 'port', side });
                        live.begin(point);
                    },
                    move: ({ point }) => { if (live) live.emit({ type: 'drag', x: point.x, y: point.y }); },
                    end: ({ point }) => {
                        const c = live;
                        live = null;
                        if (c) { c.emit({ type: 'drag', x: point.x, y: point.y }); c.end(); }
                        group.busy(false);
                        group.show(null);
                        if (rowsIn(chart, linksTable).length === linksBefore && !nodeAt(point)) spawn(port, point);
                    },
                    cancel: () => { if (live) live.cancel(); live = null; group.busy(false); group.show(null); },
                }));
                add(btn);
            }

            // Link: to a node that is already there.
            if (here && here.available && connectName) {
                const btn = ctx.button({ icon: 'link', label: 'Link to a node' });
                onClear(driveStroke(ctx, btn, connectName, () => ({ index, channel: 'port', side }), stroke));
                add(btn);
            }

            // Detach: drag re-points the docked end, a click removes the link.
            const docked = dockedAt(port);
            if (docked.length && (rewireName || unlinkName)) {
                const btn = ctx.button({ icon: 'unlink', label: docked.length > 1 ? 'Detach a link' : 'Detach link' });
                const first = docked[0];
                /** @param {import('../types').SceneView} end */
                const removeLink = (end) => { if (unlinkName && end.index != null) chart.control(unlinkName, end.index).fire(); };
                // With several links here, say which.
                const choose = () => {
                    const rows = rowsIn(chart, linksTable);
                    // The columns the link names its nodes by, whatever they are called.
                    const cols = linkColumns(chart, { nodes, links: linksTable });
                    ctx.menu(docked.map((end) => {
                        const row = /** @type {any} */ (rows[/** @type {number} */ (end.index)] || {});
                        const other = cols ? row[end.channel === 'source' ? cols.target : cols.source] : null;
                        return { label: `Remove link ${end.channel === 'source' ? 'to' : 'from'} ${other != null ? other : '?'}`, tone: /** @type {const} */ ('danger'), onSelect: () => removeLink(end) };
                    }), port.center || { x: 0, y: 0 });
                };
                const click = () => { group.show(null); if (docked.length > 1) choose(); else removeLink(first); };
                if (rewireName) {
                    onClear(driveStroke(ctx, btn, rewireName, () => ({ index: first.index, channel: first.channel }), stroke));
                    // A click removes when the spec lets a link be removed; else it arms the re-point.
                    if (unlinkName) onClick(btn, (e) => { e.stopImmediatePropagation(); click(); }, true);
                } else {
                    onClick(btn, click);
                }
                add(btn);
            }
        },
    });

    return () => group.dispose();
}
