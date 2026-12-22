// @ts-check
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

import { planeDriver } from './plane.js';
import { nearestDriver } from './nearest.js';
import { sweepDriver } from './sweep.js';
import { drawDriver } from './draw.js';
import { brushDriver } from './brush.js';
import { brushRectDriver } from './brushRect.js';
import { brushSelectDriver } from './brushSelect.js';
import { duplicateDriver } from './duplicate.js';
import { probeDriver } from './probe.js';
import { axisDragDriver } from './axisDrag.js';
import { slideDriver } from './slide.js';
import { moveDriver } from './move.js';
import { moveSeriesDriver } from './moveSeries.js';
import { connectDriver } from './connect.js';
import { nestDriver } from './nest.js';
import { setsDriver } from './sets.js';
import { panDriver } from './pan.js';

/**
 * @typedef {Object} DriverSession
 * @property {() => any} get
 * @property {(patch: any) => void} set
 * @property {() => void} clear
 *
 * @typedef {Object} DriverPreview
 * @property {() => { table: string, rows: any[] } | null} get the parked proposal:
 *   the rows it would commit and the table they replace (which may not be the mark's).
 * @property {() => boolean} clear
 *
 * @typedef {Object} DriverStage
 * @property {() => number} get
 * @property {(n: number) => void} set
 * @property {() => void} next
 *
 * @typedef {Object} DriverContext
 * @property {any} feature
 * @property {any} event
 * @property {import('../../types').Edit[]} edits
 * @property {any[]} marks
 * @property {any[]} [tableMarks] every row-drawing node over the feature's table (including sibling `where`-split marks)
 * @property {boolean} [multiTableBrush] true when multiple tables carry active plane selection edits
 * @property {any[]} data
 * @property {import('../../types').ScaleMap} scales
 * @property {number} [width] plot inner width in px
 * @property {number} [height] plot inner height in px
 * @property {number[]} [selected] selected row indices in the feature's table, ascending
 * @property {number | null} index the datum a direct gesture landed on, or null
 *   for a plane gesture, where the driver resolves its own target.
 * @property {DriverSession} session
 * @property {DriverPreview} preview
 * @property {DriverStage} stage
 * @property {(edit: import('../../types').Edit, index: number | null, at?: { x: number, y: number }, node?: any) => boolean} runEdit
 *   `node` is the scene node the driver chose, handed to the edit as `ctx.node`
 * @property {(edit: import('../../types').Edit, index: number | null, node?: any) => boolean} previewEdit
 * @property {(edit: import('../../types').Edit, index: number | null, node?: any) => string[] | null} [reachable]
 *
 * @typedef {Object} Driver
 * @property {string} name
 * @property {(edit: import('../../types').Edit) => boolean} [wants] a capability
 *   claim on an edit not addressed by pick name (never re-test `pick`)
 * @property {string[]} [sessionKeys] the session keys this driver owns; its
 *   `session.clear()` nulls exactly these
 * @property {string[]} [options] the per-edit knobs this driver reads off the
 *   descriptor (`edgeInset`, `resize`, …); unknown-option warnings skip them
 * @property {(ctx: DriverContext) => boolean} onEvent
 * @property {boolean} [selects] writes a selection into its session, so its
 *   edits get a catchment guide
 * @property {boolean} [settlesValue] a click settles a single encoded position
 * @property {boolean} [targetsRow] only chooses the row, so
 *   `chart.control(name, index)` can run its edits on a named row directly
 * @property {boolean} [anchorsRow] needs its dragstart/drag/dragend lifecycle
 *   even when driven directly on a named row (keyboard nudge / `chart.control`)
 * @property {string} [cursor] the cursor over what this driver's edits act on:
 *   the node for a direct pick, the plane for any other. A session `cursor`
 *   overrides it on the plane per hover
 * @property {(info: any, edit: import('../../types').Edit, ctx: any) => import('../../types').FeatureNode[]} [guide]
 *   optional guide overlay drawn while this driver's session is active
 */

