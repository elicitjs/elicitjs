// @ts-check
import { encodeChannel } from '../../plot/mark.js';
import { markCenter, nudgeTarget, nudgeTravel, pointerForValue, grabsNode } from '../../edit/shared.js';
import { addressedEdit, resolveChannels } from '../../edit/route.js';
import { axisOf, pointerForChannel } from '../encoding.js';
import { hitTest, hitTestTouch } from '../../edit/pick.js';
import { drivers, driverFor, rowTargeted, keyboardDrag, featureSessions } from '../../edit/drivers/index.js';
import { elementEffectOf } from '../effects.js';
import { drawsRows } from '../util.js';

/**
 * Event routing: where a renderer's event reaches the edits.
 *
 * An event with a `node` goes to that mark's direct-pick edits; one without goes
 * to every feature's plane edits through the driver registry. Hover, pointer and
 * grab are recorded on `ui` for the state pass. Undo is bracketed per gesture.
 *
 * @param {import('./state.js').ChartState} chart
 * @param {{
 *   features: any[],
 *   featureById: Map<string, any>,
 *   ui: any,
 *   effects: any,
 *   tracksPointer: boolean,
 *   yields: boolean,
 *   featureNodes: Record<string, any[]>,
 *   hierarchyNodes: string | null,
 *   layoutTables: string[],
 *   boxHosts: any[],
 *   history: { gestureTxn: (type: string) => void, endTxn: () => void, recordHistory: () => void },
 *   tableOf: (feature: any) => any[],
 *   activeEdits: (feature: any) => import('../../types').Edit[],
 *   getStage: () => number,
 *   applyStage: (n: number) => void,
 *   arbitrates: (feature: any, edit: import('../../types').Edit, event: any) => boolean,
 *   frameScalesFor: (feature: any, node: any, index?: number | null) => import('../../types').ScaleMap | null,
 *   selectionList?: (table?: string) => number[],
 *   runEdit: (feature: any, edit: import('../../types').Edit, event: any, index: number | null) => boolean,
 *   previewEdit: (feature: any, edit: import('../../types').Edit, event: any, index: number | null, live?: boolean) => boolean,
 *   reachableKeys: (feature: any, edit: import('../../types').Edit, index: number | null, node: any, session?: any, editName?: string) => string[] | null,
 *   settledNodes: (from: Record<string, any[]>, before: any[] | null, frozen: Set<number> | null, dodge?: any, table?: string | null) => any[],
 *   ownsLayout: () => boolean,
 *   heldStill: () => Set<number> | null,
 *   notifyChange: () => void,
 *   hoverLink: () => true | false | 'receive',
 *   hoverWide: () => boolean,
 *   commitHover: (row: { table: string, index: number } | null) => boolean,
 *   handleKey: (node: any) => string,
 *   followsPointer: () => boolean,
 *   visibleAt: (nodes: any[], x: number, y: number) => any[],
 *   abortGesture: () => void,
 *   update: () => void,
 * }} deps
 */
