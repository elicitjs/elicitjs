// carry.ts — the node motion client: a mark with `motion: true` eases its drawn
// nodes to where `build()` puts them, and the row in the hand is drawn at the
// pointer.
//
// A route that changes form (a link whose side flips) morphs from the old one
// (`morphNodes`); a route that only follows its node is drawn where it is.
//
// It runs after every feature is built and before anything reads the nodes, so
// hit-testing, effects and both renderers see one geometry. The data is never
// eased: a discrete column has no value between two slots, which is why this
// client works in pixels on nodes and not on rows.

import { easeNodes, geometryOf, morphNodes } from '../motion.ts';
import { placeShape } from '../../plot/shapes.ts';
import { featureSessions } from '../../edit/drivers/index.ts';
import { barOfTrack } from '../../plot/trackGeometry.ts';
import { resolveChannels } from '../../edit/route.ts';
import { axisOf } from '../encoding.ts';
import { isDiscrete, positionOnScale } from '../scales.ts';
import { markCenter } from '../../edit/shared.ts';
import { warn, joinPath } from '../dev.ts';
import { rowKey } from '../util.ts';
import type { Edit, FeatureNode, Scale, ScaleMap, SchemaSpec } from '../../types.ts';
import type { Motion } from '../motion.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

export type NodeMotionDeps = {
    /** the chart's clock, or null when motion is off */
    motion: Motion | null;
    features: Feature[];
    featureById: Map<string, any>;
    ui: Interaction;
    featureNodes: Record<string, any[]>;
    activeEdits: (feature: Feature) => Edit[];
    handleKey: (node: FeatureNode) => string;
    schemaSpec: SchemaSpec;
};

