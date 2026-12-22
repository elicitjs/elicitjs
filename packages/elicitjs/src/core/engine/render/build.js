// @ts-check
import { paintOrder } from '../../scene.js';
import { isNodeLocked } from '../../lock.js';
import { collectEdits, resolveChannels, warnMisplacedEdits } from '../../../edit/route.js';
import { keyboardDrag } from '../../../edit/drivers/index.js';
import { grabsNode } from '../../../edit/shared.js';
import { panelNodes } from '../../panel.js';
import { labelSurface } from '../../theme.js';
import { titleNodes } from '../../titles.js';
import { treeOf } from '../../hierarchy.js';
import { setsOf } from '../../sets.js';
import { fieldsOf } from '../../schema.js';
import { warnScope, warningsEnabled, warningsEpoch } from '../../dev.js';
import { cursorOf } from '../../../edit/cursor.js';
import {
    markLabel,
    warnScaleRequirements, warnScopeMismatch, warnImageSupport, warnOffsetSupport,
    warnDuplicatePlaneEdits, warnUnreachableLegendRow, warnConnectConflict, warnNestAlone,
    warnCreateOnNonMark, warnCreateEmptyExtent, warnDeadEditChannels, warnMissingEditChannels, warnHiddenHandles,
    warnUnclaimedPick, warnUnknownEditOptions, warnNoTextEditor,
} from '../../guards.js';
import { drawsRows } from '../../util.js';
import { liveTables } from './live.js';
import { titleWidth } from './layout.js';

/** @typedef {import('../render.js').PassContext} PassContext */

// A commit replaces edited rows. Reuse a label while its row is unchanged,
// especially during a drag on a different point in a large scatterplot.
/** @type {WeakMap<object, (datum:any) => string>} */
const keyboardLabels = new WeakMap();

/** @param {any} feature @param {PassContext} ctx */
function keyboardLabel(feature, { spec, schemaSpec }) {
    const existing = keyboardLabels.get(feature);
    if (existing) return existing;
    const options = spec.accessibility?.tables?.[feature.table];
    const encoded = Object.values(/** @type {Record<string,any>} */ (feature.channels || {})).map(ch => ch?.field);
    const names = new Set([options?.labelField, ...(Array.isArray(options?.fields) ? options.fields : encoded)].filter(Boolean));
    const fields = fieldsOf(schemaSpec, feature.table);
    const cache = new WeakMap();
    const label = (/** @type {any} */ datum) => {
        if (!datum || typeof datum !== 'object') return '';
        const saved = cache.get(datum);
        if (saved != null) return saved;
        let text = '';
        for (const field of names) {
            const value = datum[field];
            if (value == null || typeof value === 'object') continue;
            const def = fields[field];
            if (text) text += ', ';
            text += (def?.label || field) + ' ' + value;
            if (def?.unit) text += ' ' + def.unit;
        }
        cache.set(datum, text);
        return text;
    };
    keyboardLabels.set(feature, label);
    return label;
}

/**
 * A count beside each link that stands for several (a fold merged them): "×3" at
 * the middle of the link's drawn path.
 * @param {any[]} nodes a link mark's built nodes
 * @param {Map<number, number>} counts
 * @param {any} theme
 * @returns {any[]}
 */
function mergedBadges(nodes, counts, theme) {
    /** @type {any[]} */
    const out = [];
    const ui = theme.ui || {};
    /** @type {Map<number, any>} each counted row's line */
    const bodies = new Map();
    for (const m of nodes) {
        if (m && m.type === 'path' && !m.hit && counts.has(m.index) && !bodies.has(m.index)
            && Array.isArray(m.points) && m.points.length > 1) bodies.set(m.index, m);
    }
    for (const [index, n] of counts) {
        const body = bodies.get(index);
        if (!body) continue;
        const pts = body.points;
        let total = 0;
        for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        let left = total / 2;
        let mid = pts[0];
        for (let k = 1; k < pts.length; k++) {
            const step = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
            if (step >= left) {
                const t = step ? left / step : 0;
                mid = [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t];
                break;
            }
            left -= step;
        }
        out.push({
            type: 'text', x: mid[0], y: mid[1] - 6, text: `×${n}`,
            textAnchor: 'middle', fontSize: 10, fill: ui.muted || '#6b7280',
            stroke: labelSurface(theme), strokeWidth: 3,
            data: body.data, index, pointerEvents: 'none',
            // On a route that morphs, it moves as the route's label does.
            ...(body.rides ? { rides: 'label' } : {}),
        });
    }
    return out;
}

