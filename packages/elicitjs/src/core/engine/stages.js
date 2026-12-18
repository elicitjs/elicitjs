// @ts-check
import { collectEdits, creatorNeverFires, isDatasetCreator } from '../../edit/route.js';
import { warn } from '../dev.js';

/**
 * Multi-stage elicitation: an edit with a numeric `stage` is active only in that
 * stage (null = always). `activeEdits` is the one gate every edit path uses. It also
 * leaves out a creator that can never mint a row its mark draws (`creatorNeverFires`).
 * "Done" is one past the last stage any edit declares; `nextStage` stops there.
 *
 * @param {{
 *   spec: import('../../types').ChartSpec,
 *   features: any[],
 *   fieldsFor: (feature: any) => Record<string, any>,
 *   ui: any,
 *   listeners: { stage: Set<Function> },
 *   clearSelection: () => void,
 *   resetInteraction: (how: { keepRows?: boolean }) => void,
 *   update: () => void,
 * }} deps
 */
export function createStages(deps) {
    const { spec, ui, listeners } = deps;
    let currentStage = spec.stage != null ? spec.stage : 0;
    /** @type {(string | null)[]} */
    const stageLabels = Array.isArray(spec.stageLabels) ? spec.stageLabels : [];
    /** @param {number} n @returns {string | null} */
    const stageLabelOf = (n) => (stageLabels[n] != null ? stageLabels[n] : null);
    // A placement has its own identity even when two channels reuse a factory
    // result. Keep it across renders and stage changes, local to this chart.
    const placements = new Map(deps.features.map(f => [f, collectEdits(f).map(e => ({ ...e }))]));
    /** @param {any} feature @returns {import('../../types').Edit[]} */
    const declaredEdits = feature => placements.get(feature) || [];
    /** The stage the chart is in now. */
    const getStage = () => currentStage;
    /**
     * @param {any} feature
     * @returns {import('../../types').Edit[]}
     */
    const activeEdits = (feature) =>
        declaredEdits(feature).filter(e => (e.stage == null || e.stage === currentStage)
            && !(isDatasetCreator(e) && creatorNeverFires(feature, e, deps.fieldsFor(feature))));

    // Move the stage without rendering: drop every transient so a half-finished
    // gesture can't resume, then notify. The caller renders. No row moved, so a
    // stroke's release still settles the layout around the rows it pressed on (a
    // probe advances the stage on its dragend, before that settle).
    /** @param {number} n */
    const applyStage = (n) => {
        currentStage = n;
        deps.resetInteraction({ keepRows: true });
        ui.hover = null;
        // The selection is the dataset's: clearing it fires `select` and redraws
        // the other charts.
        deps.clearSelection();
        for (const cb of listeners.stage) cb(currentStage, stageLabelOf(currentStage));
    };

    // One past the last stage any edit declares (0 when none does).
    const doneStage = () => {
        let last = -1;
        for (const f of deps.features) {
            for (const e of collectEdits(f)) if (e.stage != null && e.stage > last) last = e.stage;
        }
        return last + 1;
    };

    // Change the stage and re-render.
    /** @param {number} stage */
    const setStage = (stage) => {
        // An edit's `stage` is compared with `===`, so "1" would match nothing.
        if (!Number.isInteger(stage) || stage < 0) {
            warn('bad-call', 'stage:value', `chart.setStage(${typeof stage === 'string' ? JSON.stringify(stage) : String(stage)}): a stage is a whole number, 0 or more, so the stage stays ${currentStage}.`);
            return;
        }
        applyStage(stage);
        deps.update();
    };

    return {
        getStage, declaredEdits, activeEdits, applyStage,
        api: {
            getStage,
            getStageLabel: () => stageLabelOf(currentStage),
            setStage,
            // Stops at "done": a finished chart stays finished.
            nextStage: () => { if (currentStage < doneStage()) setStage(currentStage + 1); },
        },
    };
}
