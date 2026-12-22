// drivers/ — each driver owns one multi-event lifecycle (hover/dragstart/drag/
// dragend). Most serve plane-pick edits and resolve their own target; a driver may
// also claim a direct-pick edit by capability (relative slide/move), receiving
// `ctx.index` with the plane kept down.
//
// A driver is:
//   { name, wants?(edit) -> bool, sessionKeys, onEvent(ctx) -> boolean changed, selects?, targetsRow? }
//
// `driverFor` gives each edit exactly one driver: `name === edit.pick` first, then
// the first `wants` claim. `wants` is a capability predicate and never re-tests `pick`.
// `sessionKeys`: the keys this driver owns in the per-feature session, which every
// driver on the mark shares. `clear()` nulls only these, so it can't wipe another
// driver's state (e.g. connect's `fromIndex`).
// `selects: true`: writes a selection (hoverIndex/activeIndex, optionally
// px/py/threshold) into its session, so its edits get a catchment guide.
// `targetsRow: true`: the driver only chooses a row, so `chart.control(name, index)`
// can run its edits on that row directly. Others make `control()` warn.
// where ctx = { feature, event, edits, marks, data, scales, session, preview,
//               stage, runEdit, previewEdit, reachable }:
//   edits       the feature's edits this driver wants (already filtered)
//   session     per-feature transient state: { get(), set(patch), clear() }
//   preview     the feature's uncommitted proposal: { get(), clear() }
//   stage       the chart's stage cursor: { get(), set(n), next() }; `next()` is taken
//               once the event has reached every mark, however many drivers ask
//   runEdit     (edit, index, at?, node?) => boolean — apply + invariants + commit.
//               A driver that chose a node passes it, so the edit reads `ctx.node`
//               as it would on a direct press.
//   previewEdit (edit, index, node?) => boolean — the same, parked as an uncommitted preview
//   reachable   (edit, index, node?) => string[] | null — the drop keys a release
//               could land on (`Edit.targets`, each tried as a commit), or null for
//               an edit that declares none

import { planeDriver } from './plane.ts';
import { nearestDriver } from './nearest.ts';
import { sweepDriver } from './sweep.ts';
import { drawDriver } from './draw.ts';
import { brushDriver } from './brush.ts';
import { brushRectDriver } from './brushRect.ts';
import { brushSelectDriver } from './brushSelect.ts';
import { duplicateDriver } from './duplicate.ts';
import { probeDriver } from './probe.ts';
import { axisDragDriver } from './axisDrag.ts';
import { slideDriver } from './slide.ts';
import { moveDriver } from './move.ts';
import { moveSeriesDriver } from './moveSeries.ts';
import { connectDriver } from './connect.ts';
import { nestDriver } from './nest.ts';
import { setsDriver } from './sets.ts';
import { panDriver } from './pan.ts';
import type { Datum, Edit, FeatureNode, ScaleMap } from '../../types.ts';
import type { Feature, Interaction } from '../../core/engine/types.ts';

export type DriverSession = { get: () => any; set: (patch: any) => void; clear: () => void };

export type DriverPreview = {
    /** the parked proposal: the rows it would commit and the table they replace (which may not be the mark's). */
    get: () => { table: string, rows: Datum[] } | null;
    clear: () => boolean;
};

export type DriverStage = { get: () => number; set: (n: number) => void; next: () => void };

export type DriverContext = {
    feature: Feature;
    event: any;
    edits: Edit[];
    marks: any[];
    /** every row-drawing node over the feature's table (including sibling `where`-split marks) */
    tableMarks?: any[];
    /** true when multiple tables carry active plane selection edits */
    multiTableBrush?: boolean;
    data: Datum[];
    scales: ScaleMap;
    /** plot inner width in px */
    width?: number;
    /** plot inner height in px */
    height?: number;
    /** selected row indices in the feature's table, ascending */
    selected?: number[];
    /** the datum a direct gesture landed on, or null for a plane gesture, where the driver resolves its own target. */
    index: number | null;
    session: DriverSession;
    preview: DriverPreview;
    stage: DriverStage;
    /** `node` is the scene node the driver chose, handed to the edit as `ctx.node` */
    runEdit: (edit: Edit, index: number | null, at?: { x: number, y: number }, node?: FeatureNode) => boolean;
    previewEdit: (edit: Edit, index: number | null, node?: FeatureNode) => boolean;
    reachable?: (edit: Edit, index: number | null, node?: FeatureNode) => string[] | null;
};