export function createDispatch(chart, deps) {
    const {
        features, featureById, ui, effects, tracksPointer, yields, featureNodes, hierarchyNodes, layoutTables, boxHosts,
        tableOf, activeEdits, getStage, applyStage, arbitrates, frameScalesFor,
        selectionList,
        runEdit, previewEdit, reachableKeys, settledNodes, heldStill, ownsLayout, notifyChange,
        handleKey, visibleAt, hoverLink, hoverWide, commitHover, followsPointer,
    } = deps;
    const { history } = deps;
    const { endTxn, recordHistory } = history;
    const update = () => deps.update();

    // The row this chart's pointer is over: a hovered mark's, else a proximity
    // driver's. Null over nothing, or over a chart element.
    const hoveredRow = () => {
        if (ui.hover && ui.hover.index != null) {
            const f = featureById.get(ui.hover.featureId);
            return f && f.table != null && drawsRows(f) ? { table: f.table, index: ui.hover.index } : null;
        }
        for (const f of features) {
            if (f.table == null || !drawsRows(f)) continue;
            for (const s of featureSessions(ui, f.id)) {
                const near = s.activeIndex != null ? s.activeIndex : s.hoverIndex;
                if (near != null) return { table: f.table, index: near };
            }
        }
        return null;
    };
    // Hand this chart's hover to the dataset when it is linked. Returns whether it
    // moved. A drag keeps the hover it started with.
    const publishHover = () => (hoverLink() === true && !ui.grab ? commitHover(hoveredRow()) : false);

    // The direct edits whose `when` accepted the current stroke's press, by feature.
    /** @type {Record<string, import('../../types').Edit[]>} */
    let strokeDirect = {};

    // Drop a feature's parked proposal. Returns whether there was one.
    /** @param {any} feature */
    const dropDraft = (feature) => {
        if (!ui.preview || !ui.preview[feature.id]) return false;
        delete ui.preview[feature.id];
        if (Object.keys(ui.preview).length === 0) ui.preview = null;
        return true;
    };

    // The inline editor's draft: what is typed so far, drawn in place of the row
    // by the edit its `commit` will run, so a box follows its own size rule as
    // you type. Nothing is written. `value: null` drops it (Esc).
    /** @param {any} event @returns {boolean} whether the drawing changed */
    const draft = (event) => {
        const node = event.node;
        const feature = node ? featureById.get(node.featureId) : null;
        if (!feature) return false;
        const had = dropDraft(feature);
        if (event.value == null || node.index == null) return had;
        const edit = activeEdits(feature).find(e => e.pick === 'direct' && e.inline
            && e.gesture === 'commit' && grabsNode(e, node));
        if (!edit) return had;
        return previewEdit(feature, edit, { ...event, type: 'commit' }, node.index, true) || had;
    };

    // Run every direct edit on the touched mark whose `gesture` matches.
    /**
     * @param {any} feature
     * @param {any} event
     * @returns {boolean}
     */
    const dispatchDirectEdits = (feature, event) => {
        const index = event.node && event.node.index != null ? event.node.index : null;
        let changed = false;
        // An external event may name one edit (`event.editName`); then only that one
        // runs. A keyboard step lists the edits it is for (`event.only`).
        // An edit that acts on some of the mark's nodes (`grabs`) takes only those.
        let direct = activeEdits(feature).filter(e => e.pick === 'direct'
            && (!event.editName || addressedEdit(e, event.editName))
            && (!event.only || event.only.some((/** @type {any} */ o) => sameEdit(o, e)))
            && (!event.node || grabsNode(e, event.node)));
        // The inline editor's commit carries typed text: only a typed edit takes it.
        // It ends the draft, written or not.
        if (event.type === 'commit' && !event.editName && direct.some(e => e.inline)) {
            direct = direct.filter(e => e.inline);
            if (dropDraft(feature)) changed = true;
        }
        // A stroke asks each edit's `when` once, at its press, and keeps the edits
        // that accepted it until the release; its later events carry `latched`, as
        // a plane stroke's do. A keyboard step is a whole stroke at once: not latched.
        if (!event.nudge) {
            if (event.type === 'dragstart') {
                direct = direct.filter(e => arbitrates(feature, e, event));
                if (direct.some(e => /** @type {any} */ (e).claimsStroke)) {
                    direct = direct.filter(e => /** @type {any} */ (e).claimsStroke);
                }
                strokeDirect = { [feature.id]: direct };
            } else if ((event.type === 'drag' || event.type === 'dragend') && strokeDirect[feature.id]) {
                const held = strokeDirect[feature.id];
                direct = direct.filter(e => held.some(h => sameEdit(h, e)));
                if (event.type === 'dragend') delete strokeDirect[feature.id];
                event = { ...event, latched: true };
            }
        }

        // `chart.control(name, index)` and a keyboard step also run a plane edit whose
        // driver only chooses a row (`targetsRow`) directly on this row.
        const addressed = event.editName || (event.nudge && event.only)
            ? activeEdits(feature).filter(e => e.pick !== 'direct' && rowTargeted(e)
                && (event.editName ? addressedEdit(e, event.editName)
                    : event.only.some((/** @type {any} */ o) => sameEdit(o, e)))
                && grabsNode(e, event.node))
            : [];
        // Direct edits with a driver (e.g. relative `slide`), plus any addressed
        // row-targeting edit whose driver still anchors at dragstart (`anchorsRow`).
        const anchored = addressed.filter(e => {
            const d = driverFor(e);
            return !!(d && d.anchorsRow);
        });
        const lifecycle = [...direct.filter(e => driverFor(e)), ...anchored];
        if (lifecycle.length && runDrivers(feature, event, lifecycle, index)) changed = true;

        if (index == null) return changed;
        [...direct.filter(e => !driverFor(e)), ...addressed.filter(e => !anchored.includes(e))]
            .filter(e => e.gesture === event.type)
            .forEach(edit => { if (runEdit(feature, edit, event, index)) changed = true; });
        return changed;
    };

    // A driver asked for the next stage during the event being routed.
    let stageDue = false;

    // `activeEdits` copies an edit placed on a channel, so two reads of one edit
    // are told apart from other edits by what they do and where.
    /** @param {any} a @param {any} b @returns {boolean} */
    const sameEdit = (a, b) => a.apply === b.apply && a.name === b.name
        && String(a.channels || '') === String(b.channels || '');

    // While a keyboard step sends its events, drawing waits for the last of them.
    let quiet = false;
    let drawDue = false;

    // One arrow key on a focused mark: each of its drag edits is sent the drag
    // that moves its value one step. An edit that reads the pointer's position on
    // x or y takes the pixel one step along from the row's own (the next category
    // on a band). An edit that reads something else is stepped from the pointer
    // that holds its current value: a radius or an angle about the mark's centre,
    // or the edit's own `pointerAt`. A driver's edit (a relative drag) gets a whole
    // stroke, since it measures from the press. One undo entry in all.
    /** @param {any} event the renderer's `nudge`: { node, dx, dy, coarse, rawEvent } */
    const nudge = (event) => {
        const node = event.node;
        // Step from the datum's encoded value, not the node centre (a bar's
        // centre is halfway up). The centre is the fallback.
        const from = markCenter(node);
        if (!from) return;
        const feature = featureById.get(node.featureId);
        const channels = (feature && feature.channels) || {};
        const index = node.index != null ? node.index : null;
        const datum = index != null ? (feature ? tableOf(feature) : [])[index] : node.data;
        // Inside a composite frame, use the node's frame scales.
        const ks = frameScalesFor(feature, node, index) || chart.scales;
        const atX = datum ? encodeChannel(ks, channels, 'x', datum, from.cx) : from.cx;
        const atY = datum ? encodeChannel(ks, channels, 'y', datum, from.cy) : from.cy;
        const { dx, dy, coarse, rawEvent } = event;

        // The edits that are not served by the pixel one step from the row's x/y,
        // each with the pointer it starts at and the one it steps to.
        /** @type {{ edit: any, from: { x: number, y: number }, to: { x: number, y: number }, stroke: boolean }[]} */
        const own = [];
        // Every drag edit that can run on a named row: direct ones and those whose
        // driver only chooses the row (nearest, sweep).
        const drags = feature && datum && index != null
            ? activeEdits(feature).filter((e) => keyboardDrag(e) && grabsNode(e, node))
            : [];
        for (const edit of drags) {
            // A direct edit with a driver (a relative drag), or an anchoring row-targeting
            // driver (`slide`), measures from the press.
            const d = driverFor(edit);
            const stroke = !!d && (edit.pick === 'direct' || !!d.anchorsRow);
            const resolved = resolveChannels(edit.channels, channels, ks, feature);
            if (edit.valuePoint && resolved.length === 1) {
                const value = datum[resolved[0].field];
                const to = edit.valuePoint(node, value, (dx || -dy) * (coarse ? 10 : 1));
                own.push({ edit, from: { x: from.cx, y: from.cy }, to, stroke });
                continue;
            }
            // A radius or an angle is read about the mark's centre.
            const pivots = edit.inverts === true && resolved.length > 0 && resolved.every((ch) =>
                ch.scale && ch.scale.invertible && axisOf(ch.name) !== 'x' && axisOf(ch.name) !== 'y'
                && !!pointerForChannel(ch.name, 0, from));
            if (pivots) {
                const ch = resolved[0];
                const scale = /** @type {any} */ (ch.scale);
                const visual = datum[ch.field] == null ? NaN : Number(scale.encode(datum[ch.field]));
                if (!Number.isFinite(visual)) continue;
                // Right and up raise the value, whichever way its range runs.
                const domain = scale.domain();
                const rises = Number(scale.encode(domain[domain.length - 1])) >= Number(scale.encode(domain[0]));
                const way = /** @type {-1 | 0 | 1} */ ((dx || -dy) * (rises ? 1 : -1));
                const next = scale.invertValue(nudgeTarget(scale, visual, way, coarse));
                /** @type {Record<string, any>} */
                const held = {};
                for (const c of resolved) held[c.name] = datum[c.field];
                const at = { x: atX, y: atY, center: from, datum };
                const p0 = pointerForValue(resolved, held, at);
                const p1 = pointerForValue(resolved, { ...held, [ch.name]: next }, at);
                if (p0.encoded && p1.encoded && !p0.bad && !p1.bad) own.push({ edit, from: p0, to: p1, stroke });
                continue;
            }
            // The edit's own inverse, when it has one (an absolute slide's track).
            const inverse = /** @type {any} */ (edit).pointerAt;
            // An edit that acts on some of the row's nodes (a stack's boundary) reads
            // the pointer against that node, so it steps from the node's own pixel.
            const handle = typeof edit.grabs === 'function';
            const at = typeof inverse === 'function' ? inverse({ channels: resolved, datum, node, index })
                : handle ? { x: from.cx, y: from.cy } : null;
            // Neither its own pointer nor a press to measure from: the row's x/y serves it.
            if (!at && !stroke && edit.pick === 'direct') continue;
            const p0 = at || { x: atX, y: atY };
            own.push({
                edit, stroke, from: p0,
                to: {
                    x: p0.x + nudgeTravel(ks.x, p0.x, dx, coarse, chart.innerWidth),
                    y: p0.y + nudgeTravel(ks.y, p0.y, dy, coarse, chart.innerHeight),
                },
            });
        }

        const drag = {
            type: 'drag',
            node,
            x: nudgeTarget(ks.x, atX, dx, coarse),
            y: nudgeTarget(ks.y, atY, dy, coarse),
            // A nudge is a whole gesture; it closes its own undo transaction.
            nudge: true,
            rawEvent,
        };
        if (!own.length) { handleEvent(drag); return; }

        // The other direct edits take the one drag, as they do with no edit of
        // this kind beside them.
        const rest = activeEdits(feature).filter((e) => e.pick === 'direct' && !own.some((o) => sameEdit(o.edit, e)));
        // `held`: every event here is inside the one transaction opened below.
        const part = { node, nudge: true, held: true, rawEvent };
        history.gestureTxn('drag');
        quiet = true;
        drawDue = false;
        try {
            if (rest.length) handleEvent({ ...drag, held: true, only: rest });
            for (const { edit, from: p0, to: p1, stroke } of own) {
                const only = [edit];
                if (stroke) handleEvent({ ...part, type: 'dragstart', x: p0.x, y: p0.y, only });
                handleEvent({ ...part, type: 'drag', x: p1.x, y: p1.y, only });
                if (stroke) handleEvent({ ...part, type: 'dragend', x: p1.x, y: p1.y, only });
            }
        } finally {
            quiet = false;
            endTxn();
        }
        if (drawDue) { drawDue = false; update(); }
    };

    // Hand edits to their drivers with a per-feature session. A plane gesture
    // passes `index` null (the driver finds its target); a direct one names the row.
    /**
     * @param {any} feature
     * @param {any} event
     * @param {import('../../types').Edit[]} edits
     * @param {number | null} index the datum a direct gesture landed on, else null
     * @returns {boolean}
     */
    const runDrivers = (feature, event, edits, index) => {
        // A commit-gesture edit answers no pointer, whatever its driver takes: only
        // an event that names it, or the inline editor's commit.
        edits = edits.filter(e => e.gesture !== 'commit' || event.editName != null || event.type === 'commit');
        if (edits.length === 0) return false;
        const fid = feature.id;

        // `node`: the node the driver chose, which the edit reads as `ctx.node`.
        /** @param {any} at @param {any} node */
        const eventAt = (at, node) => (at || node !== undefined
            ? { ...event, ...(at ? { x: at.x, y: at.y } : {}), ...(node !== undefined ? { node } : {}) }
            : event);
        /** @param {import('../../types').Edit} edit @param {number | null} index @param {{ x: number, y: number }} [at] a pointer to run at instead of the event's @param {any} [node] */
        const runFeatureEdit = (edit, index, at, node) => runEdit(feature, edit, eventAt(at, node), index);
        /** @param {import('../../types').Edit} edit @param {number | null} index @param {any} [node] */
        const previewFeatureEdit = (edit, index, node) => previewEdit(feature, edit, eventAt(undefined, node), index);

        // The feature's uncommitted proposal and the stage cursor, handed to drivers.
        const preview = {
            get: () => (ui.preview && ui.preview[fid]) || null,
            clear: () => {
                if (!ui.preview || !ui.preview[fid]) return false;
                delete ui.preview[fid];
                if (Object.keys(ui.preview).length === 0) ui.preview = null;
                return true;
            }
        };
        const stage = {
            get: () => getStage(),
            /** @param {number} n */
            set: (n) => applyStage(n),
            // Taken once the event has reached every mark (`handleEvent`), so two
            // marks settling in one stage advance it once.
            next: () => { stageDue = true; }
        };

        // Each edit goes to exactly one driver. Drivers run in registry order, which
        // is load-bearing: connect's dragend must run after move's.
        /** @type {Map<any, import('../../types').Edit[]>} */
        const groups = new Map();
        for (const e of edits) {
            const d = driverFor(e);
            if (!d) continue;
            const list = groups.get(d) || [];
            list.push(e);
            groups.set(d, list);
        }

        let changed = false;
        for (const driver of drivers) {
            const matching = groups.get(driver);
            if (!matching) continue;
            // Each driver owns its own isolated bag under `ui.session[fid][driver.name]`,
            // so sibling drivers on one mark can never clobber each other's keys.
            const dname = driver.name;
            const session = {
                get: () => (ui.session && ui.session[fid] && ui.session[fid][dname]) || null,
                /** @param {any} patch */
                set: (patch) => {
                    ui.session = ui.session || {};
                    const bag = ui.session[fid] || (ui.session[fid] = {});
                    bag[dname] = { ...(bag[dname] || {}), ...patch };
                },
                clear: () => {
                    if (!ui.session || !ui.session[fid] || !(dname in ui.session[fid])) return;
                    delete ui.session[fid][dname];
                    if (Object.keys(ui.session[fid]).length === 0) delete ui.session[fid];
                }
            };
            const tableMarks = feature.table != null
                ? features.filter((f) => drawsRows(f) && f.table === feature.table)
                    .flatMap((f) => featureNodes[f.id] || [])
                : (featureNodes[fid] || []);
            const brushTables = new Set(
                features.filter((f) => f.table != null && activeEdits(f).some((e) => e.pick !== 'direct' && e.target === 'selection'))
                    .map((f) => f.table)
            );
            const dctx = {
                feature, event, edits: matching,
                marks: featureNodes[fid] || [],
                tableMarks,
                multiTableBrush: brushTables.size > 1,
                data: tableOf(feature),
                // Read-only global scales, for a driver that encodes a channel (brush).
                scales: chart.scales,
                width: chart.innerWidth,
                height: chart.innerHeight,
                selected: selectionList ? selectionList(feature.table) : [],
                index: index != null ? index : null,
                session,
                preview,
                stage,
                runEdit: runFeatureEdit,
                previewEdit: previewFeatureEdit,
                /** @param {import('../../types').Edit} edit @param {number | null} at @param {any} [node] */
                reachable: (edit, at, node) => reachableKeys(feature, edit, at, node !== undefined ? node : event.node, undefined, event.editName),
            };
            if (driver.onEvent(dctx)) changed = true;
        }
        return changed;
    };

    // Plane-pick edits: the event carries no node and the driver finds its target.
    /**
     * @param {any} feature
     * @param {any} event
     * @param {import('../../types').Edit[]} [live] the arbitrated plane edits (else resolved here)
     * @returns {boolean}
     */
    const dispatchPlaneEdits = (feature, event, live) => {
        const edits = live !== undefined ? live : livePlaneEdits(feature, event);
        // A stroke's later events go to the edits that accepted its press. `latched`
        // tells the edit pass not to ask their `when` again: a `when` that reads the
        // pointer (near, far) would otherwise stop a drag as soon as it moved.
        const held = event.type === 'drag' || event.type === 'dragend';
        return runDrivers(feature, held ? { ...event, latched: true } : event, edits, null);
    };

    // The plane edits whose `when` accepts this gesture. A stroke latches the set at
    // dragstart, so a modifier released mid-drag can't strand a driver without its dragend.
    /** @type {Record<string, import('../../types').Edit[]>} */
    let strokeLive = {};
    // The plane edits that accepted each feature's last hover. The plane's cursor
    // reads it (render/plane.js), so an edit with a `when` shows only when it accepts.
    /** @type {Record<string, import('../../types').Edit[]>} */
    const hoverLive = ui.planeHover;
    /**
     * @param {any} feature
     * @param {any} event
     * @returns {import('../../types').Edit[]}
     */
    const livePlaneEdits = (feature, event) => {
        // An external event may name one edit; then only that one is asked.
        const plane = activeEdits(feature).filter(e => e.pick !== 'direct'
            && (!event.editName || addressedEdit(e, event.editName)));
        if (!plane.length) return plane;
        if (event.type === 'drag' || event.type === 'dragend') return strokeLive[feature.id] || [];
        // A hoverout reaches every plane edit, accepted or not, so no hover ring stays lit.
        if (event.type === 'hoverout') return plane;
        const live = plane.filter(e => arbitrates(feature, e, event));
        if (event.type === 'dragstart') strokeLive[feature.id] = live;
        return live;
    };

    // When no plane edit accepts a plane gesture, hit-test the mark under the
    // pointer and re-route the event as a direct one. A stroke latches that node.
    /** @type {any} */
    let planeGrab = null;
    // Is the current stroke a direct grab the plane gesture was re-routed to?
    let directStroke = false;
    /**
     * @param {number} x @param {number} y @param {boolean} [hover] also a hover-only node
     * @param {number} [reach] a finger's reach in px (the event's `reach`)
     * @returns {any | null}
     */
    const hitAny = (x, y, hover = false, reach = 0) => {
        for (let i = features.length - 1; i >= 0; i--) {
            const hit = hitTest(visibleAt(featureNodes[features[i].id] || [], x, y), x, y, hover);
            if (hit) return hit;
        }
        if (!(reach > 0)) return null;
        // Nothing under the finger: the nearest small mark within its reach.
        const all = features.flatMap((f) => visibleAt(featureNodes[f.id] || [], x, y));
        return hitTestTouch(all, x, y, reach, hover);
    };
    // The direct edits on `node` whose `when` accepts a press there now, each asked
    // as the gesture it answers. For the cursor only: nothing runs.
    /** @param {any} node @param {any} event @returns {import('../../types').Edit[]} */
    const pressEdits = (node, event) => {
        const owner = featureById.get(node.featureId);
        if (!owner) return [];
        const c = markCenter(node);
        const x = event.x != null ? event.x : c ? c.cx : undefined;
        const y = event.y != null ? event.y : c ? c.cy : undefined;
        return activeEdits(owner).filter((e) => e.pick === 'direct' && grabsNode(e, node)
            && arbitrates(owner, e, { type: e.gesture === 'drag' ? 'dragstart' : e.gesture, x, y, node, rawEvent: event.rawEvent }));
    };
    // The gestures a stroke fires. A click edit takes none of them, so a press on
    // its mark is left to the plane (the click that follows still reaches it).
    const STROKE_GESTURES = ['drag', 'dragstart', 'dragend'];
    // The mark under the pointer, when one of its direct edits accepts the gesture as `type`.
    /** @param {any} event @param {string} [type] @returns {any | null} */
    const grabbableAt = (event, type = event.type) => {
        const hit = hitAny(event.x, event.y, false, event.reach);
        const owner = hit ? featureById.get(hit.featureId) : null;
        const press = event.type === 'dragstart';
        const accepts = owner && activeEdits(owner).some((e) => e.pick === 'direct'
            && grabsNode(e, hit)
            && (!press || STROKE_GESTURES.includes(e.gesture))
            && arbitrates(owner, e, { ...event, type, node: hit }));
        return accepts ? hit : null;
    };
    /** @param {any} event @returns {any | null} */
    const fallbackHit = (event) => {
        if (event.type === 'dragstart') { planeGrab = hitAny(event.x, event.y, false, event.reach); return planeGrab; }
        if (event.type === 'drag') return planeGrab;
        if (event.type === 'dragend') { const g = planeGrab; planeGrab = null; return g; }
        if (event.type === 'click' || event.type === 'dblclick') return hitAny(event.x, event.y, false, event.reach);
        return null;
    };

    // The grab a dragstart opens: the row, which of its handles, where the pointer
    // is and how far that is from the drawn node's centre. The event's node is the
    // one bound at press (stale, or a stub), so the centre is read from the last build.
    /** @param {any} event */
    const grabOf = (event) => {
        const { featureId, index } = event.node;
        const feature = featureById.get(featureId);
        const handle = handleKey(event.node);
        const drawn = (featureNodes[featureId] || []).find((n) => n && !n.ghost && handleKey(n) === handle);
        const c = markCenter(drawn);
        const at = event.x != null && event.y != null ? { x: event.x, y: event.y } : (c ? { x: c.cx, y: c.cy } : null);
        return {
            featureId, index, handle, at,
            start: at ? { x: at.x, y: at.y } : null,
            startRows: feature ? tableOf(feature) : null,
            selected: !event.editName && selectionList && feature && feature.table ? selectionList(feature.table) : [],
            offset: at && c ? { x: at.x - c.cx, y: at.y - c.cy } : { x: 0, y: 0 },
        };
    };

    // A pointer stroke is open from its dragstart to its dragend. One aborted
    // mid-stroke (undo, redo, new data) is `dead`: its remaining events do nothing
    // until the next press. 'tail' also swallows the click that follows its release.
    let inStroke = false;
    /** @type {false | true | 'tail'} */
    let dead = false;
    // The last gesture event was a wheel tick (hovers between ticks don't count).
    let wheeling = false;

    // Is the pointer on something it can act on (an editable piece, a plane edit
    // that takes its hover), or pressing? An annotation fades meanwhile (guides.annotate).
    const actingNow = () => !!(inStroke || ui.grab
        || (ui.hover && ui.hover.node && ui.hover.node.editable)
        || Object.values(ui.planeHover).some((edits) => edits && edits.length));

    // Route one renderer event, then draw again if `ui.acting` changed and a guide reads it.
    /** @param {any} event */
    const handleEvent = (event) => {
        route(event);
        const now = actingNow();
        if (now === ui.acting) return;
        ui.acting = now;
        if (yields) update();
    };

    /**
     * @param {any} event
     */
    const route = (event) => {
        let shouldRender = false;

        // A cancelled pointer (pointercancel, touchcancel: the browser took the
        // touch to scroll) aborts its stroke. No edit sees it as a release.
        const raw = event.rawEvent && event.rawEvent.type;
        if (event.type === 'dragend' && (raw === 'pointercancel' || raw === 'touchcancel')) {
            if (!event.editName && !event.nudge) { inStroke = false; dead = false; }
            deps.abortGesture();
            return;
        }
        // The pointer's own strokes; a control or keyboard step is a stroke of its own.
        if (!event.editName && !event.nudge) {
            if (event.type === 'dragstart') { inStroke = true; dead = false; ui.strokeScales = chart.scales; }
            // A wheel zoom mid-stroke drops them; the next drag takes the new ones.
            else if (event.type === 'drag' && inStroke && !ui.strokeScales) ui.strokeScales = chart.scales;
            else if (dead && ['drag', 'dragend', 'click', 'dblclick'].includes(event.type)) {
                if (event.type === 'dragend') {
                    dead = 'tail';
                    setTimeout(() => { if (dead === 'tail') dead = false; }, 0);
                }
                return;
            } else if (event.type === 'dragend') inStroke = false;
        }

        // Pointer position, for guides that follow it. State only, never dispatched.
        if (event.type === 'pointermove' || event.type === 'pointerleave') {
            // `touch`: a finger, which a guide may choose not to follow.
            const next = event.type === 'pointermove'
                ? { x: event.x, y: event.y, touch: event.rawEvent?.pointerType === 'touch' }
                : null;
            const same = (!next && !ui.pointer) || !!(next && ui.pointer && next.x === ui.pointer.x && next.y === ui.pointer.y);
            ui.pointer = next;
            if (tracksPointer && !same) update();
            return;
        }

        // Hover over a mark: state for the `hovered` effect, never an edit.
        if (event.type === 'pointerover' || event.type === 'pointerout') {
            const node = event.node;
            // Keep the node, so a row with several handles lights the one hovered.
            const next = event.type === 'pointerover' && node && node.index != null
                ? { featureId: node.featureId, index: node.index, node }
                : null;
            /** @param {any} a @param {any} b */
            const same = (a, b) => (!a && !b)
                || !!(a && b && a.featureId === b.featureId && a.index === b.index
                    && handleKey(a.node) === handleKey(b.node));
            // Ignore a stale pointerout from a node other than the hovered one: the
            // browser can report entering a new handle before leaving the old node.
            const stale = event.type === 'pointerout' && ui.hover && node
                && !same(ui.hover, { featureId: node.featureId, index: node.index, node });
            if (!stale && !same(ui.hover, next)) {
                // A gated node's cursor is rebuilt as the pointer comes and goes.
                if ((ui.hover && ui.hover.edits) || (next && node.gated)) shouldRender = true;
                ui.hover = next;
                const h = effects.hovered;
                if (h && h.enabled !== false && (h.outline || elementEffectOf(h) || hoverWide())) shouldRender = true;
                // A port shows on hover whatever the `hovered` effect says.
                if (chart.sceneHasOnHover) shouldRender = true;
                if (publishHover()) shouldRender = true;
            }
            // Over a node whose edits have a `when`, the cursor shows the edits a
            // press would run, asked with the keys held now (build.js reads them).
            if (ui.hover && next && node.gated && same(ui.hover, next)) {
                const edits = pressEdits(node, event);
                const was = ui.hover.edits;
                if (!was || was.length !== edits.length || was.some((/** @type {any} */ e, /** @type {number} */ k) => e !== edits[k])) {
                    ui.hover.edits = edits;
                    shouldRender = true;
                }
            }
            if (shouldRender) update();
            return;
        }

        // A keyboard nudge becomes ordinary drags to the pixel one step away.
        if (event.type === 'nudge') { nudge(event); return; }

        // Typing: a live proposal, outside history.
        if (event.type === 'draft') { if (draft(event)) update(); return; }

        // A node that only answers hover takes no press: route it as a plane gesture,
        // so a mark beneath it, or a plane edit, still gets it.
        if (!event.editName && event.node && event.node.hoverable && !event.node.editable && event.x != null
            && ['dragstart', 'drag', 'dragend', 'click', 'dblclick'].includes(event.type)) {
            event = { ...event, node: undefined };
        }

        // Re-route plane gestures to a mark before the grab state and transaction,
        // so the result looks like an event the renderer reported on the node.
        /** @type {Map<string, import('../../types').Edit[]> | null} */
        let planeLive = null;
        // A press on a mark whose direct edit accepts it grabs that mark first.
        // An event that names its edit goes where it was sent, never to a mark under it.
        const named = event.editName != null;
        if (!event.node && !named && event.x != null && (event.type === 'dragstart' || event.type === 'click' || event.type === 'dblclick')) {
            // A new stroke drops whatever a lost dragend left latched.
            if (event.type === 'dragstart') { planeGrab = null; directStroke = false; }
            const hit = grabbableAt(event);
            if (hit) {
                if (event.type === 'dragstart') { planeGrab = hit; directStroke = true; }
                event = { ...event, node: hit };
            }
        } else if (!event.node && !named && directStroke && (event.type === 'drag' || event.type === 'dragend')) {
            const hit = planeGrab;
            if (event.type === 'dragend') { planeGrab = null; directStroke = false; }
            if (hit) event = { ...event, node: hit };
        }
        // Over a mark a press would grab, the mark is hovered and the plane edits
        // get a hoverout instead.
        if (!event.node && event.type === 'hover' && event.x != null && chart.planeRaised) {
            const hit = grabbableAt(event, 'dragstart');
            if (hit) {
                if (!ui.hover || ui.hover.node !== hit || hit.gated) handleEvent({ type: 'pointerover', node: hit, x: event.x, y: event.y, rawEvent: event.rawEvent });
                event = { ...event, type: 'hoverout' };
            } else if (ui.hover) {
                handleEvent({ type: 'pointerout', node: ui.hover.node });
            }
        }
        if (!event.node && event.x != null) {
            planeLive = new Map(features.map(f => [f.id, livePlaneEdits(f, event)]));
            let any = false;
            for (const l of planeLive.values()) if (l.length) { any = true; break; }
            if (!any && !named) {
                if (event.type === 'hover' || event.type === 'hoverout') {
                    // No plane edit listens: hover the mark under the pointer instead.
                    const hit = event.type === 'hover' ? hitAny(event.x, event.y, true) : null;
                    if (hit) { if (!ui.hover || ui.hover.node !== hit || hit.gated) handleEvent({ type: 'pointerover', node: hit, x: event.x, y: event.y, rawEvent: event.rawEvent }); }
                    else if (ui.hover) handleEvent({ type: 'pointerout', node: ui.hover.node });
                } else {
                    const hit = fallbackHit(event);
                    if (hit) event = { ...event, node: hit };
                }
            }
        }

        // A hover between wheel ticks is the pointer drifting: it stays inside the
        // wheel burst's transaction, which history closes once the wheel goes quiet.
        const hoverish = event.type === 'hover' || event.type === 'hoverout';
        if (event.type === 'wheel') { wheeling = true; ui.strokeScales = null; }
        else if (!hoverish) wheeling = false;
        const inBurst = wheeling && hoverish;

        // Open or continue this gesture's undo transaction (see engine/history.js).
        // A `held` event is inside one its sender opened.
        if (!event.held && !inBurst) history.gestureTxn(event.type);

        // A layout table's rows are pushed apart / arranged at the END of a stroke,
        // around what it moved (see `stroking`). A nudge's synthetic drag is a whole gesture.
        if (layoutTables.length && !event.nudge) {
            if (event.type === 'dragstart') {
                const grabbed = event.node ? featureById.get(event.node.featureId) : null;
                const t = grabbed && layoutTables.includes(grabbed.table) ? grabbed.table : null;
                if (t) {
                    chart.stroking = true;
                    chart.strokeTable = t;
                    chart.strokeNodes = chart.tables[t];
                    const rowIdx = event.node && event.node.index != null ? event.node.index : null;
                    chart.strokeRow = rowIdx;
                    const sel = !event.editName && selectionList ? selectionList(t) : [];
                    chart.strokeRows = rowIdx != null && sel.length > 1 && sel.includes(rowIdx)
                        ? new Set(sel)
                        : (rowIdx != null ? new Set([rowIdx]) : null);
                }
            } else if (event.type === 'drag' && chart.strokeTable) {
                chart.stroking = true;
            }
        }

        // Grab state: one grabbed row per stroke, for the `grabbed` effect. Render
        // on change even if no data moved, so a press lights the mark.
        if (event.type === 'dragstart' || event.type === 'dragend') {
            const next = event.type === 'dragstart' && event.node && event.node.index != null
                ? grabOf(event)
                : null;
            const changed = !!ui.grab !== !!next
                || !!(ui.grab && next && (ui.grab.featureId !== next.featureId || ui.grab.index !== next.index));
            // A carried row is let go: draw it once more so it eases home.
            if (ui.grab && followsPointer()) shouldRender = true;
            ui.grab = next;
            const g = effects.grabbed;
            if (changed && g && g.enabled !== false && (g.outline || elementEffectOf(g))) shouldRender = true;
            // A `grab` cursor turns to `grabbing` (render/build.js).
            if (changed && event.node && (event.node.cursor === 'grab' || event.node.cursor === 'grabbing')) shouldRender = true;
        } else if (event.type === 'drag' && ui.grab && event.x != null && event.y != null) {
            // Where the stroke's pointer is now. Same object for the whole stroke.
            ui.grab.at = { x: event.x, y: event.y };
        }
        // The motion client draws a carried row at the pointer, so every tick shows.
        if ((event.type === 'dragstart' || event.type === 'drag') && ui.grab && followsPointer()) shouldRender = true;

        if (event.node) {
            // Dispatch to the touched mark's feature (direct pick).
            const feature = featureById.get(event.node.featureId);
            if (feature && dispatchDirectEdits(feature, event)) shouldRender = true;
        } else {
            // Plane gestures -> every feature's plane/nearest/sweep/draw edits.
            features.forEach(feature => {
                const live = planeLive ? planeLive.get(feature.id) : undefined;
                // An edit that accepted the last hover but declines this one gets a
                // hoverout first, so it drops its hover ring.
                if (event.type === 'hover') {
                    const accepted = live !== undefined ? live : livePlaneEdits(feature, event);
                    const was = hoverLive[feature.id] || [];
                    const declined = was.filter(e => !accepted.includes(e));
                    // A gated edit coming or going changes the plane's cursor.
                    if (declined.some(e => e.when || e.accepts) || accepted.some(e => (e.when || e.accepts) && !was.includes(e))) shouldRender = true;
                    hoverLive[feature.id] = accepted;
                    if (declined.length && runDrivers(feature, { ...event, type: 'hoverout' }, declined, null)) shouldRender = true;
                } else if (event.type === 'hoverout') {
                    if ((hoverLive[feature.id] || []).some(e => e.when || e.accepts)) shouldRender = true;
                    delete hoverLive[feature.id];
                }
                if (dispatchPlaneEdits(feature, event, live)) shouldRender = true;
            });
            if (event.type === 'dragend') strokeLive = {};
        }

        // A stage a driver asked for, once for the whole event.
        if (stageDue) {
            stageDue = false;
            applyStage(getStage() + 1);
        }

        // On release, settle the layout held still during the stroke, inside the
        // same undo entry. Only when its rows are settled in this chart's pixels: a
        // stroke that committed nothing leaves another chart's layout alone.
        if (event.type === 'dragend' && layoutTables.length) {
            const t = chart.strokeTable || (hierarchyNodes && boxHosts.length ? hierarchyNodes : null);
            chart.stroking = false;
            const since = chart.strokeNodes;
            const strokeRow = chart.strokeRow;
            const strokeRows = chart.strokeRows;
            chart.strokeTable = null;
            chart.strokeNodes = null;
            chart.strokeRow = null;
            chart.strokeRows = null;
            if (t) {
                // The dropped row(s) never push a container aside; they give way instead.
                const settled = ownsLayout() ? settledNodes(chart.tables, null, heldStill(), {
                    since,
                    yields: strokeRows || (strokeRow != null ? new Set([strokeRow]) : null),
                }, t) : chart.tables[t];
                if (settled !== chart.tables[t]) {
                    recordHistory();
                    chart.tables[t] = settled;
                    notifyChange();
                    shouldRender = true;
                }
            }
        }

        // Close the transaction unless a stroke or wheel burst is still going. A nudge closes its own.
        if (!event.held && !inBurst && (event.type === 'dragend' || event.nudge
            || (event.type !== 'dragstart' && event.type !== 'drag' && event.type !== 'wheel'))) endTxn();

        // A proximity driver may have moved the hovered row.
        if (publishHover()) shouldRender = true;

        if (shouldRender) {
            if (quiet) drawDue = true;
            else update();
        }
    };

    // The one reset for an interrupted gesture (a cancelled pointer, another
    // chart's commit, undo, new data, a stage change). It drops the proposal, the
    // grab, the plane stroke's latches and every driver's session keys.
    // - `kill` (the rows were replaced: undo, redo, setData, set) also makes the
    //   open pointer stroke dead, so its remaining events do nothing, and drops
    //   the hover, whose row index may now name another row.
    // - `keepRows` (a stage change: no row moved) keeps the rows the stroke
    //   pressed on, which its release settles the layout around.
    // A direct stroke's latched edits (`strokeDirect`) go only with `kill`: after
    // another chart's commit that stroke goes on. `hoverLive` stays, so an edit
    // that accepted the last hover still gets its hoverout. Without `kill` the
    // hover is the caller's to drop.
    /** @param {{ kill?: boolean, keepRows?: boolean }} [how] */
    const resetInteraction = ({ kill = false, keepRows = false } = {}) => {
        if (kill && inStroke) { inStroke = false; dead = true; strokeDirect = {}; }
        if (kill) ui.hover = null;
        ui.strokeScales = null;
        planeGrab = null;
        directStroke = false;
        strokeLive = {};
        ui.preview = null;
        ui.grab = null;
        ui.session = {};
        if (keepRows) return;
        chart.stroking = false;
        chart.strokeTable = null;
        chart.strokeNodes = null;
        chart.strokeRow = null;
        chart.strokeRows = null;
    };

    return { handleEvent, rowTargeted, resetInteraction };
}
