import { hitTestAny } from '../../../edit/pick.ts';
import { warnScope } from '../../dev.ts';
import type { PassContext } from '../render.ts';
import type { Datum, FeatureNode } from '../../../types.ts';

/**
 * POINTER: resolve the row under the pointer (ui.hit / ui.hits) for the guides that
 * read it.
 */
export function pointerPass(ctx: PassContext) {
    const { tracksPointer, ui, features, featureNodes, visibleAt } = ctx;
    if (tracksPointer && ui.pointer) {
        // One hit per feature, topmost first, so a tip bound to a mark finds its
        // row under a label drawn over it.
        const hits: { featureId: string, index: number, node: FeatureNode }[] = [];
        for (let i = features.length - 1; i >= 0; i--) {
            const nodesAt = visibleAt(featureNodes[features[i].id] || [], ui.pointer.x, ui.pointer.y);
            const hit = hitTestAny(nodesAt, ui.pointer.x, ui.pointer.y);
            if (!hit) continue;
            // A path has no row of its own: use its nearest vertex's row.
            let index = hit.index;
            if (index == null && Array.isArray(hit.pointRows) && Array.isArray(hit.points)) {
                let best = Infinity;
                hit.points.forEach((p: any, k: number) => {
                    if (!p) return;
                    const ptr = ui.pointer as { x: number, y: number };
                    const dd = Math.hypot(p[0] - ptr.x, p[1] - ptr.y);
                    if (dd < best) { best = dd; index = hit.pointRows[k]; }
                });
            }
            if (index == null && hit.data == null) continue;
            hits.push({ featureId: hit.featureId, index, node: hit });
        }
        ui.hits = hits;
        ui.hit = hits[0] || null;
    } else {
        ui.hits = [];
        ui.hit = null;
    }
}

/** GUIDES: build every guide against the chart state. */
export function guidePass(ctx: PassContext) {
    const { chart, scene, spec, allGuides, primaryRows, tableOf, rowIndexOf, constraintsIn, datasetConstraints, features, featureNodes, ui, effects, theme, getStage, motion } = ctx;
    const guideCtx = {
        scales: chart.scales,
        // The primary table's rows; a guide about a mark reads its table via tableOf.
        data: primaryRows(),
        tableOf,
        // Is a row a context row (`spec.context`)? A sum leaves those out.
        isContext: (d: Datum) =>
            !!d && typeof d === 'object' && Object.values(chart.contextRows || {}).some((set) => set.has(d)),
        constraintsIn,
        constraints: datasetConstraints,
        features,
        featureNodes,
        ui,
        effects,
        theme,
        width: chart.innerWidth,
        height: chart.innerHeight,
        // The room around the plot, and the bands annotations beside it sit in (guides.annotate).
        margins: chart.effectiveMargins,
        annotationBands: chart.annotationBands || {},
        // The font the page gives the chart's text, when the theme names none.
        hostFamily: chart.hostFamily,
        rowIndexOf,
        // The chart's one clock, for a guide that fades (guides.annotate); null when motion is off.
        motion,
        // So an edit's guide can hide while its edit is inactive.
        stage: getStage()
    };
    // A guide's `background` node (guides.image) is the floor: after the
    // panel, before gridlines and marks.
    let floor = scene.children.findIndex((n: FeatureNode) => !n.panel);
    if (floor < 0) floor = scene.children.length;
    allGuides.forEach(guide => {
        const at = (spec.guides || []).indexOf(guide);
        const nodes = warnScope(at < 0 ? undefined : `guides[${at}]`, () => guide.build(
            guideCtx.data, chart.scales, chart.innerWidth, chart.innerHeight, guideCtx,
        )) || [];
        nodes.forEach((node: FeatureNode) => {
            node.guide = true;
            if (node.background) scene.children.splice(floor++, 0, node);
            else scene.add(node);
        });
    });
}
