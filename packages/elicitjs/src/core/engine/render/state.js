// @ts-check
import { portKey } from '../../../plot/port.js';
import { stateEffectNodes, outlineNodes, effectStyleFor, elementEffectOf, othersOf, EFFECT_STATES } from '../../effects.js';
import { neighboursOf } from '../../neighbours.js';
import { treeOf } from '../../hierarchy.js';
import { setsOf } from '../../sets.js';
import { blendStyle } from '../fade.js';
import { drawsRows } from '../../util.js';
import { allSessions, featureSessions } from '../../../edit/drivers/index.js';

/** @typedef {import('../render.js').PassContext} PassContext */

// Do the effects fade this frame? `effects.motion` says; unset, they do when a
// highlight changes other rows too: a mute, neighbours, or a linked hover.
/** @param {PassContext} ctx */
function effectsFade(ctx) {
    const { fade, effects, hoverLink } = ctx;
    if (!fade) return false;
    if (effects.motion != null) return effects.motion === true;
    if (hoverLink() !== false) return true;
    return EFFECT_STATES.some((s) => {
        const st = effects[s];
        return !!st && st.enabled !== false && (!!st.others || !!st.neighbours);
    });
}

/**
 * STATE: decide every interaction effect (hovered / selected / target / grabbed) and
 * port visibility.
 * @param {PassContext} ctx
 */
