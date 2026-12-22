// port.ts — the ports of a node: where a link may meet it.
//
//   sticker({ channels: { …, ports: { value: { out: ['right'], in: ['left'] },
//                                     edit: edit.network.connect() } } })
//
// `ports` is a channel on the node mark. Everything ports mean lives here, in two
// parts, so either can move without the other:
//
//   which sides of a node accept a link end, and which way   `portRule`,
//                                                             `portRolesOf`, `portSidesFor`
//   the dots that host `connect`                              `portFeature`, `portAnchor`,
//                                                             `portKey`
//
// The engine desugars the channel into a sibling port feature (`portFeature`)
// placed on the host's `nodeBox`, so a drag on a port reaches `connect`, never the
// host's `move`. Port nodes are `onHover`; the engine's state pass decides which
// ones show. `link` and the network edits ask the functions here and never read
// the channel themselves.

import { rawChannel, resolveHandles } from './mark.ts';
import { LINK_SIDES } from './linkRouter.ts';
import { dock } from './linkDock.ts';
import { isDirected, tableNamed } from '../core/schema.ts';
import { warn } from '../core/dev.ts';
import type { Datum, Edit, FeatureNode, Mark, MarkBuildContext, ScaleMap, SchemaSpec } from '../types.ts';
import type { DockBox } from './linkDock.ts';
import type { Feature } from '../core/engine/types.ts';

/**
 * Which way a link may use each edge of one node, from a `ports` value: a map from
 * side to 'out' | 'in' | 'both', or null for no ports at all.
 *
 *   true                     all four, both ways
 *   'right' | ['left', …]    those sides, both ways
 *   { out: […], in: […] }    leave by `out`, enter by `in` (a side in both is 'both')
 *   false | [] | null        none
 *
 * On a links table declared `directed: false` there is no "out" or "in", so a split
 * collapses to its union, with a warning.
 * @param value the channel's value for one row
 * @param directed the links table's `directed`
 */
export function portRolesOf(
    value: any,
    directed: boolean | undefined,
): Record<string, 'out' | 'in' | 'both'> | null {
    if (value == null || value === false) return null;
    const roles: Record<string, 'out' | 'in' | 'both'> = {};
    const sidesOf = (v: any, where: string) => {
        const list = v === true ? LINK_SIDES : Array.isArray(v) ? v : v == null ? [] : [v];
        return list.filter((s: any) => {
            if (LINK_SIDES.includes(s)) return true;
            warn(
                'invalid-value', `ports:side:${s}`,
                `ports got ${JSON.stringify(s)}${where}, which is not an edge. Use any of ` +
                `${LINK_SIDES.map((x) => `"${x}"`).join(', ')}. Skipping it.`, { at: 'channels.ports' }
            );
            return false;
        });
    };
    if (value === true || typeof value === 'string' || Array.isArray(value)) {
        for (const s of sidesOf(value, '')) roles[s] = 'both';
    } else if (typeof value === 'object') {
        const out = sidesOf(value.out, ' in `out`');
        const into = sidesOf(value.in, ' in `in`');
        if (directed === false && (value.out || value.in)) {
            warn(
                'ignored-option', 'ports:undirected',
                'ports splits its sides into `out` and `in`, but the links table is declared ' +
                'directed: false, so a link has no direction to leave or enter by. Using every ' +
                'side listed, both ways. List them as one array instead.', { at: 'channels.ports' }
            );
            for (const s of [...out, ...into]) roles[s] = 'both';
        } else {
            for (const s of out) roles[s] = 'out';
            for (const s of into) roles[s] = roles[s] === 'out' ? 'both' : 'in';
        }
    } else {
        warn(
            'invalid-value', 'ports:value',
            `ports got ${JSON.stringify(value)}. Use true, a side, a list of sides, or ` +
            '{ out: [...], in: [...] }.', { at: 'channels.ports' }
        );
        return null;
    }
    return Object.keys(roles).length ? roles : null;
}

/**
 * The ports rule of the feature hosting ports: one row's sides and roles, or null
 * for none. The engine hands it to `link` and the network edits (`nodePorts`).
 * @param feature the port feature (`portFeature`)
 */
