import { resolveChannels } from '../../edit/route.ts';
import { markCenter } from '../../edit/shared.ts';
import { distanceToMark, hitTestAny } from '../../edit/pick.ts';
import { fillBox } from '../../renderers/shared.ts';
import { textBox } from '../measure.ts';
import { fieldsOf } from '../schema.ts';
import { driverFor, rowTargeted } from '../../edit/drivers/index.ts';
import { semanticView } from './semantics.ts';
import { drawsRows } from '../util.ts';
import type {
    ChartSpec, Datum, Edit, EditInfo, FeatureNode, ScaleMap, SceneQuery, SceneView, SchemaSpec,
} from '../../types.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

/**
 * The chart's read surface: what is drawn and where, the scales, the edits a row
 * answers to, the chart's size and its pixel spaces. For UI built outside the
 * chart (the `ui` namespace, or anyone's own). Observation only: nothing here
 * writes, and every value handed out is a copy.
 */
export function createView(
    chart: ChartState,
    deps: {
  spec: ChartSpec,
  stages: ReturnType<typeof import('./stages.ts').createStages>,
  features: Feature[],
  featureNodes: Record<string, any[]>,
  ui: Interaction,
  container: HTMLElement,
  schemaSpec: SchemaSpec,
  tableOf: (feature: Feature) => any[],
  rowIndexOf: (name: string, i: number) => number,
  reportedIndexOf: (name: string, j: number) => number | null,
  frameScalesFor: (feature: Feature, node: any, index?: number | null) => ScaleMap | null,
  activeEdits: (feature: Feature) => Edit[],
  isLockedIn: (table: string) => ((d: Datum, i: number) => boolean) | null | undefined,
  selectionIn: (table: string) => Set<number>,
  portAvailable: (feature: Feature, node: FeatureNode, geoCache?: Map<any, any> | null) => boolean,
  stepFires: (feature: Feature, edit: Edit, node: FeatureNode) => boolean,
  setsContainsRule?: ((row: Datum, i: number, rows: Datum[]) => boolean) | null,
  handleKey: (node: any) => string,
  visibleAt: (nodes: FeatureNode[], x: number, y: number) => any[],
},
) {
    const {
        features, featureNodes, ui, container, schemaSpec, tableOf, rowIndexOf, reportedIndexOf,
        frameScalesFor, activeEdits, isLockedIn, selectionIn, portAvailable, stepFires, setsContainsRule = null, handleKey, visibleAt,
    } = deps;

    // Does a mark name mean this feature? A mark's own id means that mark alone;
    // a glyph's id means every part of it ('sticker' -> 'sticker/body', its ports…).
    const ids = new Set(features.map((f) => f.id));
    const named = (feature: Feature, mark: string) => (ids.has(mark) ? feature.id === mark : String(feature.id).startsWith(`${mark}/`));
    // Nodes that are the engine's own (ghosts, overlays, hit targets), not the drawing.
    const internal = (n: FeatureNode) => !n || n.ghost || n.guide || n.effect || n.background || n.hit || n.rough;
    // Hidden by the state pass: an `onHover` node (a port, a link's end) at rest.
    const hidden = (n: FeatureNode) => !!(n.onHover && n.effectStyle && n.effectStyle.opacity === 0);

    const boxOf = (node: any): { x: number, y: number, width: number, height: number } | null => {
        if (node.type === 'text') return textBox(node);
        if (node.type === 'line') {
            return {
                x: Math.min(node.x1, node.x2), y: Math.min(node.y1, node.y2),
                width: Math.abs(node.x2 - node.x1), height: Math.abs(node.y2 - node.y1),
            };
        }
        if (node.type === 'image' && node.width != null) return { x: node.x, y: node.y, width: node.width, height: node.height };
        return fillBox(node);
    };

    // Halfway along an open polyline (a link), by length.
    const midOf = (pts: number[][]): { x: number, y: number } | null => {
        if (pts.length < 2) return pts.length ? { x: pts[0][0], y: pts[0][1] } : null;
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        let left = total / 2;
        for (let i = 1; i < pts.length; i++) {
            const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            if (seg >= left && seg > 0) {
                const t = left / seg;
                return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t };
            }
            left -= seg;
        }
        return { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
    };

    const centerOf = (node: FeatureNode, box: { x: number, y: number, width: number, height: number } | null) => {
        // An open path's box centre is off the line; its midpoint is on it.
        if (node.type === 'path' && !node.polygon && node.cx == null) {
            const pts = (node.points || []).filter((p: any) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
            if (pts.length) return midOf(pts);
            // A curve with no polyline: where its label and editor sit.
            const e = node.editBox;
            if (e) return { x: e.x + e.width / 2, y: e.y + e.height / 2 };
        }
        const c = markCenter(node);
        if (c && node.type !== 'text') return { x: c.cx, y: c.cy };
        if (box) return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        return c ? { x: c.cx, y: c.cy } : null;
    };

    const viewOf = (feature: Feature, node: FeatureNode): SceneView => {
        const rows = drawsRows(feature) && feature.table != null;
        const box = boxOf(node);
        const key = handleKey(node);
        const sameHandle = (s: any) => !!s && s.featureId === feature.id && s.index === node.index;
        return {
            mark: feature.id,
            table: rows ? feature.table : null,
            index: rows && node.index != null ? reportedIndexOf(feature.table, node.index) : null,
            type: node.type,
            channel: node.channel != null ? node.channel : null,
            side: node.side != null ? node.side : null,
            box,
            center: centerOf(node, box),
            angle: node.angle || 0,
            // A copy, cloned when read.
            get datum() {
                const d = rows && node.index != null ? tableOf(feature)[node.index] : node.data;
                return d == null ? null : structuredClone(d);
            },
            // A link's drawn line and where its label sits, on every piece of its row.
            get route() {
                const r = node.linkRoute;
                return Array.isArray(r) ? r.map((p: number[]) => ([p[0], p[1]] as [number, number])) : null;
            },
            labelPoint: node.linkLabel ? { x: node.linkLabel.x, y: node.linkLabel.y } : null,
            hovered: sameHandle(ui.hover) && handleKey(ui.hover!.node) === key,
            selected: rows && node.index != null && selectionIn(feature.table).has(node.index),
            grabbed: sameHandle(ui.grab) && ui.grab!.handle === key,
            visible: !hidden(node),
            editable: !!node.editable,
            locked: !!node.locked,
        };
    };

    // The live nodes a query names, with their features, in paint order.
    const find = (query: SceneQuery = {}): { feature: Feature, node: FeatureNode }[] => {
        const out: { feature: Feature, node: FeatureNode }[] = [];
        for (const feature of features) {
            if (query.mark != null && !named(feature, query.mark)) continue;
            if (query.table != null && feature.table !== query.table) continue;
            const row = query.index != null && feature.table != null ? rowIndexOf(feature.table, query.index) : null;
            for (const node of featureNodes[feature.id] || []) {
                if (internal(node)) continue;
                if (query.index != null && (!drawsRows(feature) || node.index !== row)) continue;
                if (query.channel != null && node.channel !== query.channel) continue;
                if (query.side != null && node.side !== query.side) continue;
                out.push({ feature, node });
            }
        }
        return out;
    };

    const scene = (query?: SceneQuery) => find(query).map(({ feature, node }) => viewOf(feature, node));

    // The live node a view names in this frame, or null. For the engine only:
    // `chart.emit` takes a view where a renderer would send the node.
    const nodeOf = (view: any) => {
        if (!view || typeof view.mark !== 'string' || view.index == null) return null;
        const found = find({
            mark: view.mark, index: view.index,
            ...(view.channel != null ? { channel: view.channel } : {}),
            ...(view.side != null ? { side: view.side } : {}),
        }).find(({ node }) => view.type == null || node.type === view.type);
        return found ? found.node : null;
    };

    // How far a point is from a node: 0 on it. A rect and a text are measured to
    // their box on both axes (a rect's pick distance runs along its band only).
    const distanceTo = (node: FeatureNode, x: number, y: number) => {
        if (node.type === 'rect' || node.type === 'text' || node.type === 'image') {
            const b = boxOf(node);
            if (!b) return Infinity;
            const dx = Math.max(b.x - x, 0, x - (b.x + b.width));
            const dy = Math.max(b.y - y, 0, y - (b.y + b.height));
            return Math.hypot(dx, dy);
        }
        const d = distanceToMark(node, x, y);
        if (node.type === 'circle') return Math.max(0, d - (node.r != null ? node.r : 5));
        return d;
    };

    // What is drawn at a point: the topmost visible node there, else with `reach`
    // the nearest one within it.
    const hit = (point: { x: number, y: number }, options: { reach?: number } = {}) => {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
        const { x, y } = point;
        const reach = options && options.reach != null && options.reach > 0 ? options.reach : 0;
        let near: { feature: Feature, node: FeatureNode, d: number } | null = null;
        for (let i = features.length - 1; i >= 0; i--) {
            const feature = features[i];
            const nodes = visibleAt(featureNodes[feature.id] || [], x, y).filter((n) => !internal(n) && !hidden(n));
            const on = hitTestAny(nodes, x, y);
            if (on) return viewOf(feature, on);
            if (!reach) continue;
            for (let j = nodes.length - 1; j >= 0; j--) {
                if (nodes[j].index == null) continue;
                const d = distanceTo(nodes[j], x, y);
                if (d <= reach && (!near || d < near.d)) near = { feature, node: nodes[j], d };
            }
        }
        return near ? viewOf(near.feature, near.node) : null;
    };

    // A channel's scale as plain functions and capability flags. Read off the
    // mark that encodes it (the first that binds a field there), or the chart's
    // shared scale when no mark is named. A snapshot: read it again after a render.
    const scale = (channel: string, options: { mark?: string, index?: number } = {}) => {
        const { mark, index } = options || {};
        const binds = (f: Feature) => !!(f.channels && f.channels[channel] && f.channels[channel].field != null);
        const feature = features.find((f) => drawsRows(f) && binds(f) && (mark == null || named(f, mark))) || null;
        if (mark != null && !feature) return null;
        const row = feature && index != null && feature.table != null ? rowIndexOf(feature.table, index) : null;
        const scales = (feature && frameScalesFor(feature, null, row)) || chart.scales;
        const resolved = feature ? resolveChannels([channel], feature.channels || {}, scales, feature)[0] : null;
        const s = (resolved ? resolved.scale : scales[channel]) as any;
        const field = resolved ? resolved.field : (s && s.fields ? s.fields[0] : null);
        if (!s && field == null) return null;
        const fieldSpec = feature && field != null ? fieldsOf(schemaSpec, feature.table)[field] : null;
        const invertible = !!(s && s.invertible);
        return {
            channel,
            field: field != null ? field : null,
            table: feature ? feature.table : null,
            // A paired scale (lon, lat) places with its partner's value and reads
            // its own value off a whole point.
            encode: s ? (v: any, partner: any) => s.encode(v, undefined, partner) : null,
            invert: invertible
                ? (px: any) => (s.paired ? s.invertPointer(px) : s.invertValue(px))
                : null,
            paired: s && s.paired ? s.paired : null,
            domain: (s && typeof s.domain === 'function' ? [...s.domain()] : null)
                || (fieldSpec && fieldSpec.domain ? [...fieldSpec.domain] : null),
            range: s && typeof s.range === 'function' ? [...s.range()] : null,
            kind: s ? s.kind : null,
            temporal: !!(s && s.temporal),
            invertible,
        };
    };

    // Only this chart can resolve its own descriptors. No engine references
    // are exposed to consumers, including through a nested semantic action.
    const bindings: WeakMap<EditInfo, {feature:Feature, edit:Edit, index?:number, datum:Datum}> = new WeakMap();
    const bindingOf = (info: EditInfo) => bindings.get(info);

    // The edits the marks declare, and whether each can run now. A query narrows
    // them to a mark, a table, a row or one of the row's handles.
    const edits = (query: SceneQuery = {}): EditInfo[] => {
        const out: EditInfo[] = [];
        const portGeo: Map<any, any> = new Map();
        for (const feature of features) {
            if (query.mark != null && !named(feature, query.mark)) continue;
            if (query.table != null && feature.table !== query.table) continue;
            const row = query.index != null && feature.table != null ? rowIndexOf(feature.table, query.index) : null;
            const own = row == null ? [] : (featureNodes[feature.id] || []).filter((n) => !internal(n) && n.index === row
                && (query.channel == null || n.channel === query.channel)
                && (query.side == null || n.side === query.side));
            // A row or handle the mark does not draw has no edits here.
            if (query.index != null && !own.length) continue;
            out.push(...describe(feature, own, row, query.index, portGeo));
        }
        return out;
    };

    const describe = (
        feature: Feature,
        own: any[],
        row: number|null,
        index?: number,
        portGeo: Map<any, any> | null = null,
    ) => {
        const out: EditInfo[] = [];
        const declared = deps.stages.declaredEdits(feature);
        if (!declared.length) return [];
        const live = activeEdits(feature);
        const locked = row != null && own.some((n) => n.locked);
        const lockedIn = feature.table != null ? isLockedIn(feature.table) : null;
        const datum = row != null ? tableOf(feature)[row] : null;
        for (const [slot, edit] of declared.entries()) {
            const grabs = typeof edit.grabs === 'function' ? edit.grabs : null;
            const node = grabs ? own.find((n) => (grabs as any)(n)) : own[0];
            if (row != null && grabs && !node) continue;
            let available = live.includes(edit)
                && !(row != null && (locked || (lockedIn && datum && lockedIn(datum, row))));
            // A port takes a link only if one could land somewhere.
            if (available && node && node.portRole) available = node.portRole !== 'in' && portAvailable(feature, node, portGeo);
            // A step fired on this row must change something (a reverse onto a
            // link whose opposite is there does not).
            if (available && row != null && node) {
                available = stepFires(feature, edit, node);
            }
            const scales = frameScalesFor(feature, node, row) || chart.scales;
            const resolved = resolveChannels(edit.channels || [], feature.channels || {}, scales, feature);
            const fields = fieldsOf(schemaSpec, feature.table);
            const parameters = typeof (edit as any).describeParameters === 'function'
                ? (edit as any).describeParameters({
                    schemaSpec, tables: chart.tables, table: feature.table,
                    index: row, datum, setsContains: setsContainsRule,
                })
                : resolved.map(({ name, field, scale }) => ({
                    channel: name, field, type: fields[field]?.type ?? null,
                    domain: structuredClone(scale?.limit ?? scale?.domain?.() ?? fields[field]?.domain ?? null),
                }));
            const info: EditInfo = {
                id: JSON.stringify([feature.id, slot]),
                operation: driverFor(edit)?.settlesValue && resolved.length === 1
                    && ['x', 'y'].includes(resolved[0].name) && resolved[0].scale?.invertible
                    && (edit.cardinality || tableOf(feature).length === 1) ? 'perform'
                    : !rowTargeted(edit) || !drawsRows(feature) ? 'emit'
                    : edit.gesture === 'commit' ? (edit.cardinality === 'delete' ? 'fire' : 'set')
                    : edit.gesture === 'click' || edit.gesture === 'dblclick' ? 'fire'
                    : edit.gesture === 'drag' && (edit.valuePoint || (edit.inverts === true && resolved.some(c => c.scale?.invertible)))
                        ? 'set' : 'emit',
                parameters,
                name: edit.name != null ? edit.name : null,
                type: edit.type,
                gesture: edit.gesture,
                pick: edit.pick as string,
                channels: [...(edit.channels || [])],
                fields: resolved.map((c) => c.field),
                mark: feature.id,
                table: feature.table != null ? feature.table : null,
                cardinality: edit.cardinality || null,
                // Edits that share a type tell themselves apart by `action`.
                ...(edit.action != null ? { action: edit.action } : {}),
                available,
            };
            bindings.set(info, { feature, edit, index, datum });
            out.push(info);
        }
        return out;
    };

    // The element the renderer draws into: the container's first svg or canvas.
    const surface = () => {
        for (const el of Array.from(container.children || [])) {
            const tag = String(el.tagName).toLowerCase();
            if (tag === 'svg' || tag === 'canvas') return el;
        }
        return null;
    };
    // The drawing's box on the page and how far CSS stretches it (`responsive: 'scale'`).
    const frame = () => {
        const el = surface();
        const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        return {
            left: rect.left, top: rect.top,
            sx: rect.width ? rect.width / chart.curW : 1,
            sy: rect.height ? rect.height / chart.curH : 1,
        };
    };

    const metrics = () => ({
        width: chart.curW,
        height: chart.curH,
        margins: { ...chart.effectiveMargins },
        innerWidth: chart.innerWidth,
        innerHeight: chart.innerHeight,
        scale: frame().sx,
    });

    // Viewport pixels (a pointer event's clientX/clientY) -> inner chart pixels.
    const toInner = (point: { x: number, y: number }) => {
        const f = frame();
        return {
            x: (point.x - f.left) / f.sx - chart.effectiveMargins.left,
            y: (point.y - f.top) / f.sy - chart.effectiveMargins.top,
        };
    };
    // Inner chart pixels -> viewport pixels.
    const toClient = (point: { x: number, y: number }) => {
        const f = frame();
        return {
            x: (point.x + chart.effectiveMargins.left) * f.sx + f.left,
            y: (point.y + chart.effectiveMargins.top) * f.sy + f.top,
        };
    };

    const semantics = () => semanticView(deps, find().filter(({ node }) => !hidden(node)), describe, edits());
    return { scene, hit, scale, edits, semantics, metrics, toInner, toClient, nodeOf, bindingOf };
}