export function statePass(ctx) {
    const { chart, scene, features, featureById, featureNodes, ui, effects, schemaSpec, fade, hoverLink, hoverRow, hoverWide, selectionIn, inFlight, hierarchyNodes, boxHosts, tableOf, handleKey, portAvailable } = ctx;
    // The one place that decides every effect, as a node restyle
    // (`effectStyle`) or an outline overlay. Hover comes from a proximity
    // driver's session or from ui.hover. A selected row is not also hovered;
    // grabbed stacks with selected (effectStyleFor merges them). Keyed by datum
    // index per feature, and selection per table.
    /** @type {Record<string, Set<number>>} */
    const selectedByTable = {};

    // Rows lit by hover or grab, per table: an `onHover` node (a port) shows
    // while any feature over its table lights its row.
    /** @type {Record<string, Set<number>>} */
    const litByTable = {};
    const light = (/** @type {any} */ ref) => {
        if (!ref || ref.index == null) return;
        const f = featureById.get(ref.featureId);
        if (!f || f.table == null) return;
        (litByTable[f.table] || (litByTable[f.table] = new Set())).add(ref.index);
    };
    light(ui.hover);
    light(ui.grab);
    chart.sceneHasOnHover = false;

    /** @param {Record<string, Set<number>>} byTable @param {string} table @param {number} index */
    const addRow = (byTable, table, index) => { (byTable[table] || (byTable[table] = new Set())).add(index); };
    // A state's rows plus, under `neighbours`, the rows linked to them.
    /** @param {any} state @param {Record<string, Set<number>>} byTable */
    const withNeighbours = (state, byTable) => {
        if (!state || state.enabled === false || !state.neighbours) return byTable;
        for (const [table, rows] of Object.entries(byTable).map(([t, set]) => /** @type {[string, number[]]} */ ([t, [...set]]))) {
            for (const i of rows) {
                for (const n of neighboursOf(schemaSpec, chart.tables, table, i)) addRow(byTable, n.table, n.index);
            }
        }
        return byTable;
    };

    // Rows hovered per table: the dataset's hover when this chart shows it,
    // and this chart's own when its hover is row-wide.
    const showsHover = hoverLink() !== false;
    /** @type {Record<string, Set<number>>} */
    const hoveredByTable = {};
    const shared = showsHover ? hoverRow() : null;
    if (shared) addRow(hoveredByTable, shared.table, shared.index);
    if (hoverWide()) {
        for (const f of features) {
            if (f.table == null || !drawsRows(f)) continue;
            for (const s of featureSessions(ui, f.id)) {
                const near = s.activeIndex != null ? s.activeIndex : s.hoverIndex;
                if (near != null) addRow(hoveredByTable, f.table, near);
            }
            if (ui.hover && ui.hover.featureId === f.id && ui.hover.index != null) addRow(hoveredByTable, f.table, ui.hover.index);
        }
        // A hierarchy node's contents are part of it: they light with it, so a
        // mute never fades what sits inside the hovered node.
        const nodeRows = hierarchyNodes ? hoveredByTable[hierarchyNodes] : null;
        if (nodeRows && nodeRows.size) {
            const tree = treeOf(schemaSpec, chart.tables);
            for (const i of [...nodeRows]) for (const d of tree.descendantsOf(i)) nodeRows.add(d);
        }
    }
    withNeighbours(effects.hovered, hoveredByTable);

    // Neighbours of the selected and the grabbed rows, per table.
    /** @type {Record<string, Set<number>>} */
    const selectedNear = {};
    if (effects.selected && effects.selected.enabled !== false && effects.selected.neighbours) {
        for (const table of Object.keys(schemaSpec.tables)) {
            for (const i of selectionIn(table)) addRow(selectedNear, table, i);
        }
        withNeighbours(effects.selected, selectedNear);
    }
    /** @type {Record<string, Set<number>>} */
    const grabbedNear = {};
    const grabbedFeature = ui.grab ? featureById.get(ui.grab.featureId) : null;
    if (effects.grabbed && effects.grabbed.enabled !== false && effects.grabbed.neighbours
        && grabbedFeature && grabbedFeature.table != null && ui.grab.index != null) {
        addRow(grabbedNear, grabbedFeature.table, ui.grab.index);
        withNeighbours(effects.grabbed, grabbedNear);
    }
    // During a connect/rewire drag, the ports a release could land on
    // (`session.targets`), across features.
    /** @type {Set<string> | null} */
    let dropTargets = null;
    for (const s of allSessions(ui)) {
        if (Array.isArray(s.targets)) {
            dropTargets = dropTargets || new Set();
            for (const k of s.targets) dropTargets.add(k);
        }
    }

    const { setsNodes } = ctx;
    /** @type {Set<number>} */
    const dropInto = new Set();
    for (const p of Object.values(ui.preview || {})) {
        if (!p || p.dropInto == null) continue;
        if (Array.isArray(p.dropInto)) { for (const idx of p.dropInto) if (idx != null) dropInto.add(idx); }
        else dropInto.add(p.dropInto);
    }
    // The container(s) a drop would land in keep their whole row and contents
    // clear of the mute, in every mark over the node table. Only box hosts
    // draw its outline.
    /** @type {Set<number>} */
    const dropKept = new Set();
    if (dropInto.size && hierarchyNodes) {
        const tree = treeOf(schemaSpec, chart.tables);
        for (const i of dropInto) {
            dropKept.add(i);
            for (const d of tree.descendantsOf(i)) dropKept.add(d);
        }
    }
    if (dropInto.size && setsNodes) {
        const sg = setsOf(schemaSpec, chart.tables);
        for (const i of dropInto) {
            dropKept.add(i);
            for (const d of sg.descendantsOf(i)) dropKept.add(d);
        }
    }
    const flyingRoots = inFlight();
    const flyTree = flyingRoots && flyingRoots.length && hierarchyNodes ? treeOf(schemaSpec, chart.tables) : null;
    const flySets = flyingRoots && flyingRoots.length && setsNodes ? setsOf(schemaSpec, chart.tables) : null;
    const flying = flyingRoots
        ? new Set(flyingRoots.flatMap((i) => [
            i,
            ...(flyTree ? flyTree.descendantsOf(i) : []),
            ...(flySets ? flySets.descendantsOf(i) : []),
        ]))
        : null;

    // One shared nodeGeometry cache across every portAvailable check in this frame.
    /** @type {Map<any, any>} */
    const portGeo = new Map();
    // Non-connect gesture in flight: ports cannot be pressed mid-move, so skip probing them.
    const draggingOther = !dropTargets && !!(ui.grab || chart.stroking);

    // Outlines that paint right after the part they trace, spliced in once at the end.
    /** @type {Map<any, any[]>} */
    const placed = new Map();
    /** @type {Set<any> | null} */
    let inScene = null;

    for (const feature of features) {
        if (!drawsRows(feature)) continue;
        const selected = selectedByTable[feature.table]
            || (selectedByTable[feature.table] = new Set([
                ...selectionIn(feature.table), ...(selectedNear[feature.table] || []),
            ]));
        const marks = featureNodes[feature.id] || [];

        /** @type {Set<number>} */
        const hovered = new Set();
        const sessions = featureSessions(ui, feature.id);
        let proxSession = null;
        /** @type {number | null} */
        let viaProximity = null;
        for (const s of sessions) {
            const idx = s.activeIndex != null ? s.activeIndex : s.hoverIndex;
            if (idx != null) {
                hovered.add(idx);
                if (viaProximity == null) { viaProximity = idx; proxSession = s; }
            }
        }
        const connectSession = sessions.find((s) => s.fromIndex != null) || null;
        if (ui.hover && ui.hover.featureId === feature.id && ui.hover.index != null) {
            hovered.add(ui.hover.index);
        }
        for (const i of hoveredByTable[feature.table] || []) hovered.add(i);
        for (const i of selected) hovered.delete(i);

        /** @type {Set<number>} */
        const grabbed = new Set();
        if (ui.grab && ui.grab.featureId === feature.id && ui.grab.index != null) {
            grabbed.add(ui.grab.index);
        }
        // A node in flight carries its descendants.
        if (flying && feature.table === hierarchyNodes) {
            for (const i of flying) grabbed.add(i);
        }
        for (const i of grabbedNear[feature.table] || []) grabbed.add(i);
        // The container a parked nesting proposal would drop into, lit on box hosts only.
        /** @type {Set<number>} */
        const target = boxHosts.includes(feature) ? dropInto : new Set();
        const kept = feature.table === hierarchyNodes ? dropKept : null;
        /** Is this row clear of the mute: in a state, or inside the drop target? */
        const unmuted = (/** @type {number} */ i) => statesByIndex.has(i) || (!!kept && kept.has(i));

        /** @type {[Set<number>, any][]} */
        const byState = [
            [hovered, effects.hovered],
            [selected, effects.selected],
            [target, effects.target],
            [grabbed, effects.grabbed],
        ];

        // The hovered handle when a row draws several (a band's y1 and y2), named by
        // ui.hover.node or the session's `channel`. Matched by handleKey, not
        // identity, since nodes are freshly built.
        const hoverRef = ui.hover && ui.hover.featureId === feature.id && ui.hover.node
            && ui.hover.node.channel != null
            ? ui.hover.node
            : (viaProximity != null && proxSession && proxSession.channel != null
                ? { index: viaProximity, channel: proxSession.channel }
                : null);
        const hoverHandle = hoverRef
            ? marks.find((m) => m && !m.ghost && handleKey(m) === handleKey(hoverRef)) || null
            : null;
        /** A sibling handle of the hovered one: same row, a different channel. */
        const isOtherHandle = (/** @type {any} */ node) => !!hoverHandle && node.channel != null
            && node.index === hoverHandle.index && node.channel !== hoverHandle.channel;

        // Restyle: merge every state a datum is in onto its nodes' `effectStyle`.
        /** @type {Map<number, any[]>} */
        const statesByIndex = new Map();
        for (const [indices, state] of byState) {
            for (const i of indices) {
                const list = statesByIndex.get(i) || [];
                list.push(state);
                statesByIndex.set(i, list);
            }
        }
        // The mute: while a state has a row here, rows in no state take its `others`.
        const rowCount = tableOf(feature).length;
        const othersBy = byState.map(([, state]) => othersOf(state, state === effects.hovered && showsHover));
        const muting = byState.map(([indices], s) => !!othersBy[s] && [...indices].some((i) => i >= 0 && i < rowCount));

        // Eased: every (state, row) and (mute, row) the row is in now goes to 1,
        // the rest fade to 0. Unset, each weight is 1 or 0 at once.
        // Is an `onHover` node shown now? A port shows at rest only if a link can
        // start there, and during a drag only as a drop target.
        const lit = litByTable[feature.table];
        /** @type {Map<any, boolean>} */
        const shown = new Map();
        const showsNow = (/** @type {any} */ node) => {
            if (shown.has(node)) return /** @type {boolean} */ (shown.get(node));
            const i = node.index;
            const rowOn = (lit && lit.has(i)) || hovered.has(i) || selected.has(i) || grabbed.has(i)
                || viaProximity === i;
            let on = rowOn;
            // An end handle on a port gives way to the port's dot while its node is lit:
            // a press there starts a new link. Along the link, with the node unlit, it shows.
            if (on && node.onPort && !dropTargets) {
                const p = node.onPort;
                if ((litByTable[p.table] && litByTable[p.table].has(p.index))
                    || (hoveredByTable[p.table] && hoveredByTable[p.table].has(p.index))) on = false;
            }
            if (node.portRole) {
                if (dropTargets) {
                    const source = !!connectSession && connectSession.fromIndex === i && connectSession.fromSide === node.side;
                    on = source || dropTargets.has(portKey(feature.table, i, node.side));
                } else if (draggingOther) {
                    on = false;
                } else {
                    on = rowOn && node.portRole !== 'in' && portAvailable(feature, node, portGeo);
                }
            }
            shown.set(node, on);
            return on;
        };

        /** @type {Map<string, number> | null} */
        let weights = null;
        if (fade && effectsFade(ctx)) {
            /** @type {Set<string>} */
            const on = new Set();
            byState.forEach(([indices, state], s) => {
                if (!state || state.enabled === false) return;
                for (const i of indices) on.add(`${s}:${i}`);
            });
            if (muting.some(Boolean)) {
                /** @type {Set<number>} */
                const seen = new Set();
                for (const node of marks) {
                    if (!node || node.ghost || node.index == null || seen.has(node.index)) continue;
                    seen.add(node.index);
                    if (unmuted(node.index)) continue;
                    for (let s = 0; s < byState.length; s++) if (muting[s]) on.add(`${s}~:${node.index}`);
                }
            }
            for (const node of marks) {
                if (node && !node.ghost && node.onHover && node.index != null && showsNow(node)) on.add(`show:${handleKey(node)}`);
            }
            weights = fade.step(feature.id, on, rowCount);
        }
        // How far each row is into each state (`s:i`) and each mute (`s~:i`), by row.
        /** @type {Map<number, number>[]} */
        const into = byState.map(() => new Map());
        /** @type {Map<number, number>[]} */
        const muted = byState.map(() => new Map());
        if (weights) {
            for (const [key, w] of weights) {
                const at = key.indexOf(':');
                const s = key.charCodeAt(0) - 48;
                if (at === 1) into[s].set(Number(key.slice(2)), w);
                else if (at === 2 && key[1] === '~') muted[s].set(Number(key.slice(3)), w);
            }
        }
        const restyles = byState.map(([, state]) => elementEffectOf(state));

        // Hoist the combined mute style once per feature instead of per node.
        /** @type {Record<string, any> | null} */
        let muteStyle = null;
        if (!weights) {
            for (let s = 0; s < byState.length; s++) {
                if (!muting[s] || !othersBy[s]) continue;
                muteStyle = muteStyle ? Object.assign(muteStyle, othersBy[s]) : { ...othersBy[s] };
            }
        }

        for (const node of marks) {
            if (!node || node.ghost || node.index == null) continue;
            let states = statesByIndex.get(node.index);
            // A sibling of the hovered handle is not hovered.
            if (states && isOtherHandle(node)) states = states.filter((s) => s !== effects.hovered);
            if (weights) {
                /** @type {{ props: Record<string, any>, w: number }[] | null} */
                let layers = null;
                for (let s = 0; s < byState.length; s++) {
                    const w = othersBy[s] && muted[s].size ? muted[s].get(node.index) : 0;
                    if (w) (layers || (layers = [])).push({ props: /** @type {any} */ (othersBy[s]), w });
                }
                for (let s = 0; s < byState.length; s++) {
                    const w = restyles[s] && into[s].size ? into[s].get(node.index) : 0;
                    if (!w || (s === 0 && isOtherHandle(node))) continue;
                    (layers || (layers = [])).push({ props: /** @type {any} */ (restyles[s]), w });
                }
                // In no state and no mute: its own paint.
                if (!layers && !(states && states.length)) continue;
                const now = states && states.length ? effectStyleFor(states) : null;
                const style = blendStyle(node, layers || [], now && now.cursor);
                if (style) node.effectStyle = style;
                continue;
            }
            if (muteStyle && !unmuted(node.index)) {
                node.effectStyle = { ...muteStyle };
                continue;
            }
            if (states && states.length) {
                const style = effectStyleFor(states);
                if (style) node.effectStyle = style;
            }
        }

        // Visibility: an `onHover` node is hidden until its row is lit (`showsNow`).
        // Hidden means opacity 0 and no pointer events; eased, it fades.
        for (const node of marks) {
            if (!node || node.ghost || !node.onHover || node.index == null) continue;
            chart.sceneHasOnHover = true;
            const on = showsNow(node);
            const w = weights ? weights.get(`show:${handleKey(node)}`) || 0 : (on ? 1 : 0);
            if (w < 1) {
                const base = node.effectStyle && node.effectStyle.opacity != null
                    ? node.effectStyle.opacity : (node.opacity != null ? node.opacity : 1);
                node.effectStyle = { ...(node.effectStyle || {}), opacity: base * w };
            }
            if (!on) node.pointerEvents = 'none';
        }

        // Overlay: the outline. A hovered handle is outlined itself; otherwise the
        // row's first node. Eased, a row fading out of a state keeps a fading outline.
        // A glyph part's outline paints in place, right after the part, so the
        // parts drawn after it cover it as they cover the part.
        const inPlace = !!feature.glyph;
        /** @param {any} source @param {any} node */
        const place = (source, node) => {
            if (!inScene) inScene = new Set(scene.children);
            if (!source || !inScene.has(source)) { scene.add(node); return; }
            node.inPlace = true;
            if (source.atop) node.atop = true;
            const list = placed.get(source);
            if (list) list.push(node); else placed.set(source, [node]);
        };
        // The feature's nodes by row, once some row needs an outline.
        /** @type {Map<number, any[]> | null} */
        let byRow = null;
        const nodesOf = (/** @type {number} */ i) => {
            if (!byRow) {
                byRow = new Map();
                for (const m of marks) {
                    if (!m || m.index == null) continue;
                    const list = byRow.get(m.index);
                    if (list) list.push(m); else byRow.set(m.index, [m]);
                }
            }
            return byRow.get(i) || [];
        };
        byState.forEach(([indices, state], s) => {
            const rows = weights ? new Set(into[s].keys()) : indices;
            if (!rows.size || !state || state.enabled === false || !state.outline) return;
            for (const i of rows) {
                const handle = state === effects.hovered && hoverHandle && hoverHandle.index === i ? hoverHandle : null;
                const overlays = handle ? outlineNodes(handle, state) : stateEffectNodes(nodesOf(i), [i], state);
                const w = weights ? into[s].get(i) || 0 : 1;
                const source = inPlace ? handle || nodesOf(i).find((m) => !m.ghost) : null;
                overlays.forEach((/** @type {any} */ node) => {
                    if (w < 1) node.opacity = (node.opacity != null ? node.opacity : 1) * w;
                    node.guide = true;
                    if (inPlace) place(source, node);
                    else scene.add(node);
                });
            }
        });
    }
    if (placed.size) {
        const children = scene.children;
        scene.children = [];
        for (const node of children) {
            scene.children.push(node);
            const after = placed.get(node);
            if (after) for (const outline of after) scene.children.push(outline);
        }
    }
}