export function portRule(
    feature: any,
    schema: SchemaSpec,
): (row: Datum, index: number, rows: Datum[]) => Record<string, 'out' | 'in' | 'both'> | null {
    const directed = portsDirected(feature, schema);
    return (row, index, rows) => portRolesOf(rawChannel(feature.channels, 'ports', row, false, index, rows), directed);
}

/**
 * The sides of one node a link end may use, from its roles: null when the node
 * declares no ports (any side), else the list (possibly empty).
 */
export function portSidesFor(
    roles: Record<string, string> | null | undefined,
    end: 'source' | 'target',
): string[] | null {
    if (!roles) return null;
    return LINK_SIDES.filter((s) => roleAllows(roles[s] as any, end));
}

/** Where a port sits on its node: the middle of its side, on the node's outline. */
export function portAnchor(box: DockBox, side: string): { x: number, y: number } {
    const at = dock(box, { side }, { x: box.cx, y: box.cy });
    return { x: at.x, y: at.y };
}

/**
 * The key of one port as a drop target: table, node row and edge. The engine
 * lights the port nodes whose keys a drag could land on, across features.
 */
export function portKey(table: string, index: number, side: string) {
    return `${table}\u0000${index}\u0000${side}`;
}

/** Whether a link end can use `role`. A source end leaves, a target end enters. */
export function roleAllows(role: 'out' | 'in' | 'both' | undefined, end: 'source' | 'target') {
    if (!role) return false;
    return role === 'both' || role === (end === 'source' ? 'out' : 'in');
}

/**
 * Is the links table a port feature's links go to directed: the table its
 * `connect` edit writes, else the only links table.
 * @param feature a port feature
 */
export function portsDirected(feature: Feature, schema: SchemaSpec): boolean | undefined {
    const edit = (feature.edits || []).find((e: Edit) => e && e.table != null);
    return isDirected(schema, edit ? tableNamed(schema, edit.table).table : undefined);
}

/**
 * The port feature a `ports` channel desugars into, built once per host. The
 * channel's edit becomes a mark-level edit (it writes the link table); the value
 * is read raw, per row.
 * @param host the feature carrying `channels.ports`
 * @param spec that channel (`{ value | fn | field, edit? }`)
 */
export function portFeature(host: any, spec: any): Mark {
    const { edit, ...value } = spec || {};
    const channels = { ports: value };
    const feature: Feature = {
        id: `${host.id}/ports`,
        type: 'port',
        // Same table and glyph as its node, so it paints with it.
        table: host.table,
        ...(host.glyph ? { glyph: host.glyph } : {}),
        // A node drawn past the clip keeps its ports with it.
        ...(host.clip === false ? { clip: false } : {}),
        channels,
        edits: edit ? [edit] : [],
        rawChannels: ['ports'],
        discreteScale: 'point',
        portHost: host,

        build: (
            currentData: Datum[],
            scales: ScaleMap,
            width: number,
            height: number,
            context?: MarkBuildContext,
        ): FeatureNode[] => {
            if (typeof host.nodeBox !== 'function') return [];
            const handle = resolveHandles(scales, {});
            const directed = context && context.schema ? portsDirected(feature, context.schema) : undefined;
            const out: FeatureNode[] = [];
            currentData.forEach((d, index) => {
                if (!d) return;
                const roles = portRolesOf(
                    rawChannel(channels, 'ports', d, false, index, currentData), directed
                );
                if (!roles) return;
                const box = host.nodeBox(d, index, currentData, scales, width, height);
                if (!box) return;
                for (const side of LINK_SIDES) {
                    const role = roles[side];
                    if (!role) continue;
                    const at = portAnchor(box, side);
                    out.push({
                        type: 'circle',
                        cx: at.x,
                        cy: at.y,
                        r: handle.size,
                        fill: handle.fill,
                        stroke: handle.stroke,
                        strokeWidth: handle.strokeWidth,
                        channel: 'port',
                        side,
                        portRole: role,
                        // The node's turn, so a reader knows which way the port faces.
                        ...(box.angle ? { angle: box.angle } : {}),
                        onHover: true,
                        // On the host's outline: above the host and its hover outline.
                        atop: true,
                        data: d,
                        index,
                    });
                }
            });
            return out;
        },
    };
    return feature;
}
