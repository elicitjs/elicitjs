import type { ScaleMap } from '../../types.ts';
import type { DataState } from '../dataset.ts';
import type { Magnify } from '../magnify.ts';
import type { FoldView } from './fold.ts';

/**
 * The engine's reassigned state (a commit replaces `tables`, a resize the dims),
 * held on one object every engine module shares. Internal.
 *
 * Read a field at call time (`chart.tables`), never destructure it at creation:
 * a local copy keeps the rows from before the next commit.
 *
 * `tables` and `contextRows` belong to the dataset (core/dataset.ts); here they
 * are accessors that read and write it.
 */

export type ChartState = {
    /** the elicited dataset, one array per table NAME (the dataset's) */
    tables: Record<string, any[]>;
    /** context membership, by row identity (the dataset's) */
    contextRows: Record<string, WeakSet<object>>;
    /** the chart's working width (tracks the container in 'reflow' mode) */
    curW: number;
    /** the chart's working height */
    curH: number;
    /** author margins + the bands legends, axis titles and chart titles reserve; recomputed every render */
    effectiveMargins: { top: number, right: number, bottom: number, left: number };
    /** the plot rect's width (curW minus the effective margins) */
    innerWidth: number;
    /** the plot rect's height */
    innerHeight: number;
    /** the global scales, re-resolved every render */
    scales: ScaleMap;
    /** the scales marks build with: `scales`, or the declared-domain scales while a size zoom is on (core/magnify.ts) */
    baseScales: ScaleMap;
    /** the size zoom between `baseScales` and `scales`, or null */
    magnify: Magnify | null;
    /** was the interaction plane on top at the last render? */
    planeRaised: boolean;
    /** does the last built scene carry an `onHover` node (a port)? */
    sceneHasOnHover: boolean;
    /** is a layout drag stroke in progress? (nothing is pushed apart mid-stroke) */
    stroking: boolean;
    /** the layout table the current stroke is dragging in */
    strokeTable: string | null;
    /** the layout table's rows as the current stroke began */
    strokeNodes: any[] | null;
    /** the layout table row the current stroke grabbed */
    strokeRow: number | null;
    /** every layout table row moved by the current stroke (multi-selection) */
    strokeRows?: Set<number> | null;
    /** the margin bands annotations beside the plot sit in (guides.annotate): `from` is the band's distance from the plot */
    annotationBands?: Record<string, { from: number, size: number }>;
    /** the font family the chart's container inherits from the page, read before each render of a chart with a title or an annotation; both are measured in it when the theme names no font */
    hostFamily?: string | null;
    /** draw the next frame at once, not eased (data arrived from outside) */
    snapNext: boolean;
    /** what the last frame's fold hid and merged */
    folding?: FoldView | null;
};

export function createChartState(dataset: DataState): ChartState {
    const chart = {} as ChartState;
    Object.defineProperties(chart, {
        tables: { get: () => dataset.tables, set: (v) => { dataset.tables = v; }, enumerable: true },
        contextRows: { get: () => dataset.contextRows, set: (v) => { dataset.contextRows = v; }, enumerable: true },
    });
    return chart;
}
