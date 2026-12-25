import { paintOrder } from '../../scene.ts';
import { drawsRows } from '../../util.ts';
import type { PassContext } from '../render.ts';
import type { FeatureNode } from '../../../types.ts';

/**
 * Dim a ghost-preview node in place: scale its opacity by theme.ghost's and apply
 * any ghost fill/stroke/dash.
 * @param ghost the theme.ghost tokens
 */
function applyGhostStyle(node: FeatureNode, ghost: any) {
    const g = ghost || {};
    const base = node.opacity != null ? node.opacity : 1;
    node.opacity = base * (g.opacity != null ? g.opacity : 0.45);
    if (g.fill != null) node.fill = g.fill;
    if (g.stroke != null) node.stroke = g.stroke;
    if (g.strokeDash != null) node.strokeDasharray = g.strokeDash;
}

/**
 * GHOST: draw the uncommitted proposal, if any, as inert ghosts of the rows it would
 * change.
 */
export function ghostPass(ctx: PassContext) {
    const { chart, scene, ui, features, tableOf, schemaSpec, nodeBoxRule, nodeBoxFor, nodePortsRule, nodePortsFor, mayHold, theme } = ctx;
    // Build each feature from the proposed rows and add only nodes for changed rows
    // (by identity) plus series chrome (index == null). Ghosts are inert and never
    // written to featureNodes, so picking and guides see committed geometry only.
    if (ui.preview) {
        // Previews are parked per feature id. With exactly one proposal (`sole`),
        // every feature over its table ghosts it; with several, each proposer
        // ghosts its own. A proposal is matched by table, not feature, since an
        // edit can propose rows for another table (connect proposes a link row).
        const proposals = Object.values(ui.preview);
        const sole = proposals.length === 1 ? proposals[0] : null;
        const ghostBuilt: { glyph?: string, nodes: FeatureNode[] }[] = [];
        for (const feature of features) {
            // Chart elements and chrome draw no rows: no ghost.
            if (!drawsRows(feature)) continue;
            const proposal = ui.preview[feature.id] || sole;
            if (!proposal || proposal.live || proposal.table !== feature.table) continue;
            const proposed = proposal.rows;
            const committed = tableOf(feature);

            // Which rows the proposal changes, by reference identity.
            const changedIdx: Set<number> = new Set();
            const n = Math.max(proposed.length, committed.length);
            for (let i = 0; i < n; i++) {
                if (proposed[i] !== committed[i]) changedIdx.add(i);
            }
            if (!changedIdx.size) continue;

            const ghostNodes = feature.build(proposed, chart.scales, chart.innerWidth, chart.innerHeight, {
                // Links resolve endpoints against the proposed rows too.
                tables: { ...chart.tables, [proposal.table]: proposed },
                schema: schemaSpec,
                table: feature.table,
                // A ghost build may draw a FREE end at the pointer.
                ghost: { pointer: proposal.pointer },
                nodeBox: nodeBoxRule(),
                nodeBoxFor,
                nodePorts: nodePortsRule,
                nodePortsFor,
                contains: mayHold,
            });
            const hiddenRows = chart.folding ? chart.folding.hidden[feature.table] : null;
            const kept = ghostNodes.filter((node: FeatureNode) => {
                const keep = node.index != null ? changedIdx.has(node.index) && !(hiddenRows && hiddenRows.has(node.index)) : true;
                if (!keep) return false;
                node.ghost = true;
                node.featureId = feature.id;
                node.editable = false;
                node.pointerEvents = 'none';
                applyGhostStyle(node, theme.ghost);
                return true;
            });
            ghostBuilt.push({ glyph: feature.glyph, nodes: kept });
        }
        paintOrder(ghostBuilt).forEach((node: FeatureNode) => scene.add(node));
    }
}
