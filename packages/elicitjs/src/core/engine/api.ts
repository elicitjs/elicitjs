import { collectEdits, resolveChannels } from '../../edit/route.ts';
import { markCenter, pointerForValue, nodeForRow } from '../../edit/shared.ts';
import { encodeChannel } from '../../plot/mark.ts';
import { fieldsOf } from '../schema.ts';
import { isDiscreteMeasure } from '../encoding.ts';
import { warn } from '../dev.ts';
import { driverFor } from '../../edit/drivers/index.ts';
import { computeZoomWrites, computePanWrites, viewStateOf, viewResetRefs, viewOptionsOf } from '../../edit/view.ts';
import type {
    Actor, Chart, ChartView, ControlResult, Dataset, Datum, Edit, EditInfo, FeatureNode, GestureEvent,
    MeasureType, Point, Renderer, ScaleMap, SchemaSpec, Theme, ViewZoomByOptions,
} from '../../types.ts';
import type { ChartState } from './state.ts';
import type { Feature } from './types.ts';

// Encoding a value and inverting the resulting pixel can cost a few ULPs.
function sameValue(a: any, b: any) {
    if (a instanceof Date && b instanceof Date) return +a === +b;
    return Object.is(a, b) || (Number.isFinite(a) && Number.isFinite(b)
        && Math.abs(a - b) <= 8 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)));
}

export type ApiDeps = {
    /** declared chart id, or null when unnamed */
    id: string | null;
    /** the public dataset this chart draws */
    dataset: Dataset;
    /** detach the chart from its dataset */
    detach: () => void;
    renderer: Renderer;
    features: Feature[];
    listeners: { stage: Set<Function>, render: Set<Function>, destroy: Set<Function> };
    /** the read surface (engine/view.ts) */
    view: ReturnType<typeof import('./view.ts').createView>;
    /** the resolved theme */
    theme: Theme;
    featureNodes: Record<string, any[]>;
    schemaSpec: SchemaSpec;
    seedSchemaSpec: SchemaSpec;
    setDomains: (writes: { table?: string, field: string, domain: any[] | null }[], options?: { actor?: Actor }) => boolean;
    mode: 'fixed' | 'scale' | 'reflow';
    container: HTMLDivElement;
    stages: ReturnType<typeof import('./stages.ts').createStages>;
    tableOf: (feature: Feature) => any[];
    rowIndexOf: (name: string, i: number) => number;
    frameScalesFor: (feature: Feature, node: any, index?: number | null) => ScaleMap | null;
    /** would this edit let this value through, on this row? A trial commit */
    takes: (feature: Feature, edit: Edit, node: FeatureNode, value?: unknown) => boolean;
    setsContainsRule: ((row: Datum, i: number, rows: Datum[]) => boolean) | null;
    rowTargeted: (edit: Edit) => boolean;
    /** abort the gesture in flight, uncommitted */
    abortGesture: () => void;
    measure: () => boolean;
    /** cancel a pending animation frame */
    stopMotion: () => void;
    handleEvent: (event: GestureEvent) => void;
    update: () => void;
    /** draw now if a held transaction left a draw waiting */
    drawNow: () => void;
    /** stop drawing for good: cancels the deferred first frame */
    retire: () => void;
};

/**
 * Builds the public `Chart`: its node, external control, stages, listeners and
 * teardown, plus its dataset's methods, delegated.
 */