/** @type {Driver[]} */
export const drivers = [planeDriver, nearestDriver, sweepDriver, drawDriver, brushDriver, brushRectDriver, brushSelectDriver, duplicateDriver, probeDriver, axisDragDriver, slideDriver, moveDriver, moveSeriesDriver, connectDriver, nestDriver, setsDriver, panDriver];

/**
 * Register a custom driver, or replace a built-in with the same `name`.
 * @param {Driver} driver
 */
export function registerDriver(driver) {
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
 * @param {import('../../types').Edit} edit
 * @returns {Driver | undefined}
 */
export function driverFor(edit) {
    return drivers.find((d) => d.name === edit.pick) || drivers.find((d) => d.wants ? d.wants(edit) : false);
}

/**
 * Can this edit run on a row the caller names (`chart.control`, a keyboard step)?
 * A direct edit always can; a plane edit can when its driver only chooses the row.
 * @param {import('../../types').Edit} edit
 * @returns {boolean}
 */
export function rowTargeted(edit) {
    if (edit.pick === 'direct') return true;
    const d = driverFor(edit);
    return !!(d && d.targetsRow);
}

/**
 * Whether any edit needs the plane raised above the marks: any pick other than
 * `direct` / `plane` that a driver serves.
 * @param {import('../../types').Edit[]} edits
 * @returns {boolean}
 */
export function needsPlaneOnTop(edits) {
    return edits.some((e) => {
        if (e.pick === 'direct' || e.pick === 'plane') return false;
        return !!driverFor(e);
    });
}

/** Can an arrow key drive this edit on a row? @param {import('../../types').Edit} edit */
export function keyboardDrag(edit) {
    return edit.gesture === 'drag' && rowTargeted(edit) && !edit.target
        && !edit.cardinality && typeof edit.targets !== 'function';
}

/**
 * A driver's isolated session bag on a feature (`ui.session[featureId][driverName]`),
 * or null when absent. Isolating by driver name prevents sibling drivers on the same
 * mark from colliding on shared key names (`px`, `py`, `hoverIndex`, `cursor`, …).
 * @param {any} ui
 * @param {string} featureId
 * @param {string | null | undefined} driverName
 * @returns {any | null}
 */
export function driverSessionOf(ui, featureId, driverName) {
    if (!ui || !ui.session || !featureId || !driverName) return null;
    const bag = ui.session[featureId];
    return (bag && bag[driverName]) || null;
}

/**
 * The session bag belonging to `edit`'s driver on `featureId`, or null.
 * @param {any} ui
 * @param {string} featureId
 * @param {import('../../types').Edit} edit
 * @returns {any | null}
 */
export function editSessionOf(ui, featureId, edit) {
    const d = edit ? driverFor(edit) : undefined;
    return d ? driverSessionOf(ui, featureId, d.name) : null;
}

/**
 * Extract active driver session bags from one feature slot. Normal engine runs store
 * `{ [driverName]: sessionBag }`; a flat mock session (`{ px, py, ... }`) passed directly
 * in unit tests is returned as `[bag]` for compatibility.
 * @param {any} bag
 * @returns {any[]}
 */
function extractFeatureSessions(bag) {
    if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return [];
    /** @type {any[]} */
    const nested = [];
    for (const v of Object.values(bag)) {
        if (v == null) continue;
        if (typeof v !== 'object' || Array.isArray(v)) return [bag];
        nested.push(v);
    }
    return nested;
}

/**
 * Every active driver session bag on `featureId`.
 * @param {any} ui
 * @param {string} featureId
 * @returns {any[]}
 */
export function featureSessions(ui, featureId) {
    return extractFeatureSessions(ui && ui.session && ui.session[featureId]);
}

/**
 * Every active driver session bag across every feature on the chart.
 * @param {any} ui
 * @returns {any[]}
 */
export function allSessions(ui) {
    if (!ui || !ui.session) return [];
    /** @type {any[]} */
    const out = [];
    for (const bag of Object.values(ui.session)) {
        for (const s of extractFeatureSessions(bag)) out.push(s);
    }
    return out;
}
