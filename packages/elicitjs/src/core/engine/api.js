// @ts-check
import { collectEdits, resolveChannels } from '../../edit/route.js';
import { markCenter, pointerForValue, nodeForRow } from '../../edit/shared.js';
import { encodeChannel } from '../../plot/mark.js';
import { fieldsOf } from '../schema.js';
import { isDiscreteMeasure } from '../encoding.js';
import { warn } from '../dev.js';
import { driverFor } from '../../edit/drivers/index.js';

/**
 * @typedef {object} ApiDeps
 * @property {string | null} id  declared chart id, or null when unnamed
 * @property {import('../../types').Dataset} dataset  the public dataset this chart draws
 * @property {() => void} detach  detach the chart from its dataset
 * @property {import('../../types').Renderer} renderer
 * @property {any[]} features
 * @property {{ stage: Set<Function>, render: Set<Function>, destroy: Set<Function> }} listeners
 * @property {ReturnType<typeof import('./view.js').createView>} view  the read surface (engine/view.js)
 * @property {any} theme  the resolved theme
 * @property {Record<string, any[]>} featureNodes
 * @property {import('../../types').SchemaSpec} schemaSpec
 * @property {'fixed' | 'scale' | 'reflow'} mode
 * @property {HTMLDivElement} container
 * @property {ReturnType<typeof import('./stages.js').createStages>} stages
 * @property {(feature: any) => any[]} tableOf
 * @property {(name: string, i: number) => number} rowIndexOf
 * @property {(feature: any, node: any, index?: number | null) => import('../../types').ScaleMap | null} frameScalesFor
 * @property {(edit: import('../../types').Edit) => boolean} rowTargeted
 * @property {() => void} abortGesture  abort the gesture in flight, uncommitted
 * @property {() => boolean} measure
 * @property {() => void} stopMotion  cancel a pending animation frame
 * @property {(event: any) => void} handleEvent
 * @property {() => void} update
 * @property {() => void} drawNow  draw now if a held transaction left a draw waiting
 * @property {() => void} retire  stop drawing for good: cancels the deferred first frame
 */

/**
 * Builds the public `Chart`: its node, external control, stages, listeners and
 * teardown, plus its dataset's methods, delegated.
 *
 * @param {import('./state.js').ChartState} chart
 * @param {ApiDeps} deps
 * @returns {import('../../types').Chart}
 */