export function createChartApi(chart: ChartState, deps: ApiDeps): Chart {
    const {
        id, dataset, detach, renderer, features, listeners, view, theme, featureNodes, schemaSpec, seedSchemaSpec, setDomains, mode, container, stages, tableOf, rowIndexOf, frameScalesFor, rowTargeted, abortGesture, measure, stopMotion, retire,
    } = deps;
    // A draw a held transaction left waiting runs before anything reads the scene
    // or drives the chart, so neither sees nodes from before the last commit.
    const fresh = (fn: Function) => (...args: any[]) => { deps.drawNow(); return fn(...args); };
    // Node and descriptor lookup stay private to this chart.
    const { nodeOf: viewNodeOf, bindingOf, ...viewRead } = view;
    const nodeOf = fresh(viewNodeOf);
    const read = Object.fromEntries(Object.entries(viewRead).map(([k, fn]) => [k, fresh(fn)])) as Omit<typeof view, 'nodeOf' | 'bindingOf'>;
    const handleEvent = (event: GestureEvent) => { deps.drawNow(); deps.handleEvent(event); };
    const update = () => deps.update();

    // After destroy() the chart is inert: a call that would drive it warns.
    let destroyed = false;
    // Unsubscribers of the dataset listeners added through chart.on().
    const onDataset: Set<() => any> = new Set();
    const gone = (call: string) => {
        if (!destroyed) return false;
        warn('bad-call', `chart:destroyed:${call}`, `chart.${call}(): this chart was destroyed, so the call does nothing. Make a new chart with Elicit(spec) or dataset.chart(spec).`);
        return true;
    };

    // External control synthesizes renderer-shaped events and feeds them to the
    // one `handleEvent`, so constraints, undo and listeners all run as usual.

    // An event as dispatch takes it, or null after a warning. A view from
    // `scene()` / `hit()` given as `node` stands for the node it was read from.
    const eventOf = (event: GestureEvent, call: string, scoped = false) => {
        if (!event || typeof event !== 'object' || typeof event.type !== 'string') {
            warn('bad-call', 'emit:event', `${call}: an event is an object with a \`type\`, such as { type: "click", x, y } in inner pixels. Nothing was sent.`);
            return null;
        }
        if (scoped) return event;
        const node = event.node;
        if (node && typeof node === 'object' && node.featureId == null && typeof node.mark === 'string') {
            const live = nodeOf(node);
            if (!live) {
                warn('bad-call', `emit:node:${node.mark}`, `${call}: the view given as \`node\` (mark "${node.mark}", index ${node.index}) names no row's piece drawn in this frame, so nothing was sent. Read it again with chart.scene() after a render; a view with no row (an axis tick, a context row) has nothing to act on.`);
                return null;
            }
            return { ...event, node: live };
        }
        return event;
    };

    // Injects a renderer-shaped event: { type, node?, x?, y?, value?, nudge?, rawEvent? },
    // with `x`/`y` in inner (margin-subtracted) pixels.
    const emit = (event: GestureEvent) => {
        if (gone('emit')) return;
        const e = eventOf(event, 'chart.emit(event)');
        if (e) handleEvent(e);
    };
    // A control's own events.
    const dispatch = (event: GestureEvent) => { if (!gone('control')) handleEvent(event); };

    // Finds the (feature, edit) with this `name`, preferring one active at the
    // current stage. Scanned each call to track stages.
    const findNamedEdit = (name: string) => {
        let hit: { feature: Feature, edit: Edit, active: boolean } | null = null;
        // Count distinct edits by `apply`, which survives collectEdits' copy. One
        // edit on several glyph parts (a face's two eyes) is not a collision.
        const distinct: Set<any> = new Set();
        const stage = stages.getStage();
        for (const feature of features) {
            for (const edit of collectEdits(feature)) {
                if (edit.name !== name) continue;
                distinct.add(edit.apply);
                // The same test as `activeEdits`.
                const active = edit.stage == null || edit.stage === stage;
                if (!hit || (active && !hit.active)) hit = { feature, edit, active };
            }
        }
        if (distinct.size === 0) warn('unknown-name', `control:none:${name}`, `chart.control("${name}"): no edit is named "${name}".`);
        if (distinct.size > 1) warn('edit-conflict', `control:many:${name}`, `chart.control("${name}"): ${distinct.size} different edits share the name "${name}"; driving the first.`);
        return hit;
    };

    // The scene node an edit acts on for a row (`nodeForRow`). Not cached; nodes
    // rebuild each update.
    const nodeFor = (feature: Feature, edit: Edit, row: number, ref: any = null) => {
        deps.drawNow();
        return nodeForRow(featureNodes[feature.id], edit, row, ref);
    };

    // The open begin()…end() stroke per edit name, shared by every handle, so
    // `control(n).begin()` and a later `control(n).end()` pair up.
    // `at` is where the stroke's pointer last was, so `end()` releases there.
    const strokes: Map<string | symbol | Edit, { row: number, node: FeatureNode, at: { x: number, y: number } | null }> = new Map();

    // A handle bound to an edit placement or name and a datum. It routes by the edit's `gesture`;
    // the engine dispatch never knows a controller exists. `target` is a row
    // index, or `{ index, channel?, side? }` to name one of the row's handles.
    const control = (source: string | EditInfo, target: any = undefined) => {
        gone('control');
        const binding = typeof source === 'string' ? null : bindingOf(source);
        const name = typeof source === 'string' ? source : source?.id;
        const address = typeof source === 'string' ? name : binding?.edit ?? Symbol();
        const find = () => {
            if (typeof source === 'string') return findNamedEdit(source);
            if (!binding) return null;
            const { feature, edit } = binding;
            return { feature, edit, active: stages.activeEdits(feature).includes(edit) };
        };
        target ??= binding?.index ?? 0;
        const ref = target && typeof target === 'object' ? target : null;
        // A view of a context row or a chart element has a null index: no row.
        const index: number = ref ? (ref.index === undefined ? 0 : ref.index === null ? -1 : ref.index) : target;
        // `index` is row i of getData(); translate it to the mark's table.
        const table = binding?.feature.table;
        const key = table != null ? schemaSpec.tables[table]?.key : null;
        // String controls retain their positional contract. Descriptor controls
        // bind once. On unkeyed data, prefer refusing a stale reference to
        // changing a different row after a deletion or a reseed.
        let datum = binding && table != null
            ? binding.index === index && binding.datum != null ? binding.datum
                : tableOf(binding.feature)[rowIndexOf(table, index)] : null;
        const identity = key && datum?.[key];
        const rowOf = (feature: Feature) => {
            if (!binding || table == null) return rowIndexOf(feature ? feature.table : schemaSpec.primary, index);
            if (!datum) return -1;
            const rows = tableOf(feature);
            if (!key) return rows.indexOf(datum);
            if (identity == null) return -1;
            const row = rows.findIndex(d => d[key] === identity);
            return rows.some((d, i) => i !== row && d[key] === identity) ? -1 : row;
        };

        let feedback = { accepted: false };
        const send = (event: any) => {
            if (!binding && typeof source !== 'string') return;
            const rows = binding && !key ? tableOf(binding.feature) : null;
            const row = rows ? rows.indexOf(datum) : -1;
            dispatch({ ...event, editName: address, feedback });
            if (binding && rows && row >= 0 && !binding.edit.cardinality) {
                const after = tableOf(binding.feature);
                if (rows.length === after.length) datum = after[row];
            }
        };

        // The edit, row and node a call drives, or null after a warning that says why.
        const resolve = (method: string): { feature: Feature, edit: Edit, row: number, node: FeatureNode } | null => {
            const found = find();
            if (!found) return null;
            const { feature, edit } = found;
            const call = `chart.control("${name}", ${index}).${method}()`;
            if (!rowTargeted(edit)) {
                warn('bad-call', `control:plane:${name}`, `${call}: this edit has pick: "${edit.pick}", which finds its target from the pointer, so a row index cannot drive it. Send the gesture with chart.emit({ type, x, y }) in inner pixels instead.`);
                return null;
            }
            if (!found.active) {
                warn('write-refused', `control:stage:${name}`, `${call}: this edit runs at stage ${edit.stage} and the chart is at stage ${stages.getStage()}, so nothing was written.`);
                return null;
            }
            if (!Number.isInteger(index)) {
                const got = typeof index === 'string' ? `the string ${JSON.stringify(index)}` : String(index);
                warn('bad-call', `control:target:${name}`, `chart.control("${name}", …).${method}(): the target is a row index, a whole number counted from 0, or { index, channel?, side? }. It got ${got}, so nothing was written.`);
                return null;
            }
            const row = index >= 0 ? rowOf(feature) : -1;
            if (row < 0 || row >= tableOf(feature).length) {
                warn('bad-call', `control:index:${name}`, `${call}: there is no row ${index}. The index counts the rows getData() reports, from 0, context rows left out.`);
                return null;
            }
            const node = nodeFor(feature, edit, row, ref);
            if (!node) {
                const which = ref && (ref.channel != null || ref.side != null)
                    ? ` with ${[ref.channel != null ? `channel "${ref.channel}"` : '', ref.side != null ? `side "${ref.side}"` : ''].filter(Boolean).join(' and ')}`
                    : '';
                warn('bad-call', `control:node:${name}:${index}`, `${call}: row ${index} draws no node${which} this edit acts on${typeof edit.grabs === 'function' ? ' (it acts only on some of a row\'s nodes, such as the handle on a boundary, and this row has none)' : ''}.`);
                return null;
            }
            return { feature, edit, row, node };
        };

        // Encodes a value to the pointer that would set it, through the scales the
        // edit inverts. Untouched axes keep the datum's current pixel. `encoded` is
        // false when no channel could carry the value.
        const dragPointer = (t: { feature: Feature, edit: Edit, row: number, node: FeatureNode }, value: any) => {
            const { feature, edit, row, node } = t;
            const center = markCenter(node);
            const datum = tableOf(feature)[row];
            const channels = feature.channels || {};
            const editScales = frameScalesFor(feature, node, row) || chart.scales;
            // A handle sits on its own pixel, not the datum's x/y (a stack's edge).
            const own = typeof edit.grabs === 'function' && center;
            const x = datum && !own ? encodeChannel(editScales, channels, 'x', datum, center ? center.cx : 0) : (center ? center.cx : 0);
            const y = datum && !own ? encodeChannel(editScales, channels, 'y', datum, center ? center.cy : 0) : (center ? center.cy : 0);
            if (value === undefined) return { x, y, encoded: false, bad: null };
            if (edit.valuePoint && Number.isFinite(value)) {
                return { ...edit.valuePoint(node, value, 0), encoded: true, bad: null };
            }
            // `value` is a scalar, or a { channel | field: v } map for a multi-channel edit.
            return pointerForValue(resolveChannels(edit.channels, channels, editScales, feature), value, { x, y, center, datum });
        };

        const payloadAccepts = (feature: Feature, edit: Edit, active: boolean) => {
            const row = rowOf(feature);
            const [main] = (edit.describeParameters as NonNullable<Edit['describeParameters']>)({
                schemaSpec, tables: chart.tables, table: feature.table,
                index: row, datum: tableOf(feature)[row], setsContains: deps.setsContainsRule,
            });
            if (!main) return null;
            const domain = main.domain || [];
            const node = row >= 0 ? nodeFor(feature, edit, row, ref) : null;
            const values = node && !node.locked && active
                ? domain.filter((v) => deps.takes(feature, edit, node, { [main.name as string]: v }))
                : [];
            return {
                field: main.field, type: main.type as MeasureType, kind: null, temporal: false, invertible: false,
                domain: copyOf(domain), values: copyOf(values), range: null,
            };
        };

        const handle = {
            perform(value?: any): ControlResult {
                const rejected = (reason: string) => ({ status: 'rejected', requested: value, reason } as const);
                if (destroyed) return rejected('Chart destroyed');
                const found = find();
                if (!found) return rejected('Unknown edit');
                if (!found.active) return rejected('Inactive stage');
                const { feature, edit } = found;
                deps.drawNow();
                if (driverFor(edit)?.settlesValue) {
                    const channels = resolveChannels(edit.channels, feature.channels || {}, chart.scales, feature);
                    const before = tableOf(feature);
                    if (channels.length !== 1 || !['x', 'y'].includes(channels[0].name)
                        || (!edit.cardinality && before.length !== 1)) return rejected('Requires a pointer');
                    const at = pointerForValue(channels, value, { x: 0, y: 0, center: null, datum: before[0] });
                    if (value == null || !at.encoded || at.bad) return rejected('Invalid value');
                    feedback = { accepted: false };
                    send({ type: 'click', x: at.x, y: at.y });
                    if (!feedback.accepted) return rejected('Edit or constraint refused the change');
                    const after = tableOf(feature);
                    const field = channels[0].field;
                    const applied = edit.cardinality === 'toggle'
                        ? after.map(d => d[field]) : after[after.length - 1]?.[field];
                    return { status: before === after ? 'unchanged'
                        : edit.cardinality === 'toggle' || sameValue(value, applied) ? 'accepted' : 'adjusted',
                        requested: value, applied: structuredClone(applied) };
                }
                if (!rowTargeted(edit) || !feature.table) return rejected('Requires a pointer');
                const row = rowOf(feature);
                const node = row >= 0 && nodeFor(feature, edit, row, ref);
                if (!node) return rejected('Missing target');
                if (node.locked) return rejected('Locked row');
                if (strokes.has(address)) return rejected('Stroke in progress');
                const trigger = edit.gesture === 'click' || edit.gesture === 'dblclick'
                    || (edit.gesture === 'commit' && edit.cardinality === 'delete');
                if (trigger && value !== undefined) return rejected('Trigger takes no value');
                if (!trigger && (value === undefined || !['drag', 'commit'].includes(edit.gesture))) return rejected('Expected a value operation');
                const channels = resolveChannels(edit.channels, feature.channels || {}, frameScalesFor(feature, node, row) || chart.scales, feature);
                const before = tableOf(feature);
                const selected = dataset.getSelectionAll();
                feedback = { accepted: false };
                if (trigger) handle.fire(edit.gesture);
                else handle.set(value);
                if (!feedback.accepted) return rejected('Edit or constraint refused the change');
                const after = tableOf(feature);
                const unchanged = before === after && JSON.stringify(selected) === JSON.stringify(dataset.getSelectionAll());
                if (trigger || !channels.length) return { status: unchanged ? 'unchanged' : 'accepted' };
                const next = after[rowOf(feature)];
                const map = value && typeof value === 'object' && !(value instanceof Date);
                const applied = map ? Object.fromEntries(channels.flatMap(({ name, field }) => {
                    const key = Object.hasOwn(value, name) ? name : field;
                    return Object.hasOwn(value, key) ? [[key, next?.[field]]] : [];
                })) : next?.[channels[0].field];
                const exact = map ? Object.keys(value).every(k => sameValue(applied[k], value[k]))
                    : sameValue(applied, value);
                return { status: unchanged ? 'unchanged' : exact ? 'accepted' : 'adjusted',
                    requested: value, applied: structuredClone(applied) };
            },
            // Writes a value. A commit-gesture edit gets it as `ctx.value`; a drag edit
            // gets it encoded to a pointer.
            set(value: any) {
                const t = resolve('set');
                if (!t) return;
                const { edit, node } = t;
                // editName keeps a sibling edit on the same gesture from also firing,
                // and tells dispatch not to ask the edit's `when`.
                if (edit.gesture === 'commit') {
                    send({ type: 'commit', node, value, x: node.cx || 0, y: node.cy || 0 });
                    return;
                }
                // A click edit takes no value: a drag sent to it would do nothing.
                if (edit.gesture !== 'drag') {
                    warn('bad-call', `control:trigger:${name}`, `chart.control("${name}").set(): this ${edit.type} edit runs on a ${edit.gesture} and takes no value, so nothing was written. Run it with .fire(). To write a chosen value, put edit.set({ name }) on the channel and call .set(value) on that, or call chart.set(field, value, { index }).`);
                    return;
                }
                const { x, y, encoded, bad } = dragPointer(t, value);
                if (value === undefined || bad) {
                    const show = (v: any) => (typeof v === 'string' ? JSON.stringify(v) : String(v));
                    const domain = bad && typeof bad.channel.scale.domain === 'function' ? bad.channel.scale.domain() : null;
                    warn('bad-call', `control:value:${name}`, bad
                        ? `chart.control("${name}").set(${show(bad.value)}): the "${bad.channel.name}" channel's scale has no place for ${show(bad.value)}, so nothing was written.${domain ? ` Its domain is [${domain.map(show).join(', ')}].` : ''}`
                        : `chart.control("${name}").set(): no value was given, so nothing was written.`);
                    return;
                }
                // `inverts: 'domain'` (slide) maps pointer travel, not a scale's pixel.
                if (!encoded || edit.inverts === 'domain') {
                    warn('bad-call', `control:encode:${name}`, `chart.control("${name}").set(): this ${edit.type} edit doesn't read its value off a channel's scale, so a value can't be turned into a pointer. Drive it with begin(), emit({ type: "drag", x, y }) in inner pixels, then end().`);
                    return;
                }
                const event = { type: 'drag', node, x, y };
                const s = strokes.get(address);
                if (s) {
                    if (s.row !== t.row) {
                        warn('bad-call', `control:stroke:${name}`, `chart.control("${name}", ${index}).set(): begin() opened a stroke on another row; end() it first.`);
                        return;
                    }
                    s.at = { x, y };
                    send(event);
                    return;
                }
                // A driver (relative move) anchors at dragstart, so it gets a whole
                // stroke. Any other edit takes one self-closing drag.
                if (driverFor(edit)) {
                    const at = dragPointer(t, undefined);
                    send({ type: 'dragstart', node, x: at.x, y: at.y });
                    send(event);
                    send({ type: 'dragend', node, x, y });
                } else {
                    send({ ...event, nudge: true });
                }
            },
            // begin()/end() bracket one txn, so many .set() ticks are one undo entry.
            begin(at: { x: number, y: number }) {
                if (strokes.has(address)) return;
                const t = resolve('begin');
                if (!t) return;
                // Press at the datum's own pixel, so a relative edit anchors there;
                // or at `at`, for a stroke that follows a pointer pressed elsewhere.
                const { x, y } = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : dragPointer(t, undefined);
                strokes.set(address, { row: t.row, node: t.node, at: { x, y } });
                send({ type: 'dragstart', node: t.node, x, y });
            },
            // Release where the stroke's pointer last was.
            end() {
                const s = strokes.get(address);
                if (!s) return;
                strokes.delete(address);
                send({ type: 'dragend', node: s.node, ...(s.at || {}) });
            },
            // Abandon the open stroke: no release, so a drop commits nothing.
            cancel() {
                if (!strokes.delete(address)) return;
                abortGesture();
            },
            // Fires a value-less edit (cycle, remove, toggle) with its own gesture on
            // the datum's node, or with `gesture` if given.
            fire(gesture: string) {
                const t = resolve('fire');
                if (!t) return;
                send({ type: gesture || t.edit.gesture || 'click', node: t.node });
            },
            // Raw passthrough to this edit alone, auto-scoped to the node it acts on
            // for the datum. A plane edit gets no node, so its `x`/`y` route through
            // the plane.
            emit(event: GestureEvent) {
                const given = eventOf(event, `chart.control("${name}").emit(event)`, true);
                if (!given) return;
                event = given;
                const s = strokes.get(address);
                let node = s ? s.node : undefined;
                if (!s) {
                    const found = find();
                    if (!found) return;
                    const row = Number.isInteger(index) && index >= 0 ? rowOf(found.feature) : -1;
                    if (binding && rowTargeted(found.edit) && row < 0) return;
                    if (found.edit.pick === 'direct' && row >= 0) node = nodeFor(found.feature, found.edit, row, ref) || undefined;
                }
                if (s && event && event.x != null && event.y != null) s.at = { x: event.x, y: event.y };
                send({ ...event, node });
            },
            // The values this channel accepts, read off its scale, for external UI.
            accepts() {
                const found = find();
                if (!found) return null;
                const { feature, edit } = found;
                // A commit that takes a payload (a set to join) writes no channel: its
                // parameter lists the values, and a trial commit says which pass now.
                if (typeof edit.describeParameters === 'function') return payloadAccepts(feature, edit, found.active);
                const editScales = frameScalesFor(feature, null, rowOf(feature)) || chart.scales;
                const ch = resolveChannels(edit.channels, feature.channels || {}, editScales, feature)[0];
                const scale = (ch && ch.scale) as any;
                const fieldSpec = (ch && ch.field && fieldsOf(schemaSpec, feature.table)[ch.field]) || null;
                const measure = (fieldSpec && fieldSpec.type) || null;
                // The scale's domain (its value limit under a zoom, not the window),
                // else the schema's declared domain.
                const domain = (scale && (scale.limit || (typeof scale.domain === 'function' ? scale.domain() : null)))
                    || (fieldSpec && fieldSpec.domain) || null;
                const range = scale && typeof scale.range === 'function' ? scale.range() : null;
                return {
                    field: ch ? ch.field : null,
                    type: measure,                         // MeasureType (quantitative/categorical/…)
                    kind: scale ? scale.kind : null,       // band | point | continuous | discrete
                    temporal: !!(scale && scale.temporal),
                    invertible: !!(scale && scale.invertible),
                    // The value set (discrete) or [min, max] (continuous).
                    domain: copyOf(domain),
                    values: (
                        (scale && (scale.kind === 'band' || scale.kind === 'point' || (scale.kind === 'discrete' && !scale.ramp)))
                        || isDiscreteMeasure(measure)
                    ) ? copyOf(domain) : null,
                    range: copyOf(range),
                };
            },
        };
        return handle;
    };

    // 'reflow' mode: re-render on container resize, once per frame, and only when
    // the size changed (so a render can't loop).
    let ro: ResizeObserver | null = null;
    // The pending reflow frame, so destroy() can cancel it.
    let frame = 0;
    if (mode === 'reflow' && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                if (measure()) update();
            });
        });
        ro.observe(container);
    }

    // A deep copy that keeps functions (an outline's `color`), which
    // structuredClone refuses.
    const copyOf = (v: any): any => {
        if (v instanceof Date) return new Date(v.getTime());
        if (Array.isArray(v)) return v.map(copyOf);
        if (!v || typeof v !== 'object') return v;
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== null) return v;
        const out: Record<string, any> = {};
        for (const k of Object.keys(v)) out[k] = copyOf(v[k]);
        return out;
    };

    // Programmatic view control (`chart.view`): zooms, pans, resets and reads the
    // chart's current view using the same scale/projection math as edit.view.*.
    const declaredView = (type: 'view.zoom' | 'view.pan') => {
        const found: any[] = [];
        for (const f of features) {
            for (const e of stages.declaredEdits(f)) {
                const vo = e && e.type === type ? viewOptionsOf(e) : null;
                if (vo) found.push(vo);
            }
        }
        if (!found.length) return {};
        if (found.length === 1) return found[0];
        const channels = [...new Set(found.flatMap((o) => o.channels || []))];
        return { channels: channels.length ? channels : undefined };
    };
    const viewEnv = () => ({
        scales: chart.scales,
        projection: (chart.scales as any).projection || null,
        width: chart.innerWidth,
        height: chart.innerHeight,
        schemaSpec,
        seedSchemaSpec,
        table: schemaSpec.primary,
    });
    const chartView: ChartView = {
        zoomBy(factor, aboutOrOptions) {
            if (gone('view.zoomBy')) return false;
            if (typeof factor !== 'number' || !Number.isFinite(factor) || factor <= 0) {
                warn('invalid-value', `view:zoomBy:${String(factor)}`, `chart.view.zoomBy(factor): factor must be a positive number, got ${JSON.stringify(factor)}.`);
                return false;
            }
            if (factor === 1) return false;
            deps.drawNow();
            const isPoint = !!aboutOrOptions && typeof aboutOrOptions === 'object' && ('x' in aboutOrOptions || 'y' in aboutOrOptions);
            const opts = isPoint ? { about: aboutOrOptions as Point } : (((aboutOrOptions || {}) as ViewZoomByOptions));
            const base = declaredView('view.zoom');
            const about = opts.about && Number.isFinite(opts.about.x) && Number.isFinite(opts.about.y)
                ? opts.about
                : { x: chart.innerWidth / 2, y: chart.innerHeight / 2 };
            const writes = computeZoomWrites(viewEnv(), 1 / factor, {
                about,
                channels: opts.channels !== undefined ? opts.channels : base.channels,
                limit: opts.limit !== undefined ? opts.limit : (base.limit !== undefined ? base.limit : 'declared'),
                minSpan: opts.minSpan !== undefined ? opts.minSpan : base.minSpan,
                min: opts.min !== undefined ? opts.min : base.min,
                max: opts.max !== undefined ? opts.max : base.max,
            });
            return setDomains(writes, { actor: opts.actor });
        },
        panBy(dx, dy, options = {}) {
            if (gone('view.panBy')) return false;
            if (typeof dx !== 'number' || !Number.isFinite(dx) || typeof dy !== 'number' || !Number.isFinite(dy)) {
                warn('invalid-value', `view:panBy:${String(dx)},${String(dy)}`, `chart.view.panBy(dx, dy): dx and dy must be finite numbers, got (${JSON.stringify(dx)}, ${JSON.stringify(dy)}).`);
                return false;
            }
            if (!dx && !dy) return false;
            deps.drawNow();
            const base = declaredView('view.pan');
            const writes = computePanWrites(viewEnv(), dx, dy, {
                channels: options.channels !== undefined ? options.channels : base.channels,
                limit: options.limit !== undefined ? options.limit : (base.limit !== undefined ? base.limit : 'declared'),
            });
            return setDomains(writes, { actor: options.actor });
        },
        reset(options = {}) {
            if (gone('view.reset')) return false;
            deps.drawNow();
            const refs = viewResetRefs(chart.scales, schemaSpec, options.channels);
            return setDomains(refs.map((r) => ({ table: r.table, field: r.field, domain: null })), { actor: options.actor });
        },
        get() {
            if (!destroyed) deps.drawNow();
            return viewStateOf(chart.scales, schemaSpec, seedSchemaSpec, chart.innerWidth, chart.innerHeight);
        },
    };

    return {
        // The dataset's methods, delegated (the same functions).
        getData: dataset.getData,
        getSchema: dataset.getSchema,
        getStructure: dataset.getStructure,
        getTouched: dataset.getTouched,
        setData: dataset.setData,
        setDomain: dataset.setDomain,
        set: dataset.set,
        apply: dataset.apply,
        undo: dataset.undo,
        redo: dataset.redo,
        canUndo: dataset.canUndo,
        canRedo: dataset.canRedo,
        transaction: dataset.transaction,
        getSelection: dataset.getSelection,
        getSelectionAll: dataset.getSelectionAll,
        select: dataset.select,
        toggleSelection: dataset.toggleSelection,
        selectAll: dataset.selectAll,
        selectWhere: dataset.selectWhere,
        clearSelection: dataset.clearSelection,
        hover: dataset.hover,
        getHover: dataset.getHover,
        get id() { return id; },
        dataset,
        dom: () => container,
        // `stage`, `render` and `destroy` are this chart's; `change`, `select` and
        // `hover` are the dataset's, kept in `onDataset` so destroy() removes them.
        on(type: Parameters<Chart['on']>[0], cb: (...args: any[]) => void) {
            // A destroyed chart fires nothing, so there is nothing to attach. No warning:
            // a React effect may subscribe to a chart a sibling's cleanup just destroyed.
            if (destroyed) return () => false;
            if (type !== 'stage' && type !== 'render' && type !== 'destroy') {
                const off = dataset.on(type, cb);
                onDataset.add(off);
                return () => { onDataset.delete(off); return off(); };
            }
            const set = listeners[type];
            set.add(cb);
            return () => set.delete(cb);
        },
        // The read surface for outside UI (engine/view.ts).
        ...read,
        // Programmatic view control (zoomBy, panBy, reset, get).
        view: chartView,
        // A copy of the resolved theme, made on each read, so a caller's change
        // to it reaches no one else.
        get theme() { return copyOf(theme); },
        // Has destroy() run? Read-only; the `ui` layer refuses a destroyed chart.
        get destroyed() { return destroyed; },
        // Multi-stage controls (see engine/stages.ts).
        getStage: stages.api.getStage,
        getStageLabel: stages.api.getStageLabel,
        setStage(stage) { if (!gone('setStage')) stages.api.setStage(stage); },
        nextStage() { if (!gone('nextStage')) stages.api.nextStage(); },
        emit,
        control,
        // Detaches from the dataset, disconnects the reflow observer and releases
        // the renderer. From here on the chart draws nothing.
        destroy() {
            if (destroyed) return;
            // Listeners first (the `ui` layer), while the chart still answers them.
            for (const cb of [...listeners.destroy]) cb();
            destroyed = true;
            listeners.render.clear();
            listeners.destroy.clear();
            listeners.stage.clear();
            for (const off of onDataset) off();
            onDataset.clear();
            retire();
            detach();
            if (ro) { ro.disconnect(); ro = null; }
            if (frame) { cancelAnimationFrame(frame); frame = 0; }
            stopMotion();
            if (typeof renderer.destroy === 'function') renderer.destroy();
        },
    };
}