export type Driver = {
    name: string;
    /** a capability claim on an edit not addressed by pick name (never re-test `pick`) */
    wants?: (edit: Edit) => boolean;
    /** the session keys this driver owns; its `session.clear()` nulls exactly these */
    sessionKeys?: string[];
    /** the per-edit knobs this driver reads off the descriptor (`edgeInset`, `resize`, …); unknown-option warnings skip them */
    options?: string[];
    onEvent: (ctx: DriverContext) => boolean;
    /** writes a selection into its session, so its edits get a catchment guide */
    selects?: boolean;
    /** a click settles a single encoded position */
    settlesValue?: boolean;
    /** only chooses the row, so `chart.control(name, index)` can run its edits on a named row directly */
    targetsRow?: boolean;
    /** needs its dragstart/drag/dragend lifecycle even when driven directly on a named row (keyboard nudge / `chart.control`) */
    anchorsRow?: boolean;
    /** the cursor over what this driver's edits act on: the node for a direct pick, the plane for any other. A session `cursor` overrides it on the plane per hover */
    cursor?: string;
    /** optional guide overlay drawn while this driver's session is active */
    guide?: (info: any, edit: Edit, ctx: any) => FeatureNode[];
};

export const drivers: Driver[] = [planeDriver, nearestDriver, sweepDriver, drawDriver, brushDriver, brushRectDriver, brushSelectDriver, duplicateDriver, probeDriver, axisDragDriver, slideDriver, moveDriver, moveSeriesDriver, connectDriver, nestDriver, setsDriver, panDriver];

/** Register a custom driver, or replace a built-in with the same `name`. */
export function registerDriver(driver: Driver) {
    if (!driver || !driver.name || typeof driver.onEvent !== 'function'
        || (driver.wants != null && typeof driver.wants !== 'function')) {
        throw new Error('[elicit] registerDriver expects { name, onEvent(ctx), wants?(edit), sessionKeys? }');
    }
    const i = drivers.findIndex((d) => d.name === driver.name);
    if (i >= 0) drivers[i] = driver;
    else drivers.push(driver);
}

/**
 * The driver that handles this edit, or undefined. An exact `name === pick` match
 * beats any `wants()` claim.
 */
export function driverFor(edit: Edit): Driver | undefined {
    return drivers.find((d) => d.name === edit.pick) || drivers.find((d) => d.wants ? d.wants(edit) : false);
}

/**
 * Can this edit run on a row the caller names (`chart.control`, a keyboard step)?
 * A direct edit always can; a plane edit can when its driver only chooses the row.
 */
export function rowTargeted(edit: Edit): boolean {
    if (edit.pick === 'direct') return true;
    const d = driverFor(edit);
    return !!(d && d.targetsRow);
}

/**
 * Whether any edit needs the plane raised above the marks: any pick other than
 * `direct` / `plane` that a driver serves.
 */
export function needsPlaneOnTop(edits: Edit[]): boolean {
    return edits.some((e) => {
        if (e.pick === 'direct' || e.pick === 'plane') return false;
        return !!driverFor(e);
    });
}

/** Can an arrow key drive this edit on a row? */
export function keyboardDrag(edit: Edit) {
    return edit.gesture === 'drag' && rowTargeted(edit) && !edit.target
        && !edit.cardinality && typeof edit.targets !== 'function';
}

/**
 * A driver's isolated session bag on a feature (`ui.session[featureId][driverName]`),
 * or null when absent. Isolating by driver name prevents sibling drivers on the same
 * mark from colliding on shared key names (`px`, `py`, `hoverIndex`, `cursor`, …).
 */
export function driverSessionOf(ui: Pick<Interaction, 'session'> | null | undefined, featureId: string, driverName: string | null | undefined): any | null {
    if (!ui || !ui.session || !featureId || !driverName) return null;
    const bag = ui.session[featureId];
    return (bag && bag[driverName]) || null;
}

/** The session bag belonging to `edit`'s driver on `featureId`, or null. */
export function editSessionOf(ui: Pick<Interaction, 'session'> | null | undefined, featureId: string, edit: Edit): any | null {
    const d = edit ? driverFor(edit) : undefined;
    return d ? driverSessionOf(ui, featureId, d.name) : null;
}

/**
 * Extract active driver session bags from one feature slot. Normal engine runs store
 * `{ [driverName]: sessionBag }`; a flat mock session (`{ px, py, ... }`) passed directly
 * in unit tests is returned as `[bag]` for compatibility.
 */
function extractFeatureSessions(bag: any): any[] {
    if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return [];
    const nested: any[] = [];
    for (const v of Object.values(bag)) {
        if (v == null) continue;
        if (typeof v !== 'object' || Array.isArray(v)) return [bag];
        nested.push(v);
    }
    return nested;
}

/** Every active driver session bag on `featureId`. */
export function featureSessions(ui: Pick<Interaction, 'session'> | null | undefined, featureId: string): any[] {
    return extractFeatureSessions(ui && ui.session && ui.session[featureId]);
}

/** Every active driver session bag across every feature on the chart. */
export function allSessions(ui: Pick<Interaction, 'session'> | null | undefined): any[] {
    if (!ui || !ui.session) return [];
    const out: any[] = [];
    for (const bag of Object.values(ui.session)) {
        for (const s of extractFeatureSessions(bag)) out.push(s);
    }
    return out;
}
