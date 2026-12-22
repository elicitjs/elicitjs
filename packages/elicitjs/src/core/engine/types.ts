// The shapes the engine's modules pass to each other. Internal: api.ts and types.ts
// hold what a chart's author sees.
import type { ChartElement, Datum, Edit, EditContext, FeatureNode, Mark, ScaleMap, Session } from '../../types.ts';

/** A mark or an element of a built chart: `Elicit` has given it an id and a table. */
export type Feature = (Mark | ChartElement) & { id: string, table: string };

/** A drawn node that stands for a row: the engine has tagged it with its feature and index. */
export type RowNode = FeatureNode & RowRef;

/** A question about one row of a table. */
export type RowTest = (row: Datum, index: number, rows: Datum[]) => boolean;

/** A row a gesture reaches: the feature that draws it, its index, and the node touched. */
export type RowRef = { featureId: string, index: number };

/** An edit's proposal, drawn but not committed. */
export type Preview = {
    table: string, rows: Datum[], pointer?: { x: number, y: number },
    /** the container a nesting drag is over, or every set a sets drag is */
    dropInto?: number | number[] | null,
    /** drawn in place of the committed rows, not as a ghost over them */
    live?: boolean,
};

/** A driver's session on each feature: `session[featureId][driverName]`. */
export type Sessions = Record<string, Record<string, Session>>;

/**
 * What the reader is doing now: never committed, never in the undo history. One
 * object per chart, shared by every engine module.
 */
export type Interaction = {
    session: Sessions,
    /** proposals by feature id */
    preview: Record<string, Preview> | null,
    /** selected rows, as `table:index` keys (the dataset's own set) */
    selection: Set<string>,
    hover: (RowRef & { node?: FeatureNode, edits?: Edit[] }) | null,
    /** the live edits of each feature under a plane hover */
    planeHover: Record<string, Edit[]>,
    /** the grabbed row, and where the press took hold */
    grab: NonNullable<EditContext['grab']> | null,
    pointer: { x: number, y: number } | null,
    /** the topmost node under the pointer, and every node under it */
    hit: (RowRef & { node: FeatureNode }) | null,
    hits: (RowRef & { node: FeatureNode })[],
    /** the scales as a stroke began, held so they do not move under it */
    strokeScales: ScaleMap | null,
    /** an edit is running */
    acting: boolean,
    /** the edits used so far, by feature id */
    used: Map<string, Set<Edit>>,
};