export function createNodeMotion(chart: ChartState, deps: NodeMotionDeps) {
    const { motion, features, featureById, ui, featureNodes, activeEdits, handleKey, schemaSpec } = deps;

    // A network's or hierarchy's node table: links dock from the rows, so they
    // would not follow an eased node.
    const nodesTable = schemaSpec && schemaSpec.byRole ? schemaSpec.byRole.nodes : null;

    /** Does this feature take part? */
    const eases = (feature: Feature) => {
        if (!motion || !feature || feature.motion !== true) return false;
        if (feature.views && feature.views !== 'data') return false;
        if (nodesTable && feature.table === nodesTable) {
            warn('ignored-option', `motion:nodes:${feature.id}`,
                `mark "${feature.id}" sets motion: true over the "${nodesTable}" table of a ${schemaSpec.structure}. `
                + 'Links dock from the rows, so they would not follow an eased node; this mark is drawn at once.', { path: joinPath(feature.specPath, 'motion') });
            return false;
        }
        return true;
    };
    const eased = features.filter(eases);

    /** The slot centres at the two ends of a discrete scale. */
    const slotEnds = (scale: any): [number, number] => {
        const domain = scale.domain();
        const a = positionOnScale(scale, domain[0], 0);
        const b = positionOnScale(scale, domain[domain.length - 1], a);
        return [Math.min(a, b), Math.max(a, b)];
    };

    /** A `shape` moved: bake its path at the new centre. A track's bar: draw it as far as it reaches. */
    const redraw = (node: any) => {
        if (node.track) {
            const { d, points } = barOfTrack(node.track, node.reach);
            node.d = d;
            node.points = points;
            return;
        }
        const { unit, r, angle } = node.placed;
        const { d, points } = placeShape(unit, node.cx, node.cy, r, angle);
        node.d = d;
        node.points = points;
    };

    let memo: { grab: any, scales: ScaleMap, carry: { table: string, index: number, axes: Record<string, { field: string, scale: Scale }> } | null } | null = null;
    /**
     * What the grab carries: the grabbed row, along each axis one of its drag edits
     * writes through a discrete scale. On a continuous axis the data already
     * follows the pointer, so there is nothing to carry.
     */
    const carryOf = () => {
        const grab = ui.grab;
        if (!motion || !grab || !grab.at) return null;
        if (memo && memo.grab === grab && memo.scales === chart.scales) return memo.carry;
        const feature = featureById.get(grab.featureId);
        const axes: Record<string, { field: string, scale: any }> = {};
        if (feature && eases(feature)) {
            for (const edit of activeEdits(feature)) {
                if (edit.pick !== 'direct' || edit.gesture !== 'drag' || !edit.inverts) continue;
                for (const ch of resolveChannels(edit.channels, feature.channels || {}, chart.scales, feature)) {
                    const axis = axisOf(ch.name);
                    if ((axis === 'x' || axis === 'y') && isDiscrete(ch.scale)) axes[axis] = { field: ch.field, scale: ch.scale };
                }
            }
        }
        const carry = Object.keys(axes).length ? { table: feature.table, index: grab.index, axes } : null;
        memo = { grab, scales: chart.scales, carry };
        return carry;
    };

    /** Does the drawing follow the pointer, so every drag tick must render? */
    const followsPointer = () => !!carryOf();

    /** Does `feature` draw `field` along `axis`? */
    const binds = (feature: Feature, axis: string, field: string) => Object.entries<any>(feature.channels || {})
        .some(([name, spec]) => axisOf(name) === axis && spec && spec.field === field);

    /** Changes when pixels before and after are not comparable. */
    const signature = (feature: Feature) => {
        const names = Object.keys(feature.channels || {});
        const parts = resolveChannels(names, feature.channels || {}, chart.scales, feature).map((ch) => {
            const s = ch.scale as any;
            if (!s) return `${ch.name}:`;
            if (isDiscrete(s)) return `${ch.name}:${s.domain().join('\u0001')}:${s.range().join(',')}`;
            if (s.invertible && typeof s.invertValue === 'function') return `${ch.name}:${s.invertValue(0)}:${s.invertValue(100)}`;
            return `${ch.name}:${String(s.domain && s.domain())}`;
        });
        return `${parts.join('|')}|${chart.innerWidth}|${chart.innerHeight}|${(chart.tables[feature.table] || []).length}`;
    };
    const signatures: Record<string, string> = {};

    // Rows that left the hand and are still on their way: they stay on top.
    let lifted: Set<string> = new Set();

    /**
     * Ease every `motion` feature's nodes, in place.
     * @param snapAll draw everything at once (data arrived from outside)
     */
    const apply = (snapAll: boolean) => {
        if (!motion || !eased.length) return;
        const carry = carryOf();
        const grab = ui.grab;
        const grabbed = grab ? featureById.get(grab.featureId) : null;

        // How far the carried row is drawn from its slot, per axis.
        let delta: { x?: number, y?: number } | null = null;
        if (carry && grabbed) {
            const home = (featureNodes[grabbed.id] || []).find((n) => n && !n.ghost && handleKey(n) === grab!.handle);
            const centre = markCenter(home);
            if (centre) {
                delta = {};
                for (const axis of (Object.keys(carry.axes) as ('x' | 'y')[])) {
                    const [lo, hi] = slotEnds(carry.axes[axis].scale);
                    const at = Math.min(Math.max(grab!.at![axis] - grab!.offset[axis], lo), hi);
                    delta[axis] = at - (axis === 'x' ? centre.cx : centre.cy);
                }
            }
        }

        const stillShort: Set<string> = new Set();
        for (const feature of eased) {
            const nodes = featureNodes[feature.id] || [];
            const sig = signature(feature);
            const snap = snapAll || signatures[feature.id] !== sig;
            signatures[feature.id] = sig;

            const stuck = nodes.find((n) => n && n.index != null && !geometryOf(n));
            if (stuck) {
                warn('ignored-option', `motion:path:${feature.id}`,
                    `mark "${feature.id}" sets motion: true but draws a ${stuck.type} per row, `
                    + 'which cannot be eased. It is drawn at once.', { path: joinPath(feature.specPath, 'motion') });
            }

            // The carried row, in every motion mark that draws the edited column there.
            let by: { x?: number, y?: number } | null = null;
            if (carry && delta && feature.table === carry.table) {
                for (const axis of (Object.keys(carry.axes) as ('x' | 'y')[])) {
                    if (delta[axis] !== undefined && binds(feature, axis, carry.axes[axis].field)) (by || (by = {}))[axis] = delta[axis];
                }
            }
            // What a pointer holds is never eased: the grabbed row, a proximity driver's row.
            // A track's bar is the exception: it fills along its route to where the drag puts it.
            const active = new Set(featureSessions(ui, feature.id).map((s) => s.activeIndex).filter((i) => i != null));
            const inHand = grabbed && grabbed.table === feature.table ? grab!.index : null;

            const seen: Map<string, number> = new Map();
            const short = easeNodes(motion.track(`nodes:${feature.id}`), nodes, {
                // A mark may draw several nodes per row (a waffle's cells): count them.
                keyOf: (node) => {
                    const k = handleKey(node);
                    const n = seen.get(k) || 0;
                    seen.set(k, n + 1);
                    return `${k}\u0000${n}`;
                },
                snap,
                fixed: (node) => node.index != null && !node.track && (node.index === inHand || active.has(node.index)),
                shift: by ? (node) => (node.index === (carry as any).index ? by : null) : undefined,
                redraw,
            });
            // Routes that change form ease into the new one; the one in the hand does not.
            morphNodes(motion.morph(`routes:${feature.id}`), nodes, {
                snap,
                fixed: (index) => index === inHand || active.has(index),
            });

            for (const node of nodes) {
                if (!node || node.index == null) continue;
                const key = rowKey(feature.table, node.index);
                const held = !!by && node.index === (carry as any).index;
                if (held) lifted.add(key);
                if (held || short.has(node)) stillShort.add(key);
            }
        }
        // A carried row paints above what it passes, until it is home.
        lifted = new Set([...lifted].filter((key) => stillShort.has(key)));
        if (!lifted.size) return;
        for (const feature of eased) {
            for (const node of featureNodes[feature.id] || []) {
                if (node && node.index != null && lifted.has(rowKey(feature.table, node.index))) node.raise = true;
            }
        }
    };

    return { eases, followsPointer, apply };
}