export function createChartApi(chart, deps) {
    const {
        id, dataset, detach, renderer, features, listeners, view, theme, featureNodes, schemaSpec, mode, container, stages, tableOf, rowIndexOf, frameScalesFor, rowTargeted, abortGesture, measure, stopMotion, retire,
    } = deps;
    // A draw a held transaction left waiting runs before anything reads the scene
    // or drives the chart, so neither sees nodes from before the last commit.
    const fresh = (/** @type {Function} */ fn) => (/** @type {any[]} */ ...args) => { deps.drawNow(); return fn(...args); };
    // `nodeOf` is the engine's; the rest is the public read surface.
    const { nodeOf: viewNodeOf, ...viewRead } = view;
    const nodeOf = fresh(viewNodeOf);
    const read = /** @type {Omit<typeof view, 'nodeOf'>} */ (Object.fromEntries(Object.entries(viewRead).map(([k, fn]) => [k, fresh(fn)])));
    const handleEvent = (/** @type {any} */ event) => { deps.drawNow(); deps.handleEvent(event); };
    const update = () => deps.update();

    // After destroy() the chart is inert: a call that would drive it warns.
    let destroyed = false;
    // Unsubscribers of the dataset listeners added through chart.on().
    /** @type {Set<() => any>} */
    const onDataset = new Set();
    /** @param {string} call */
    const gone = (call) => {
        if (!destroyed) return false;
        warn('bad-call', `chart:destroyed:${call}`, `chart.${call}(): this chart was destroyed, so the call does nothing. Make a new chart with Elicit(spec) or dataset.chart(spec).`);
        return true;
    };

    // External control synthesizes renderer-shaped events and feeds them to the
    // one `handleEvent`, so constraints, undo and listeners all run as usual.

    // An event as dispatch takes it, or null after a warning. A view from
    // `scene()` / `hit()` given as `node` stands for the node it was read from.
    /** @param {any} event @param {string} call */
    const eventOf = (event, call, scoped = false) => {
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
    const emit = (/** @type {any} */ event) => {
        if (gone('emit')) return;
        const e = eventOf(event, 'chart.emit(event)');
        if (e) handleEvent(e);
    };
    // A control's own events.
    const send = (/** @type {any} */ event) => { if (!gone('control')) handleEvent(event); };

    // Finds the (feature, edit) with this `name`, preferring one active at the
    // current stage. Scanned each call to track stages.
    const findNamedEdit = (/** @type {string} */ name) => {
        /** @type {{ feature: any, edit: any, active: boolean } | null} */
        let hit = null;
        // Count distinct edits by `apply`, which survives collectEdits' copy. One
        // edit on several glyph parts (a face's two eyes) is not a collision.
        /** @type {Set<any>} */
        const distinct = new Set();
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
    const nodeFor = (/** @type {any} */ feature, /** @type {any} */ edit, /** @type {number} */ row, /** @type {any} */ ref = null) => {
        deps.drawNow();
        return nodeForRow(featureNodes[feature.id], edit, row, ref);
    };

    // The open begin()…end() stroke per edit name, shared by every handle, so
    // `control(n).begin()` and a later `control(n).end()` pair up.
    // `at` is where the stroke's pointer last was, so `end()` releases there.
    /** @type {Map<string, { row: number, node: any, at: { x: number, y: number } | null }>} */
    const strokes = new Map();

    // A handle bound to a named edit and datum. It routes by the edit's `gesture`;
    // the engine dispatch never knows a controller exists. `target` is a row
    // index, or `{ index, channel?, side? }` to name one of the row's handles.
    const control = (/** @type {string} */ name, /** @type {any} */ target = 0) => {
        gone('control');
        const ref = target && typeof target === 'object' ? target : null;
        /** @type {number} */
        // A view of a context row or a chart element has a null index: no row.
        const index = ref ? (ref.index === undefined ? 0 : ref.index === null ? -1 : ref.index) : target;
        // `index` is row i of getData(); translate it to the mark's table.
        const rowOf = (/** @type {any} */ feature) => rowIndexOf(feature ? feature.table : schemaSpec.primary, index);

        // The edit, row and node a call drives, or null after a warning that says why.
        /** @param {string} method @returns {{ feature: any, edit: any, row: number, node: any } | null} */
        const resolve = (method) => {
            const found = findNamedEdit(name);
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
        /** @param {{ feature: any, edit: any, row: number, node: any }} t @param {any} value */
        const dragPointer = (t, value) => {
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
            // `value` is a scalar, or a { channel | field: v } map for a multi-channel edit.
            return pointerForValue(resolveChannels(edit.channels, channels, editScales, feature), value, { x, y, center, datum });
        };

        const handle = {
            // Writes a value. A commit-gesture edit gets it as `ctx.value`; a drag edit
            // gets it encoded to a pointer.
            set(/** @type {any} */ value) {
                const t = resolve('set');
                if (!t) return;
                const { edit, node } = t;
                // editName keeps a sibling edit on the same gesture from also firing,
                // and tells dispatch not to ask the edit's `when`.
                if (edit.gesture === 'commit') {
                    send({ type: 'commit', node, value, editName: name, x: node.cx || 0, y: node.cy || 0 });
                    return;
                }
                // A click edit takes no value: a drag sent to it would do nothing.
                if (edit.gesture !== 'drag') {
                    warn('bad-call', `control:trigger:${name}`, `chart.control("${name}").set(): this ${edit.type} edit runs on a ${edit.gesture} and takes no value, so nothing was written. Run it with .fire(). To write a chosen value, put edit.set({ name }) on the channel and call .set(value) on that, or call chart.set(field, value, { index }).`);
                    return;
                }
                const { x, y, encoded, bad } = dragPointer(t, value);
                if (value === undefined || bad) {
                    const show = (/** @type {any} */ v) => (typeof v === 'string' ? JSON.stringify(v) : String(v));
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
                const event = { type: 'drag', node, x, y, editName: name };
                const s = strokes.get(name);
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
                    send({ type: 'dragstart', node, x: at.x, y: at.y, editName: name });
                    send(event);
                    send({ type: 'dragend', node, x, y, editName: name });
                } else {
                    send({ ...event, nudge: true });
                }
            },
            // begin()/end() bracket one txn, so many .set() ticks are one undo entry.
            begin(/** @type {{ x: number, y: number }} */ at) {
                if (strokes.has(name)) return;
                const t = resolve('begin');
                if (!t) return;
                // Press at the datum's own pixel, so a relative edit anchors there;
                // or at `at`, for a stroke that follows a pointer pressed elsewhere.
                const { x, y } = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : dragPointer(t, undefined);
                strokes.set(name, { row: t.row, node: t.node, at: { x, y } });
                send({ type: 'dragstart', node: t.node, x, y, editName: name });
            },
            // Release where the stroke's pointer last was.
            end() {
                const s = strokes.get(name);
                if (!s) return;
                strokes.delete(name);
                send({ type: 'dragend', node: s.node, editName: name, ...(s.at || {}) });
            },
            // Abandon the open stroke: no release, so a drop commits nothing.
            cancel() {
                if (!strokes.delete(name)) return;
                abortGesture();
            },
            // Fires a value-less edit (cycle, remove, toggle) with its own gesture on
            // the datum's node, or with `gesture` if given.
            fire(/** @type {string} */ gesture) {
                const t = resolve('fire');
                if (!t) return;
                send({ type: gesture || t.edit.gesture || 'click', node: t.node, editName: name });
            },
            // Raw passthrough to this edit alone, auto-scoped to the node it acts on
            // for the datum. A plane edit gets no node, so its `x`/`y` route through
            // the plane.
            emit(/** @type {any} */ event) {
                const given = eventOf(event, `chart.control("${name}").emit(event)`, true);
                if (!given) return;
                event = given;
                const s = strokes.get(name);
                let node = s ? s.node : undefined;
                if (!s) {
                    const found = findNamedEdit(name);
                    if (!found) return;
                    const row = Number.isInteger(index) && index >= 0 ? rowOf(found.feature) : -1;
                    if (found.edit.pick === 'direct' && row >= 0) node = nodeFor(found.feature, found.edit, row, ref) || undefined;
                }
                if (s && event && event.x != null && event.y != null) s.at = { x: event.x, y: event.y };
                send({ ...event, node, editName: name });
            },
            // The values this channel accepts, read off its scale, for external UI.
            accepts() {
                const found = findNamedEdit(name);
                if (!found) return null;
                const { feature, edit } = found;
                const editScales = frameScalesFor(feature, null, rowOf(feature)) || chart.scales;
                const ch = resolveChannels(edit.channels, feature.channels || {}, editScales, feature)[0];
                const scale = /** @type {any} */ (ch && ch.scale);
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
    /** @type {ResizeObserver | null} */
    let ro = null;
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
    /** @param {any} v @returns {any} */
    const copyOf = (v) => {
        if (v instanceof Date) return new Date(v.getTime());
        if (Array.isArray(v)) return v.map(copyOf);
        if (!v || typeof v !== 'object') return v;
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== null) return v;
        /** @type {Record<string, any>} */
        const out = {};
        for (const k of Object.keys(v)) out[k] = copyOf(v[k]);
        return out;
    };

    return {
        // The dataset's methods, delegated (the same functions).
        getData: dataset.getData,
        getSchema: dataset.getSchema,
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
        /** @param {Parameters<import('../../types').Chart['on']>[0]} type @param {(...args: any[]) => void} cb */
        on(type, cb) {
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
        // The read surface for outside UI (engine/view.js).
        ...read,
        // A copy of the resolved theme, made on each read, so a caller's change
        // to it reaches no one else.
        get theme() { return copyOf(theme); },
        // Has destroy() run? Read-only; the `ui` layer refuses a destroyed chart.
        get destroyed() { return destroyed; },
        // Multi-stage controls (see engine/stages.js).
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