// Static per-feature guards only need to run once per warnings epoch (re-run if
// setWarnings() toggles diagnostics).
/** @type {WeakMap<object, number>} */
const staticGuarded = new WeakMap();

/**
 * BUILD: build every feature from its committed rows, tag its nodes for dispatch, and
 * add them to the scene in paint order with the panel and titles.
 * @param {PassContext} ctx
 */
export function buildPass(ctx) {
    const { chart, scene, spec, theme, renderer, features, featureNodes, schemaSpec, hierarchyNodes, fold, fade, nodeMotion, activeEdits, targetTableOf, tableOf, isLockedIn, nodeBoxRule, nodePortsRule, mayHold, inFlight, hoverWide, ui, handleKey } = ctx;
    const warnOn = warningsEnabled();
    const warnGen = warnOn ? warningsEpoch() : -1;
    if (warnOn) {
        warnDuplicatePlaneEdits(features, activeEdits, targetTableOf);
        warnUnreachableLegendRow(features, activeEdits, tableOf);
    }

    // Built nodes per feature, ordered by `paintOrder` once all are known.
    /** @type {{ glyph?: string, nodes: any[] }[]} */
    const built = [];
    // Data from outside is drawn at once by both motion clients.
    const snapAll = chart.snapNext;
    chart.snapNext = false;
    if (fade) fade.begin(snapAll);
    const live = liveTables(ctx, snapAll);
    // What a fold hides, and the links it merges (engine/fold.js).
    const folding = fold.on ? fold.view(live) : null;
    chart.folding = folding;
    const drawn = folding ? folding.tables : live;

    const portHosts = new Set(features.map((/** @type {any} */ f) => f.portHost).filter(Boolean));
    features.forEach(feature => {
        // A feature draws its committed rows, or a live proposal's. Any other
        // proposal is drawn by ghostPass.
        const currentData = drawn[feature.table] || [];
        const hiddenRows = folding ? folding.hidden[feature.table] : null;
        const proxyRows = folding ? folding.proxy[feature.table] : null;
        const counts = folding && feature.table !== fold.nodesTable ? folding.count[feature.table] : null;
        const isLocked = isLockedIn(feature.table);
        // Row handles are dropped on locked rows and when no edit is active.
        // Dropped before featureNodes is written, so picking never sees them.
        const liveEdits = activeEdits(feature);
        const hasLiveEdit = liveEdits.length > 0;
        const nodes = warnScope(feature.specPath, () => feature.build(currentData, chart.scales, chart.innerWidth, chart.innerHeight, {
            tables: drawn, schema: schemaSpec, table: feature.table,
            nodeBox: nodeBoxRule(), nodePorts: nodePortsRule, contains: mayHold,
            fold: folding ? folding.state : null,
        })).filter((/** @type {any} */ node) => !(node && node.rowHandle && (!hasLiveEdit
            || (isLocked && isNodeLocked(node, feature, currentData, isLocked))))
            // A row inside a folded node is not drawn.
            && !(hiddenRows && node && typeof node.index === 'number' && hiddenRows.has(node.index)));
        // A link drawn for several merged ones says how many.
        if (counts && counts.size) nodes.push(...mergedBadges(nodes, counts, theme));
        featureNodes[feature.id] = nodes;

        if (warnOn) {
            const declaredEdits = collectEdits(feature);
            warnScaleRequirements(feature, chart.scales);
            warnCreateOnNonMark(feature, declaredEdits, chart.scales, fieldsOf(schemaSpec, feature.table));
            warnCreateEmptyExtent(feature, declaredEdits, fieldsOf(schemaSpec, feature.table));
            warnDeadEditChannels(feature, declaredEdits, chart.scales);
            if (staticGuarded.get(feature) !== warnGen) {
                staticGuarded.set(feature, warnGen);
                warnImageSupport(feature);
                warnOffsetSupport(feature);
                warnScopeMismatch(feature, declaredEdits);
                warnMisplacedEdits(feature, markLabel);
                warnMissingEditChannels(feature, declaredEdits);
                warnHiddenHandles(feature, declaredEdits);
                warnConnectConflict(feature, declaredEdits);
                warnNestAlone(feature, declaredEdits);
                warnUnclaimedPick(feature, declaredEdits);
                warnUnknownEditOptions(feature, declaredEdits);
            }
        }

        // Only direct-pick edits make nodes editable; plane picks own the cursor.
        const directEdits = liveEdits.filter(e => e.pick === 'direct');
        const editable = directEdits.length > 0;
        // A drag edit whose driver only chooses the row (nearest, sweep) takes the
        // arrow keys on a focused node; the press stays with the plane.
        const keyEdits = liveEdits.filter(keyboardDrag);
        const stops = keyEdits.length && keyEdits.every(e => e.valuePoint) ? new Set() : null;
        const clicks = directEdits.filter(e => e.gesture === 'click');
        const labelOf = (clicks.length || keyEdits.length) && keyboardLabel(feature, ctx);
        // The cursor the edits imply. Per node only when an edit `grabs` some nodes.
        // At rest only the edits with no `when` count; the hovered node shows the
        // edits whose `when` accepted the hover (`ui.hover.edits`, set by dispatch).
        const restEdits = directEdits.filter(e => !e.when);
        const gated = restEdits.length < directEdits.length;
        const perNode = directEdits.some(e => typeof e.grabs === 'function');
        const shared = perNode ? null : cursorOf(restEdits, feature, chart.scales);
        const hover = gated && ui.hover && ui.hover.featureId === feature.id && ui.hover.edits ? ui.hover : null;
        // A host whose only edit lives on its ports still answers hover (not drag).
        const portHosted = portHosts.has(feature);

        // An `inline` (typed) edit flags nodes `editText` for the renderer's editor.
        const inlineEdit = liveEdits.find(e => e.inline);
        if (warnOn && inlineEdit) warnNoTextEditor(feature, inlineEdit, renderer);

        // The column a text mark binds, so a multi-compartment glyph's inline
        // editor hides and measures only the label its edit writes.
        const textField = feature.type === 'text' && feature.channels && feature.channels.text && feature.channels.text.field
            ? feature.channels.text.field
            : null;
        // The edited column's current value, so the editor opens with it even
        // on a node that paints no text (a sticker's box).
        const inlineField = inlineEdit
            ? (resolveChannels(inlineEdit.channels, feature.channels || {}, chart.scales, feature)[0] || {}).field
            : null;

        // Tag nodes with their feature and flag editable ones. Inert nodes (no
        // direct-pick edit, or a locked row) get pointerEvents 'none' so they never
        // swallow a drag meant for a node beneath them.
        const { setsNodes, setsContained } = ctx;
        const tree = feature.table === hierarchyNodes ? treeOf(schemaSpec, chart.tables) : null;
        const setGraph = setsContained && feature.table === setsNodes ? setsOf(schemaSpec, chart.tables) : null;
        const carried = (tree || setGraph) ? inFlight() : null;
        // A row-wide hover is reported by every mark that draws rows.
        const rowHover = hoverWide() && drawsRows(feature);
        const lifted = carried
            ? new Set(carried.flatMap((i) => [
                i,
                ...(tree ? tree.descendantsOf(i) : []),
                ...(setGraph ? setGraph.descendantsOf(i) : []),
            ]))
            : null;
        nodes.forEach((/** @type {any} */ node) => {
            node.featureId = feature.id;
            // A composite's parts share it: the inline editor finds a box's label by it.
            if (feature.glyph) node.glyph = feature.glyph;
            // Each node row paints as one unit, a container beneath what it holds (see paintOrder).
            if (tree && typeof node.index === 'number') {
                node.stack = tree.paintRank(node.index);
                // A node that holds others (what `edit.hierarchy.fold` grabs).
                if (tree.hasChildren(node.index)) node.holds = true;
                // What is being carried paints above everything it passes over.
                if (lifted && lifted.has(node.index)) node.raise = true;
            } else if (setGraph && typeof node.index === 'number') {
                node.stack = setGraph.paintRank(node.index);
                if (setGraph.hasMembers(node.index)) node.holds = true;
                if (lifted && lifted.has(node.index)) node.raise = true;
            }
            // Chart elements and `clip: false` marks are never clipped.
            if ((feature.views === 'scale' || feature.clip === false) && node.unclipped == null) node.unclipped = true;
            // A link standing for links into a folded node is drawn, not edited.
            const locked = (isLocked && isNodeLocked(node, feature, currentData, isLocked))
                || !!(proxyRows && typeof node.index === 'number' && proxyRows.has(node.index));
            if (locked) node.locked = true;
            if (editable && !locked) {
                node.editable = true;
                node.clickable = clicks.some(e => grabsNode(e, node));
                // A declared cursor (the edit's or its driver's), then the node's, then the heuristic.
                const hovered = hover && hover.index === node.index && handleKey(hover.node) === handleKey(node);
                const counted = hovered ? hover.edits : restEdits;
                const { cursor: implied, declared } = hovered || perNode || !shared ? cursorOf(counted, feature, chart.scales, node) : shared;
                if (implied && declared) node.cursor = implied;
                else if (hovered && !implied) node.cursor = 'default';
                else if (!node.cursor) node.cursor = implied || 'default';
                // The renderer reports hover and modifier keys over it, so the cursor can follow `when`.
                if (gated) node.gated = true;
                // A handle held in the hand shows it.
                if (node.cursor === 'grab' && ui.grab && ui.grab.featureId === feature.id
                    && ui.grab.handle === handleKey(node)) node.cursor = 'grabbing';
            }
            else if (portHosted && !locked && node.pointerEvents == null) node.hoverable = true;
            else if (rowHover && node.index != null && node.pointerEvents == null) node.hoverable = true;
            else if (node.pointerEvents == null) node.pointerEvents = 'none';
            if (!locked && (node.clickable || (node.index != null && !stops?.has(node.index) && keyEdits.some(e => grabsNode(e, node))))) {
                stops?.add(node.index);
                node.focusable = true;
                node.ariaLabel = (labelOf && labelOf(currentData[node.index])) || node.text || feature.id;
            }
            if (textField != null && node.type === 'text') node.textField = textField;
            if (inlineEdit && !locked) {
                node.editText = true;
                if (inlineEdit.multiline) node.multiline = true;
                if (inlineEdit.overflow === 'scroll') node.editOverflow = 'scroll';
                if (inlineField != null) {
                    node.editField = inlineField;
                    if (node.data) {
                        const current = node.data[inlineField];
                        if (current != null) node.editValue = String(current);
                    }
                }
            }
        });
        built.push({ glyph: feature.glyph, nodes });
    });

    // Ease the nodes of `motion` marks before anything reads or orders them.
    nodeMotion.apply(snapAll);

    // The plot area's own surface (theme.panel), first so it is the floor.
    panelNodes(theme, chart.innerWidth, chart.innerHeight).forEach((/** @type {any} */ node) => scene.add(node));
    paintOrder(built).forEach((/** @type {any} */ node) => scene.add(node));
    // The chart's title block and caption, as background chrome.
    if (spec.title || spec.subtitle || spec.caption) {
        titleNodes(spec, theme, { outerHeight: chart.curH, effectiveMargins: chart.effectiveMargins, maxWidth: titleWidth(chart), hostFamily: chart.hostFamily })
            .forEach((/** @type {any} */ node) => scene.add(node));
    }
}
